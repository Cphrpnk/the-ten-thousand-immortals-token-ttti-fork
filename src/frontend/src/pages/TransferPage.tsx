import { Principal } from "@icp-sdk/core/principal";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircle,
  ArrowRightLeft,
  CheckCircle2,
  Flame,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ExplorerLink } from "../components/ExplorerLink";
import { FiatAmount } from "../components/FiatAmount";
import { FlatTokenIcon } from "../components/FlatTokenIcon";
import { PercentBar } from "../components/exchange/WalletPercentBar";
import { Alert, AlertDescription } from "../components/ui/alert";
import { Badge } from "../components/ui/badge";
import { Button } from "../components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../components/ui/card";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";
import { Skeleton } from "../components/ui/skeleton";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui/tabs";
import type {
  ApproveError,
  IcrcAccount,
  TransferError,
  TransferFromError,
} from "../declarations/v24";
import { useLedgerMintingAccount, useV24, useV24Tokens } from "../hooks/useV24";
import { useWalletBalance } from "../hooks/useWallet";
import { pickDict, useDict } from "../i18n/core";
import {
  TRANSFER_EXPLORER_TEXT,
  TRANSFER_PERCENT_TEXT,
  TRANSFER_TEXT,
  type TransferText,
} from "../i18n/pages/transfer";
import { blockLinkTarget } from "../lib/explorer";
import {
  TTI_V24_SYMBOL,
  TTTI_DECIMALS,
  amountForSendPercent,
  encodeAccountText,
  formatUnits,
  parseUnits,
  percentForTypedSendAmount,
  unitsInputValue,
} from "../lib/token";
import { isMintingAccountTarget, resolveLedgerId } from "../lib/v24";

const FORM_SECTION = "surface-open rounded-none";
const PRIMARY_GOLD =
  "w-full shadow-gold transition-smooth hover:brightness-110";
const TAB_TRIGGER =
  "min-h-11 rounded-none border-b-2 border-transparent px-3 text-muted-foreground shadow-none transition-smooth hover:text-foreground data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none";

function parsePrincipal(input: string): Principal | null {
  try {
    return Principal.fromText(input.trim());
  } catch {
    return null;
  }
}

function truncatePrincipal(principal: string): string {
  if (principal.length <= 20) return principal;
  return `${principal.slice(0, 11)}…${principal.slice(-6)}`;
}

type FormMessage = {
  text: (t: TransferText) => string;
  block?: bigint;
};

function msg(text: (t: TransferText) => string, block?: bigint): FormMessage {
  return { text, block };
}

function feeText(fee: bigint | undefined, decimals: number): string {
  return fee === undefined ? "—" : formatUnits(fee, decimals, 0);
}

const CONTRACT_ADDRESS_REFUSED = msg((t) => t.contractAddressRefused);

function describeV24TransferError(
  error: TransferError | TransferFromError,
  symbol: string,
  decimals: number,
): FormMessage {
  if ("BadFee" in error) return msg((t) => t.badFee);
  if ("InsufficientFunds" in error) {
    const bal = formatUnits(error.InsufficientFunds.balance, decimals, 8);
    return msg((t) => t.insufficientFundsBalance(bal, symbol));
  }
  if ("InsufficientAllowance" in error) {
    const allowance = formatUnits(
      error.InsufficientAllowance.allowance,
      decimals,
      8,
    );
    return msg(() => `Insufficient allowance (${allowance} ${symbol})`);
  }
  if ("Duplicate" in error) return msg((t) => t.duplicateTransfer);
  if ("TemporarilyUnavailable" in error) {
    return msg((t) => t.temporarilyUnavailable);
  }
  if ("CreatedInFuture" in error) return msg((t) => t.createdInFuture);
  if ("TooOld" in error) return msg((t) => t.tooOldTransfer);
  if ("GenericError" in error) {
    return error.GenericError.error_code === 8n
      ? CONTRACT_ADDRESS_REFUSED
      : msg(() => error.GenericError.message || "Transfer rejected");
  }
  if ("BadBurn" in error) {
    return CONTRACT_ADDRESS_REFUSED;
  }
  return msg((t) => t.rejected);
}

