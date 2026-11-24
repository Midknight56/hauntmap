# Proof: the public-entry-audit power

On 24 November 2026, on one Windows PC with Node 24.19.0 and Kiro CLI 3.4.0:

1. `pnpm build:mcp` wrote `packages/hauntmap-mcp/dist/public-entry-audit.js`.
2. A throwaway folder held only a copy of `public/demo/manor/before/src`. `HAUNTMAP_AUDIT_DIST` named the built server and `HAUNTMAP_WORKSPACE` named that folder.
3. `kiro-cli powers install power\public-entry-audit` printed `Installed power "public-entry-audit"`.
4. One headless chat, run in that folder, asked for a public entry audit of `src/config/index.ts` in plain words. The log shows `[tool] @public-entry-audit/public-entry-audit/audit_public_entry` and then `[tool] status: Completed`. The exit code was 0.
5. `kiro-cli powers uninstall public-entry-audit` removed the power again.

The answer lists 6 imports that reach past the entry and 1 that uses it:

| Route | Target in `src/config/` | Caller and line in `src/` |
| --- | --- | --- |
| reaches past the entry | `env.ts` | `notifications/mailer.ts:3`, `payments/gateway.ts:1` |
| reaches past the entry | `flags.ts` | `orders/discounts.ts:1` |
| reaches past the entry | `limits.ts` | `orders/cart.ts:3`, `orders/shipping.ts:1`, `payments/fees.ts:1` |
| uses the entry | `index.ts` | `shared/logger.ts:1` |

These are the same seven rows as the import records in `public/demo/manor/before/expected.json`, and the same rows `tests/kiro/public-entry-audit.test.ts` checks. The full log is `session-output.txt`.

Limits: one session on one sample folder. The answer also reports one scan warning without naming its file; the sample holds one import that does not resolve (`src/catalog/search.ts` line 2, `./synonyms`, listed in `expected.json`).
