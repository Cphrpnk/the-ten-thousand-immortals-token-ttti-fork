import { defineSplitDict } from "../core/dict";
import type en from "../split/whitePaper/en";

/** White paper page header. The specification itself is the TTI PDF. */
export const WHITE_PAPER_TEXT = defineSplitDict<typeof en>("whitePaper");
