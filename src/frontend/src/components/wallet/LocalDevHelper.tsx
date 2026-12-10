import type { Principal } from "@icp-sdk/core/principal";
import { Check, Copy, RefreshCw, Terminal, Wrench } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { useInternetIdentity } from "../../hooks/useInternetIdentity";
import {
  useV24Config,
  useV24EscrowBalances,
  useV24Health,
  useV24Valuation,
} from "../../hooks/useV24";
import { useLanguage } from "../../i18n/core";
import { PRICE_SCALE, formatUnits, formatUsdE8 } from "../../lib/token";
import {
  V24_ASSETS,
  V24_CORE_ASSET_ORDER,
  assetKindKey,
  resolveLedgerId,
} from "../../lib/v24";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "../ui/card";

function CopyCommand({ label, command }: { label: string; command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      toast.success(`Copied: ${label}`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Failed to copy command");
    }
  };
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-border bg-background/70 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {label}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-6 px-2 text-xs"
          onClick={() => void copy()}
        >
          {copied ? (
            <Check className="mr-1 h-3 w-3 text-success" />
          ) : (
            <Copy className="mr-1 h-3 w-3" />
          )}
          {copied ? "Copied" : "Copy"}
        </Button>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap break-all font-mono text-[11px] text-foreground">
        {command}
      </pre>
    </div>
  );
}

function phaseName(phase: Record<string, null> | undefined): string {
  if (!phase) return "unknown";
  return Object.keys(phase)[0] ?? "unknown";
}

