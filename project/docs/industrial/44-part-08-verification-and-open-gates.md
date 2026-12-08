# Part 08 — Verification and Open Gates

## Static verification

Run `npm run verify:part8` for Part 08 structural checks and `npm run verify:all-static` for the cumulative project checks through Part 08. Run `npm run verify:edge-syntax` for syntax-only validation of Edge Function TypeScript.

The pgTAP suite is `supabase/tests/part_08_delivery_logistics.test.sql`. It requires a staging PostgreSQL/Supabase database with pgTAP and the previous approved migrations applied. It was not executed by static source validation.

## Required staging tests

- Active zone quote, non-matching postal code, minimum basket and free-delivery threshold.
- Shipment creation for eligible orders; rejection for ineligible states; duplicate update rules.
- HTTPS-only tracking URL validation and bounded fields.
- Customer A cannot read Customer B's shipment or tracking events.
- Delivery operator can only read/report/complete orders assigned to that operator.
- Delivery operator cannot manage zones or resolve exceptions.
- Fulfilment manager can manage zones, shipment metadata and exception resolution.
- Duplicate proof submission fails safely; delivery proof and order status commit atomically.
- Public tracking events update the customer's timeline; private events remain hidden.
- Existing order assignment and COD order creation continue to work.

## Known integration gates

- No database migration has been applied to a hosted environment as part of this source task.
- `delivery_quote_for_postcode` is integrated into checkout display and the order-placement Edge Function independently recomputes trusted product subtotal and enforces the selected active zone. With no active zones, legacy radius and fee settings remain the fallback.
- Carrier API credentials/webhooks, courier label purchase, GPS tracking and delivery capacity allocation are not configured.
- Proof-photo storage bucket, upload policy, retention and privacy review are not configured. Only a private object-path reference is supported by the schema.
- No dependency-backed Vite build or full TypeScript typecheck should be inferred from source-level tests. Run these in the project's supported Node/dependency environment before release.
