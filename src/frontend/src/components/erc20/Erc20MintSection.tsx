import { useState } from "react";
import type { Erc20Token, RemainderChoice } from "../../backend";
import { useDict } from "../../i18n/core/dict";
import { BUY_ERC20_TEXT, BUY_MINT_POOL_TEXT } from "../../i18n/pages/buy";
import { DEX_TEXT } from "../../i18n/pages/dex";
import { erc20Descriptor } from "../../lib/erc20";
import { encodeAccountText } from "../../lib/token";
import { FinalMintButton } from "../exchange/FinalMintButton";
import { ZeroBalanceTransferOffer } from "../exchange/ZeroBalanceTransferOffer";
import {
  type MintSourceKind,
  planHeldConversion,
} from "../exchange/mintSources";
import { Erc20ConvertNotice } from "./Erc20ConvertNotice";
import { useErc20Conversion, useErc20MintSources } from "./erc20Mint";

interface Erc20MintSectionProps {
  token: Erc20Token;
  closed: boolean;
  /** Opens the ckUSDT or ckUSDC payment form for a wallet or DEX balance. */
  onUseTokenForm: () => void;
  poolId: bigint | null;
  choice: RemainderChoice;
  /** Null while the typed tolerance is invalid. */
  slippageBps: bigint | null;
}

/** The big Mint button for ck tokens held by the contract, wallet or DEX. */
export function Erc20MintSection({
  token,
  closed,
  onUseTokenForm,
  poolId,
  choice,
  slippageBps,
}: Erc20MintSectionProps) {
  const t = useDict(BUY_ERC20_TEXT);
  const tpool = useDict(BUY_MINT_POOL_TEXT);
  const tdex = useDict(DEX_TEXT);
  const { ckSymbol, payToken } = erc20Descriptor(token);
  const sources = useErc20MintSources(token);
  const conversion = useErc20Conversion(token);
  const [notice, setNotice] = useState<string | null>(null);

  const handleMint = (source: MintSourceKind) => {
    setNotice(null);
    if (source !== "contract") {
      conversion.reset();
      onUseTokenForm();
      return;
    }
    const plan = planHeldConversion({
      held: sources.held,
      poolId,
      choice,
      slippageBps,
    });
    if (plan.kind !== "ready") {
      conversion.reset();
      setNotice(plan.kind === "noPool" ? tpool.noPool : tdex.slippageInvalid);
      return;
    }
    conversion.convert(sources.heldIndexes, plan.params);
  };

  const otherBalance = (sources.wallet ?? 0n) + (sources.dex ?? 0n) > 0n;
  return (
    <FinalMintButton
      token={payToken}
      symbol={ckSymbol}
      sources={sources}
      busyLabel={
        conversion.state.kind === "working" ? t.converting(ckSymbol) : null
      }
      blocked={closed}
      onMint={handleMint}
      notice={
        <>
          {notice !== null && (
            <p
              className="px-1 text-sm text-muted-foreground"
              role="alert"
              data-ocid="exchange.final_mint.notice"
            >
              {notice}
            </p>
          )}
          {sources.held === 0n && otherBalance && (
            <p className="px-1 text-xs text-muted-foreground">
              {t.tokenFormNote(ckSymbol)}
            </p>
          )}
          <Erc20ConvertNotice state={conversion.state} token={token} />
        </>
      }
      offer={
        <ZeroBalanceTransferOffer
          symbol={ckSymbol}
          address={
            sources.principal
              ? encodeAccountText({ owner: sources.principal })
              : undefined
          }
        />
      }
      ocidPrefix="exchange.final_mint"
    />
  );
}
