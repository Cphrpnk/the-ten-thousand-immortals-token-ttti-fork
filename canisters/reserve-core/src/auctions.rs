use candid::{CandidType, Nat, Principal};
use ic_cdk::call::Call;
use icrc_ledger_types::icrc1::account::Account;
use icrc_ledger_types::icrc1::transfer::{Memo, TransferArg};
use icrc_ledger_types::icrc2::approve::ApproveArgs;
use icrc_ledger_types::icrc2::transfer_from::TransferFromArgs;
use serde::{Deserialize, Serialize};
use std::cmp::Ordering;
use tti_ic::{
    icrc1_transfer_outcome, icrc2_approve_outcome, icrc2_transfer_from_outcome, CallOutcome,
};
use tti_math::{
    mul_div_ceil, BPS_DENOMINATOR, E8S_PER_UNIT, RESERVE_PER_TTI_USD_E8S, TTI_TRANSFER_FEE_E8S,
};
use tti_types::{
    reserve_free_is_subaccount, returned_tti_vault_subaccount, AssetKind, PoolPair, ProtocolError,
    ProtocolPhase, QuarantineStatus,
};

use crate::conversion;
use crate::state::{
    asset_fee, asset_ledger, emit_event, ensure_governance, ensure_not_paused, InFlightGuard,
    IsAuctionStatus, ReturnedTtiAuction, SealedBid, SeizedIsAuction, TtiAuctionStatus, STATE,
};
use crate::valuation;

pub const MIN_SEALED_BID_TTI_E8S: u128 = 100_000; // 0.001 TTI (D-23)
pub const MAX_BIDS_PER_PRINCIPAL: usize = 10; // D-23
pub const DEFAULT_TTI_AUCTION_DURATION_NS: u64 = 86_400 * 1_000_000_000; // 24 h (D-23)
pub const SEIZED_IS_FLOOR_BPS: u128 = 9_500; // 95% of V_IS_recoverable (D-12)

#[derive(CandidType, Serialize, Deserialize, Clone, Debug)]
pub struct AuctionStatusView {
    pub id: u64,
    pub lot_from_vault_e8s: Nat,
    pub lot_mint_remainder_e8s: Nat,
    pub total_lot_e8s: Nat,
    pub opened_at_ns: u64,
    pub closes_at_ns: u64,
    pub status: TtiAuctionStatus,
    pub reserve_price_usd_e8s: Option<Nat>,
    pub bids_count: u64,
    pub bids_visible: bool,
    pub visible_bids: Vec<SealedBid>,
    pub settled_tti_e8s: Nat,
}

fn nat_u128(n: &Nat) -> u128 {
    n.0.clone().try_into().unwrap_or(0)
}

fn gross_margin_2b(two_b_usd: u128) -> Result<u128, ProtocolError> {
    let gross = mul_div_ceil(two_b_usd, 100, 99)?;
    gross
        .checked_sub(two_b_usd)
        .ok_or_else(|| ProtocolError::Overflow("auction margin underflow".into()))
}

pub fn open_returned_tti_auction() -> Result<u64, ProtocolError> {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        if st.config.phase < ProtocolPhase::Phase2Auctions {
            return Err(ProtocolPhase::Phase2Auctions)
                .map_err(|_| ProtocolError::PhaseNotActive("Phase 2 Auctions not active".into()));
        }
        if !st.config.primary_mint_closed {
            return Err(ProtocolError::WindowClosed(
                "primary mint is still open; auctions start after it closes".into(),
            ));
        }
        if let Some(active_id) = st.active_tti_auction_id {
            if let Some(a) = st.returned_tti_auctions.get(&active_id) {
                if a.status == TtiAuctionStatus::Open {
                    return Ok(active_id);
                }
            }
        }
        let lot_vault = st.config.returned_tti_vault_e8s;
        let lot_rem = st.config.primary_mint_remainder_e8s;
        if lot_vault == 0 && lot_rem == 0 {
            return Err(ProtocolError::BelowThreshold(
                "Returned-TTI vault and primary-mint remainder are both empty".into(),
            ));
        }

        let id = st.next_tti_auction_id.max(1);
        st.next_tti_auction_id = id + 1;
        let dur = if st.tti_auction_duration_ns > 0 {
            st.tti_auction_duration_ns
        } else {
            DEFAULT_TTI_AUCTION_DURATION_NS
        };
        let a = ReturnedTtiAuction {
            id,
            lot_from_vault_e8s: lot_vault,
            lot_mint_remainder_e8s: lot_rem,
            opened_at_ns: now_ns,
            closes_at_ns: now_ns.saturating_add(dur),
            status: TtiAuctionStatus::Open,
            reserve_price_usd_e8s: None,
            bids: Vec::new(),
            next_bid_id: 1,
            settled_tti_e8s: 0,
            minted_remainder_used_e8s: 0,
        };
        st.returned_tti_auctions.insert(id, a);
        st.active_tti_auction_id = Some(id);
        emit_event(format!(
            "ReturnedTTIAuctionOpened(id={id}, lot_vault={lot_vault}, lot_rem={lot_rem})"
        ));
        Ok(id)
    })
}

