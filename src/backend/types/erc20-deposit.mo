import Map "mo:core/Map";
import Retry "retry";

module {
  // USDT, USDC and native ETH deposits from Ethereum through the chain-key ckETH minter
  // (sv3dd-oaaaa-aaaar-qacoa-cai) and its ckERC20 deposit helper contract.
  //   #purchase: ERC-20 -> ckUSDT / ckUSDC minted into this canister, on the
  //              caller's deposit subaccount -> TTTI-T delivered to the buyer's
  //              delivery address (PTM-10b mint rules).
  //   #wallet:   ERC-20 -> ckUSDT / ckUSDC minted directly to the caller's own
  //              account (subaccount null); no TTTI-T, no app fee.
  // #eth is native ETH sent to the minter's ETH deposit helper contract and
  // minted as ckETH (ledger ss2fx-dyaaa-aaaar-qacoq-cai, 18 decimals, ledger
  // fee 2_000_000_000_000 wei); it uses the same stages, entries, error kinds,
  // refund and mint rules as the ERC-20 tokens, and its token contract address
  // is the empty text (no ERC-20 contract).
  // Amounts: ERC-20 / ckUSDT / ckUSDC in token base units (6 decimals), ckETH
  // in wei (18 decimals),
  // TTTI-T in base units (e8). Timestamps: nanoseconds since epoch (Int).
  //
  // The per-user deposit subaccount is 32 bytes: [0xE2, principal length,
  // principal bytes, zero padding]. No secret; anyone can recompute it. The tag
  // differs from the BTC deposit subaccount (0xBD) and the DEX deposit tag.

  public type Timestamp = Int;

  public type Erc20Token = {
    #usdt;
    #usdc;
    #eth;
  };

  public type DepositKind = {
    #purchase;
    #wallet;
  };

  public type DepositStage = {
    #awaitingDeposit; // destination shown, nothing seen yet
    #ethTxDetected; // an Ethereum transaction is known to the minter
    #confirming; // waiting for Ethereum confirmations
    #ckTokenReceived; // ckUSDT / ckUSDC minted (wallet: final; purchase: awaiting minting)
    #minting; // purchase: minting TTTI-T
    #delivered; // purchase: TTTI-T delivered
    #refunded; // purchase: ckUSDT / ckUSDC refunded to the buyer's own account
    #error; // see errorKind / errorMessage
  };

  public type DepositErrorKind = {
    #valueTooSmall;
    #minterUnavailable;
    #tokenNotSupported;
    #other;
    // purchase: delivery and refund both failed; final for the entry.
    #unrecoverable;
    // purchase: the refund failed; retried automatically.
    #refundFailed;
    // purchase: no receiving wallet configured for the token; nothing taken.
    #receivingWalletNotConfigured;
  };

  // The current refund attempt of a deposit entry (sent from the buyer's
  // deposit subaccount through lib/retry.mo). A new attempt replaces the
  // previous one.
  public type Erc20Refund = {
    attempt : Retry.TransferAttempt;
  };

  public type DepositEntry = {
    index : Nat; // 0-based, increasing per tracking
    token : Erc20Token;
    stage : DepositStage;
    paidAmount : Nat; // ckUSDT / ckUSDC credited by the minter
    feeAmount : Nat; // purchase: app fee; wallet: 0
    netAmount : Nat; // purchase: amount converted into TTTI-T
    tttiReceived : Nat; // purchase: TTTI-T base units delivered
    refundedAmount : Nat; // purchase: ckUSDT / ckUSDC refunded (ledger fee deducted)
    conversionId : ?Nat; // purchase: recorded Conversion id
    ledgerBlockIndex : ?Nat; // block index of the ckUSDT / ckUSDC mint, when known
    ethTxHash : ?Text; // 0x-prefixed Ethereum transaction hash, when it can be derived
    detectedAt : Timestamp;
    updatedAt : Timestamp;
    errorKind : ?DepositErrorKind;
    errorMessage : ?Text;
    refund : ?Erc20Refund;
    conversionCause : ?Text; // purchase: real cause of the last failed or skipped conversion
    causePermanent : Bool;
  };

  // Per principal, kind and token: one stable destination (never rotated) with
  // the per-deposit history (newest first).
  public type DepositTracking = {
    kind : DepositKind;
    token : Erc20Token;
    depositOwner : Principal; // owner of the account the minter credits
    depositSubaccountHex : Text; // 64 hex characters
    stage : DepositStage; // newest entry's stage, or #awaitingDeposit
    deposits : [DepositEntry]; // newest first
    createdAt : Timestamp;
    lastCheckedAt : ?Timestamp;
    errorKind : ?DepositErrorKind;
    errorMessage : ?Text;
  };

  // One tracking slot per token.
  public type TokenTrackings = {
    usdt : ?DepositTracking;
    usdc : ?DepositTracking;
    eth : ?DepositTracking; // 20261217_000000
  };

  // Facts of one supported token read from the minter's get_minter_info.
  public type TokenFacts = {
    token : Erc20Token;
    symbol : Text; // "ckUSDT" / "ckUSDC" / "ckETH"
    ethContractAddress : Text; // Ethereum ERC-20 contract address ("" for #eth)
    ledgerId : Principal;
    minDepositAmount : ?Nat; // #eth: minimum_eth_deposit_amount (wei)
  };

  // Cached get_minter_info values. The #eth entry of `tokens` carries the
  // ckETH ledger id and the ETH minimum deposit.
  public type MinterInfoCache = {
    helperContractAddress : ?Text; // deposit_with_subaccount_helper_contract_address
    ethHelperContractAddress : ?Text; // eth_helper_contract_address (20261217_000000)
    tokens : [TokenFacts];
    fetchedAt : Timestamp;
  };

  public type Erc20DepositStore = {
    purchases : Map.Map<Principal, TokenTrackings>;
    wallets : Map.Map<Principal, TokenTrackings>;
    var minterInfo : ?MinterInfoCache;
  };

  // --- Public API results ----------------------------------------------------

  public type Erc20DepositErrorCode = {
    #anonymousCaller;
    #acknowledgementRequired; // purchase conversion only
    #purchaseInProgress; // purchase only: shared one-purchase-per-principal lock
    #noDepositYet; // convertMyHeldErc20: no purchase deposit tracked for the caller
    #minterUnavailable; // minter call rejected or failed
    #tokenNotSupported; // the minter does not list the token
  };

  public type Erc20DepositError = {
    code : Erc20DepositErrorCode;
    message : Text;
  };

  public type Erc20DepositResult = {
    #Ok : DepositTracking;
    #Err : Erc20DepositError;
  };

  public type MyErc20Deposits = {
    purchase : ?DepositTracking;
    wallet : ?DepositTracking;
  };

  // Where to send the ERC-20 deposit on the Ethereum side: the helper contract
  // is called with this principal and this 32-byte subaccount.
  public type Destination = {
    owner : Principal;
    subaccountHex : Text; // 64 hex characters
    // The 32-byte forms the helper contract takes: "0x" + 64 hex characters.
    // ownerBytes32 = [principal length, principal bytes, zero padding].
    ownerBytes32 : Text;
    subaccountBytes32 : Text;
  };

  public type Erc20DepositInfo = {
    token : Erc20Token;
    symbol : Text;
    minterCanisterId : Principal;
    // null = minter not read yet or no helper published. For #eth: the native
    // ETH deposit helper (ethHelperContractAddress, else the
    // deposit-with-subaccount helper that takes principal and subaccount).
    helperContractAddress : ?Text;
    ethContractAddress : Text; // "" for #eth
    ledgerId : Principal; // #eth: the ckETH ledger
    decimals : Nat8; // #eth: 18
    ledgerFee : Nat;
    minDepositAmount : Nat; // #eth: wei
    purchase : Destination; // owner = this canister, per-user subaccount
    wallet : Destination; // owner = the user, zero subaccount
    purchaseFeeBps : Nat;
    suggestedPollSeconds : Nat;
    infoFetchedAt : ?Timestamp; // null = defaults, minter not read yet
  };

  public type Erc20DepositInfoResult = {
    #Ok : Erc20DepositInfo;
    #Err : Erc20DepositError;
  };

  // --- ckETH minter Candid interface (subset of get_minter_info) -------------

  public type CkErc20Token = {
    ckerc20_token_symbol : Text;
    erc20_contract_address : Text;
    ledger_canister_id : Principal;
  };

  public type MinimumDepositAmount = {
    erc20_contract_address : Text;
    minimum_deposit_amount : Nat;
  };

  public type MinterInfo = {
    deposit_with_subaccount_helper_contract_address : ?Text;
    eth_helper_contract_address : ?Text;
    minimum_eth_deposit_amount : ?Nat;
    cketh_ledger_id : ?Principal;
    supported_ckerc20_tokens : ?[CkErc20Token];
    minimum_deposit_amounts : ?[MinimumDepositAmount];
  };
};
