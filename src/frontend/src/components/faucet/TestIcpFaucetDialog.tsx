import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useInternetIdentity } from "../../hooks/useInternetIdentity";
import {
  useClaimTestCkusdc,
  useClaimTestIcp,
  useTestCkusdcFaucetStatus,
  useTestIcpFaucetStatus,
  useV24,
} from "../../hooks/useV24";
import { useDict, useLanguage } from "../../i18n/core";
import { FAUCET_TEXT } from "../../i18n/pages/faucet";
import { formatUnits } from "../../lib/token";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../ui/tabs";

const TEST_ICP_DECIMALS = 8;
const TEST_CKUSDC_DECIMALS = 6;
const FALLBACK_ICP_AMOUNT = 100_000_000_000n;
const FALLBACK_CKUSDC_AMOUNT = 10_000_000_000n;

function formatDate(ns: bigint, lang: ReturnType<typeof useLanguage>["lang"]) {
  return new Date(Number(ns / 1_000_000n)).toLocaleString(lang, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * TEMPORARY mainnet-canary test faucet. Remove with the backend faucet modules.
 */
export function TestIcpFaucetDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useDict(FAUCET_TEXT);
  const { lang } = useLanguage();
  const { config, principal } = useV24();
  const { login, loginStatus } = useInternetIdentity();

  const icpStatus = useTestIcpFaucetStatus(open);
  const ckusdcStatus = useTestCkusdcFaucetStatus(open);
  const claimIcp = useClaimTestIcp();
  const claimCkusdc = useClaimTestCkusdc();

  const [icpFeedback, setIcpFeedback] = useState<string | null>(null);
  const [ckusdcFeedback, setCkusdcFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setIcpFeedback(null);
      setCkusdcFeedback(null);
    }
  }, [open]);

  const enabled = config?.testIcpFaucet === true;
  const icpAmount = icpStatus.data?.amount ?? FALLBACK_ICP_AMOUNT;
  const ckusdcAmount = ckusdcStatus.data?.amount ?? FALLBACK_CKUSDC_AMOUNT;
  const icpAmountText = `${formatUnits(icpAmount, TEST_ICP_DECIMALS, 2, lang)} ICP`;
  const ckusdcAmountText = `${formatUnits(
    ckusdcAmount,
    TEST_CKUSDC_DECIMALS,
    2,
    lang,
  )} ckUSDC`;

  const icpClaimedAt = icpStatus.data?.claimed_at?.[0];
  const icpCanClaimAt = icpStatus.data?.can_claim_at?.[0];
  const icpCanClaim =
    !!principal &&
    (icpCanClaimAt === undefined ||
      Number(icpCanClaimAt / 1_000_000n) <= Date.now());

  const ckusdcClaimedAt = ckusdcStatus.data?.claimed_at?.[0];
  const ckusdcCanClaimAt = ckusdcStatus.data?.can_claim_at?.[0];
  const ckusdcCanClaim =
    !!principal &&
    (ckusdcCanClaimAt === undefined ||
      Number(ckusdcCanClaimAt / 1_000_000n) <= Date.now());

  const icpLedgerId = config?.canisters["icp-ledger"];
  const ckusdcLedgerId = config?.canisters["ckusdc-ledger"];

  const claimIcpNow = () => {
    setIcpFeedback(null);
    claimIcp.mutate(undefined, {
      onSuccess: (value) =>
        setIcpFeedback(
          t.claimed(`${formatUnits(value, TEST_ICP_DECIMALS, 2, lang)} ICP`),
        ),
      onError: (error) => setIcpFeedback(t.error(error.message)),
    });
  };

  const claimCkusdcNow = () => {
    setCkusdcFeedback(null);
    claimCkusdc.mutate(undefined, {
      onSuccess: (value) =>
        setCkusdcFeedback(
          t.claimed(
            `${formatUnits(value, TEST_CKUSDC_DECIMALS, 2, lang)} ckUSDC`,
          ),
        ),
      onError: (error) => setCkusdcFeedback(t.error(error.message)),
    });
  };

  const action = ({
    canClaim,
    canClaimAt,
    isPending,
    onClaim,
    amountText,
  }: {
    canClaim: boolean;
    canClaimAt: bigint | undefined;
    isPending: boolean;
    onClaim: () => void;
    amountText: string;
  }) => {
    if (!principal) {
      return (
        <Button
          type="button"
          className="min-h-11"
          onClick={() => login()}
          disabled={loginStatus === "logging-in"}
          data-ocid="faucet.sign_in_button"
        >
          {loginStatus === "logging-in" ? t.signingIn : t.signInAction}
        </Button>
      );
    }
    if (canClaim) {
      return (
        <Button
          type="button"
          className="min-h-11 gap-2"
          onClick={onClaim}
          disabled={isPending}
          data-ocid="faucet.claim_button"
        >
          {isPending && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {isPending ? t.claiming : t.claimButton(amountText)}
        </Button>
      );
    }
    if (canClaimAt !== undefined) {
      return (
        <p className="self-center text-sm text-muted-foreground">
          {t.cooldown(formatDate(canClaimAt, lang))}
        </p>
      );
    }
    return null;
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
        data-ocid="faucet.dialog"
      >
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>

        {!enabled ? (
          <p className="callout-warning px-3 py-2 text-sm">{t.unavailable}</p>
        ) : (
          <Tabs defaultValue="icp" className="w-full">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="icp">{t.icpTab}</TabsTrigger>
              <TabsTrigger value="ckusdc">{t.ckusdcTab}</TabsTrigger>
            </TabsList>

            <TabsContent value="icp" className="mt-3 space-y-3">
              {icpStatus.isLoading ? (
                <p className="text-sm text-muted-foreground">{t.loading}</p>
              ) : (
                <div
                  className="flex flex-col gap-3 rounded-lg border border-border bg-background/60 p-4"
                  data-ocid="faucet.summary"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                      {t.amountLabel}
                    </p>
                    <p className="font-mono text-2xl tabular-nums text-foreground">
                      {icpAmountText}
                    </p>
                  </div>
                  {icpClaimedAt !== undefined && (
                    <p className="text-sm text-muted-foreground">
                      {t.lastClaimed(formatDate(icpClaimedAt, lang))}
                    </p>
                  )}
                  {icpCanClaimAt !== undefined ? (
                    <p className="text-sm text-muted-foreground">
                      {t.nextClaim(formatDate(icpCanClaimAt, lang))}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t.available}
                    </p>
                  )}
                  {icpLedgerId && (
                    <p className="break-all font-mono text-xs text-muted-foreground">
                      {t.ledger(icpLedgerId)}
                    </p>
                  )}
                </div>
              )}
              {icpFeedback && (
                <p
                  className="callout-info px-3 py-2 text-sm text-foreground"
                  aria-live="polite"
                  data-ocid="faucet.feedback"
                >
                  {icpFeedback}
                </p>
              )}
              <div className="flex justify-end">
                {action({
                  canClaim: icpCanClaim,
                  canClaimAt: icpCanClaimAt,
                  isPending: claimIcp.isPending,
                  onClaim: claimIcpNow,
                  amountText: icpAmountText,
                })}
              </div>
            </TabsContent>

            <TabsContent value="ckusdc" className="mt-3 space-y-3">
              {ckusdcStatus.isLoading ? (
                <p className="text-sm text-muted-foreground">{t.loading}</p>
              ) : (
                <div
                  className="flex flex-col gap-3 rounded-lg border border-border bg-background/60 p-4"
                  data-ocid="faucet.ckusdc.summary"
                >
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                      {t.amountLabel}
                    </p>
                    <p className="font-mono text-2xl tabular-nums text-foreground">
                      {ckusdcAmountText}
                    </p>
                  </div>
                  {ckusdcClaimedAt !== undefined && (
                    <p className="text-sm text-muted-foreground">
                      {t.lastClaimed(formatDate(ckusdcClaimedAt, lang))}
                    </p>
                  )}
                  {ckusdcCanClaimAt !== undefined ? (
                    <p className="text-sm text-muted-foreground">
                      {t.nextClaim(formatDate(ckusdcCanClaimAt, lang))}
                    </p>
                  ) : (
                    <p className="text-sm text-muted-foreground">
                      {t.available}
                    </p>
                  )}
                  {ckusdcLedgerId && (
                    <p className="break-all font-mono text-xs text-muted-foreground">
                      {t.ledger(ckusdcLedgerId)}
                    </p>
                  )}
                </div>
              )}
              {ckusdcFeedback && (
                <p
                  className="callout-info px-3 py-2 text-sm text-foreground"
                  aria-live="polite"
                  data-ocid="faucet.ckusdc.feedback"
                >
                  {ckusdcFeedback}
                </p>
              )}
              <div className="flex justify-end">
                {action({
                  canClaim: ckusdcCanClaim,
                  canClaimAt: ckusdcCanClaimAt,
                  isPending: claimCkusdc.isPending,
                  onClaim: claimCkusdcNow,
                  amountText: ckusdcAmountText,
                })}
              </div>
            </TabsContent>
          </Tabs>
        )}

        <p className="text-sm text-muted-foreground">{t.manualNote}</p>
        <p className="text-xs text-muted-foreground">{t.testOnly}</p>

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            onClick={() => onOpenChange(false)}
            data-ocid="faucet.close_button"
          >
            {t.close}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