fn auction_status_view(
    caller: Principal,
    a: &ReturnedTtiAuction,
    now_ns: u64,
) -> AuctionStatusView {
    let closed = a.status != TtiAuctionStatus::Open || now_ns >= a.closes_at_ns;
    let visible_bids = if closed {
        a.bids.clone()
    } else {
        // Sealed bids stay hidden until close (`§11.1`, `T-55`)
        a.bids
            .iter()
            .filter(|b| b.bidder == caller)
            .cloned()
            .collect()
    };
    AuctionStatusView {
        id: a.id,
        lot_from_vault_e8s: a.lot_from_vault_e8s.into(),
        lot_mint_remainder_e8s: a.lot_mint_remainder_e8s.into(),
        total_lot_e8s: (a.lot_from_vault_e8s + a.lot_mint_remainder_e8s).into(),
        opened_at_ns: a.opened_at_ns,
        closes_at_ns: a.closes_at_ns,
        status: if a.status == TtiAuctionStatus::Open && now_ns >= a.closes_at_ns {
            TtiAuctionStatus::Closed
        } else {
            a.status.clone()
        },
        reserve_price_usd_e8s: a.reserve_price_usd_e8s.map(Nat::from),
        bids_count: a.bids.len() as u64,
        bids_visible: closed,
        visible_bids,
        settled_tti_e8s: a.settled_tti_e8s.into(),
    }
}

pub fn get_auction_status(
    caller: Principal,
    auction_id: u64,
) -> Result<AuctionStatusView, ProtocolError> {
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let a = st
            .returned_tti_auctions
            .get(&auction_id)
            .ok_or_else(|| ProtocolError::NotFound("auction not found".into()))?;
        Ok(auction_status_view(caller, a, now_ns))
    })
}

/// Lists recent returned-TTI auctions, newest first. The active auction is
/// always included first so a client can discover an open lot without an id.
/// Bids remain caller-sealed while an auction is open (`§11.1`, `T-55`).
pub fn list_auctions(caller: Principal, limit: u64) -> Vec<AuctionStatusView> {
    if limit == 0 {
        return Vec::new();
    }
    let cap = usize::try_from(limit.min(20)).unwrap_or(20);
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let st = s.borrow();
        let mut ids: Vec<u64> = Vec::with_capacity(cap);
        if let Some(active) = st.active_tti_auction_id {
            ids.push(active);
        }
        for id in st.returned_tti_auctions.keys().rev() {
            if ids.len() >= cap {
                break;
            }
            if !ids.contains(id) {
                ids.push(*id);
            }
        }
        ids.iter()
            .filter_map(|id| st.returned_tti_auctions.get(id))
            .map(|a| auction_status_view(caller, a, now_ns))
            .collect()
    })
}

