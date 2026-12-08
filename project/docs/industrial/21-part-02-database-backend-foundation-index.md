# Part 02 — Database and Backend Foundation

**Project:** The Daily Shop 2.0  
**Parent:** VELORYZ  
**Status:** Source-level foundation implemented; PostgreSQL and Edge Runtime verification pending.

## Scope

Part 02 establishes migration governance, database ownership rules, shared Edge Function HTTP contracts, import-map consistency, error correlation, request-body bounds, environment separation and repeatable static validation. It preserves the existing React/Vite + Supabase modular application and the existing RPC names.

## Documents

| Document | Purpose |
|---|---|
| `22-database-governance-and-schema-inventory.md` | Existing schema, migration inventory, ownership, migration safety and known historical debt |
| `23-edge-function-and-api-contracts.md` | Function inventory, shared HTTP contract, request validation and client compatibility |
| `24-data-access-security-and-function-governance.md` | RLS, RPC, SECURITY DEFINER and privileged access rules |
| `25-environment-integration-and-background-jobs.md` | Supabase environments, import maps, secrets, jobs and provider configuration |
| `26-part-02-acceptance-and-open-blockers.md` | Implemented scope, verification, limits and remaining gates |

## Current source inventory

The repository contains **29 SQL migration files** and **12 deployable Edge Functions**. Part 02 does not rename or rewrite the historical migration chain.

## Source changes in Part 02

- Added `supabase/functions/_shared/http.ts` with request IDs, compatible JSON/error responses, CORS allow-list construction, preflight handling, and bounded JSON-object parsing.
- Standardized all 12 deployable Edge Functions on the repository's existing pinned `supabase/deno.json` import map.
- Corrected the `developer-auth` import-map path and removed mixed `esm.sh` Supabase SDK imports from the reservation worker and WhatsApp sender.
- Updated `send-whatsapp` and `expire-order-reservations` to use the shared HTTP/error/request-validation contract while preserving existing error string fields.
- Updated the browser Supabase helper to expose structured Edge Function error details while preserving the existing `getFunctionErrorMessage` API.
- Added migration and backend-foundation static verification scripts and npm commands.

## Deliberately not done

- No SQL migration was added in Part 02. The existing migration chain has not yet been run against a disposable PostgreSQL/Supabase staging database, and schema changes are not justified until that baseline is executable.
- No hosted database was queried or modified.
- No Edge Function was deployed.
- No payment, delivery or WhatsApp provider was activated.
- No general event-outbox or queue schema was added; Part 01 records those as target architecture, not current capability.

## Exit gate

Part 02 is ready for source review when its static checks pass. It is not operationally accepted until the ordered migration chain is reset on a disposable staging project, Edge Functions type-check and deploy, RLS/privileges are inspected in PostgreSQL, and the integration test matrix passes.

## Delivery and verification record

See [Part 02 delivery and verification](27-part-02-delivery-and-verification.md) for the exact source changes, static test results, environment blockers and required staging acceptance steps.
