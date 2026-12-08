# The Daily Shop

The Daily Shop is an existing React + TypeScript + Vite commerce application backed by Supabase. The current source includes a customer storefront, admin console, delivery portal, developer control centre, SQL migrations and Supabase Edge Functions.

## Local development

Requirements:
- Node.js 24 or later (the locked ZXing dependency declares Node >=24).
- npm.
- A configured Supabase project for authentication, database, storage and Edge Functions.
- Deno for the repository's existing Edge Function/unit test command.

1. Install dependencies:

   ```bash
   npm ci
   ```

2. Copy `.env.example` to `.env.local` and enter the public Supabase project URL and anon/publishable key for the intended environment. Never put a Supabase service-role key, payment secret, or WhatsApp provider token in a `VITE_` variable or browser environment. Set `WHATSAPP_PROVIDER_URL` and `WHATSAPP_PROVIDER_TOKEN` only as Supabase Edge Function secrets when the provider integration is configured.

3. Start the Vite development server:

   ```bash
   npm run dev
   ```

4. Run source checks:

   ```bash
   npm run typecheck
   npm run lint
   ```

5. Run the test suite in a Deno-enabled environment:

   ```bash
   npm test
   ```

6. Create a production build:

   ```bash
   npm run build
   ```

## Supabase safety

- Never commit `.env`, `.env.*`, service-role keys, CLI local-access files, tokens or private provider credentials.
- Keep local, staging and production projects separate.
- Review the complete ordered migration chain and back up the target database before applying changes.
- Deploy Edge Functions only after reviewing their environment variables, JWT settings and caller authorization.
- Do not enable a payment method in the storefront until its real provider integration, webhook verification and reconciliation path have passed staging tests.

## Current industrial project direction

The Daily Shop 2.0 architecture is inventory-owned retail with hybrid fulfilment, developed admin-first. Existing modules are to be preserved and strengthened, not skipped or replaced. See `docs/industrial/` for the repository audit, admin-first plan, priority register, work breakdown, catalogue, inventory, purchasing, reservation lifecycle, staging test matrix, server-side WhatsApp hardening and current workstream status.

## Current implementation status

The latest source includes the cumulative Parts 01–08 work: admin-first control centre and RBAC; catalogue, variants and collections; multi-warehouse inventory, procurement, stock counts and lot traceability; payment-attempt and Razorpay webhook foundations; and delivery zones, shipment records, customer-visible delivery events, proof-of-delivery metadata and delivery-exception workflows. Part 08 adds the admin delivery workspace, delivery-partner completion/exception forms, customer tracking timeline, postal-code fee/ETA quote and server-side revalidation of active delivery zones during order placement. See `docs/industrial/43-part-08-delivery-and-logistics.md` and `44-part-08-verification-and-open-gates.md` for scope and outstanding gates.

`npm run verify:all-static` currently passes all cumulative source checks through Part 08. TypeScript/TSX syntax transpilation covers the current source tree. A dependency-backed typecheck, ESLint run, Vite production build, PostgreSQL/pgTAP execution, live Supabase RLS and Edge Function tests, real carrier integration and deployment remain separate release gates. No hosted database has been migrated and no production data has been changed by this source implementation.


## Latest inventory integrity work

An additive migration candidate, `20261115103000_active_warehouse_inventory_integrity.sql`, now restricts checkout and POS stock checks/allocation to active warehouses and synchronizes the existing `products.stock` compatibility aggregate to active-warehouse balances. See `docs/industrial/07-active-warehouse-stock-integrity.md` for the source findings, design choices and staging acceptance tests. These migrations have not been applied to any live database. The reservation worker must be deployed, assigned the `ORDER_RESERVATION_CRON_SECRET`, and invoked by a trusted scheduler before automatic reservation expiry is active. Read `docs/industrial/08-integrated-inventory-reservation-lifecycle.md` and `docs/industrial/09-reservation-staging-test-matrix.md` before applying the reservation migration in staging.

## Reservation lifecycle validation

Run source-level static checks with:

```bash
npm run verify:commerce
```

This validates expected source contracts and basic SQL lexical balance only. It does not execute PostgreSQL, run Deno functions, or replace the staging test matrix.

## Server-side WhatsApp integration

The browser helper now invokes the JWT-protected `send-whatsapp` Edge Function. Configure `WHATSAPP_PROVIDER_URL` and `WHATSAPP_PROVIDER_TOKEN` through the Supabase secret manager, and enable the existing `whatsapp` feature flag. Do not configure either credential as a `VITE_` variable. The Edge Function checks the caller's active staff role, validates HTTPS and records a minimal audit event. The function is not yet deployed or verified against a live provider.

Run all source-level static checks with:

```bash
npm run verify:all-static
```

This runs the active-warehouse migration checks, inventory reservation contract checks and server-side integration checks.

## Part 01 — Product strategy and system architecture

Part 01 is documented from the existing repository. It locks the inventory-owned retail model, hybrid fulfilment model and admin-first delivery sequence; maps current route groups, Supabase boundaries, domains, data ownership, workflows and contracts; and records current-vs-target gaps and architecture decisions. Start at `docs/industrial/19-part-01-architecture-index.md`. Run `npm run verify:part1-architecture` for the document/source-anchor check. This is a static architecture-document check, not a live database or deployment test.

## Part 02 — Database and Backend Foundation

Part 02 establishes database migration governance, existing schema/data ownership, Edge Function/API contracts, request correlation and environment/secret boundaries. It adds the shared Edge Function helper at `supabase/functions/_shared/http.ts`, applies the shared pinned Deno import map to all 12 deployable functions, corrects the developer-auth import-map path, and adopts the new HTTP contract in the WhatsApp and reservation-expiry functions. The browser helper now exposes structured Edge Function error metadata while preserving the existing `getFunctionErrorMessage` API.