pub async fn place_sealed_bid(
    caller: Principal,
    auction_id: u64,
    qty_tti: Nat,
    price_usd_e8s: Nat,
    deposit_asset: AssetKind,
    deposit_amount: Nat,
) -> Result<u64, ProtocolError> {
    if deposit_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "auction deposits must be in a non-TTI Core asset".into(),
        ));
    }
    let qty = nat_u128(&qty_tti);
    let price = nat_u128(&price_usd_e8s);
    let dep_amt = nat_u128(&deposit_amount);
    let _guard = InFlightGuard::acquire(caller)?;
    let _ = valuation::ensure_xrc_fresh_for(&[deposit_asset]).await;
    let now_ns = ic_cdk::api::time();

    let (ledger, memo) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        if st.config.phase < ProtocolPhase::Phase2Auctions {
            return Err(ProtocolError::PhaseNotActive(
                "Phase 2 Auctions not active".into(),
            ));
        }
        if !st.config.primary_mint_closed {
            return Err(ProtocolError::WindowClosed(
                "primary mint is still open; auctions start after it closes".into(),
            ));
        }
        if !valuation::xrc_fresh(&st, deposit_asset, now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable(
                "XRC stale for deposit asset".into(),
            ));
        }
        let a = st
            .returned_tti_auctions
            .get(&auction_id)
            .ok_or_else(|| ProtocolError::NotFound("auction not found".into()))?;
        if a.status != TtiAuctionStatus::Open || now_ns >= a.closes_at_ns {
            return Err(ProtocolError::WindowClosed("auction is closed".into()));
        }
        let total_lot = a.lot_from_vault_e8s + a.lot_mint_remainder_e8s;
        if total_lot < MIN_SEALED_BID_TTI_E8S {
            if qty != total_lot {
                return Err(ProtocolError::BelowThreshold(
                    "small-lot auction requires bidding for the full remainder block".into(),
                ));
            }
        } else if qty < MIN_SEALED_BID_TTI_E8S {
            return Err(ProtocolError::BelowThreshold(
                "minimum sealed bid is 0.001 TTI (D-23)".into(),
            ));
        }
        // Sub-floor bids are accepted and simply never fill; settlement refunds them (`D-23`, `T-55`).
        let caller_bids = a.bids.iter().filter(|b| b.bidder == caller).count();
        if caller_bids >= MAX_BIDS_PER_PRINCIPAL {
            return Err(ProtocolError::CapReached(
                "max 10 bids per principal per auction (D-23)".into(),
            ));
        }

        // Required deposit = 2 * price * qty / 0.99
        let b_usd = mul_div_ceil(price, qty, E8S_PER_UNIT)?;
        let two_b_usd = b_usd.saturating_mul(2);
        let req_usd = two_b_usd.saturating_add(gross_margin_2b(two_b_usd)?);
        let req_asset = valuation::usd_to_asset_ceil(&st, deposit_asset, req_usd)?;
        if dep_amt < req_asset {
            return Err(ProtocolError::BelowThreshold(format!(
                "deposit {dep_amt} < required {req_asset} for 2B/0.99"
            )));
        }
        let ledger = asset_ledger(&st, deposit_asset)?;
        let memo = format!("BID:{auction_id}:{}", a.next_bid_id);
        let memo_b = memo.as_bytes()[..memo.len().min(32)].to_vec();
        Ok::<_, ProtocolError>((ledger, memo_b))
    })?;

    let self_id = ic_cdk::api::canister_self();
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: dep_amt.into(),
        fee: None,
        memo: Some(Memo::from(memo)),
        created_at_time: Some(now_ns),
    };
    match icrc2_transfer_from_outcome(ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "bid deposit transfer_from failed: {msg}"
            )));
        }
    }

    let bid_id = STATE.with(|s| {
        let mut st = s.borrow_mut();
        let a = st.returned_tti_auctions.get_mut(&auction_id).unwrap();
        let bid_id = a.next_bid_id;
        a.next_bid_id += 1;
        a.bids.push(SealedBid {
            bid_id,
            bidder: caller,
            qty_tti_e8s: qty,
            price_usd_e8s: price,
            deposit_asset,
            deposit_amount: dep_amt,
            created_at_ns: now_ns,
            bid_order: bid_id,
            settled: false,
            refunded: false,
        });
        bid_id
    });
    Ok(bid_id)
}

/// Withdraws a bid's refundable deposit after settlement. Settlement credits
/// losing, underfunded and failed bids to `claimable`; this claims that
/// balance (and any excess from a winning bid). `retry_claim` is the equivalent
/// public path for a single asset (`§11.1`, `T-55`).
pub async fn withdraw_bid_deposit(
    caller: Principal,
    auction_id: u64,
    bid_id: u64,
) -> Result<Nat, ProtocolError> {
    let _guard = InFlightGuard::acquire(caller)?;
    let (asset, amt, ledger, fee) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let asset = {
            let a = st
                .returned_tti_auctions
                .get(&auction_id)
                .ok_or_else(|| ProtocolError::NotFound("auction not found".into()))?;
            if a.status != TtiAuctionStatus::Settled {
                return Err(ProtocolError::WindowClosed(
                    "bids are firm until auction settles (D-23)".into(),
                ));
            }
            let bid = a
                .bids
                .iter()
                .find(|b| b.bid_id == bid_id && b.bidder == caller)
                .ok_or_else(|| ProtocolError::NotFound("bid not found".into()))?;
            bid.deposit_asset
        };
        let amt = st.claimable.remove(&(caller, asset)).unwrap_or(0);
        if amt == 0 {
            return Err(ProtocolError::NotFound(
                "bid deposit already settled/withdrawn".into(),
            ));
        }
        let ledger = asset_ledger(&st, asset)?;
        let fee = asset_fee(&st, asset);
        if amt <= fee {
            st.claimable.insert((caller, asset), amt);
            return Err(ProtocolError::BelowThreshold(
                "claimable below ledger transfer fee".into(),
            ));
        }
        Ok::<_, ProtocolError>((asset, amt, ledger, fee))
    })?;

    let send = amt - fee;
    let args = TransferArg {
        from_subaccount: None,
        to: Account {
            owner: caller,
            subaccount: None,
        },
        fee: Some(fee.into()),
        created_at_time: Some(ic_cdk::api::time()),
        memo: Some(Memo::from(
            format!("BIDREF:{auction_id}:{bid_id}").into_bytes(),
        )),
        amount: send.into(),
    };
    match icrc1_transfer_outcome(ledger, args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                if let Some(a) = st.returned_tti_auctions.get_mut(&auction_id) {
                    if let Some(b) = a.bids.iter_mut().find(|b| b.bid_id == bid_id) {
                        b.refunded = true;
                    }
                }
            });
            Ok(send.into())
        }
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((caller, asset))
                    .or_insert(0) += amt;
            });
            Err(ProtocolError::LedgerError(format!(
                "bid refund transfer failed; kept claimable: {msg}"
            )))
        }
    }
}

