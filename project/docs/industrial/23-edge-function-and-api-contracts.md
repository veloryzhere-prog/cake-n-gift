# Part 02.2 — Edge Functions and API Contracts

## 1. Existing deployable Edge Functions

The repository currently contains 12 directories with an `index.ts` entrypoint:

| Function | Purpose | Authentication/deployment note |
|---|---|---|
| `admin-auth` | Admin access-code flow and session bootstrap | `verify_jwt = false`; performs its own access-code and account checks |
| `developer-auth` | Developer access-code flow | `verify_jwt = false`; performs its own access-code checks |
| `place-order` | Customer order placement | JWT required; server validates checkout and invokes transactional database operations |
| `cancel-order` | Customer order cancellation | JWT required; ownership/eligibility must be verified server-side |
| `assign-order` | Delivery assignment | JWT required; validates caller/staff and delivery staff |
| `update-order-status` | Staff order lifecycle transition | JWT required; calls transactional status RPC |
| `get-delivery-orders` | Delivery workspace order data | JWT required; delivery scoping must be preserved |
| `get-billing-orders` | Finance/billing order data | JWT required; access must remain role-scoped |
| `create-staff` | Staff account creation | JWT required; server-side caller authorization and admin client use |
| `fetch-product-metadata` | Product metadata lookup/import helper | JWT required; request validation and remote metadata constraints |
| `expire-order-reservations` | Scheduled reservation expiry | `verify_jwt = false`; requires trusted scheduler secret header and service-role key |
| `send-whatsapp` | Server-side WhatsApp provider invocation | JWT required; checks active staff and feature flag; provider token stays server-side |

Two additional directories named `erpnext-health` and `erpnext-store-api` are empty placeholders, not deployable functions. Do not describe ERPNext as integrated.

## 2. Shared import-map correction

All 12 deployable functions are now configured in `supabase/config.toml` to use the shared `./deno.json` import map. This map resolves `@supabase/supabase-js` to the exact version already recorded in `supabase/deno.lock` (`2.57.4`).

Before Part 02, `developer-auth` pointed to `./supabase/deno.json`, unlike the other functions. The shared path is now consistent. The reservation worker and WhatsApp sender previously imported `@supabase/supabase-js` from an unpinned `esm.sh` `@2` URL; they now use the same pinned bare import.

The browser app is separately locked to `@supabase/supabase-js` `2.112.3` in `package-lock.json`. The Deno runtime pin is older. This was intentionally not upgraded without Deno/network access to regenerate `deno.lock` and run Edge Function typechecks/deploy tests. SDK alignment is an explicit follow-up, not silently assumed.

## 3. Shared HTTP contract

New file: `supabase/functions/_shared/http.ts`.

Exports:
- `createRequestId()` — server-generated request correlation ID.
- `jsonResponse()` — JSON response with `Cache-Control: no-store`, `X-Request-ID`, and additive `request_id` body field.
- `errorResponse()` — compatible error response with a string `error`, plus `code`, `retryable`, and `request_id`.
- `corsHeaders()` and `preflightResponse()` — explicit origin-list CORS support.
- `parseJsonObject()` — bounded request-body reader, JSON parser and object-shape validator.
- `parseAllowedOrigins()` — validates an `APP_ORIGINS` comma-separated origin list and requires HTTPS except for localhost/127.0.0.1.

### Compatibility guarantee

Existing browser code reads `body.error` as a string. The helper preserves this field. New metadata is additive. The browser helper `getFunctionErrorMessage()` remains exported with its existing signature; `getFunctionErrorDetails()` adds access to error code, request ID and retryability.

### New error body

```json
{
  "error": "A safe message for the caller.",
  "code": "VALIDATION_FAILED",
  "retryable": false,
  "request_id": "server-generated-uuid"
}
```

Never return SQL errors, stack traces, provider tokens, service-role keys, internal filesystem paths or private data in public errors.

## 4. Functions migrated to the shared helper

### `send-whatsapp`

- Shared request ID and error contract.
- CORS origin allow-list from server secret `APP_ORIGINS`.
- Request JSON body limited to 8 KiB.
- Keeps JWT validation, active-staff validation and feature-flag check.
- Keeps the provider token server-side.
- Requires the configured provider endpoint to use HTTPS.
- Uses bounded provider timeout.
- Logs provider status/error type and request ID, not the message body or complete phone number.
- Keeps the legacy `success` field and string error compatibility.

`APP_ORIGINS` must be set as a Supabase Edge Function secret to the exact browser origins allowed to call the function, comma-separated. If no origins are configured, browser CORS access fails closed. This is deliberate; CORS is not a substitute for JWT and staff authorization.

### `expire-order-reservations`

- Shared request ID and error contract.
- Bounded JSON body parsing (4 KiB).
- Empty body remains valid and defaults batch limit to 100.
- Batch limit must be a JSON number, integer 1–500.
- Keeps `ORDER_RESERVATION_CRON_SECRET` constant-time comparison.
- Keeps service-role RPC call to `expire_stale_order_reservations`.
- No browser CORS is added because this is a server-to-server scheduled worker.

## 5. API command requirements

Every future mutation command must define:

- Authenticated actor or trusted service identity.
- Required permission.
- Target resource and ownership rule.
- Validated input schema and maximum body size.
- Idempotency behaviour for retryable mutations.
- Expected state/version for concurrency-sensitive changes.
- Success response contract.
- Safe error code/message and request ID.
- Audit requirement.

Never trust browser-supplied customer IDs, staff roles, ownership, unit prices, final totals, stock availability, refund status or delivery status.

## 6. Query/read rules

- Use explicit `.select(...)` field lists rather than `select('*')` in administrative/customer data paths where practical.
- Paginate potentially large tables.
- Apply server-side filtering and authorization; client-side filters are presentation, not access control.
- Separate user-facing public reads from staff-only reads.
- Do not expose internal purchase cost, supplier private details or staff contact information to customers.

## 7. Remaining API standardization work

The shared helper is adopted by the WhatsApp sender and reservation expiry worker as the first two reference functions. Other Edge Functions still have their own response construction and validation. Migrate them in small batches while preserving each frontend's existing response shape and tested business semantics. Do not mass-rewrite all 12 functions in one pass.

## 8. Verification limitation

Static checks verify that each function has the common import map and that the two migrated functions use the shared helper. Deno type checking, local Edge Runtime invocation, JWT validation, CORS browser preflight, provider delivery and live Supabase function logs still require a Deno-enabled staging environment.
