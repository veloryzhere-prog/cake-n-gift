# Part 02 — Acceptance, Verification and Open Blockers

## 1. Delivered in source

- [x] Existing 29-migration source inventory documented.
- [x] 37 source-declared table names grouped by business domain.
- [x] 35 source-declared SQL function names counted by static extraction.
- [x] Legacy migration filename exceptions recorded without renaming files.
- [x] Duplicate historical SKU uniqueness enforcement identified for future staging review.
- [x] New migration naming and transaction policy documented and statically checked.
- [x] All 12 deployable Edge Functions explicitly use the common Deno import map.
- [x] Incorrect `developer-auth` import-map path normalized.
- [x] Mixed unpinned esm.sh Supabase imports removed from two functions.
- [x] Shared Edge HTTP/error/validation helper added.
- [x] WhatsApp and reservation-expiry functions migrated to the shared helper.
- [x] Request correlation ID added to those function responses.
- [x] Browser helper expanded to expose code/request ID/retryability while preserving its old API.
- [x] npm verification scripts registered.
- [x] Database security and environment governance documented.

## 2. Source verification commands

```bash
npm run verify:migrations
npm run verify:backend-foundation
npm run verify:part1-architecture
npm run verify:all-static
```

These commands use Node built-ins and check source/configuration contracts. They are not PostgreSQL parsers, Deno typechecks, browser tests or live integration tests.

## 3. Static results at Part 02 implementation

- Migration governance script: 33 passed, 0 failed, 9 review warnings.
- Backend foundation script: 37 passed, 0 failed.
- Warnings identify existing SECURITY DEFINER functions requiring function-by-function review and the two historical eight-digit migration filenames.

Counts may increase when checks are expanded; the scripts report current totals when run.

## 4. Important source changes

| Path | Change |
|---|---|
| `supabase/functions/_shared/http.ts` | Shared JSON response, error metadata, request ID, CORS and bounded JSON validation |
| `supabase/functions/send-whatsapp/index.ts` | Shared helper adoption, allow-list CORS, request-size bound, error codes |
| `supabase/functions/expire-order-reservations/index.ts` | Shared helper adoption, bounded body parsing and request IDs |
| `supabase/config.toml` | Shared import map explicitly applied to 12 deployable functions |
| `src/lib/supabase.ts` | Clear public-config validation and structured Edge Function error extraction |
| `scripts/verify-migration-governance.mjs` | Historical baseline and new migration policy checks |
| `scripts/verify-backend-foundation.mjs` | Import-map, error contract and helper adoption checks |
| `package.json` | Part 02 verification commands and expanded static suite |
| `.env.example` | Server-secret boundary documentation |

## 5. Outstanding operational blockers

1. Install project dependencies under the README's supported Node 24+ environment with package registry access.
2. Install/use the Deno runtime to type-check all Edge Functions and run Deno tests.
3. Validate the shared import map using the installed Supabase CLI.
4. Execute all 29 migrations on a disposable staging Supabase/PostgreSQL project.
5. Inspect the final `pg_policies`, grants, function owners, `prosecdef`, `proconfig` and EXECUTE privileges.
6. Resolve historical duplicate SKU uniqueness enforcement after verifying actual staging/remote state.
7. Review existing SECURITY DEFINER functions and plan safe hardening migrations.
8. Configure exact `APP_ORIGINS` Edge Function secret before deploying `send-whatsapp`.
9. Deploy/schedule the reservation expiry worker and verify an actual run.
10. Run function integration tests against staging with real JWT roles and negative authorization scenarios.
11. Align Deno/browser Supabase SDK versions only after lock regeneration and regression tests.
12. Keep online payments and third-party delivery disabled until real provider implementations pass staging.

## 6. Explicit non-claims

- No SQL migration was executed in Part 02.
- No live Supabase database was queried or modified.
- No Edge Function was deployed.
- No third-party provider was connected.
- No Deno runtime typecheck or PostgreSQL execution test was performed.
- The `project_id` in `supabase/config.toml` has not been independently confirmed as production.

## 7. Part 02 exit gate

Source/backend conventions are established, and static checks pass. Operational exit remains open until the full migration chain executes in staging, security grants/policies are verified in PostgreSQL, and all 12 Edge Functions compile and pass invocation tests under intended identities.
