import Map "mo:core/Map";

// USDT and USDC deposits from Ethereum (ckERC20 helper contract). Purely
// additive: adds the stable field `erc20Deposits` with empty trackings. Every
// existing field is carried forward unchanged; sale.reserved, balances, blocks,
// btcDeposits, the ledger and every other state are never touched.
module {
  type Account = { owner : Principal; subaccount : ?Blob };
  type PayToken = { #icp; #ckbtc; #ckusdc; #ckusdt };

  type TransferRequest = {
    token : PayToken;
    from_subaccount : ?Blob;
    to : Account;
    amount : Nat;
    fee : ?Nat;
  };
  type AttemptOutcome = { #pending; #unknown; #failed : Text; #succeeded : Nat };
  type TransferAttempt = {
    n : Nat;
    attempt : Nat;
    memo : Blob;
    created_at_time : Nat64;
    request : TransferRequest;
    sends : Nat;
    lastError : ?Text;
    outcome : AttemptOutcome;
  };

  type Erc20Token = { #usdt; #usdc };
  type DepositKind = { #purchase; #wallet };
  type DepositStage = {
    #awaitingDeposit;
    #ethTxDetected;
    #confirming;
    #ckTokenReceived;
    #minting;
    #delivered;
    #refunded;
    #error;
  };
  type DepositErrorKind = {
    #valueTooSmall;
    #minterUnavailable;
    #tokenNotSupported;
    #other;
    #unrecoverable;
    #refundFailed;
    #receivingWalletNotConfigured;
  };
  type Erc20Refund = { attempt : TransferAttempt };

  type DepositEntry = {
    index : Nat;
    token : Erc20Token;
    stage : DepositStage;
    paidAmount : Nat;
    feeAmount : Nat;
    netAmount : Nat;
    tttiReceived : Nat;
    refundedAmount : Nat;
    conversionId : ?Nat;
    ledgerBlockIndex : ?Nat;
    ethTxHash : ?Text;
    detectedAt : Int;
    updatedAt : Int;
    errorKind : ?DepositErrorKind;
    errorMessage : ?Text;
    refund : ?Erc20Refund;
    conversionCause : ?Text;
    causePermanent : Bool;
  };

  type DepositTracking = {
    kind : DepositKind;
    token : Erc20Token;
    depositOwner : Principal;
    depositSubaccountHex : Text;
    stage : DepositStage;
    deposits : [DepositEntry];
    createdAt : Int;
    lastCheckedAt : ?Int;
    errorKind : ?DepositErrorKind;
    errorMessage : ?Text;
  };

  type TokenTrackings = {
    usdt : ?DepositTracking;
    usdc : ?DepositTracking;
  };

  type TokenFacts = {
    token : Erc20Token;
    symbol : Text;
    ethContractAddress : Text;
    ledgerId : Principal;
    minDepositAmount : ?Nat;
  };

  type MinterInfoCache = {
    helperContractAddress : ?Text;
    tokens : [TokenFacts];
    fetchedAt : Int;
  };

  type Erc20DepositStore = {
    purchases : Map.Map<Principal, TokenTrackings>;
    wallets : Map.Map<Principal, TokenTrackings>;
    var minterInfo : ?MinterInfoCache;
  };

  type OldActor = {};

  type NewActor = {
    erc20Deposits : Erc20DepositStore;
  };

  public func migration(_ : OldActor) : NewActor {
    {
      erc20Deposits = {
        purchases = Map.empty();
        wallets = Map.empty();
        var minterInfo = null;
      };
    };
  };
};