Part 02 intentionally adds **no database migration**: the ordered 29-file chain has not yet been executed against a disposable staging Supabase project. See `docs/industrial/21-part-02-database-backend-foundation-index.md` through `26-part-02-acceptance-and-open-blockers.md` for source-derived schema inventory, migration governance, API contracts, security policy, environment requirements and open validation gates.

Run:

```bash
npm run verify:migrations
npm run verify:backend-foundation
npm run verify:edge-syntax
npm run verify:part2-docs
npm run test:http-contract
npm run verify:part2
npm run verify:all-static
```

See `docs/industrial/27-part-02-delivery-and-verification.md` for the complete delivery record and explicit validation blockers.

These are static source/configuration checks, not PostgreSQL execution, Deno typechecking, Edge Function deployment or live integration tests. Set `APP_ORIGINS` as a Supabase Edge Function secret before deploying `send-whatsapp`; it is an exact comma-separated list of allowed origins. Never expose it or other provider/service secrets via `VITE_` variables.

## Part 03 — Identity, Administration and Permissions

Part 03 adds a database-backed staff RBAC layer while preserving existing `staff.role` values and Supabase Auth identities. The additive migration `20261116100000_staff_rbac_and_access_control.sql` introduces a permission catalogue, named access roles, staff role assignments, per-staff allow/deny overrides, approval requests, authorization RPCs and permission-specific RLS policies. It maps legacy staff roles without rewriting the legacy column and protects owner/system-administrator boundaries.

The application now includes an access-control workspace, approval centre, permission-aware admin navigation and route gates, database-backed delivery/developer access checks, and permission checks in sensitive Edge Functions. Existing commerce and inventory source files from the latest Part 02 archive are retained.

**Important:** approval records currently record a decision only; they do not execute the underlying refund, price, stock or staff transaction. The RBAC migration has not been applied to a live database. Review the legacy `admin` → `owner` backfill in staging: every current legacy admin is mapped to owner until the business owner reviews the result.

Start at `docs/industrial/28-part-03-rbac-and-access-control-index.md`; documents 29–33 cover schema, staff operations, route/API authorization, approval/audit governance and deployment gates.

Run `npm run verify:part3` and `npm run verify:all-static`. These are static source checks only; they do not execute PostgreSQL, validate live RLS/JWT behavior, typecheck or deploy Supabase Edge Functions, or establish production acceptance. Apply the migration only after the staging checklist in document 33.


## Part 08 — Delivery & Logistics

Part 08 adds postal-code delivery zones and fee/ETA quotes; server-side zone revalidation against trusted catalogue prices; one shipment record per order; customer-visible tracking events; private proof-of-delivery metadata; delivery exception reporting/resolution; and admin, customer and delivery-partner UI integration. The additive migration is `supabase/migrations/20261117190000_part_08_delivery_logistics.sql`. Run `npm run verify:part8` and `npm run verify:all-static`. Apply the migration only in a staging environment after reviewing the existing remote migration history; then run `supabase/tests/part_08_delivery_logistics.test.sql` with pgTAP installed. Carrier webhooks, label purchasing, GPS streaming and proof-photo storage remain unconfigured integrations.


## Parts 09–10 — Marketing and Visual Storefront Studio

Parts 09–10 are implemented as an additive source increment on the cumulative Part 08 baseline. The campaign workspace now includes supported placements, campaign goals, scheduled creative fields, on-site audience presets, mobile assets, alt text and initial impression/click/CTR reporting. Real discounts remain owned by the existing Offers/Coupons and checkout validation path; campaign copy is informational only. See `docs/industrial/45-part-09-marketing-campaigns.md`.

The canonical **Storefront Studio** is available at `/admin/homepage` and `/developer/homepage`. It has a three-panel editor, same-origin preview of the real storefront renderer, click-to-edit selection, responsive desktop/tablet/mobile previews, section move/hide/add/remove actions, safe content/style controls, a media-slot picker, undo/redo, local recovery, version history and restore-as-draft. Draft save, review, approval and publish use permission-checked CMS RPCs. The old `homepage_sections` public read path is retained for storefront compatibility, but direct browser writes are revoked so only the publisher can change the live homepage. See `docs/industrial/46-part-10-storefront-studio.md`.

The new additive migration is `supabase/migrations/20261117200000_part_09_10_growth_storefront_studio.sql`; its pgTAP source is `supabase/tests/part_09_10_growth_storefront_studio.test.sql`. Run `npm run verify:part9-10` or `npm run verify:all-static` for static source checks. The current Part 09–10 verifier reports 38/38 checks passing, and a syntax parser pass checked 127 TypeScript/TSX files with 0 syntax parse errors.

**Release gate:** the migration and pgTAP suite have not been executed against PostgreSQL/Supabase. The working environment also lacks usable Vite/ESLint/React type dependencies, so the production build, typecheck and lint could not be completed. The locked ZXing library requires Node 24+, while the validation container runs Node 22.16.0. Stage and verify the migration with real role JWTs, run browser acceptance at the specified breakpoints, and complete dependency-backed checks in Node 24+ before deployment. Multi-page content, drag-and-drop, crop/focal-point editing, publication scheduling, full campaign version approvals and downstream purchase attribution remain follow-up scope; do not treat the source increment as production deployed. See `docs/industrial/47-part-09-10-verification-and-open-gates.md`.