async fn recover_tti_from_dex(dex_id: Principal, amount_tti: u128, memo: &[u8]) -> u128 {
    let mut rec_memo = memo.to_vec();
    if rec_memo.len() < 30 {
        rec_memo.extend_from_slice(b"RC");
    }
    match Call::bounded_wait(dex_id, "reserve_recover_tti")
        .with_args(&(Nat::from(amount_tti), rec_memo))
        .await
    {
        Ok(r) => match r.candid::<Result<Nat, ProtocolError>>() {
            Ok(Ok(n)) => nat_u128(&n),
            _ => 0,
        },
        Err(_) => 0,
    }
}

/// Permissionless settlement of a closed Returned-TTI auction (`§11.1`, `T-55`, `T-56`).
pub async fn settle_auction(auction_id: u64) -> Result<u64, ProtocolError> {
    let snap = valuation::fetch_live_dex_snapshot().await?;
    let now_ns = ic_cdk::api::time();

    let (
        sorted_bids,
        reserve_price_usd,
        mut rem_vault_tti,
        mut rem_mint_tti,
        tti_ledger,
        dex_id,
        creator_acct,
    ) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let a = st
            .returned_tti_auctions
            .get_mut(&auction_id)
            .ok_or_else(|| ProtocolError::NotFound("auction not found".into()))?;
        if a.status == TtiAuctionStatus::Settled {
            return Err(ProtocolError::DuplicateTx {
                key: format!("auction:{auction_id}"),
            });
        }
        if now_ns < a.closes_at_ns {
            return Err(ProtocolError::CooldownActive(
                "auction has not closed yet".into(),
            ));
        }

        // Reserve price = max($10,000, 24h average P_bar_TTI, P_bar_TTI at close) (`D-23`, `T-55`)
        let p_close = snap
            .p_bar_tti_usd_e8s
            .as_ref()
            .map(nat_u128)
            .unwrap_or(RESERVE_PER_TTI_USD_E8S);
        let p_24h = snap
            .twap_tti_24h_usd_e8s
            .as_ref()
            .map(nat_u128)
            .unwrap_or(RESERVE_PER_TTI_USD_E8S);
        let reserve_p = RESERVE_PER_TTI_USD_E8S.max(p_24h).max(p_close);
        a.reserve_price_usd_e8s = Some(reserve_p);
        a.status = TtiAuctionStatus::Closed;

        let mut bids = a.bids.clone();
        // Ranking: price DESC -> volume (price*qty) DESC -> earlier bid_order ASC
        bids.sort_by(|x, y| {
            y.price_usd_e8s
                .cmp(&x.price_usd_e8s)
                .then_with(|| {
                    (y.price_usd_e8s.saturating_mul(y.qty_tti_e8s))
                        .cmp(&(x.price_usd_e8s.saturating_mul(x.qty_tti_e8s)))
                })
                .then_with(|| x.bid_order.cmp(&y.bid_order))
        });

        Ok::<_, ProtocolError>((
            bids,
            reserve_p,
            a.lot_from_vault_e8s,
            a.lot_mint_remainder_e8s,
            st.config.tti_ledger,
            st.config.dex_core,
            st.config.creator_fee_account,
        ))
    })?;

    let mut settled_winners = 0u64;
    let mut total_settled_tti = 0u128;
    let mut total_rem_minted = 0u128;

    for bid in sorted_bids {
        let total_avail = rem_vault_tti + rem_mint_tti;
        if bid.price_usd_e8s < reserve_price_usd || total_avail == 0 {
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((bid.bidder, bid.deposit_asset))
                    .or_insert(0) += bid.deposit_amount;
            });
            continue;
        }

        let win_qty = bid.qty_tti_e8s.min(total_avail);
        if win_qty == 0 {
            continue;
        }

        let settle_calc = STATE.with(|s| {
            let st = s.borrow();
            let b_usd = mul_div_ceil(bid.price_usd_e8s, win_qty, E8S_PER_UNIT)?;
            let margin_usd = gross_margin_2b(b_usd.saturating_mul(2))?;
            let reserve_amt = valuation::usd_to_asset_ceil(&st, bid.deposit_asset, b_usd)?;
            let liq_amt = valuation::usd_to_asset_ceil(&st, bid.deposit_asset, b_usd)?;
            let margin_amt = valuation::usd_to_asset_ceil(&st, bid.deposit_asset, margin_usd)?;
            let total_req = reserve_amt + liq_amt + margin_amt;
            let ledger = asset_ledger(&st, bid.deposit_asset)?;
            let fee = asset_fee(&st, bid.deposit_asset);
            Ok::<_, ProtocolError>((
                b_usd,
                reserve_amt,
                liq_amt,
                margin_amt,
                total_req,
                ledger,
                fee,
            ))
        });

        let Ok((b_usd, reserve_amt, liq_amt, margin_amt, total_req, dep_ledger, dep_fee)) =
            settle_calc
        else {
            emit_event(format!(
                "AuctionBidRefunded(id={auction_id}, bid={}, reason=calc)",
                bid.bid_id
            ));
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((bid.bidder, bid.deposit_asset))
                    .or_insert(0) += bid.deposit_amount;
            });
            continue;
        };

        if bid.deposit_amount < total_req {
            emit_event(format!(
                "AuctionBidRefunded(id={auction_id}, bid={}, reason=underfunded {} < {})",
                bid.bid_id, bid.deposit_amount, total_req
            ));
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((bid.bidder, bid.deposit_asset))
                    .or_insert(0) += bid.deposit_amount;
            });
            continue;
        }

        let memo = format!("AUC:{auction_id}:{}", bid.bid_id).into_bytes();

        // Pre-check target pool quarantine before sending any TTI (`I-08`)
        if let Ok(target_pair) = PoolPair::canonical(AssetKind::Tti, bid.deposit_asset) {
            if let Some(pool) = snap.pools.iter().find(|p| p.pair == target_pair) {
                if pool.quarantine != QuarantineStatus::Healthy {
                    emit_event(format!(
                        "AuctionBidRefunded(id={auction_id}, bid={}, reason=pool_quarantined)",
                        bid.bid_id
                    ));
                    STATE.with(|s| {
                        *s.borrow_mut()
                            .claimable
                            .entry((bid.bidder, bid.deposit_asset))
                            .or_insert(0) += bid.deposit_amount;
                    });
                    continue;
                }
            }
        }

        // Mint primary-mint remainder first (`T-56`), then draw from `RETURNED_TTI_VAULT`
        let take_rem = win_qty.min(rem_mint_tti);
        let take_vault = win_qty - take_rem;

        let mut tti_sent_ok = true;
        let mut sent_rem = false;
        let mut sent_vault = false;
        let mut vault_net = 0u128;

        if take_rem > 0 {
            let m_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: dex_id,
                    subaccount: None,
                },
                fee: None,
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(Memo::from(memo.clone())),
                amount: take_rem.into(),
            };
            if matches!(
                icrc1_transfer_outcome(tti_ledger, m_args).await,
                CallOutcome::Ok(_) | CallOutcome::Duplicate(_)
            ) {
                sent_rem = true;
            } else {
                tti_sent_ok = false;
            }
        }
        if tti_sent_ok && take_vault > 0 {
            let send_vault = take_vault.saturating_sub(TTI_TRANSFER_FEE_E8S);
            if send_vault == 0 {
                tti_sent_ok = false;
            } else {
                let v_args = TransferArg {
                    from_subaccount: Some(returned_tti_vault_subaccount()),
                    to: Account {
                        owner: dex_id,
                        subaccount: None,
                    },
                    fee: Some(TTI_TRANSFER_FEE_E8S.into()),
                    created_at_time: Some(ic_cdk::api::time()),
                    memo: Some(Memo::from(memo.clone())),
                    amount: send_vault.into(),
                };
                match icrc1_transfer_outcome(tti_ledger, v_args).await {
                    CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {
                        sent_vault = true;
                        vault_net = send_vault;
                    }
                    CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
                        emit_event(format!(
                            "ReturnedTtiVaultTransferFailed(id={auction_id}, bid={}, amt={send_vault}, err={msg})",
                            bid.bid_id
                        ));
                        tti_sent_ok = false;
                    }
                }
            }
        }

        let actual_tti_at_dex = (if sent_rem { take_rem } else { 0 }).saturating_add(vault_net);

        if !tti_sent_ok {
            if actual_tti_at_dex > 0 {
                let rec_net = recover_tti_from_dex(dex_id, actual_tti_at_dex, &memo).await;
                STATE.with(|s| {
                    let mut st = s.borrow_mut();
                    if sent_rem {
                        st.config.total_minted_e8s += take_rem;
                        st.config.primary_mint_remainder_e8s = st
                            .config
                            .primary_mint_remainder_e8s
                            .saturating_sub(take_rem);
                    }
                    if sent_vault {
                        st.config.returned_tti_vault_e8s =
                            st.config.returned_tti_vault_e8s.saturating_sub(take_vault);
                    }
                    st.config.returned_tti_vault_e8s += rec_net;
                });
                if sent_rem {
                    rem_mint_tti = rem_mint_tti.saturating_sub(take_rem);
                }
                if sent_vault {
                    rem_vault_tti = rem_vault_tti.saturating_sub(take_vault);
                }
                rem_vault_tti += rec_net;
            }
            emit_event(format!(
                "AuctionBidRefunded(id={auction_id}, bid={}, reason=tti_transfer)",
                bid.bid_id
            ));
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((bid.bidder, bid.deposit_asset))
                    .or_insert(0) += bid.deposit_amount;
            });
            continue;
        }

        // Approve `dex-core` for `liq_amt` & call directed zap (`I-36`, `T-55`)
        // ICRC-2 charges the approve fee and the pull fee on top of the transferred amount.
        let app_liq = liq_amt.saturating_sub(dep_fee.saturating_mul(2));
        let app_args = ApproveArgs {
            from_subaccount: None,
            spender: Account {
                owner: dex_id,
                subaccount: None,
            },
            // ICRC-2 bills the pull fee against the allowance, so approve `app_liq + dep_fee`.
            amount: app_liq.saturating_add(dep_fee).into(),
            expected_allowance: None,
            expires_at: None,
            fee: Some(dep_fee.into()),
            memo: Some(Memo::from(memo.clone())),
            created_at_time: Some(ic_cdk::api::time()),
        };
        icrc2_approve_outcome(dep_ledger, app_args).await;

        let zap_res: Result<(), String> =
            match Call::bounded_wait(dex_id, "reserve_mint_is_for_user")
                .with_args(&(
                    bid.bidder,
                    AssetKind::Tti,
                    bid.deposit_asset,
                    Nat::from(actual_tti_at_dex),
                    Nat::from(app_liq),
                    true,
                    memo.clone(),
                ))
                .await
            {
                Ok(r) => match r.candid::<Result<Nat, ProtocolError>>() {
                    Ok(Ok(_)) => Ok(()),
                    Ok(Err(e)) => Err(format!("{e:?}")),
                    Err(e) => Err(format!("decode failed: {e}")),
                },
                Err(e) => Err(format!("call failed: {e:?}")),
            };

        if let Err(reason) = zap_res {
            let rec_net = recover_tti_from_dex(dex_id, actual_tti_at_dex, &memo).await;
            STATE.with(|s| {
                let mut st = s.borrow_mut();
                if sent_rem {
                    st.config.total_minted_e8s += take_rem;
                    st.config.primary_mint_remainder_e8s = st
                        .config
                        .primary_mint_remainder_e8s
                        .saturating_sub(take_rem);
                }
                if sent_vault {
                    st.config.returned_tti_vault_e8s =
                        st.config.returned_tti_vault_e8s.saturating_sub(take_vault);
                }
                st.config.returned_tti_vault_e8s += rec_net;
            });
            if sent_rem {
                rem_mint_tti = rem_mint_tti.saturating_sub(take_rem);
            }
            if sent_vault {
                rem_vault_tti = rem_vault_tti.saturating_sub(take_vault);
            }
            rem_vault_tti += rec_net;
            emit_event(format!(
                "AuctionBidRefunded(id={auction_id}, bid={}, reason=zap:{reason})",
                bid.bid_id
            ));
            STATE.with(|s| {
                *s.borrow_mut()
                    .claimable
                    .entry((bid.bidder, bid.deposit_asset))
                    .or_insert(0) += bid.deposit_amount;
            });
            continue;
        }

        // Send 1% creator margin -> CREATOR_FEE_ACCOUNT (`T-55`)
        if margin_amt > dep_fee {
            let c_args = TransferArg {
                from_subaccount: None,
                to: Account {
                    owner: creator_acct,
                    subaccount: None,
                },
                fee: Some(dep_fee.into()),
                created_at_time: Some(ic_cdk::api::time()),
                memo: Some(Memo::from(memo)),
                amount: (margin_amt - dep_fee).into(),
            };
            let _ = icrc1_transfer_outcome(dep_ledger, c_args).await;
        }

        // Credit Reserve leg (`B`) & excess refund (`bid.deposit_amount - total_req`)
        let excess_refund = bid.deposit_amount.saturating_sub(total_req);
        STATE.with(|s| {
            let mut st = s.borrow_mut();
            *st.a_liquid.entry(bid.deposit_asset).or_insert(0) += reserve_amt;
            conversion::enqueue_for_conversion(&mut st, bid.deposit_asset);
            let ckbtc_eq = valuation::usd_to_asset_floor(&st, AssetKind::CkBtc, b_usd).unwrap_or(0);
            st.acquired_ckbtc_basis_e8s = st.acquired_ckbtc_basis_e8s.saturating_add(ckbtc_eq);

            st.config.total_minted_e8s += take_rem;
            st.config.primary_mint_remainder_e8s = st
                .config
                .primary_mint_remainder_e8s
                .saturating_sub(take_rem);
            st.config.returned_tti_vault_e8s =
                st.config.returned_tti_vault_e8s.saturating_sub(take_vault);
            st.config.c_active_e8s += win_qty;

            if excess_refund > 0 {
                *st.claimable
                    .entry((bid.bidder, bid.deposit_asset))
                    .or_insert(0) += excess_refund;
            }
            if let Some(a) = st.returned_tti_auctions.get_mut(&auction_id) {
                if let Some(b_mut) = a.bids.iter_mut().find(|x| x.bid_id == bid.bid_id) {
                    b_mut.settled = true;
                }
            }
        });

        rem_mint_tti -= take_rem;
        rem_vault_tti -= take_vault;
        total_settled_tti += win_qty;
        total_rem_minted += take_rem;
        settled_winners += 1;
    }

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        if let Some(a) = st.returned_tti_auctions.get_mut(&auction_id) {
            a.status = TtiAuctionStatus::Settled;
            a.settled_tti_e8s = total_settled_tti;
            a.minted_remainder_used_e8s = total_rem_minted;
        }
        if st.active_tti_auction_id == Some(auction_id) {
            st.active_tti_auction_id = None;
        }
    });
    emit_event(format!(
        "ReturnedTTIAuctionSettled(id={auction_id}, winners={settled_winners}, tti={total_settled_tti})"
    ));

    Ok(settled_winners)
}

