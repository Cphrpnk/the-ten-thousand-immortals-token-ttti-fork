import type { Principal } from "@icp-sdk/core/principal";
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Gift,
  Landmark,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  useDexClaimInternalMutation,
  useDexDepositMutation,
  useDexWithdrawMutation,
  useV24,
  useV24EscrowBalances,
  useV24Tokens,
} from "../../hooks/useV24";
import { useWalletBalances } from "../../hooks/useWallet";
import { useLanguage } from "../../i18n/core";
import { formatUnits, parseUnits, unitsInputValue } from "../../lib/token";
import { type V24AssetKey, V24_ASSETS, resolveLedgerId } from "../../lib/v24";
import { AmountSlider } from "../AmountSlider";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Skeleton } from "../ui/skeleton";
import { TokenLogo } from "./TokenLogo";

interface DexEscrowPanelProps {
  owner: Principal | undefined;
}

const OUTLINE_GOLD =
  "rounded-lg border-gold transition-smooth hover:border-gold-strong hover:bg-primary/10 hover:text-foreground";
const PRIMARY_GOLD =
  "rounded-lg shadow-gold transition-smooth hover:brightness-110";

export function DexEscrowPanel({ owner }: DexEscrowPanelProps) {
  const { lang } = useLanguage();
  const { config, isAuthenticated } = useV24();
  const { data: tokens } = useV24Tokens();
  const escrowQuery = useV24EscrowBalances(owner);
  const depositMutation = useDexDepositMutation();
  const withdrawMutation = useDexWithdrawMutation();
  const claimMutation = useDexClaimInternalMutation();

  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [selectedAsset, setSelectedAsset] = useState<V24AssetKey>("ICP");
  const [amountInput, setAmountInput] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const account = useMemo(() => (owner ? { owner } : undefined), [owner]);
  const tokenList = tokens ?? [];
  const walletBalanceQueries = useWalletBalances(
    tokenList.map((t) => t.canisterId),
    account,
  );

  const walletByAsset = useMemo(() => {
    const map = new Map<
      V24AssetKey,
      { balance: bigint; fee: bigint; decimals: number; ledgerId: string }
    >();
    tokenList.forEach((tok, idx) => {
      const bal = walletBalanceQueries[idx]?.data ?? 0n;
      map.set(tok.assetKey, {
        balance: bal,
        fee: tok.fee,
        decimals: tok.decimals,
        ledgerId: tok.canisterId.toText(),
      });
    });
    return map;
  }, [tokenList, walletBalanceQueries]);

  const escrowEntries = escrowQuery.data ?? [];
  const mismatchedAssets = escrowEntries.filter(
    (entry) =>
      entry.assetKey !== "IS" &&
      (!entry.enabledInDex || !entry.ledgerMatchesConfig),
  );

  const selectedEscrow = escrowEntries.find(
    (e) => e.assetKey === selectedAsset,
  );
  const selectedWallet = walletByAsset.get(selectedAsset);
  const selectedMeta = V24_ASSETS[selectedAsset];
  const decimals = selectedWallet?.decimals ?? selectedMeta.decimals;
  const fee = selectedWallet?.fee ?? selectedMeta.defaultFee;
  const ledgerId =
    selectedWallet?.ledgerId ??
    (config ? resolveLedgerId(config, selectedAsset) : undefined);

  const canInteractWithSelected =
    selectedAsset === "IS" ||
    (Boolean(selectedEscrow?.enabledInDex) &&
      Boolean(selectedEscrow?.ledgerMatchesConfig));

  const maxAmount = useMemo(() => {
    if (mode === "deposit") {
      const bal = selectedWallet?.balance ?? 0n;
      // icrc2_approve burns `fee` and icrc2_transfer_from burns `fee`.
      const reserveFees = fee * 2n;
      return bal > reserveFees ? bal - reserveFees : 0n;
    }
    return selectedEscrow?.escrow.available ?? 0n;
  }, [mode, selectedWallet, selectedEscrow, fee]);

  const handleMax = () => {
    setFormError(null);
    setAmountInput(unitsInputValue(maxAmount, decimals));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!owner || !isAuthenticated) {
      setFormError("Sign in with Internet Identity to manage DEX escrow.");
      return;
    }
    if (!ledgerId) {
      setFormError(`Ledger canister ID for ${selectedMeta.symbol} is missing.`);
      return;
    }
    const parsed = parseUnits(amountInput, decimals);
    if (parsed === null || parsed <= 0n) {
      setFormError(`Enter a positive ${selectedMeta.symbol} amount.`);
      return;
    }

    try {
      if (mode === "deposit") {
        if (!canInteractWithSelected) {
          setFormError(
            `${selectedMeta.symbol} is not registered cleanly in dex-core asset registry yet.`,
          );
          return;
        }
        await depositMutation.mutateAsync({
          assetKey: selectedAsset,
          amount: parsed,
          ledgerId,
          fee,
          decimals,
        });
        toast.success(
          `Deposited ${formatUnits(parsed, decimals, 4, lang)} ${selectedMeta.symbol} into dex-core escrow.`,
        );
      } else {
        const available = selectedEscrow?.escrow.available ?? 0n;
        if (parsed > available) {
          setFormError(
            `Insufficient available escrow balance (${formatUnits(available, decimals, 4, lang)} ${selectedMeta.symbol}).`,
          );
          return;
        }
        await withdrawMutation.mutateAsync({
          assetKey: selectedAsset,
          amount: parsed,
        });
        toast.success(
          `Withdrew ${formatUnits(parsed, decimals, 4, lang)} ${selectedMeta.symbol} back to your wallet.`,
        );
      }
      setAmountInput("");
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "DEX escrow operation failed.";
      setFormError(msg);
      toast.error(msg);
    }
  };

  const handleClaim = async (assetKey: V24AssetKey) => {
    try {
      const claimed = await claimMutation.mutateAsync({ assetKey });
      const meta = V24_ASSETS[assetKey];
      toast.success(
        `Claimed ${formatUnits(claimed, meta.decimals, 4, lang)} ${meta.symbol} from internal recovery subaccount.`,
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to claim internal balance.";
      toast.error(msg);
    }
  };

  const busy =
    depositMutation.isPending ||
    withdrawMutation.isPending ||
    claimMutation.isPending;

  return (
    <Card
      className="rounded-lg border-gold bg-card shadow-subtle"
      data-ocid="wallet.dex_escrow.card"
    >
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 font-display text-lg">
            <Landmark className="h-5 w-5 text-primary" />
            DEX Trading Escrow (`dex-core`)
          </CardTitle>
          <CardDescription>
            Approve via ICRC-2 and deposit tokens into `dex-core` escrow for
            trading, or withdraw and claim settled funds.
          </CardDescription>
        </div>
        {owner && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => void escrowQuery.refetch()}
            disabled={escrowQuery.isFetching}
            aria-label="Refresh escrow balances"
            data-ocid="wallet.dex_escrow.refresh_button"
          >
            <RefreshCw
              className={`h-4 w-4 ${escrowQuery.isFetching ? "animate-spin" : ""}`}
            />
          </Button>
        )}
      </CardHeader>

      <CardContent className="flex flex-col gap-6">
        {!owner ? (
          <p
            className="rounded-lg border border-dashed border-gold py-6 text-center text-sm text-muted-foreground"
            data-ocid="wallet.dex_escrow.signed_out"
          >
            Sign in with Internet Identity to view your `dex-core` available,
            locked, and claimable balances.
          </p>
        ) : (
          <>
            {mismatchedAssets.length > 0 && (
              <div
                className="flex items-start gap-2.5 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200"
                data-ocid="wallet.dex_escrow.registry_warning"
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-100">
                    Some Core assets are unregistered or mismatched in
                    `dex-core`:{" "}
                    {mismatchedAssets
                      .map((m) => V24_ASSETS[m.assetKey].symbol)
                      .join(", ")}
                    .
                  </p>
                  <p className="text-amber-200/80">
                    Deposits/withdrawals require matching ledger IDs in
                    `dex-core.get_asset_registry()`.
                    {config?.isLocal
                      ? " See the Local Replica Developer Helper below for copyable `register_core_asset` calls."
                      : ""}
                  </p>
                </div>
              </div>
            )}

            {escrowQuery.isLoading ? (
              <div className="space-y-2" data-ocid="wallet.dex_escrow.loading">
                {["e1", "e2", "e3"].map((id) => (
                  <Skeleton key={id} className="h-12 w-full rounded-lg" />
                ))}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs uppercase tracking-wider text-muted-foreground">
                      <th className="py-2 pr-3 font-medium">Asset</th>
                      <th className="py-2 px-3 text-right font-medium">
                        Available
                      </th>
                      <th className="py-2 px-3 text-right font-medium">
                        Locked
                      </th>
                      <th className="py-2 pl-3 text-right font-medium">
                        Claimable
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {escrowEntries.map((entry) => {
                      const meta = V24_ASSETS[entry.assetKey];
                      const cid =
                        resolveLedgerId(config!, entry.assetKey) ??
                        entry.registeredLedger ??
                        entry.assetKey;
                      const mismatch =
                        entry.assetKey !== "IS" &&
                        (!entry.enabledInDex || !entry.ledgerMatchesConfig);
                      return (
                        <tr
                          key={entry.assetKey}
                          className="hover:bg-muted/30"
                          data-ocid={`wallet.dex_escrow.row.${entry.assetKey}`}
                        >
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-2.5">
                              <TokenLogo
                                canisterId={cid}
                                symbol={meta.symbol}
                                className="h-7 w-7 text-[10px]"
                              />
                              <div>
                                <div className="flex items-center gap-1.5 font-medium text-foreground">
                                  <span>{meta.symbol}</span>
                                  {mismatch && (
                                    <Badge
                                      variant="outline"
                                      className="border-amber-500/50 text-[10px] text-amber-300"
                                    >
                                      Registry mismatch
                                    </Badge>
                                  )}
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  {meta.name}
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-foreground">
                            {formatUnits(
                              entry.escrow.available,
                              meta.decimals,
                              4,
                              lang,
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono tabular-nums text-muted-foreground">
                            {formatUnits(
                              entry.escrow.locked,
                              meta.decimals,
                              4,
                              lang,
                            )}
                          </td>
                          <td className="py-2.5 pl-3 text-right">
                            <div className="flex items-center justify-end gap-2">
                              <span className="font-mono tabular-nums text-foreground">
                                {formatUnits(
                                  entry.claimable,
                                  meta.decimals,
                                  4,
                                  lang,
                                )}
                              </span>
                              {entry.claimable > 0n && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className={`${OUTLINE_GOLD} h-7 px-2 text-xs`}
                                  onClick={() =>
                                    void handleClaim(entry.assetKey)
                                  }
                                  disabled={busy}
                                  data-ocid={`wallet.dex_escrow.claim.${entry.assetKey}`}
                                >
                                  <Gift className="mr-1 h-3 w-3" />
                                  Claim
                                </Button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <form
              onSubmit={handleSubmit}
              className="flex flex-col gap-4 rounded-lg border border-border bg-muted/20 p-4"
              data-ocid="wallet.dex_escrow.form"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="inline-flex rounded-lg border border-border bg-background p-1">
                  <button
                    type="button"
                    onClick={() => {
                      setMode("deposit");
                      setFormError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-smooth ${
                      mode === "deposit"
                        ? "bg-primary text-primary-foreground shadow-subtle"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-ocid="wallet.dex_escrow.mode_deposit"
                  >
                    <ArrowDownToLine className="h-3.5 w-3.5" />
                    Deposit to DEX
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode("withdraw");
                      setFormError(null);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-smooth ${
                      mode === "withdraw"
                        ? "bg-primary text-primary-foreground shadow-subtle"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                    data-ocid="wallet.dex_escrow.mode_withdraw"
                  >
                    <ArrowUpFromLine className="h-3.5 w-3.5" />
                    Withdraw to Wallet
                  </button>
                </div>

                {!isAuthenticated && (
                  <span className="text-xs text-amber-300">
                    Sign in with Internet Identity to sign DEX escrow
                    transactions.
                  </span>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)_auto] sm:items-end">
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="dex-escrow-asset">Asset</Label>
                  <Select
                    value={selectedAsset}
                    onValueChange={(v) => {
                      setSelectedAsset(v as V24AssetKey);
                      setFormError(null);
                    }}
                  >
                    <SelectTrigger
                      id="dex-escrow-asset"
                      data-ocid="wallet.dex_escrow.asset_select"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(Object.keys(V24_ASSETS) as Array<V24AssetKey>).map(
                        (key) => (
                          <SelectItem key={key} value={key}>
                            {V24_ASSETS[key].symbol} — {V24_ASSETS[key].name}
                          </SelectItem>
                        ),
                      )}
                    </SelectContent>
                  </Select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <Label htmlFor="dex-escrow-amount">
                      Amount ({selectedMeta.symbol})
                    </Label>
                    <button
                      type="button"
                      onClick={handleMax}
                      className="font-mono text-primary hover:underline"
                      data-ocid="wallet.dex_escrow.max_button"
                    >
                      Max: {formatUnits(maxAmount, decimals, 4, lang)}
                    </button>
                  </div>
                  <Input
                    id="dex-escrow-amount"
                    value={amountInput}
                    onChange={(e) => {
                      setAmountInput(e.target.value);
                      setFormError(null);
                    }}
                    placeholder={`0.${"0".repeat(Math.min(decimals, 8))}`}
                    inputMode="decimal"
                    className="font-mono text-sm"
                    autoComplete="off"
                    data-ocid="wallet.dex_escrow.amount_input"
                  />
                  <AmountSlider
                    valueText={amountInput}
                    onChangeText={(text) => {
                      setAmountInput(text);
                      setFormError(null);
                    }}
                    decimals={decimals}
                    max={maxAmount}
                    disabled={busy}
                    label={`Amount (${selectedMeta.symbol})`}
                    formatValue={(value) =>
                      `${formatUnits(value, decimals, 0, lang)} ${selectedMeta.symbol}`
                    }
                    ocid="wallet.dex_escrow.amount_slider"
                  />
                </div>

                <Button
                  type="submit"
                  className={PRIMARY_GOLD}
                  disabled={busy || !isAuthenticated}
                  data-ocid="wallet.dex_escrow.submit_button"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : mode === "deposit" ? (
                    <ArrowDownToLine className="h-4 w-4" />
                  ) : (
                    <ArrowUpFromLine className="h-4 w-4" />
                  )}
                  {mode === "deposit" ? "Approve & Deposit" : "Withdraw"}
                </Button>
              </div>

              <p className="text-xs text-muted-foreground tabular-nums">
                {mode === "deposit"
                  ? `Automatically checks & grants ICRC-2 allowance (${formatUnits(fee, decimals, 4, lang)} ${selectedMeta.symbol} ledger fee + deposit fee).`
                  : `Transfers from your DEX available escrow back to your ${selectedMeta.symbol} wallet balance.`}
              </p>

              {formError && (
                <p
                  className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  data-ocid="wallet.dex_escrow.error"
                >
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  {formError}
                </p>
              )}
            </form>
          </>
        )}
      </CardContent>
    </Card>
  );
}
