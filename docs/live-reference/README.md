# Live reference

Pinned reference material for the live TTTI-T app. This is a behavioral and
interface reference, not a source-code copy.

## Live deployment

- Frontend: `https://tenthousandimmortals.com`
- Backend: `fagti-kaaaa-aaaap-qu6pq-cai`
- Backend module hash:
  `0xf63e03aa5226b101eefa71e9c1e24a54c6dd6a923e98c7c8083d627edae5238f`
- Caffeine project: `01a147fe-c3d2-769c-8cba-135f4b37dd22`
- II derivation origin:
  `the-ten-thousand-immortals-token-ttti-fork-fork-h4o.caffeine.xyz`

## Captured files

| File | Source |
| --- | --- |
| `backend.did` | `icp canister metadata fagti-kaaaa-aaaap-qu6pq-cai candid:service -e ic` |
| `api-doc.txt` | `icp canister call fagti-kaaaa-aaaap-qu6pq-cai getApiDoc '()' --query -e ic` |
| `api-doc.md` | Decoded `getApiDoc()` text |
| `technical-details.txt` | `getTechnicalDetails()` query |
| `method-diff.md` | Local Candid vs live Candid |

## Live routes

`/`, `/buy-icp`, `/buy`, `/exchange` → `/buy`, `/history`, `/guarantee`,
`/redeem` → `/guarantee`, `/loans`, `/auction`, `/admin`, `/transfer`,
`/wallet`, `/pools`, `/white-paper`.

## Local routes now

`/`, `/buy`, `/exchange` → `/buy`, `/pools`, `/loans`, `/auction`,
`/guarantee`, `/redeem` → `/guarantee`, `/history`, `/admin`, `/transfer`,
`/wallet`, `/white-paper`.

## Counts

- Live backend methods: 238
- Local backend methods: 238
- Missing locally: 0
- Local-only methods: 0
- Record field differences: 0
- Variant key differences: 0

Regenerate the method diff after changing the local Candid:

```bash
node scripts/compare-candid.mjs
```

## Trust boundary

The Candid service and `getApiDoc` are public. A public Caffeine GitHub
export of the frontend and backend source was found at
`https://github.com/Cphrpnk/the-ten-thousand-immortals-token-ttti-fork-fork`
and imported. The deployed module was three methods ahead of that source;
`addLiquidityToPosition`, `addLiquidityAndLend`, and `lendLiquidity` were
reconstructed from the deployed Candid types and `getApiDoc()`, including
partial lending and part-by-part exits. Use the Candid/API reference as a
test oracle, not as a substitute for an audit.