// ---------- Phase 3: Seized-IS Reserve Auctions (`§11.2`, `D-12`, `I-20`, `T-39`) ----------

pub fn open_seized_is_auction(
    caller: Principal,
    amount_is: Nat,
    duration_ns: Option<u64>,
) -> Result<u64, ProtocolError> {
    let amt_is = nat_u128(&amount_is);
    if amt_is == 0 {
        return Err(ProtocolError::InvalidInput("amount_is must be > 0".into()));
    }
    let now_ns = ic_cdk::api::time();
    STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        ensure_governance(&st, caller)?;
        if st.config.phase < ProtocolPhase::Phase3Credit && !st.config.lending_enabled {
            return Err(ProtocolError::PhaseNotActive(
                "Seized-IS auctions require Phase 3 Credit".into(),
            ));
        }
        if amt_is > st.reserve_free_is.total_is {
            return Err(ProtocolError::InsufficientEscrowBalance {
                required: amt_is.into(),
                available: st.reserve_free_is.total_is.into(),
            });
        }

        let m = valuation::compute_metrics(&st, now_ns);
        let floor_usd = mul_div_ceil(
            mul_div_ceil(amt_is, m.v_is_recoverable_usd_e8s, E8S_PER_UNIT)?,
            SEIZED_IS_FLOOR_BPS,
            BPS_DENOMINATOR,
        )?;

        // Debit ReserveFreeIS before auction opens (I-20)
        st.reserve_free_is.total_is -= amt_is;

        let id = st.next_is_auction_id.max(1);
        st.next_is_auction_id = id + 1;
        let dur = duration_ns.unwrap_or(DEFAULT_TTI_AUCTION_DURATION_NS);
        st.seized_is_auctions.insert(
            id,
            SeizedIsAuction {
                id,
                amount_is_e8s: amt_is,
                min_price_usd_e8s: floor_usd,
                opened_at_ns: now_ns,
                closes_at_ns: now_ns.saturating_add(dur),
                highest_bidder: None,
                highest_bid_asset: None,
                highest_bid_amount: 0,
                highest_bid_usd_e8s: 0,
                status: IsAuctionStatus::Open,
            },
        );
        emit_event(format!(
            "SeizedISAuctionOpened(id={id}, is={amt_is}, floor_usd={floor_usd})"
        ));
        Ok(id)
    })
}

