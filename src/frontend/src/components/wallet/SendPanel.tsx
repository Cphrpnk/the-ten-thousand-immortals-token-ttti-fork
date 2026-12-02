import { Actor } from "@icp-sdk/core/agent";
import { useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookUser,
  CheckCircle2,
  Flame,
  Loader2,
  Send,
  UserPlus,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { Account, Contact } from "../../backend";
import {
  type IcrcLedgerActor,
  icrcLedgerIdlFactory,
} from "../../declarations/v24";
import { useAccountSigner } from "../../hooks/useAccountSigner";
import {
  useAddressBookEnabled,
  useMyContacts,
} from "../../hooks/useAddressBook";
import { usePlug } from "../../hooks/usePlug";
import { walletFailureMessage } from "../../hooks/useSignerWallet";
import { useLedgerMintingAccount } from "../../hooks/useV24";
import { useWalletBalance } from "../../hooks/useWallet";
import { formatNumber, pickDict, useDict } from "../../i18n/core";
import { ADDRESS_BOOK_TEXT } from "../../i18n/pages/addressBook";
import {
  SEND_PERCENT_TEXT,
  WALLET_EXPLORER_TEXT,
  WALLET_TEXT,
} from "../../i18n/pages/wallet";
import { type BlockLinkTarget, blockLinkTarget } from "../../lib/explorer";
import {
  amountForPercentWithFees,
  encodeAccountText,
  formatUnits,
  parseUnits,
  percentForAmountWithFees,
  truncateAccountText,
  unitsInputValue,
} from "../../lib/token";
import {
  MAX_MEMO_BYTES,
  type TokenDescriptor,
  buildTransferArgs,
  decodeMemoText,
  encodeMemoText,
} from "../../lib/tokenRegistry";
import { isIsToken, isTttiToken, normalizeToken } from "../../lib/ttti-token";
import { formatTransferError, isMintingAccountTarget } from "../../lib/v24";
import { ExplorerLink } from "../ExplorerLink";
import { FlatTokenIcon } from "../FlatTokenIcon";
import { PercentBar } from "../exchange/WalletPercentBar";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { AddressBookDialog } from "./AddressBookDialog";
import { ContactCard } from "./ContactCard";
import { RecipientPreview } from "./RecipientPreview";
import {
  type RecipientPick,
  RecipientSuggestions,
} from "./RecipientSuggestions";
import {
  type SendFeeMode,
  SendFeeModeToggle,
  SendFeeSummary,
  sendSplit,
} from "./SendFeeSummary";
import { TokenFiat } from "./TokenFiat";
import { plugTransferToAccount } from "./plugAccountTransfer";
import { resolveRecipient } from "./recipientAccount";
import { fiatTokenOfDescriptor } from "./valuation";

/** Ledger block of the last successful send and its explorer target. */
interface SentBlock {
  index: bigint;
  target: BlockLinkTarget | null;
}

interface SendPanelProps {
  tokens: Array<TokenDescriptor>;
  account: Account | undefined;
  /** Ledger canister ID preselected in the token selector. */
  initialTokenId?: string;
}

/** Send form (shown in the wallet's Send dialog). */
export function SendPanel({
  tokens: rawTokens,
  account,
  initialTokenId = "",
}: SendPanelProps) {
  const t = useDict(WALLET_TEXT);
  const tokens = rawTokens.map(normalizeToken);
  const [tokenId, setTokenId] = useState<string>(initialTokenId);
  const [recipient, setRecipient] = useState("");
  const [subHex, setSubHex] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [sentBlock, setSentBlock] = useState<SentBlock | null>(null);
  const tx = useDict(WALLET_EXPLORER_TEXT);
  const { requestTransfer } = usePlug();
  const signer = useAccountSigner(
    account && isDefaultSubaccount(account.subaccount) ? account.owner : null,
  );
  const queryClient = useQueryClient();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const ab = useDict(ADDRESS_BOOK_TEXT);
  const [memo, setMemo] = useState("");
  const [bookOpen, setBookOpen] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [savingContact, setSavingContact] = useState(false);
  const addressBookEnabled = useAddressBookEnabled();
  const { data: contacts } = useMyContacts();
  const memoEncoding = encodeMemoText(memo);
  const maxMemo = formatNumber(MAX_MEMO_BYTES);
  const sentToIsContact =
    !!sentTo && (contacts ?? []).some((c) => c.principal.toText() === sentTo);
  const canSaveContact =
    addressBookEnabled && !!sentTo && !!contacts && !sentToIsContact;

  const applyRecipient = (principal: string, contactMemo?: Uint8Array) => {
    setRecipient(principal);
    setSubHex("");
    if (contactMemo && contactMemo.length > 0) {
      setMemo(decodeMemoText(contactMemo));
    }
  };

  const handlePick = (pick: RecipientPick) => {
    applyRecipient(pick.principal, pick.memo);
  };

  const handleBookSelect = (contact: Contact) => {
    applyRecipient(contact.principal.toText(), contact.memo);
    setBookOpen(false);
  };

  const recipientCheck =
    recipient.trim() === "" ? null : resolveRecipient(recipient, subHex, t);

  const selected = tokens.find((tk) => tk.canisterId.toText() === tokenId);
  const { data: mintingAccount } = useLedgerMintingAccount(
    selected?.canisterId,
  );
  const isBurnTarget =
    !!selected &&
    !!recipientCheck?.ok &&
    isMintingAccountTarget(recipientCheck.account, mintingAccount);

  const enteredAmount = selected ? parseUnits(amount, selected.decimals) : null;
  const [sentValue, setSentValue] = useState<{
    token: TokenDescriptor;
    amount: bigint;
  } | null>(null);
  const disabled = !account || tokens.length === 0;

  const { data: balanceData, isError: balanceError } = useWalletBalance(
    selected?.canisterId,
    account,
  );
  const balance = balanceData ?? null;
  const percentText = useDict(SEND_PERCENT_TEXT);
  const [percent, setPercent] = useState<number | null>(null);
  const [feeMode, setFeeMode] = useState<SendFeeMode>("included");
  const feeCount = feeMode === "included" ? 0 : 1;
  const belowFee =
    !!selected &&
    feeMode === "included" &&
    enteredAmount !== null &&
    enteredAmount > 0n &&
    enteredAmount <= selected.fee;

  const percentFor = (text: string, count: number): number | null => {
    if (!selected || balance === null) return null;
    const value = parseUnits(text, selected.decimals);
    if (value === null) return null;
    return percentForAmountWithFees(value, balance, selected.fee, count);
  };

  const handleTokenChange = (value: string) => {
    setTokenId(value);
    setPercent(null);
  };

  const handleFeeModeChange = (mode: SendFeeMode) => {
    setFeeMode(mode);
    setPercent(percentFor(amount, mode === "included" ? 0 : 1));
  };

  const handleAmountChange = (value: string) => {
    setAmount(value);
    setPercent(percentFor(value, feeCount));
  };

  const handlePercentSelect = (value: number) => {
    if (!selected || balance === null) return;
    setPercent(value);
    setAmount(
      unitsInputValue(
        amountForPercentWithFees(balance, selected.fee, feeCount, value),
        selected.decimals,
      ),
    );
  };

  const invalidateBalances = () => {
    void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
    void queryClient.invalidateQueries({ queryKey: ["v24IndexTransactions"] });
    void queryClient.invalidateQueries({
      queryKey: ["tttiAccountTransactions"],
    });
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSentBlock(null);
    setSentTo(null);
    setSavingContact(false);
    const text = pickDict(WALLET_TEXT);

    if (!account) {
      setError(text.errConnectWallet);
      return;
    }
    if (!selected) {
      setError(text.errSelectToken);
      return;
    }

    const resolved = resolveRecipient(recipient, subHex, text);
    if (!resolved.ok) {
      setError(resolved.message);
      return;
    }
    const to: Account = resolved.account;
    const hasSubaccount = !!to.subaccount && to.subaccount.some((b) => b !== 0);

    // W1.4 Burn-to-Minting-Account UI Guard
    if (isMintingAccountTarget(to, mintingAccount)) {
      setError(
        `Blocked (W1.4 Burn Guard): sending ${selected.symbol} directly to its ledger minting account permanently burns tokens.`,
      );
      return;
    }

    const baseAmount = parseUnits(amount, selected.decimals);
    if (baseAmount === null || baseAmount <= 0n) {
      setError(text.errAmount(selected.symbol));
      return;
    }

    const split = sendSplit(baseAmount, selected.fee, feeMode);
    if (!split) {
      setError(
        text.errAmountBelowFee(
          formatAmount(selected.fee, selected.decimals),
          selected.symbol,
        ),
      );
      return;
    }
    const total = split.total;
    const transferAmount = split.transfer;
    if (balance !== null && total > balance) {
      setError(
        text.errInsufficient(
          selected.symbol,
          formatAmount(balance, selected.decimals),
          formatAmount(total, selected.decimals),
        ),
      );
      return;
    }

    const memoCheck = encodeMemoText(memo);
    if (!memoCheck.ok) {
      setError(
        pickDict(ADDRESS_BOOK_TEXT).sendMemoTooLong(
          formatNumber(MAX_MEMO_BYTES),
        ),
      );
      return;
    }
    const memoBytes = memoCheck.bytes;

    const capturedRecipient = recipient;
    const capturedSubHex = subHex;
    const capturedAmount = amount;
    const capturedMemo = memo;
    const token = selected;
    const signerKind = signer.kind;
    const release = signer.begin();

    const submit = async () => {
      setIsSubmitting(true);
      try {
        const legacyArgs = buildTransferArgs(
          to,
          transferAmount,
          token.fee,
          memoBytes,
        );
        let blockIndex: bigint | null = null;

        if (signerKind === "plug" && hasSubaccount) {
          const result = await plugTransferToAccount(
            token.canisterId,
            legacyArgs,
          );
          if (result.__kind__ === "Err") {
            throw new LedgerTransferError(describeTransferError(result.Err));
          }
          blockIndex = result.Ok;
        } else if (signerKind === "plug") {
          const plugResult = await requestTransfer(token.canisterId, {
            to: to.owner.toText(),
            amount: legacyArgs.amount,
            opts: memoBytes
              ? { fee: legacyArgs.fee, memo: memoBytes }
              : { fee: legacyArgs.fee },
          });
          blockIndex =
            typeof plugResult?.height === "number" &&
            Number.isSafeInteger(plugResult.height) &&
            plugResult.height >= 0
              ? BigInt(plugResult.height)
              : null;
        } else if (signerKind) {
          const agent = await signer.ledgerAgent();
          const ledgerActor = Actor.createActor<IcrcLedgerActor>(
            icrcLedgerIdlFactory,
            {
              agent,
              canisterId: token.canisterId.toText(),
            },
          );
          const result = await ledgerActor.icrc1_transfer({
            to: {
              owner: to.owner,
              subaccount: to.subaccount ? [to.subaccount] : [],
            },
            amount: transferAmount,
            fee: [token.fee],
            memo: memoBytes ? [memoBytes] : [],
            from_subaccount: [],
            created_at_time: [BigInt(Date.now()) * 1_000_000n],
          });
          if ("Err" in result) {
            throw new LedgerTransferError(
              formatTransferError(result.Err, token.symbol, token.decimals),
            );
          }
          blockIndex = result.Ok;
          signer.remember();
        } else {
          throw new Error(pickDict(WALLET_TEXT).sendConnectHint);
        }

        invalidateBalances();
        setSentBlock(
          blockIndex === null
            ? null
            : {
                index: blockIndex,
                target: blockLinkTarget(token.canisterId.toText(), blockIndex),
              },
        );
        const done = pickDict(WALLET_TEXT);
        setSentValue({ token, amount: transferAmount });
        setSuccess(
          done.sentSuccess(
            formatAmount(transferAmount, token.decimals),
            token.symbol,
            truncateAccountText(encodeAccountText(to), 12, 10),
          ),
        );
        toast.success(done.toastSent(token.symbol));
        setSentTo(hasSubaccount ? null : to.owner.toText());
      } finally {
        setIsSubmitting(false);
        release();
      }
    };

    setRecipient("");
    setSubHex("");
    setAmount("");
    setMemo("");
    const capturedPercent = percent;
    setPercent(null);

    void submit().catch((submitError: unknown) => {
      const walletMessage =
        signerKind &&
        signerKind !== "ii" &&
        !(submitError instanceof LedgerTransferError)
          ? walletFailureMessage(submitError)
          : null;
      const message =
        walletMessage ??
        (submitError instanceof Error
          ? submitError.message
          : pickDict(WALLET_TEXT).errTransferFailed);
      setError(message);
      setRecipient(capturedRecipient);
      setSubHex(capturedSubHex);
      setAmount(capturedAmount);
      setMemo(capturedMemo);
      setPercent(capturedPercent);
      toast.error(message);
    });
  };

  return (
    <div data-ocid="wallet.send_panel">
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="flex flex-col gap-2">
          <Label htmlFor="send-token">{t.token}</Label>
          <Select value={tokenId} onValueChange={handleTokenChange}>
            <SelectTrigger
              id="send-token"
              className="w-full"
              data-ocid="wallet.send_token_select"
            >
              <SelectValue placeholder={t.selectToken} />
            </SelectTrigger>
            <SelectContent>
              {tokens.map((token) => (
                <SelectItem
                  key={token.canisterId.toText()}
                  value={token.canisterId.toText()}
                >
                  {isTttiToken(token) ? (
                    <span className="inline-flex items-center gap-2">
                      <FlatTokenIcon className="h-4 w-4" alt="" />
                      {token.symbol} — {token.name}
                    </span>
                  ) : isIsToken(token) ? (
                    <span className="inline-flex items-center gap-2">
                      <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-gold text-[9px] font-bold text-primary">
                        IS
                      </span>
                      {token.symbol} — {token.name}
                    </span>
                  ) : (
                    <>
                      {token.symbol} — {token.name}
                    </>
                  )}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="send-recipient">{t.recipientPrincipal}</Label>
          <div className="flex items-start gap-2">
            <RecipientSuggestions
              id="send-recipient"
              value={recipient}
              onChange={setRecipient}
              onPick={handlePick}
              owner={account?.owner}
            />
            {addressBookEnabled && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-10 w-10 shrink-0 rounded-lg"
                onClick={() => setBookOpen(true)}
                aria-label={ab.openButton}
                title={ab.openButton}
                data-ocid="wallet.send_address_book.open_modal_button"
              >
                <BookUser className="h-4 w-4" />
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="send-subaccount">
            {t.subaccountLabel}{" "}
            <span className="font-normal text-muted-foreground">
              {t.subaccountOptional}
            </span>
          </Label>
          <Input
            id="send-subaccount"
            value={subHex}
            onChange={(event) => setSubHex(event.target.value)}
            className="font-mono text-sm"
            autoComplete="off"
            spellCheck={false}
            aria-describedby="send-subaccount-hint"
            data-ocid="wallet.send_subaccount_input"
          />
          <p
            id="send-subaccount-hint"
            className="text-xs text-muted-foreground"
          >
            {t.subaccountHint}
          </p>
          {recipientCheck?.ok && (
            <RecipientPreview account={recipientCheck.account} />
          )}
          {isBurnTarget && selected && (
            <p
              className="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              data-ocid="wallet.send_burn_guard.warning"
            >
              <Flame className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Minting account detected ({selected.symbol}): sending tokens
                here performs an irreversible ICRC-1 burn and is blocked by the
                W1.4 Burn Guard.
              </span>
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="send-memo">
            {ab.sendMemoLabel}{" "}
            <span className="font-normal text-muted-foreground">
              {ab.sendMemoOptional}
            </span>
          </Label>
          <Input
            id="send-memo"
            value={memo}
            onChange={(event) => setMemo(event.target.value)}
            className="text-sm"
            autoComplete="off"
            aria-invalid={!memoEncoding.ok}
            aria-describedby="send-memo-hint"
            data-ocid="wallet.send_memo_input"
          />
          <p
            id="send-memo-hint"
            className={`flex justify-between gap-2 text-xs tabular-nums ${memoEncoding.ok ? "text-muted-foreground" : "text-destructive"}`}
            data-ocid={
              memoEncoding.ok ? undefined : "wallet.send_memo.error_state"
            }
          >
            <span>
              {memoEncoding.ok
                ? ab.sendMemoHint(maxMemo)
                : ab.sendMemoTooLong(maxMemo)}
            </span>
            <span className="shrink-0">
              {ab.memoBytes(formatNumber(memoEncoding.length), maxMemo)}
            </span>
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <Label htmlFor="send-amount">{t.amount}</Label>
          <Input
            id="send-amount"
            value={amount}
            onChange={(event) => handleAmountChange(event.target.value)}
            placeholder={selected ? `0.${"0".repeat(selected.decimals)}` : "0"}
            inputMode="decimal"
            className="font-mono text-sm"
            autoComplete="off"
            data-ocid="wallet.send_amount_input"
          />
          {selected && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {t.fee} {formatAmount(selected.fee, selected.decimals)}{" "}
              {selected.symbol}
              {balance !== null &&
                t.balanceSuffix(
                  formatAmount(balance, selected.decimals),
                  selected.symbol,
                )}
              <TokenFiat
                token={selected}
                amount={selected.fee}
                className="ml-2"
                ocid="wallet.send.fee.fiat"
              />
            </p>
          )}
          {selected && enteredAmount !== null && enteredAmount > 0n && (
            <p className="text-xs text-muted-foreground tabular-nums">
              {formatAmount(enteredAmount, selected.decimals)} {selected.symbol}
              <TokenFiat
                token={selected}
                amount={enteredAmount}
                className="ml-2"
                ocid="wallet.send.amount.fiat"
              />
            </p>
          )}
          {selected && (
            <PercentBar
              symbol={selected.symbol}
              decimals={selected.decimals}
              ledgerFee={selected.fee}
              feeCount={feeCount}
              balance={balanceData}
              balanceLoading={
                !!account && balanceData === undefined && !balanceError
              }
              walletConnected={!!account}
              percent={percent}
              currentAmount={parseUnits(amount, selected.decimals) ?? 0n}
              disabled={disabled || isSubmitting}
              text={percentText}
              formatAmount={(value) => formatAmount(value, selected.decimals)}
              fiatToken={fiatTokenOfDescriptor(selected)}
              ocidPrefix="wallet.send.percent_bar"
              labelId="send-percent-label"
              onSelect={handlePercentSelect}
            />
          )}
          <SendFeeModeToggle
            mode={feeMode}
            onChange={handleFeeModeChange}
            disabled={disabled || isSubmitting}
          />
          {selected && enteredAmount !== null && enteredAmount > 0n && (
            <SendFeeSummary
              typed={enteredAmount}
              fee={selected.fee}
              mode={feeMode}
              symbol={selected.symbol}
              decimals={selected.decimals}
            />
          )}
        </div>

        {error && (
          <p
            className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            data-ocid="wallet.send_error_state"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            {error}
          </p>
        )}

        {success && (
          <div
            className="flex items-start gap-2 rounded-lg border border-success/40 bg-success/10 px-3 py-2 text-sm text-success"
            data-ocid="wallet.send_success_state"
          >
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <div className="flex min-w-0 flex-col gap-1">
              <p>
                {success}
                {sentValue && (
                  <TokenFiat
                    token={sentValue.token}
                    amount={sentValue.amount}
                    className="ml-2 text-success/80"
                    ocid="wallet.send.success.fiat"
                  />
                )}
              </p>
              {sentBlock ? (
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                  <span>{tx.recordedInBlock}</span>
                  {sentBlock.target ? (
                    <ExplorerLink
                      target={sentBlock.target}
                      label={
                        sentBlock.target.kind === "history"
                          ? tx.viewBlockInHistory
                          : tx.viewOnIcpDashboard
                      }
                      data-ocid="wallet.send_block_link"
                    >
                      {sentBlock.index.toString()}
                    </ExplorerLink>
                  ) : (
                    <span className="font-mono text-foreground">
                      {sentBlock.index.toString()}
                    </span>
                  )}
                </p>
              ) : null}
              {canSaveContact && !savingContact && (
                <button
                  type="button"
                  className="inline-flex min-h-6 items-center gap-1 self-start text-xs text-primary underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
                  onClick={() => setSavingContact(true)}
                  data-ocid="wallet.send_save_contact.link"
                >
                  <UserPlus className="h-3.5 w-3.5" aria-hidden />
                  {ab.saveAsContact}
                </button>
              )}
            </div>
          </div>
        )}

        <Button
          type="submit"
          className="w-full rounded-lg shadow-gold transition-smooth hover:brightness-110"
          disabled={isSubmitting || disabled || belowFee || isBurnTarget}
          data-ocid="wallet.send_button"
        >
          {isSubmitting ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Send className="h-4 w-4" />
          )}
          {isSubmitting ? t.sending : t.send}
        </Button>

        {!account && (
          <p className="text-xs text-muted-foreground">{t.sendConnectHint}</p>
        )}
      </form>
      {savingContact && sentTo && (
        <div
          className="mt-4 rounded-lg border border-border p-4"
          data-ocid="wallet.send_save_contact.panel"
        >
          <ContactCard
            initialPrincipal={sentTo}
            onDone={() => setSavingContact(false)}
          />
        </div>
      )}
      {addressBookEnabled && (
        <AddressBookDialog
          open={bookOpen}
          onOpenChange={setBookOpen}
          onSelect={handleBookSelect}
        />
      )}
    </div>
  );
}

function formatAmount(value: bigint, decimals: number): string {
  return formatUnits(value, decimals, 0);
}

/** Error returned by the ledger itself, shown as is. */
class LedgerTransferError extends Error {}

function isDefaultSubaccount(sub: Uint8Array | undefined): boolean {
  return !sub || sub.every((b) => b === 0);
}

function describeTransferError(error: {
  __kind__: string;
  [key: string]: unknown;
}): string {
  const text = pickDict(WALLET_TEXT);
  switch (error.__kind__) {
    case "BadFee":
      return text.errBadFee;
    case "InsufficientFunds":
      return text.errInsufficientFunds;
    case "TooOld":
      return text.errTooOld;
    case "CreatedInFuture":
      return text.errCreatedInFuture;
    case "Duplicate":
      return text.errDuplicate;
    case "TemporarilyUnavailable":
      return text.errTemporarilyUnavailable;
    case "GenericError":
      return typeof error.GenericError === "object" &&
        error.GenericError !== null &&
        "message" in error.GenericError
        ? String((error.GenericError as { message: unknown }).message)
        : text.errGeneric;
    default:
      return text.errTransferFailed;
  }
}
