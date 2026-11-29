import { defineSplitDict } from "../core/dict";
import type en from "../split/chainAudit/en";

/**
 * Public chain audit on the history page (components/history/ChainAuditPanel).
 * The whole check runs in the browser. Block numbers and hashes are passed in
 * already formatted. English is authoritative.
 * Split per language: src/i18n/split/chainAudit/<lang>.ts.
 */
export const CHAIN_AUDIT_TEXT = defineSplitDict<typeof en>("chainAudit");