/** Local replica diagnostics & copyable test-faucet / registry commands (shown only when `config?.isLocal`). */
export function LocalDevHelper({ owner }: { owner: Principal | undefined }) {
  const { lang } = useLanguage();
  const config = useV24Config();
  const { loginLocalDev, clear, canUseLocalDevLogin, isAuthenticated } =
    useInternetIdentity();
  const healthQuery = useV24Health();
  const valuationQuery = useV24Valuation();
  const escrowQuery = useV24EscrowBalances(owner);

  if (!config?.isLocal) return null;

  const principalText = owner?.toText() ?? "<YOUR_PRINCIPAL>";
  const dexHealth = healthQuery.data?.dex;
  const reserveHealth = healthQuery.data?.reserve;
  const lendingHealth = healthQuery.data?.lending;
  const rates = valuationQuery.data?.ratesByAsset;
  const mismatched = (escrowQuery.data ?? []).filter(
    (e) => e.assetKey !== "IS" && (!e.enabledInDex || !e.ledgerMatchesConfig),
  );

  const registerCmds = mismatched
    .map((m) => {
      const ledgerId = resolveLedgerId(config, m.assetKey);
      if (!ledgerId) return null;
      const meta = V24_ASSETS[m.assetKey];
      const kindMap: Record<string, string> = {
        ICP: "variant { Icp }",
        ckBTC: "variant { CkBtc }",
        ckUSDC: "variant { CkUsdc }",
        ckUSDT: "variant { CkUsdt }",
        ckETH: "variant { CkEth }",
        TTI: "variant { Tti }",
      };
      return {
        label: `Register ${meta.symbol} (${ledgerId})`,
        command: `icp canister call ${config.canisters["dex-core"] ?? "dex-core"} register_core_asset '(record { asset = ${kindMap[m.assetKey]}; ledger = principal "${ledgerId}"; decimals = ${meta.decimals} : nat8; transfer_fee = ${meta.defaultFee.toString()} : nat; enabled = true })'`,
      };
    })
    .filter((x): x is { label: string; command: string } => x !== null);

  return (
    <Card
      className="rounded-lg border-dashed border-gold bg-card/80 shadow-subtle"
      data-ocid="wallet.local_dev_helper.card"
    >
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div>
          <CardTitle className="flex items-center gap-2 font-display text-base">
            <Wrench className="h-4 w-4 text-primary" />
            Local Replica Developer Helper
            <Badge
              variant="outline"
              className="border-gold font-mono text-[10px]"
            >
              {config.host}
            </Badge>
          </CardTitle>
          <CardDescription>
            Live canister health, XRC / parity pricing, and copyable local
            faucet / governance commands.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          {canUseLocalDevLogin && !isAuthenticated && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 text-xs"
              onClick={loginLocalDev}
              data-ocid="wallet.local_dev_login_button"
            >
              Sign in as Local Dev Wallet
            </Button>
          )}
          {canUseLocalDevLogin && isAuthenticated && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="h-8 text-xs"
              onClick={clear}
              data-ocid="wallet.local_dev_logout_button"
            >
              Sign out Dev Wallet
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => {
              void healthQuery.refetch();
              void valuationQuery.refetch();
            }}
            disabled={healthQuery.isFetching || valuationQuery.isFetching}
            aria-label="Refresh local diagnostics"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                healthQuery.isFetching || valuationQuery.isFetching
                  ? "animate-spin"
                  : ""
              }`}
            />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="flex flex-col gap-5 text-xs">
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-semibold text-foreground">dex-core</p>
            <p className="mt-1 font-mono text-[11px] text-muted-foreground">
              {config.canisters["dex-core"] ?? "—"}
            </p>
            <p className="mt-1 text-muted-foreground">
              Phase:{" "}
              <span className="text-foreground">
                {phaseName(dexHealth?.phase)}
              </span>{" "}
              · {dexHealth?.paused ? "Paused" : "Active"}
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-semibold text-foreground">reserve-core</p>
            <p className="mt-1 font-mono text-[11px] text-muted-foreground">
              {config.canisters["reserve-core"] ?? "—"}
            </p>
            <p className="mt-1 text-muted-foreground">
              Phase:{" "}
              <span className="text-foreground">
                {phaseName(reserveHealth?.phase)}
              </span>{" "}
              · TTI parity:{" "}
              <span className="text-foreground">
                {valuationQuery.data?.intrinsicB
                  ? formatUsdE8(
                      valuationQuery.data.intrinsicB.r_redeem_usd_e8s,
                      4,
                      lang,
                    )
                  : "—"}
              </span>
            </p>
          </div>
          <div className="rounded-lg border border-border bg-muted/30 p-3">
            <p className="font-semibold text-foreground">lending-core</p>
            <p className="mt-1 font-mono text-[11px] text-muted-foreground">
              {config.canisters["lending-core"] ?? "—"}
            </p>
            <p className="mt-1 text-muted-foreground">
              Phase:{" "}
              <span className="text-foreground">
                {phaseName(lendingHealth?.phase)}
              </span>{" "}
              · IS value:{" "}
              <span className="text-foreground">
                {rates?.IS && rates.IS > 0n
                  ? formatUsdE8(rates.IS, 4, lang)
                  : "—"}
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-muted-foreground">
            Spot / XRC prices:
          </span>
          {V24_CORE_ASSET_ORDER.filter((k) => k !== "TTI").map((key) => {
            const val = rates?.[key];
            return (
              <Badge
                key={key}
                variant="secondary"
                className="font-mono text-[11px] tabular-nums"
              >
                {key}:{" "}
                {val && val > 0n
                  ? formatUsdE8(val, val >= PRICE_SCALE ? 2 : 4, lang)
                  : "—"}
              </Badge>
            );
          })}
          <Badge
            variant="secondary"
            className="font-mono text-[11px] tabular-nums"
          >
            TTI:{" "}
            {rates?.TTI && rates.TTI > 0n
              ? formatUsdE8(rates.TTI, rates.TTI >= PRICE_SCALE ? 2 : 4, lang)
              : "—"}
          </Badge>
          {valuationQuery.data?.intrinsicB && (
            <Badge
              variant="outline"
              className="font-mono text-[11px] tabular-nums"
            >
              B:{" "}
              {formatUnits(
                valuationQuery.data.intrinsicB.b_usd_e8s,
                8,
                2,
                lang,
              )}{" "}
              USD
            </Badge>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <p className="flex items-center gap-1.5 font-semibold text-foreground">
            <Terminal className="h-3.5 w-3.5 text-primary" />
            Faucet &amp; Sync CLI Commands (for {principalText})
          </p>
          <div className="grid gap-2 md:grid-cols-2">
            {config.canisters["icp-ledger"] && (
              <CopyCommand
                label="Mint 100 local ICP to your wallet"
                command={`icp canister call ${config.canisters["icp-ledger"]} icrc1_transfer '(record { to = record { owner = principal "${principalText}"; subaccount = null }; amount = 10_000_000_000 : nat })'`}
              />
            )}
            {config.canisters["ckbtc-ledger"] && (
              <CopyCommand
                label="Mint 1 local ckBTC to your wallet"
                command={`icp canister call ${config.canisters["ckbtc-ledger"]} icrc1_transfer '(record { to = record { owner = principal "${principalText}"; subaccount = null }; amount = 100_000_000 : nat })'`}
              />
            )}
            {config.canisters["ckusdc-ledger"] && (
              <CopyCommand
                label="Mint 10,000 local ckUSDC to your wallet"
                command={`icp canister call ${config.canisters["ckusdc-ledger"]} icrc1_transfer '(record { to = record { owner = principal "${principalText}"; subaccount = null }; amount = 10_000_000_000 : nat })'`}
              />
            )}
            {config.canisters["dex-core"] && (
              <CopyCommand
                label="Refresh XRC prices in dex-core"
                command={`icp canister call ${config.canisters["dex-core"]} refresh_xrc_now '()'`}
              />
            )}
          </div>
          {registerCmds.length > 0 && (
            <div className="mt-2 space-y-2">
              <p className="font-semibold text-amber-200">
                Fix mismatched `dex-core` asset registry entries (
                {registerCmds.length}):
              </p>
              <div className="grid gap-2">
                {registerCmds.map((c) => (
                  <CopyCommand
                    key={c.label}
                    label={c.label}
                    command={c.command}
                  />
                ))}
              </div>
            </div>
          )}
          {valuationQuery.data?.dexSnapshot?.xrc_prices_usd_e8s.map(
            ([k, v]) => (
              <span
                key={assetKindKey(k)}
                className="hidden"
                data-price={v.toString()}
              />
            ),
          )}
        </div>
      </CardContent>
    </Card>
  );
}