pub async fn bid_seized_is_auction(
    caller: Principal,
    auction_id: u64,
    bid_asset: AssetKind,
    bid_amount: Nat,
) -> Result<(), ProtocolError> {
    if bid_asset == AssetKind::Tti {
        return Err(ProtocolError::InvalidInput(
            "TTI bids are permanently banned on Seized-IS auctions (D-12/I-20/T-39)".into(),
        ));
    }
    let amt = nat_u128(&bid_amount);
    let _guard = InFlightGuard::acquire(caller)?;
    let _ = valuation::ensure_xrc_fresh_for(&[bid_asset]).await;
    let now_ns = ic_cdk::api::time();

    let (bid_usd, ledger) = STATE.with(|s| {
        let st = s.borrow();
        ensure_not_paused(&st)?;
        if !valuation::xrc_fresh(&st, bid_asset, now_ns) {
            return Err(ProtocolError::OracleStaleOrUnavailable("XRC stale".into()));
        }
        let a = st
            .seized_is_auctions
            .get(&auction_id)
            .ok_or_else(|| ProtocolError::NotFound("Seized-IS auction not found".into()))?;
        if a.status != IsAuctionStatus::Open || now_ns >= a.closes_at_ns {
            return Err(ProtocolError::WindowClosed(
                "Seized-IS auction closed".into(),
            ));
        }
        let bid_usd = valuation::usd_value_floor(&st, bid_asset, amt)?;
        if bid_usd < a.min_price_usd_e8s || bid_usd <= a.highest_bid_usd_e8s {
            return Err(ProtocolError::BelowThreshold(
                "bid below >=95% V_IS_recoverable floor or current highest bid".into(),
            ));
        }
        let ledger = asset_ledger(&st, bid_asset)?;
        Ok::<_, ProtocolError>((bid_usd, ledger))
    })?;

    let self_id = ic_cdk::api::canister_self();
    let pull_args = TransferFromArgs {
        spender_subaccount: None,
        from: Account {
            owner: caller,
            subaccount: None,
        },
        to: Account {
            owner: self_id,
            subaccount: None,
        },
        amount: amt.into(),
        fee: None,
        memo: Some(Memo::from(format!("ISBID:{auction_id}").into_bytes())),
        created_at_time: Some(now_ns),
    };
    match icrc2_transfer_from_outcome(ledger, pull_args).await {
        CallOutcome::Ok(_) | CallOutcome::Duplicate(_) => {}
        CallOutcome::Rejected(msg) | CallOutcome::Unknown(msg) => {
            return Err(ProtocolError::LedgerError(format!(
                "Seized-IS bid pull failed: {msg}"
            )));
        }
    }

    STATE.with(|s| {
        let mut st = s.borrow_mut();
        let (prev_bidder, prev_asset, prev_amt) = {
            let a = st.seized_is_auctions.get_mut(&auction_id).unwrap();
            let prev = (a.highest_bidder, a.highest_bid_asset, a.highest_bid_amount);
            a.highest_bidder = Some(caller);
            a.highest_bid_asset = Some(bid_asset);
            a.highest_bid_amount = amt;
            a.highest_bid_usd_e8s = bid_usd;
            prev
        };
        if let (Some(pb), Some(pa)) = (prev_bidder, prev_asset) {
            *st.claimable.entry((pb, pa)).or_insert(0) += prev_amt;
        }
    });
    Ok(())
}

