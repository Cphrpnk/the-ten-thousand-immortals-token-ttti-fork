use tti_math::{mul_div_ceil, mul_div_floor, BPS_DENOMINATOR, DEFAULT_FEE_BPS, FEE_INDEX_SCALE};

use crate::state::{LendingState, LoanKind, LoanRecord};

pub const YEAR_NS: u128 = 365 * 86_400 * 1_000_000_000;
pub const KINK_UTIL_BPS: u128 = 8_000;
pub const BASE_APR_BPS: u128 = 200; // 2%
pub const SLOPE_APR_BPS: u128 = 800; // +8% up to 80% kink
pub const JUMP_APR_BPS: u128 = 6_000; // +60% jump above 80% kink
pub const MAX_APR_BPS: u128 = 10_000; // 100% hard cap

pub fn compute_utilization_bps(total_borrowed_usd: u128, headroom_usd: u128) -> u128 {
    let denom = total_borrowed_usd.saturating_add(headroom_usd);
    if total_borrowed_usd == 0 || denom == 0 {
        return 0;
    }
    mul_div_ceil(total_borrowed_usd, BPS_DENOMINATOR, denom)
        .unwrap_or(BPS_DENOMINATOR)
        .min(BPS_DENOMINATOR)
}

/// Kinked scarcity APR (`D-14`, `T-40`):
/// `2% base + 8% slope to 80% kink + 60% jump above 80% + 3% second-loss fee`, capped at `100%`.
pub fn compute_scarcity_apr_bps(utilization_bps: u128) -> u64 {
    let u = utilization_bps.min(BPS_DENOMINATOR);
    let slope = if u <= KINK_UTIL_BPS {
        mul_div_ceil(SLOPE_APR_BPS, u, KINK_UTIL_BPS).unwrap_or(0)
    } else {
        SLOPE_APR_BPS
    };
    let jump = if u > KINK_UTIL_BPS {
        mul_div_ceil(
            JUMP_APR_BPS,
            u - KINK_UTIL_BPS,
            BPS_DENOMINATOR - KINK_UTIL_BPS,
        )
        .unwrap_or(0)
    } else {
        0
    };
    let total = BASE_APR_BPS
        .saturating_add(slope)
        .saturating_add(jump)
        .saturating_add(DEFAULT_FEE_BPS)
        .min(MAX_APR_BPS);
    total as u64
}

/// Accrues interest in RAM up to `now_ns`.
/// Self-financed Tranche A always carries `0%` interest (`I-37`, `T-63`); only Tranche B accrues.
pub fn accrue_loan_interest_in_ram(loan: &mut LoanRecord, now_ns: u64) {
    if now_ns <= loan.last_accrual_ns {
        return;
    }
    let elapsed = (now_ns - loan.last_accrual_ns) as u128;
    loan.last_accrual_ns = now_ns;

    let interest_bearing_principal = match loan.kind {
        LoanKind::Standard => loan.principal_amount,
        LoanKind::SelfFinanced { .. } => loan.tranche_b_amount,
    };

    if interest_bearing_principal == 0 || loan.apr_bps == 0 {
        return;
    }

    let num = interest_bearing_principal.saturating_mul(loan.apr_bps as u128);
    let add = mul_div_ceil(num, elapsed, BPS_DENOMINATOR.saturating_mul(YEAR_NS)).unwrap_or(0);
    loan.accrued_interest_amount = loan.accrued_interest_amount.saturating_add(add);
}

/// Routes Tranche-B interest (`§16.8`, `T-65`):
/// - `50%` rebated directly to `claimable[borrower][asset]`
/// - `50%` credited to Lending Machine participants' `index_by_asset_scaled`, excluding `borrower`'s own shares via `offset_by_user_asset`
/// - `0%` to the Reserve.
pub fn route_tranche_b_interest_in_ram(
    st: &mut LendingState,
    loan: &LoanRecord,
    paid_interest: u128,
) {
    if paid_interest == 0 {
        return;
    }
    let rebate = paid_interest / 2;
    let to_machine = paid_interest.saturating_sub(rebate);
    if rebate > 0 {
        *st.claimable
            .entry((loan.borrower, loan.debt_asset))
            .or_insert(0) += rebate;
    }
    if to_machine > 0 {
        let own = st
            .lending_machine
            .shares_by_user
            .get(&loan.borrower)
            .copied()
            .unwrap_or(0);
        let denom = st.lending_machine.total_shares.saturating_sub(own);
        if denom > 0 {
            let delta = mul_div_floor(to_machine, FEE_INDEX_SCALE, denom).unwrap_or(0);
            if delta > 0 {
                *st.lending_machine
                    .index_by_asset_scaled
                    .entry(loan.debt_asset)
                    .or_insert(0) += delta;
                if own > 0 {
                    let cancel = mul_div_floor(own, delta, FEE_INDEX_SCALE).unwrap_or(0);
                    *st.lending_machine
                        .offset_by_user_asset
                        .entry((loan.borrower, loan.debt_asset))
                        .or_insert(0) += cancel;
                }
            }
        } else {
            // Unclaimed machine remainder fallback if no other shares exist
            *st.claimable
                .entry((loan.borrower, loan.debt_asset))
                .or_insert(0) += to_machine;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn scarcity_apr_jumps_above_80_pct_kink() {
        let low = compute_scarcity_apr_bps(4_000);
        let kink = compute_scarcity_apr_bps(8_000);
        let high = compute_scarcity_apr_bps(9_200);
        let max = compute_scarcity_apr_bps(10_000);
        assert_eq!(low, 900); // 2% + 4% + 3%
        assert_eq!(kink, 1_300); // 2% + 8% + 3%
        assert_eq!(high, 4_900); // 2% + 8% + 36% + 3%
        assert_eq!(max, 7_300);
        assert!(high <= MAX_APR_BPS as u64);
    }
}