function describeV24ApproveError(
  error: ApproveError,
  symbol: string,
  decimals: number,
): FormMessage {
  if ("AllowanceChanged" in error) {
    const current = formatUnits(
      error.AllowanceChanged.current_allowance,
      decimals,
      8,
    );
    return msg((t) => t.allowanceChangedAmount(current, symbol));
  }
  if ("Expired" in error) return msg((t) => t.approveExpired);
  if ("InsufficientFunds" in error) {
    return msg((t) => t.approveInsufficientFunds);
  }
  if ("BadFee" in error) return msg((t) => t.approveBadFee);
  if ("Duplicate" in error) return msg((t) => t.approveDuplicate);
  if ("TemporarilyUnavailable" in error) {
    return msg((t) => t.temporarilyUnavailable);
  }
  if ("CreatedInFuture" in error) return msg((t) => t.createdInFuture);
  if ("TooOld" in error) return msg((t) => t.approveTooOld);
  return msg((t) => t.approveRejected);
}

function SignedOutNotice() {
  const t = useDict(TRANSFER_TEXT);
  return (
    <Card
      className="surface-open mx-auto w-full max-w-2xl rounded-none py-10"
      data-ocid="transfer.signed_out_card"
    >
      <CardHeader className="px-0">
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <Wallet className="w-5 h-5 text-primary" />
          {t.signedOutTitle}
        </CardTitle>
        <CardDescription>{t.signedOutBody}</CardDescription>
      </CardHeader>
    </Card>
  );
}

function TypedFiat({
  text,
  decimals,
  ocid,
}: {
  text: string;
  decimals: number;
  ocid: string;
}) {
  const parsed = parseUnits(text, decimals);
  if (parsed === null || text.trim() === "") return null;
  return (
    <p className="text-right">
      <FiatAmount token="ttti" amount={parsed} ocid={ocid} />
    </p>
  );
}

function BalanceCard({
  balance,
  symbol,
  decimals,
}: {
  balance: bigint | undefined;
  symbol: string;
  decimals: number;
}) {
  const t = useDict(TRANSFER_TEXT);
  return (
    <Card
      className="surface-open rounded-none border-l-2 border-l-primary py-1"
      data-ocid="transfer.balance_card"
    >
      <CardHeader className="px-6 py-3">
        <CardDescription className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest">
          <Wallet className="w-4 h-4 text-primary" />
          {t.balanceLabel}
        </CardDescription>
        <CardTitle className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-primary">
          {balance === undefined ? (
            <Skeleton className="h-10 w-48" />
          ) : (
            <>
              {formatUnits(balance, decimals, 8)} {symbol}{" "}
              <FiatAmount
                token="ttti"
                amount={balance}
                ocid="transfer.balance_fiat"
              />
            </>
          )}
        </CardTitle>
      </CardHeader>
    </Card>
  );
}

function BlockRecord({ block, ocid }: { block: bigint; ocid: string }) {
  const tx = useDict(TRANSFER_EXPLORER_TEXT);
  const target = blockLinkTarget(TTI_V24_SYMBOL, block);
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
      <span>{tx.recordedInBlock}</span>
      {target ? (
        <ExplorerLink
          target={target}
          label={tx.viewBlockInHistory}
          data-ocid={ocid}
        >
          {block.toString()}
        </ExplorerLink>
      ) : (
        <span className="font-mono text-foreground" data-ocid={ocid}>
          {block.toString()}
        </span>
      )}
    </span>
  );
}

