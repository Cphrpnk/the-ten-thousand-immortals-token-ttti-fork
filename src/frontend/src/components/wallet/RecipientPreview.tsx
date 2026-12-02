import { Landmark } from "lucide-react";
import type { Account } from "../../backend";
import { useV24Config } from "../../hooks/useV24";
import { useDict } from "../../i18n/core";
import { WALLET_TEXT } from "../../i18n/pages/wallet";
import { subaccountHex } from "../../lib/token";
import { appAccountLabel } from "./recipientAccount";

/** Decoded recipient (owner, sub-account, app-account label) shown before sending. */
export function RecipientPreview({ account }: { account: Account }) {
  const t = useDict(WALLET_TEXT);
  const config = useV24Config();
  const ownerText = account.owner.toText();

  let label = appAccountLabel(account, config?.canisters["dex-core"], [], t);
  if (!label && config) {
    if (ownerText === config.canisters["reserve-core"]) {
      label = "TTI Reserve Core";
    } else if (ownerText === config.canisters["lending-core"]) {
      label = "TTI Lending Core";
    }
  }

  const sub = account.subaccount;
  const hasSub = !!sub && sub.some((b) => b !== 0);

  return (
    <div
      className="flex flex-col gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-xs"
      aria-live="polite"
      data-ocid="wallet.send_recipient_preview.panel"
    >
      <p className="font-medium text-muted-foreground">
        {t.recipientPreviewTitle}
      </p>
      {label && (
        <p
          className="inline-flex items-center gap-1.5 self-start rounded-md border border-primary/40 px-2 py-0.5 text-primary"
          data-ocid="wallet.send_recipient_preview.app_account"
        >
          <Landmark className="h-3.5 w-3.5 shrink-0" aria-hidden />
          {label}
        </p>
      )}
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">
        <dt className="text-muted-foreground">{t.recipientOwner}</dt>
        <dd className="break-all font-mono text-foreground">
          {account.owner.toText()}
        </dd>
        <dt className="text-muted-foreground">{t.recipientSubaccount}</dt>
        <dd
          className="break-all font-mono text-foreground"
          data-ocid="wallet.send_recipient_preview.subaccount"
        >
          {hasSub && sub ? subaccountHex(sub) : t.recipientDefaultSub}
        </dd>
      </dl>
    </div>
  );
}
