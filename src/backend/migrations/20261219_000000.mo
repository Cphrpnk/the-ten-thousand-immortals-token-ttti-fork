// Correctif (aperçu) : le contrôle de réserve des avoirs DEX ne lit plus le
// compte qui reçoit le frais de transfert du TTTI-T. Le montant attendu (owed)
// est ajusté après chaque transaction pour intégrer le frais réellement payé.
//
// `AccountResult` gagne le champ `feeAdjustment` (frais de transfert TTTI-T
// payé depuis un compte compté, déjà inclus dans `owed` ; 0 pour tout autre
// jeton). `AccountResult` est stocké dans `dexReserve.accounts`, donc l'état
// enregistré change : cette migration ajoute `feeAdjustment = 0` à chaque
// résultat d'account existant. Aucun solde ni bloc n'est réécrit ; aucune
// migration existante n'est modifiée ; rien ne touche sale.reserved.
//
// OldActor = le NewActor du fichier précédent (20261218_000000) : { fxStore }.
// NewActor ajoute `dexReserve` avec le nouveau AccountResult.
import List "mo:core/List";

module {
  // --- Types du fichier précédent (20261218_000000) --------------------------
  type FxRate = { code : Text; rateE8 : Nat };
  type FxStore = {
    var rates : [FxRate];
    var ecbDate : ?Text;
    var fetchedAt : ?Int;
    var lastAttemptAt : ?Int;
    var lastError : ?Text;
  };

  // --- Types dex-reserve (ancienne forme, sans feeAdjustment) ----------------
  type DexToken = { #tttiT; #icp; #ckbtc; #ckusdc; #ckusdt; #cketh };
  type AccountKind = { #dexHoldings; #requestDeposits; #mintFee; #protocolFees; #auctionDeposits };
  type ReserveStatus = { #ok; #surplus; #shortfall };
  type LastError = { message : Text; at : Int };
  type TokenReserveResult = { token : DexToken; internalTotal : Nat; ledgerTotal : Nat; difference : Int; status : ReserveStatus };
  type ReserveCheck = { checkedAt : Int; results : [TokenReserveResult]; lastSuccessAt : ?Int; error : ?LastError };
  type Mismatch = { id : Nat; at : Int; token : DexToken; internalTotal : Nat; ledgerTotal : Nat };
  type PauseReason = { token : DexToken; internalTotal : Nat; ledgerTotal : Nat; at : Int };
  type ResumeRecord = { by : Principal; at : Int };
  type PauseState = { var paused : Bool; var reason : ?PauseReason; var resumed : ?ResumeRecord };
  type AccountRef = { kind : AccountKind; accountLabel : Text; token : DexToken };
  type AccountMismatch = { id : Nat; at : Int; kind : AccountKind; accountLabel : Text; token : DexToken; owed : Nat; ledgerBalance : Nat };

  // Ancien AccountResult : sans feeAdjustment.
  type OldAccountResult = {
    kind : AccountKind;
    accountLabel : Text;
    token : DexToken;
    ledgerBalance : Nat;
    owed : Nat;
    difference : Int;
    status : ReserveStatus;
    checkedAt : Int;
  };

  // Nouveau AccountResult : feeAdjustment ajouté.
  type NewAccountResult = {
    kind : AccountKind;
    accountLabel : Text;
    token : DexToken;
    ledgerBalance : Nat;
    owed : Nat;
    feeAdjustment : Nat;
    difference : Int;
    status : ReserveStatus;
    checkedAt : Int;
  };

  type OldDexReserveStore = {
    var lastCheck : ?ReserveCheck;
    history : List.List<Mismatch>;
    pause : PauseState;
    var accounts : [OldAccountResult];
    accountHistory : List.List<AccountMismatch>;
    var pauseAccount : ?AccountRef;
  };

  type NewDexReserveStore = {
    var lastCheck : ?ReserveCheck;
    history : List.List<Mismatch>;
    pause : PauseState;
    var accounts : [NewAccountResult];
    accountHistory : List.List<AccountMismatch>;
    var pauseAccount : ?AccountRef;
  };

  type OldActor = { fxStore : FxStore; dexReserve : OldDexReserveStore };
  type NewActor = { fxStore : FxStore; dexReserve : NewDexReserveStore };

  public func migration(old : OldActor) : NewActor {
    // Convertit chaque OldAccountResult en NewAccountResult avec
    // feeAdjustment = 0, sans toucher aux autres champs ni à aucun solde.
    let accounts = old.dexReserve.accounts.map(
      func(r : OldAccountResult) : NewAccountResult {
        {
          kind = r.kind;
          accountLabel = r.accountLabel;
          token = r.token;
          ledgerBalance = r.ledgerBalance;
          owed = r.owed;
          feeAdjustment = 0;
          difference = r.difference;
          status = r.status;
          checkedAt = r.checkedAt;
        };
      }
    );
    {
      fxStore = old.fxStore;
      dexReserve = {
        var lastCheck = old.dexReserve.lastCheck;
        history = old.dexReserve.history;
        pause = old.dexReserve.pause;
        var accounts = accounts;
        accountHistory = old.dexReserve.accountHistory;
        var pauseAccount = old.dexReserve.pauseAccount;
      };
    };
  };
};
