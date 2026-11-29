import Result "mo:core/Result";
import AccessControl "mo:caffeineai-authorization/access-control";
import DexReserveLib "../lib/dex-reserve";
import Types "../types/dex-reserve";

// DEX lot 6: admin reserve check, DEX pause and resume, and the public pause
// notice.
mixin (
  reserve : DexReserveLib.ReserveContext,
  accessControlState : AccessControl.AccessControlState,
) {
  // Admin only (#err(#unauthorized) otherwise). Launches a full check of every
  // account at any time (or continues the active one): this call reads one
  // batch and the 60 s pass takes the run to the end, batch by batch. Without
  // it the full audit runs once every 7 days. Compares each account (DEX
  // holdings per token, pair-request deposits, mint fee per paid token,
  // protocol fees) with its own obligations, records one result per account and
  // appends confirmed mismatches to the history. Correctif : a confirmed
  // shortfall is recorded and displayed to the admin (information only); it
  // never pauses the DEX and never refuses the mint.
  // PTM-10d: when the run ends, the per-token total (pool reserves,
  // guarantees, creator holdings, DEX balances, permanent liquidity, request
  // deposits, auction deposits, operations in flight, fee adjustment) is also
  // compared with the token's ledger balance; a confirmed shortfall is recorded
  // (information only). The breakdown is published by getDexBalanceBreakdown.
  public shared ({ caller }) func runDexReserveCheck() : async Result.Result<Types.ReserveCheckView, Types.DexReserveError> {
    if (not AccessControl.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    await DexReserveLib.runCheck(reserve);
  };

  // Admin only (#err(#unauthorized) otherwise). Runs a fresh check first and
  // clears the DEX pause once it completes; records who resumed and when.
  // Correctif : a remaining reserve gap is recorded and displayed to the admin
  // (information only) and never refuses the resume.
  public shared ({ caller }) func resumeDex() : async Result.Result<Types.DexPauseView, Types.DexReserveError> {
    if (not AccessControl.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    await DexReserveLib.resume(reserve, caller);
  };

  // Admin only (#err(#unauthorized) otherwise): last check, per-token and
  // per-account results, pause state (with the account) and mismatch histories.
  // PTM-9f: progress.phase is #inProgress with batch / totalBatches while the
  // cursor has not finished; alert is decided only at the end of the complete
  // run; excludedReread reports the daily re-read of the excluded accounts.
  public shared query ({ caller }) func getDexReserveStatus() : async Result.Result<Types.DexReserveStatus, Types.DexReserveError> {
    if (not AccessControl.isAdmin(accessControlState, caller)) return #err(#unauthorized);
    #ok(DexReserveLib.status(reserve));
  };

  // Public: whether the DEX is paused and the token that caused the pause.
  public query func getDexPauseStatus() : async Types.PublicDexPause {
    DexReserveLib.publicPause(reserve.store);
  };
};
