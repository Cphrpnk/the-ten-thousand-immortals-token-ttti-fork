# TTI v2.4 specification and implementation planning

This directory is the source-of-truth archive for the **Ten Thousand Immortals (TTI) v2.4** protocol specification and the implementation roadmap derived from it.

## Documents

| File | Purpose |
| --- | --- |
| `TTI_Spec_v2.4.pdf` | Authoritative client specification. 30 pages, v2.4, dated 26 November 2026. |
| `TTI_Spec_v2.4.txt` | Searchable text extraction of the PDF. Use the PDF for layout and tables; use the text for grep/search. |
| `TTI_v2.4_ROADMAP.md` | Phase roadmap, workstreams, task list, dependencies, decisions and definition of done. |
| `TTI_v2.4_CONFORMANCE_MATRIX.md` | Full I-01–I-38 invariant matrix, D-01–D-26 launch-default matrix, and T-01–T-66 acceptance-test matrix. |
| `TTI_v2.4_MAINNET_DEPLOYMENT.md` | Mainnet canister IDs, cycle allocation, verified configuration, and launch follow-ups. |

## Integrity

```text
TTI_Spec_v2.4.pdf
  pages:    30
  size:     1,881,870 bytes
  sha256:   db67fba6e2e6e557cd21d707aca0f9b3aeaa171f2dd1b2aeaa3b3b09c5342f27

TTI_Spec_v2.4.txt
  sha256:   99f85644b0da531530719a4fc47672672661e5323b1afce1afe280c98792b794
```

## Status

Planning only. The current repository contains the legacy **TTTI-T / TTTI-P** application. The v2.4 specification describes a **new protocol** with a clean genesis, a different token (**TTI**), a new Global IS liquidity token and a different Reserve/credit/auction architecture.

No v2.4 implementation has been started. The roadmap intentionally separates:

- **NEW** — no equivalent in the current app.
- **MOD** — an existing concept or module that must be substantially redesigned.
- **REUSE** — current code or patterns that can be retained with limited changes.
- **LEGACY** — the current app and historical data, preserved read-only.

## Source hierarchy

1. `TTI_Spec_v2.4.pdf` — authoritative.
2. `TTI_v2.4_CONFORMANCE_MATRIX.md` — complete invariant/default/test checklist.
3. `TTI_v2.4_ROADMAP.md` — execution plan derived from the specification.
4. `IMPLEMENTATION_PLAN.md` — legacy TTTI-T live-parity plan; not the v2.4 target.
