# 11 — Current integrated workstream status

## Source changes currently present

- Admin navigation grouping and command palette.
- Admin homepage section management and media-slot management.
- Catalogue search, filtering, pagination, safe bulk state changes, CSV export, quality checks and category archive/restore.
- Warehouse-aware inventory filters, movement history and export.
- Purchasing/receiving queue enhancements, supplier tax metadata, notes, receipt validation and async error handling.
- Active-warehouse stock integrity migration.
- Warehouse-level checkout reservation lifecycle migration.
- Checkout and POS idempotency keys and replay protection.
- Reservation commit on order preparation and release/restore on cancellation/expiry.
- Admin order detail visibility for stock reservation records.
- Bounded expiry Edge Function with secret authentication.
- Server-side WhatsApp sender so provider credentials are no longer read by browser code.
- Staff & Access administration enhancement: explicit field selection, staff search, role/status filters, pagination, safe CSV export, self-deactivation protection, administrator protection, optimistic status updates and disclosure of current fixed-role limitations.
- Static validation scripts and migration/staging test documentation.

## Source-level validation

- 113 TypeScript/TSX source files passed TypeScript syntax transpilation with zero syntax diagnostics after the latest WhatsApp integration changes.
- `npm run verify:all-static` passed on 2026-11-15: active-warehouse checks 5/5, reservation contract checks 18/18, server integration checks 15/15, and staff admin checks 14/14.
- All 113 TypeScript/TSX source files pass syntax transpilation with zero diagnostics.
- A consolidated source ZIP is being prepared for the current reservation + WhatsApp source state; packaging and archive integrity must be verified before distribution.

## Validation blocked in this environment

- `npm run typecheck`: cannot resolve React, React Router, Framer Motion, Supabase and related type packages because `node_modules` is not installed.
- `npm run build`: `vite` executable is unavailable because dependencies are not installed.
- `npm run lint`: `eslint` executable is unavailable because dependencies are not installed.
- `npm test`: Deno is unavailable.
- SQL execution: no PostgreSQL client/server or SQL parser is available in this environment.
- Live Supabase/RLS/concurrency: not executed.
- Edge Function deployment: not performed.
- Payment-provider and WhatsApp-provider integration: not tested.

## Release blockers

1. Install dependencies in a Node 24+ environment with network/package-registry access.
2. Run full typecheck, lint, build and test suite.
3. Apply migrations in a disposable staging Supabase project and resolve any PostgreSQL errors.
4. Run the reservation staging matrix in `09-reservation-staging-test-matrix.md`.
5. Deploy and schedule `expire-order-reservations` with `ORDER_RESERVATION_CRON_SECRET`.
6. Deploy `send-whatsapp` with server-only provider secrets; verify feature flag, staff authorization and provider delivery.
7. Complete RLS review and end-to-end checkout/POS/cancel/prepare/expiry tests.
8. Implement a database-enforced granular RBAC model before enabling manager or specialist admin workspaces.
9. Only then prepare a production migration and deployment plan.

## Part 01 — Product strategy and system architecture

- Locked operating model documented: inventory-owned retail.
- Locked fulfilment documented: hybrid internal + configured third-party provider; pickup remains optional and disabled until confirmed.
- Existing React/Supabase application boundaries, route groups, 12 deployable Edge Functions (plus two empty ERPNext placeholder directories), 29 SQL migration files, migration-defined tables, roles and current business workflows mapped.
- Current-vs-target gaps documented, including role/admin route mismatch, COD-only checkout, unverified external delivery, localStorage cart, variant-model gap, campaign/offer boundary and unverified live environment.
- Domain ownership, API/write boundaries, command/error contracts and target event catalogue documented.
- C4-style system context/container diagrams, workflow diagrams, ADRs and open decision register added.
- No application database migration or live provider activation was made as part of Part 01.
- Verification command: `npm run verify:part1-architecture`.
