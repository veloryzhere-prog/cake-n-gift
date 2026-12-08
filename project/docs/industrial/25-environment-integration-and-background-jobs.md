# Part 02.4 — Environments, Integrations and Background Processing

## 1. Environment separation

The repository currently contains a Supabase `project_id` value in `supabase/config.toml` (`vgxdfjlqstpbtezxmxtq`) and a public `.env.example` template. This source value is not proof that the project is the intended production environment.

Maintain separate configuration for:
- Local development.
- Disposable database/test environment.
- Shared staging.
- Production.

Never allow a local/test client to silently fall back to a production database. Before a deployment, compare the actual Supabase URL/project reference, environment, storage buckets and Edge Function secrets.

## 2. Browser and Edge Function secrets

Browser-visible values:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_ANON_KEY` (or publishable key compatible with the project's configuration)
- Other intentionally public store values only.

Server-only Supabase Edge Function secrets include:
- `SUPABASE_SERVICE_ROLE_KEY`
- `WHATSAPP_PROVIDER_URL`
- `WHATSAPP_PROVIDER_TOKEN`
- `ORDER_RESERVATION_CRON_SECRET`
- `APP_ORIGINS`
- Future payment/delivery provider credentials after vendor selection.

Never put service-role keys, provider secrets or cron secrets into `VITE_` variables, committed `.env` files or customer-visible settings.

`APP_ORIGINS` is a comma-separated list of exact allowed web origins for the WhatsApp Edge Function. Use complete origins only (scheme + host + optional port), not URL paths. Use HTTPS outside local development. Configure the exact staging and production domains through the Supabase secret manager.

## 3. Edge Function dependency management

The repository now uses the shared `supabase/deno.json` import map for all 12 deployable functions and the existing `supabase/deno.lock` pin of `@supabase/supabase-js` 2.57.4. The browser uses a separate npm lock entry at 2.112.3. This version drift is recorded for follow-up; it was not changed without Deno lock regeneration and Edge Runtime testing.

The Supabase CLI configuration docs state that per-function `import_map` selects the Deno import map for that function. All current deployable functions explicitly point to `./deno.json` relative to the Supabase project configuration directory. Continue to use the generated/configured import map rather than mixing unpinned CDN imports and bare imports.

## 4. Current integrations

| Integration | Repository state | Operational status |
|---|---|---|
| Supabase Auth | Existing client and Edge Functions | Live environment not verified in Part 02 |
| PostgreSQL/PostgREST | Existing migrations, RLS and RPCs | Full staging migration execution pending |
| Supabase Storage | Existing media bucket and policies | Live access not verified |
| WhatsApp | Server-side `send-whatsapp` function | Not deployed or tested with real provider; requires server secrets and `APP_ORIGINS` |
| Reservation expiry | `expire-order-reservations` worker | Source exists; scheduler deployment and schedule not verified |
| Online payments | No verified provider adapter; current checkout is COD-only | Must remain disabled until complete provider/webhook/reconciliation implementation |
| Third-party delivery | No verified provider adapter | Must remain inactive until selected and end-to-end tested |
| ERPNext | Two empty placeholder directories exist | Not integrated |

## 5. Background processing target

Current scheduled/async work includes the reservation expiry worker. Additional jobs may be introduced when needed:
- Expired stock reservation processing.
- Campaign start/end publication.
- Low-stock notifications.
- Notification retry.
- Payment reconciliation.
- Delivery status reconciliation.
- Report generation.

Each job needs:
- Trusted invocation/authentication.
- Bounded batch size.
- Idempotency.
- Timeouts.
- Retry and backoff limits.
- Failure visibility.
- Safe structured logs.
- A documented schedule and time zone.

Do not call a worker active merely because an Edge Function file exists. It must be deployed, have its secrets configured, be scheduled through a trusted mechanism and pass an observed execution test.

## 6. Event architecture status

Part 01 documented a target event catalogue, but the repository does not yet implement a general transactional outbox/event bus. Do not publish events from an in-memory callback after a committed database transaction when losing the event would create a business inconsistency. For future reliable async flows, design an outbox or durable queue with transactional write, consumer idempotency and bounded retries.

No outbox or queue migration was added in Part 02 because it would create new persistent infrastructure before the existing ordered migration chain has been executed in staging.

## 7. Supabase CLI deployment guard

The Supabase changelog dated November 4, 2026 records a CLI v3 breaking change: the CLI is local by default and confirms hosted changes. Pin the CLI version in team CI or explicitly select local/remote targets after checking the installed version's `--help`. Do not use an ambiguous command that might target an unintended database.

For any new migration:
1. Generate the migration using the installed CLI command discovered through `supabase --help`.
2. Inspect the generated filename and SQL.
3. Reset/test against disposable local/staging database.
4. Compare local and remote migration history.
5. Backup meaningful staging/production data.
6. Apply only to the explicitly selected environment.
7. Verify objects and application behaviour.

## 8. External references

- Supabase CLI configuration: https://supabase.com/docs/guides/local-development/cli/config
- Supabase database migration workflow: https://supabase.com/docs/guides/deployment/database-migrations
- Supabase database function security: https://supabase.com/docs/guides/database/functions
- Supabase Edge Function error handling: https://supabase.com/docs/guides/functions/error-handling
- Supabase breaking-change changelog: https://supabase.com/changelog?types=breaking-change
