import { useNavigate } from "@tanstack/react-router";
import { useCallback } from "react";
import { toast } from "sonner";
import { PayToken } from "../../backend";
import {
  type DepositAlert,
  useDepositAlerts,
} from "../../hooks/useDepositAlerts";
import { useDict, useLanguage } from "../../i18n/core/dict";
import type { Lang } from "../../i18n/core/lang";
import { BUY_BTC_TEXT, BUY_ERC20_TEXT } from "../../i18n/pages/buy";
import {
  TTTI_DECIMALS,
  formatPayAmount,
  formatSats,
  formatTtti,
} from "../../lib/token";
import { describeRecordedCause } from "../exchange/mintCause";

const ALERT_DURATION_MS = 10_000;

function amountText(alert: DepositAlert, lang: Lang): string {
  switch (alert.asset) {
    case "ttti":
      return `${formatTtti(alert.amount, TTTI_DECIMALS, lang)} TTTI-T`;
    case "ckbtc":
      return formatSats(alert.amount, "ckBTC", lang);
    case "ckusdt":
      return formatPayAmount(alert.amount, PayToken.ckusdt, lang);
    case "ckusdc":
      return formatPayAmount(alert.amount, PayToken.ckusdc, lang);
    case "cketh":
      return formatPayAmount(alert.amount, PayToken.cketh, lang);
  }
}

/** Symbol of the token a refunded alert returns, for the cause's funds part. */
function symbolOf(alert: DepositAlert): string {
  switch (alert.asset) {
    case "ttti":
      return "TTTI-T";
    case "ckbtc":
      return "ckBTC";
    case "ckusdt":
      return "ckUSDT";
    case "ckusdc":
      return "ckUSDC";
    case "cketh":
      return "ckETH";
  }
}

/**
 * Mounted once in the app layout: announces a Bitcoin or Ethereum (USDT,
 * USDC, ETH) deposit that was delivered or refunded, on every page, once per
 * event id (the toast id and the stored marks both guard repeats). Renders
 * nothing itself; the notification is a sonner toast.
 */
export function DepositAlerts() {
  const t = useDict(BUY_BTC_TEXT);
  const te = useDict(BUY_ERC20_TEXT);
  const { lang } = useLanguage();
  const navigate = useNavigate();

  const onAlert = useCallback(
    (alert: DepositAlert) => {
      const delivered = alert.type === "delivered";
      const amount = amountText(alert, lang);
      const erc20 = alert.channel === "erc20";
      const title = erc20
        ? delivered
          ? te.alertDeliveredTitle
          : te.alertRefundedTitle
        : delivered
          ? t.depositAlertDeliveredTitle
          : t.depositAlertRefundedTitle;
      const description = erc20
        ? delivered
          ? te.alertDeliveredText(amount)
          : `${te.alertRefundedText(amount)} ${te.refundCause(
              describeRecordedCause(alert.cause, symbolOf(alert), lang),
            )}`
        : delivered
          ? t.depositAlertDeliveredText(amount)
          : `${t.depositAlertRefundedText(amount)} ${t.refundCause(
              describeRecordedCause(alert.cause, symbolOf(alert), lang),
            )}`;
      const label = erc20
        ? delivered
          ? te.alertViewHistory
          : te.alertViewDeposit
        : delivered
          ? t.depositAlertViewHistory
          : t.depositAlertViewDeposit;
      toast.success(title, {
        id: alert.id,
        description,
        duration: ALERT_DURATION_MS,
        closeButton: true,
        action: {
          label,
          onClick: () => {
            void navigate({ to: delivered ? "/history" : "/buy" });
          },
        },
      });
    },
    [t, te, lang, navigate],
  );

  useDepositAlerts(onAlert);
  return null;
}
