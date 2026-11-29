import Set "mo:core/Set";
import Erc20 "../types/erc20-deposit";
import MintTypes "../types/liquidity-mint";
import Erc20DepositLib "../lib/erc20-deposit";
import SaleLib "../lib/presale";
import LiquidityMintLib "../lib/liquidity-mint";

// USDT and USDC deposits from Ethereum via the ckETH minter and its ckERC20
// helper contract: purchase flow (ERC-20 -> ckUSDT / ckUSDC -> TTTI-T) and
// wallet-only flow (ERC-20 -> ckUSDT / ckUSDC in the caller's wallet), with
// per-caller progress tracking. Existing endpoints act only on the caller; the
// *For endpoints serve the wallet path for a given owner principal.
mixin (
  erc20Deposits : Erc20DepositLib.Erc20DepositStore,
  purchaseContext : SaleLib.PurchaseContext,
  mintContext : LiquidityMintLib.MintContext,
  purchasesInFlight : Set.Set<Principal>,
  canisterPrincipal : Principal,
) {
  func erc20Refused(owner : Principal) : Bool {
    owner.isAnonymous() or owner == canisterPrincipal;
  };

  func erc20OwnerRefusal() : Erc20.Erc20DepositError {
    { code = #anonymousCaller; message = "The anonymous principal and this canister cannot own an ERC-20 wallet deposit destination" };
  };

  // Copyable values for the Ethereum side (helper contract, destination
  // principal, 32-byte subaccount hex, token contract, ledger, decimals, minimum).
  public shared ({ caller }) func getErc20DepositInfo(token : Erc20.Erc20Token) : async Erc20.Erc20DepositInfoResult {
    await* Erc20DepositLib.depositInfo(erc20Deposits, canisterPrincipal, caller, token);
  };

  public shared ({ caller }) func checkErc20Deposit(token : Erc20.Erc20Token) : async Erc20.Erc20DepositResult {
    if (caller.isAnonymous()) {
      return #Err({ code = #anonymousCaller; message = "Please sign in to check a deposit" });
    };
    // The lock is stamped (self-releasing after 10 minutes, shared with the timer).
    let stamp = switch (LiquidityMintLib.takePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller)) {
      case (?s) s;
      case null return #Err({ code = #purchaseInProgress; message = "A purchase is already in progress for this account; please wait for it to finish" });
    };
    try {
      await* Erc20DepositLib.checkPurchase(erc20Deposits, purchaseContext, mintContext, caller, token);
    } finally {
      LiquidityMintLib.releasePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller, stamp);
    };
  };

  // Buyer only, on their own held ckUSDT / ckUSDC: converts it into TTTI-T, or
  // refunds it to the caller's wallet account when the cause is permanent.
  // Mints only with the caller's params. Safe to repeat.
  public shared ({ caller }) func convertMyHeldErc20(token : Erc20.Erc20Token, params : MintTypes.DepositMintParams) : async Erc20.Erc20DepositResult {
    if (caller.isAnonymous()) {
      return #Err({ code = #anonymousCaller; message = "Please sign in to convert your held deposit" });
    };
    let stamp = switch (LiquidityMintLib.takePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller)) {
      case (?s) s;
      case null return #Err({ code = #purchaseInProgress; message = "A purchase is already in progress for this account; please wait for it to finish" });
    };
    try {
      await* Erc20DepositLib.convertHeld(erc20Deposits, purchaseContext, mintContext, caller, token, params);
    } finally {
      LiquidityMintLib.releasePurchaseLock(mintContext.lockTimes, purchasesInFlight, caller, stamp);
    };
  };

  public query ({ caller }) func getMyErc20Deposits(token : Erc20.Erc20Token) : async Erc20.MyErc20Deposits {
    Erc20DepositLib.myDeposits(erc20Deposits, caller, token);
  };

  // Wallet path only (ERC-20 -> ckUSDT / ckUSDC minted to `owner`'s own
  // account), for a principal known to the frontend (Plug, OISY, NFID,
  // internal wallet) without a signature. Rejects the anonymous principal and
  // this canister as owner, like the BTC *For endpoints.
  public shared func getErc20DepositInfoFor(owner : Principal, token : Erc20.Erc20Token) : async Erc20.Erc20DepositInfoResult {
    if (erc20Refused(owner)) return #Err(erc20OwnerRefusal());
    await* Erc20DepositLib.depositInfo(erc20Deposits, canisterPrincipal, owner, token);
  };

  public shared func checkErc20DepositFor(owner : Principal, token : Erc20.Erc20Token) : async Erc20.Erc20DepositResult {
    if (erc20Refused(owner)) return #Err(erc20OwnerRefusal());
    await* Erc20DepositLib.checkWallet(erc20Deposits, owner, token);
  };

  // Only `owner`'s wallet-path tracking; never purchase-path data.
  public query func getMyErc20DepositsFor(owner : Principal, token : Erc20.Erc20Token) : async ?Erc20.DepositTracking {
    if (erc20Refused(owner)) return null;
    Erc20DepositLib.walletDeposits(erc20Deposits, owner, token);
  };
};
