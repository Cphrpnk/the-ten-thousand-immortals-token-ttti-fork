import Map "mo:core/Map";
import Principal "mo:core/Principal";
import Set "mo:core/Set";
import Btc "../types/btc-deposit";
import MintTypes "../types/liquidity-mint";
import BtcDepositLib "../lib/btc-deposit";
import SaleLib "../lib/presale";
import LiquidityMintLib "../lib/liquidity-mint";

// Native BTC deposits via the ckBTC minter: purchase flow (BTC -> ckBTC ->
// TTTI-T) and wallet-only flow (BTC -> ckBTC in the caller's wallet), with
// per-caller progress tracking. Existing endpoints act only on the caller; the
// *For endpoints serve the wallet path for a given owner principal.
mixin (
  btcDeposits : BtcDepositLib.BtcDepositStore,
  purchaseContext : SaleLib.PurchaseContext,
  mintContext : LiquidityMintLib.MintContext,
  purchasesInFlight : Set.Set<Principal>,
  canisterPrincipal : Principal,
) {
  // Transient deposit address caches (an address never changes); rebuilt after
  // every upgrade, never stored. They spare a minter call per address request.
  transient let btcPurchaseAddresses = Map.empty<Principal, Text>();
  transient let btcWalletAddresses = Map.empty<Principal, Text>();

  public shared ({ caller }) func getBtcPurchaseAddress() : async Btc.BtcDepositResult {
    await* BtcDepositLib.purchaseAddress(btcDeposits, purchaseContext, caller, btcPurchaseAddresses);
  };

  public shared ({ caller }) func checkBtcPurchaseDeposit() : async Btc.BtcDepositResult {
    if (caller.isAnonymous()) {
      return #Err({ code = #anonymousCaller; message = "Please sign in to check a Bitcoin deposit" });
    };
    // The lock is stamped (self-releasing after 10 minutes, shared with the timer).
    let stamp = switch (LiquidityMintLib.takePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller)) {
      case (?s) s;
      case null return #Err({ code = #purchaseInProgress; message = "A purchase is already in progress for this account; please wait for it to finish" });
    };
    try {
      await* BtcDepositLib.checkPurchase(btcDeposits, purchaseContext, mintContext, caller, btcPurchaseAddresses);
    } finally {
      LiquidityMintLib.releasePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller, stamp);
    };
  };

  // Buyer only, on their own held ckBTC: converts it into TTTI-T, or refunds it to
  // the caller's wallet account when the cause is permanent. Mints only with the caller's params. Safe to repeat.
  public shared ({ caller }) func convertMyHeldBtc(params : MintTypes.DepositMintParams) : async Btc.BtcDepositResult {
    if (caller.isAnonymous()) {
      return #Err({ code = #anonymousCaller; message = "Please sign in to convert your held ckBTC" });
    };
    let stamp = switch (LiquidityMintLib.takePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller)) {
      case (?s) s;
      case null return #Err({ code = #purchaseInProgress; message = "A purchase is already in progress for this account; please wait for it to finish" });
    };
    try {
      await* BtcDepositLib.convertHeld(btcDeposits, purchaseContext, mintContext, caller, params);
    } finally {
      LiquidityMintLib.releasePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller, stamp);
    };
  };

  public shared ({ caller }) func getBtcWalletAddress() : async Btc.BtcDepositResult {
    await* BtcDepositLib.walletAddress(btcDeposits, caller, btcWalletAddresses);
  };

  public shared ({ caller }) func checkBtcWalletDeposit() : async Btc.BtcDepositResult {
    await* BtcDepositLib.checkWallet(btcDeposits, caller, btcWalletAddresses);
  };

  public query ({ caller }) func getMyBtcDeposits() : async Btc.MyBtcDeposits {
    BtcDepositLib.myDeposits(btcDeposits, caller);
  };

  public query func getBtcDepositInfo() : async Btc.BtcDepositInfo {
    BtcDepositLib.depositInfo(btcDeposits);
  };

  // Wallet path only (BTC -> ckBTC minted to `owner`'s own account, subaccount
  // null), for a principal known to the frontend (Plug, OISY, NFID) without a
  // signature. Rejects the anonymous principal and this canister as owner.
  func btcWalletOwnerAllowed(owner : Principal) : Bool {
    not owner.isAnonymous() and owner != canisterPrincipal;
  };

  func btcWalletOwnerRefused() : Btc.BtcDepositResult {
    #Err({ code = #anonymousCaller; message = "The anonymous principal and this canister cannot own a Bitcoin wallet deposit address" });
  };

  public shared func getBtcWalletAddressFor(owner : Principal) : async Btc.BtcDepositResult {
    if (not btcWalletOwnerAllowed(owner)) return btcWalletOwnerRefused();
    await* BtcDepositLib.walletAddress(btcDeposits, owner, btcWalletAddresses);
  };

  public shared func checkBtcWalletDepositFor(owner : Principal) : async Btc.BtcDepositResult {
    if (not btcWalletOwnerAllowed(owner)) return btcWalletOwnerRefused();
    await* BtcDepositLib.checkWallet(btcDeposits, owner, btcWalletAddresses);
  };

  // Only `owner`'s wallet-path tracking; never purchase-path data.
  public query func getBtcWalletDepositsFor(owner : Principal) : async ?Btc.DepositTracking {
    if (not btcWalletOwnerAllowed(owner)) return null;
    btcDeposits.wallets.get(owner);
  };
};