pub async fn settle_seized_is_auction(auction_id: u64) -> Result<(), ProtocolError> {
    let now_ns = ic_cdk::api::time();
    let (winner_opt, asset_opt, bid_amt, is_amt, is_ledger) = STATE.with(|s| {
        let mut st = s.borrow_mut();
        ensure_not_paused(&st)?;
        let a = st
            .seized_is_auctions
            .get_mut(&auction_id)
            .ok_or_else(|| ProtocolError::NotFound("Seized-IS auction not found".into()))?;
        if a.status != IsAuctionStatus::Open {
            return Err(ProtocolError::DuplicateTx {
                key: format!("is_auction:{auction_id}"),
            });
        }
        if now_ns < a.closes_at_ns {
            return Err(ProtocolError::CooldownActive(
                "Seized-IS auction still open".into(),
            ));
        }
        a.status = IsAuctionStatus::Settled;
        let w = a.highest_bidder;
        let ba = a.highest_bid_asset;
        let bamt = a.highest_bid_amount;
        let iamt = a.amount_is_e8s;
        if w.is_none() {
            // Unsold IS returns to `ReserveFreeIS`
            st.reserve_free_is.total_is += iamt;
        } else if let Some(asset) = ba {
            *st.a_liquid.entry(asset).or_insert(0) += bamt;
            conversion::enqueue_for_conversion(&mut st, asset);
        }
        Ok::<_, ProtocolError>((w, ba, bamt, iamt, st.config.is_ledger))
    })?;

    if let Some(winner) = winner_opt {
        let args = TransferArg {
            from_subaccount: Some(reserve_free_is_subaccount()),
            to: Account {
                owner: winner,
                subaccount: None,
            },
            fee: Some(0u64.into()),
            created_at_time: Some(ic_cdk::api::time()),
            memo: Some(Memo::from(format!("ISWIN:{auction_id}").into_bytes())),
            amount: is_amt.into(),
        };
        let _ = icrc1_transfer_outcome(is_ledger, args).await;
        let _ = (asset_opt, bid_amt);
    }
    Ok(())
}

pub fn get_seized_is_auction(auction_id: u64) -> Result<SeizedIsAuction, ProtocolError> {
    STATE.with(|s| {
        s.borrow()
            .seized_is_auctions
            .get(&auction_id)
            .cloned()
            .ok_or_else(|| ProtocolError::NotFound("Seized-IS auction not found".into()))
    })
}

pub fn list_seized_is_auctions() -> Vec<SeizedIsAuction> {
    STATE.with(|s| s.borrow().seized_is_auctions.values().cloned().collect())
}

#[allow(dead_code)]
const _ORDER_CHECK: Ordering = Ordering::Equal;
