import { defineSplitDict } from "../core/dict";
import type en from "../split/setup/en";

/**
 * Guided setup flow, sign-in choice dialog and Mint TTI button.
 * Product names (Plug, Internet Identity, Onramper, TTI, ICP) stay identical.
 */
export const SETUP_TEXT = defineSplitDict<typeof en>("setup");