function FormAlert({
  variant,
  message,
  ocid,
  block,
}: {
  variant: "error" | "success";
  message: string;
  ocid: string;
  block?: bigint;
}) {
  if (variant === "error") {
    return (
      <Alert variant="destructive" data-ocid={ocid}>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{message}</AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert className="border-primary/40 bg-primary/5" data-ocid={ocid}>
      <CheckCircle2 className="h-4 w-4 text-primary" />
      <AlertDescription>
        <span>{message}</span>
        {block !== undefined && (
          <BlockRecord block={block} ocid={`${ocid}.block_link`} />
        )}
      </AlertDescription>
    </Alert>
  );
}

interface TransferFormProps {
  owner: Principal;
  ledgerId: string;
  symbol: string;
  decimals: number;
  fee: bigint | undefined;
  mintingAccount: IcrcAccount | null | undefined;
  balance: bigint | undefined;
  balanceLoading: boolean;
}

function TransferForm({
  owner,
  ledgerId,
  symbol,
  decimals,
  fee,
  mintingAccount,
  balance,
  balanceLoading,
}: TransferFormProps) {
  const t = useDict(TRANSFER_TEXT);
  const percentText = useDict(TRANSFER_PERCENT_TEXT);
  const { getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  const transfer = useMutation({
    mutationFn: async (args: { to: Principal; amount: bigint }) => {
      const ledger = await getLedgerActor(ledgerId, true);
      return ledger.icrc1_transfer({
        to: { owner: args.to, subaccount: [] },
        amount: args.amount,
        fee: fee !== undefined ? [fee] : [],
        memo: [],
        from_subaccount: [],
        created_at_time: [BigInt(Date.now()) * 1_000_000n],
      });
    },
    onSuccess: (res) => {
      if ("Ok" in res) {
        void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
        void queryClient.invalidateQueries({
          queryKey: ["v24IndexTransactions"],
        });
      }
    },
  });

  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState<FormMessage | null>(null);
  const [success, setSuccess] = useState<FormMessage | null>(null);

  const parsedRecipient = parsePrincipal(recipient);
  const isBurnTarget =
    !!parsedRecipient &&
    isMintingAccountTarget({ owner: parsedRecipient }, mintingAccount);

  const handleAmountChange = (value: string) => {
    setAmount(value);
    setPercent(
      balance !== undefined && fee !== undefined
        ? percentForTypedSendAmount(value, decimals, balance, fee)
        : null,
    );
  };

  const handlePercentSelect = (value: number) => {
    if (balance === undefined || fee === undefined) return;
    setPercent(value);
    setAmount(
      unitsInputValue(amountForSendPercent(balance, fee, value), decimals),
    );
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const to = parsePrincipal(recipient);
    if (!to) {
      setError(msg((t) => t.invalidRecipient));
      return;
    }
    if (isMintingAccountTarget({ owner: to }, mintingAccount)) {
      setError(CONTRACT_ADDRESS_REFUSED);
      return;
    }
    const parsed = parseUnits(amount, decimals);
    if (parsed === null || parsed <= 0n) {
      setError(msg((t) => t.invalidAmount(decimals)));
      return;
    }

    const capturedRecipient = recipient;
    const capturedAmount = amount;
    const capturedPercent = percent;
    setRecipient("");
    setAmount("");
    setPercent(null);

    transfer.mutate(
      { to, amount: parsed },
      {
        onSuccess: (result) => {
          if ("Ok" in result) {
            const sent = formatUnits(parsed, decimals, 8);
            const toText = truncatePrincipal(to.toText());
            setSuccess(
              msg((t) => t.transferSent(sent, symbol, toText), result.Ok),
            );
            toast.success(pickDict(TRANSFER_TEXT).toastTransfer);
          } else {
            setError(describeV24TransferError(result.Err, symbol, decimals));
            setRecipient(capturedRecipient);
            setAmount(capturedAmount);
            setPercent(capturedPercent);
          }
        },
        onError: () => {
          setError(msg((t) => t.transferFailed));
          setRecipient(capturedRecipient);
          setAmount(capturedAmount);
          setPercent(capturedPercent);
        },
      },
    );
  };

  return (
    <Card className={FORM_SECTION} data-ocid="transfer.transfer_card">
      <CardHeader className="px-0 pb-7">
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <ArrowRightLeft className="w-5 h-5 text-primary" />
          {t.transferTitle(symbol)}
        </CardTitle>
        <CardDescription>
          {t.transferDescription(feeText(fee, decimals), symbol)}
        </CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <form onSubmit={handleSubmit} className="space-y-7">
          <div className="space-y-2">
            <Label htmlFor="transfer-recipient">{t.recipientLabel}</Label>
            <Input
              id="transfer-recipient"
              type="text"
              placeholder="aaaaa-aa"
              value={recipient}
              onChange={(e) => setRecipient(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              data-ocid="transfer.recipient_input"
            />
            {isBurnTarget && (
              <Alert variant="destructive" data-ocid="transfer.burn_guard">
                <Flame className="h-4 w-4" />
                <AlertDescription>{t.contractAddressRefused}</AlertDescription>
              </Alert>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="transfer-amount">{t.amountLabel(symbol)}</Label>
            <Input
              id="transfer-amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00000000"
              value={amount}
              onChange={(e) => handleAmountChange(e.target.value)}
              autoComplete="off"
              data-ocid="transfer.amount_input"
            />
            <TypedFiat
              text={amount}
              decimals={decimals}
              ocid="transfer.amount_fiat"
            />
            <PercentBar
              symbol={symbol}
              decimals={decimals}
              ledgerFee={fee ?? 0n}
              feeCount={1}
              balance={fee === undefined ? undefined : balance}
              balanceLoading={balanceLoading || fee === undefined}
              walletConnected
              percent={percent}
              currentAmount={parseUnits(amount, decimals) ?? 0n}
              disabled={transfer.isPending}
              text={percentText}
              formatAmount={(value) => formatUnits(value, decimals, 8)}
              ocidPrefix="transfer.percent_bar"
              labelId="transfer-percent-label"
              onSelect={handlePercentSelect}
            />
            <p className="text-xs text-muted-foreground">
              {t.transferHint(
                decimals,
                feeText(fee, decimals),
                symbol,
                truncatePrincipal(owner.toText()),
              )}
            </p>
          </div>

          {error && (
            <FormAlert
              variant="error"
              message={error.text(t)}
              ocid="transfer.transfer_error_state"
            />
          )}
          {success && (
            <FormAlert
              variant="success"
              message={success.text(t)}
              block={success.block}
              ocid="transfer.transfer_success_state"
            />
          )}

          <Button
            type="submit"
            className={PRIMARY_GOLD}
            disabled={transfer.isPending || isBurnTarget}
            data-ocid="transfer.transfer_submit_button"
          >
            {transfer.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.sending}
              </>
            ) : (
              <>
                <ArrowRightLeft className="w-4 h-4" />
                {t.sendTokens}
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

function ApproveForm({
  owner,
  ledgerId,
  symbol,
  decimals,
  fee,
}: {
  owner: Principal;
  ledgerId: string;
  symbol: string;
  decimals: number;
  fee: bigint | undefined;
}) {
  const t = useDict(TRANSFER_TEXT);
  const { getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  const [spender, setSpender] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<FormMessage | null>(null);
  const [success, setSuccess] = useState<FormMessage | null>(null);

  const spenderPrincipal = useMemo(() => parsePrincipal(spender), [spender]);

  const { data: allowance, isLoading: isAllowanceLoading } = useQuery({
    queryKey: [
      "v24Allowance",
      ledgerId,
      owner.toText(),
      spenderPrincipal?.toText(),
    ],
    queryFn: async () => {
      if (!spenderPrincipal) return null;
      const ledger = await getLedgerActor(ledgerId, false);
      return ledger.icrc2_allowance({
        account: { owner, subaccount: [] },
        spender: { owner: spenderPrincipal, subaccount: [] },
      });
    },
    enabled: !!spenderPrincipal,
    staleTime: 10_000,
  });

  const approve = useMutation({
    mutationFn: async (args: { spender: Principal; amount: bigint }) => {
      const ledger = await getLedgerActor(ledgerId, true);
      return ledger.icrc2_approve({
        spender: { owner: args.spender, subaccount: [] },
        amount: args.amount,
        fee: fee !== undefined ? [fee] : [],
        memo: [],
        from_subaccount: [],
        expected_allowance: [],
        expires_at: [],
        created_at_time: [BigInt(Date.now()) * 1_000_000n],
      });
    },
    onSuccess: (res) => {
      if ("Ok" in res) {
        void queryClient.invalidateQueries({ queryKey: ["v24Allowance"] });
        void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
      }
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const to = parsePrincipal(spender);
    if (!to) {
      setError(msg((t) => t.invalidSpender));
      return;
    }
    const parsed = parseUnits(amount, decimals);
    if (parsed === null || parsed <= 0n) {
      setError(msg((t) => t.invalidAllowance(decimals)));
      return;
    }

    const capturedSpender = spender;
    const capturedAmount = amount;
    setSpender("");
    setAmount("");

    approve.mutate(
      { spender: to, amount: parsed },
      {
        onSuccess: (result) => {
          if ("Ok" in result) {
            const approvedAmount = formatUnits(parsed, decimals, 8);
            const spenderText = truncatePrincipal(to.toText());
            setSuccess(
              msg(
                (t) => t.approved(approvedAmount, symbol, spenderText),
                result.Ok,
              ),
            );
            toast.success(pickDict(TRANSFER_TEXT).toastApproved);
          } else {
            setError(describeV24ApproveError(result.Err, symbol, decimals));
            setSpender(capturedSpender);
            setAmount(capturedAmount);
          }
        },
        onError: (err) => {
          setError(msg((t) => err.message || t.approvalFailed));
          setSpender(capturedSpender);
          setAmount(capturedAmount);
        },
      },
    );
  };

  return (
    <Card className={FORM_SECTION} data-ocid="transfer.approve_card">
      <CardHeader className="px-0 pb-7">
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <ShieldCheck className="w-5 h-5 text-primary" />
          {t.approveTitle}
        </CardTitle>
        <CardDescription>{t.approveDescription}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-8 px-0">
        <form onSubmit={handleSubmit} className="space-y-7">
          <div className="space-y-2">
            <Label htmlFor="approve-spender">{t.spenderLabel}</Label>
            <Input
              id="approve-spender"
              type="text"
              placeholder="aaaaa-aa"
              value={spender}
              onChange={(e) => setSpender(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              data-ocid="transfer.spender_input"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="approve-amount">{t.allowanceLabel(symbol)}</Label>
            <Input
              id="approve-amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00000000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoComplete="off"
              data-ocid="transfer.approve_amount_input"
            />
            <TypedFiat
              text={amount}
              decimals={decimals}
              ocid="transfer.approve_amount_fiat"
            />
            <p className="text-xs text-muted-foreground">
              {t.approveHint(decimals, symbol)}
            </p>
          </div>

          {error && (
            <FormAlert
              variant="error"
              message={error.text(t)}
              ocid="transfer.approve_error_state"
            />
          )}
          {success && (
            <FormAlert
              variant="success"
              message={success.text(t)}
              block={success.block}
              ocid="transfer.approve_success_state"
            />
          )}

          <Button
            type="submit"
            className={PRIMARY_GOLD}
            disabled={approve.isPending}
            data-ocid="transfer.approve_submit_button"
          >
            {approve.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.approving}
              </>
            ) : (
              <>
                <ShieldCheck className="w-4 h-4" />
                {t.approveAllowance}
              </>
            )}
          </Button>
        </form>

        <div className="rule-quiet pt-6" data-ocid="transfer.allowance_panel">
          <p className="text-sm text-muted-foreground">
            {spenderPrincipal
              ? t.currentAllowanceFor(
                  truncatePrincipal(spenderPrincipal.toText()),
                )
              : t.currentAllowance}
          </p>
          <p className="mt-1 text-lg font-semibold tracking-tight font-mono tabular-nums text-foreground">
            {!spenderPrincipal ? (
              t.enterSpenderToView
            ) : isAllowanceLoading ? (
              t.loading
            ) : (
              <>
                {formatUnits(allowance?.allowance ?? 0n, decimals, 8)} {symbol}{" "}
                <FiatAmount
                  token="ttti"
                  amount={allowance?.allowance ?? 0n}
                  ocid="transfer.allowance_fiat"
                />
              </>
            )}
          </p>
        </div>
      </CardContent>
    </Card>
  );
}

function TransferFromForm({
  ledgerId,
  symbol,
  decimals,
  fee,
  mintingAccount,
}: {
  ledgerId: string;
  symbol: string;
  decimals: number;
  fee: bigint | undefined;
  mintingAccount: IcrcAccount | null | undefined;
}) {
  const t = useDict(TRANSFER_TEXT);
  const { getLedgerActor } = useV24();
  const queryClient = useQueryClient();

  const transferFrom = useMutation({
    mutationFn: async (args: {
      from: Principal;
      to: Principal;
      amount: bigint;
    }) => {
      const ledger = await getLedgerActor(ledgerId, true);
      return ledger.icrc2_transfer_from({
        from: { owner: args.from, subaccount: [] },
        to: { owner: args.to, subaccount: [] },
        amount: args.amount,
        fee: fee !== undefined ? [fee] : [],
        memo: [],
        spender_subaccount: [],
        created_at_time: [BigInt(Date.now()) * 1_000_000n],
      });
    },
    onSuccess: (res) => {
      if ("Ok" in res) {
        void queryClient.invalidateQueries({ queryKey: ["walletBalance"] });
        void queryClient.invalidateQueries({ queryKey: ["v24Allowance"] });
        void queryClient.invalidateQueries({
          queryKey: ["v24IndexTransactions"],
        });
      }
    },
  });

  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [error, setError] = useState<FormMessage | null>(null);
  const [success, setSuccess] = useState<FormMessage | null>(null);

  const parsedTo = parsePrincipal(to);
  const isBurnTarget =
    !!parsedTo && isMintingAccountTarget({ owner: parsedTo }, mintingAccount);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const fromPrincipal = parsePrincipal(from);
    if (!fromPrincipal) {
      setError(msg((t) => t.invalidFrom));
      return;
    }
    const toPrincipal = parsePrincipal(to);
    if (!toPrincipal) {
      setError(msg((t) => t.invalidTo));
      return;
    }
    if (isMintingAccountTarget({ owner: toPrincipal }, mintingAccount)) {
      setError(CONTRACT_ADDRESS_REFUSED);
      return;
    }
    const parsed = parseUnits(amount, decimals);
    if (parsed === null || parsed <= 0n) {
      setError(msg((t) => t.invalidAmount(decimals)));
      return;
    }

    const capturedFrom = from;
    const capturedTo = to;
    const capturedAmount = amount;
    setFrom("");
    setTo("");
    setAmount("");

    transferFrom.mutate(
      { from: fromPrincipal, to: toPrincipal, amount: parsed },
      {
        onSuccess: (result) => {
          if ("Ok" in result) {
            const moved = formatUnits(parsed, decimals, 8);
            const fromText = truncatePrincipal(fromPrincipal.toText());
            const toText = truncatePrincipal(toPrincipal.toText());
            setSuccess(
              msg(
                (t) => t.transferredFrom(moved, symbol, fromText, toText),
                result.Ok,
              ),
            );
            toast.success(pickDict(TRANSFER_TEXT).toastTransferFrom);
          } else {
            setError(describeV24TransferError(result.Err, symbol, decimals));
            setFrom(capturedFrom);
            setTo(capturedTo);
            setAmount(capturedAmount);
          }
        },
        onError: () => {
          setError(msg((t) => t.transferFailed));
          setFrom(capturedFrom);
          setTo(capturedTo);
          setAmount(capturedAmount);
        },
      },
    );
  };

  return (
    <Card className={FORM_SECTION} data-ocid="transfer.transfer_from_card">
      <CardHeader className="px-0 pb-7">
        <CardTitle className="flex items-center gap-2 font-display text-lg">
          <ArrowRightLeft className="w-5 h-5 text-primary" />
          {t.transferFromTitle}
        </CardTitle>
        <CardDescription>{t.transferFromDescription}</CardDescription>
      </CardHeader>
      <CardContent className="px-0">
        <form onSubmit={handleSubmit} className="space-y-7">
          <div className="space-y-2">
            <Label htmlFor="transfer-from-source">{t.fromLabel}</Label>
            <Input
              id="transfer-from-source"
              type="text"
              placeholder="aaaaa-aa"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              data-ocid="transfer.from_input"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="transfer-from-destination">{t.toLabel}</Label>
            <Input
              id="transfer-from-destination"
              type="text"
              placeholder="aaaaa-aa"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="font-mono"
              data-ocid="transfer.to_input"
            />
            {isBurnTarget && (
              <Alert variant="destructive" data-ocid="transfer.from_burn_guard">
                <Flame className="h-4 w-4" />
                <AlertDescription>{t.contractAddressRefused}</AlertDescription>
              </Alert>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="transfer-from-amount">
              {t.amountLabel(symbol)}
            </Label>
            <Input
              id="transfer-from-amount"
              type="text"
              inputMode="decimal"
              placeholder="0.00000000"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              autoComplete="off"
              data-ocid="transfer.transfer_from_amount_input"
            />
            <TypedFiat
              text={amount}
              decimals={decimals}
              ocid="transfer.transfer_from_amount_fiat"
            />
          </div>

          {error && (
            <FormAlert
              variant="error"
              message={error.text(t)}
              ocid="transfer.transfer_from_error_state"
            />
          )}
          {success && (
            <FormAlert
              variant="success"
              message={success.text(t)}
              block={success.block}
              ocid="transfer.transfer_from_success_state"
            />
          )}

          <Button
            type="submit"
            className={PRIMARY_GOLD}
            disabled={transferFrom.isPending || isBurnTarget}
            data-ocid="transfer.transfer_from_submit_button"
          >
            {transferFrom.isPending ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {t.transferring}
              </>
            ) : (
              <>
                <ArrowRightLeft className="w-4 h-4" />
                {t.transferFromButton}
              </>
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}

export function TransferPage() {
  const t = useDict(TRANSFER_TEXT);
  const { config, principal } = useV24();
  const { data: v24Tokens } = useV24Tokens();

  const ttiLedgerId = config ? resolveLedgerId(config, "TTI") : undefined;
  const ttiDescriptor = v24Tokens?.find((tok) => tok.assetKey === "TTI");
  const ledgerPrincipal = useMemo(
    () => (ttiLedgerId ? Principal.fromText(ttiLedgerId) : undefined),
    [ttiLedgerId],
  );

  const account = useMemo(
    () => (principal ? { owner: principal } : undefined),
    [principal],
  );

  const { data: balance, isLoading: isBalanceLoading } = useWalletBalance(
    ledgerPrincipal,
    account,
  );
  const { data: mintingAccount } = useLedgerMintingAccount(ledgerPrincipal);

  const symbol = ttiDescriptor?.symbol ?? TTI_V24_SYMBOL;
  const decimals = ttiDescriptor?.decimals ?? TTTI_DECIMALS;
  const fee = ttiDescriptor?.fee;

  if (!principal) {
    return (
      <div className="flex flex-col gap-6" data-ocid="transfer.page">
        <SignedOutNotice />
      </div>
    );
  }

  return (
    <div
      className="mx-auto flex w-full max-w-3xl flex-col gap-10 md:gap-12"
      data-ocid="transfer.page"
    >
      <header className="space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center text-primary">
            <FlatTokenIcon className="h-9 w-9" alt="" />
          </div>
          <div className="min-w-0">
            <h1 className="text-imperial text-gradient-gold text-2xl leading-tight md:text-3xl">
              {t.pageTitle}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t.pageSubtitle(symbol)}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            variant="outline"
            className="border-gold font-mono"
            title={encodeAccountText({ owner: principal })}
            data-ocid="transfer.account_badge"
          >
            {truncatePrincipal(encodeAccountText({ owner: principal }))}
          </Badge>
          <Badge
            variant="secondary"
            className="font-mono tabular-nums text-primary"
            data-ocid="transfer.fee_badge"
          >
            {t.feeBadge(feeText(fee, decimals), symbol)}
          </Badge>
        </div>
      </header>

      <BalanceCard
        balance={isBalanceLoading ? undefined : balance}
        symbol={symbol}
        decimals={decimals}
      />

      {ttiLedgerId && (
        <Tabs defaultValue="transfer" data-ocid="transfer.tabs">
          <TabsList className="grid h-auto w-full grid-cols-3 rounded-none border-b border-border bg-transparent p-0">
            <TabsTrigger
              value="transfer"
              className={TAB_TRIGGER}
              data-ocid="transfer.transfer.tab"
            >
              {t.tabTransfer}
            </TabsTrigger>
            <TabsTrigger
              value="approve"
              className={TAB_TRIGGER}
              data-ocid="transfer.approve.tab"
            >
              {t.tabApprove}
            </TabsTrigger>
            <TabsTrigger
              value="transfer-from"
              className={TAB_TRIGGER}
              data-ocid="transfer.transfer_from.tab"
            >
              {t.tabTransferFrom}
            </TabsTrigger>
          </TabsList>

          <TabsContent value="transfer" className="mt-8">
            <TransferForm
              owner={principal}
              ledgerId={ttiLedgerId}
              symbol={symbol}
              decimals={decimals}
              fee={fee}
              mintingAccount={mintingAccount}
              balance={isBalanceLoading ? undefined : balance}
              balanceLoading={isBalanceLoading}
            />
          </TabsContent>
          <TabsContent value="approve" className="mt-8">
            <ApproveForm
              owner={principal}
              ledgerId={ttiLedgerId}
              symbol={symbol}
              decimals={decimals}
              fee={fee}
            />
          </TabsContent>
          <TabsContent value="transfer-from" className="mt-8">
            <TransferFromForm
              ledgerId={ttiLedgerId}
              symbol={symbol}
              decimals={decimals}
              fee={fee}
              mintingAccount={mintingAccount}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
