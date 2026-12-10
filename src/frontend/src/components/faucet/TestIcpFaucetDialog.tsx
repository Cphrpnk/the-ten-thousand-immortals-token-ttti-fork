import { Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { useInternetIdentity } from "../../hooks/useInternetIdentity";
import {
  useClaimTestIcp,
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

const TEST_ICP_DECIMALS = 8;
const FALLBACK_AMOUNT = 100_000_000_000n;

function formatDate(ns: bigint, lang: ReturnType<typeof useLanguage>["lang"]) {
  return new Date(Number(ns / 1_000_000n)).toLocaleString(lang, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

/**
 * TEMPORARY mainnet-canary test-ICP faucet. Remove with the backend faucet.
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
  const status = useTestIcpFaucetStatus(open);
  const claim = useClaimTestIcp();
  const [feedback, setFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!open) setFeedback(null);
  }, [open]);

  const amount = status.data?.amount ?? FALLBACK_AMOUNT;
  const amountText = `${formatUnits(amount, TEST_ICP_DECIMALS, 2, lang)} ICP`;
  const claimedAt = status.data?.claimed_at?.[0];
  const canClaimAt = status.data?.can_claim_at?.[0];
  const canClaim =
    !!principal &&
    (canClaimAt === undefined || Number(canClaimAt / 1_000_000n) <= Date.now());
  const ledgerId = config?.canisters["icp-ledger"];
  const enabled = config?.testIcpFaucet === true;

  const claimNow = () => {
    setFeedback(null);
    claim.mutate(undefined, {
      onSuccess: (value) =>
        setFeedback(
          t.claimed(`${formatUnits(value, TEST_ICP_DECIMALS, 2, lang)} ICP`),
        ),
      onError: (error) => setFeedback(t.error(error.message)),
    });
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
        ) : status.isLoading ? (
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
                {amountText}
              </p>
            </div>
            {claimedAt !== undefined && (
              <p className="text-sm text-muted-foreground">
                {t.lastClaimed(formatDate(claimedAt, lang))}
              </p>
            )}
            {canClaimAt !== undefined ? (
              <p className="text-sm text-muted-foreground">
                {t.nextClaim(formatDate(canClaimAt, lang))}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t.available}</p>
            )}
            {ledgerId && (
              <p className="break-all font-mono text-xs text-muted-foreground">
                {t.ledger(ledgerId)}
              </p>
            )}
          </div>
        )}

        <p className="text-sm text-muted-foreground">{t.manualNote}</p>
        <p className="text-xs text-muted-foreground">{t.testOnly}</p>

        {feedback && (
          <p
            className="callout-info px-3 py-2 text-sm text-foreground"
            aria-live="polite"
            data-ocid="faucet.feedback"
          >
            {feedback}
          </p>
        )}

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
          {enabled && !principal ? (
            <Button
              type="button"
              className="min-h-11"
              onClick={() => login()}
              disabled={loginStatus === "logging-in"}
              data-ocid="faucet.sign_in_button"
            >
              {loginStatus === "logging-in" ? t.signingIn : t.signInAction}
            </Button>
          ) : enabled && canClaim ? (
            <Button
              type="button"
              className="min-h-11 gap-2"
              onClick={claimNow}
              disabled={claim.isPending}
              data-ocid="faucet.claim_button"
            >
              {claim.isPending && (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              )}
              {claim.isPending ? t.claiming : t.claimButton(amountText)}
            </Button>
          ) : enabled && canClaimAt !== undefined ? (
            <p className="self-center text-sm text-muted-foreground">
              {t.cooldown(formatDate(canClaimAt, lang))}
            </p>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
