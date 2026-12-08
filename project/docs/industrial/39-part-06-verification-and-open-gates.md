# Part 06 — Verification & Open Gates

## Static verification

Run `npm run verify:part6` and `npm run verify:all-static`.

The Part 06 verifier checks that the migration is additive; count creation snapshots the selected warehouse; line entry is permission-gated; finalization requires complete counts, locks the count and products, updates balances, emits ledger movements and an audit record; stock count tables use RLS; supplier metadata is bounded; lot traceability and expiry indexes exist; the reorder view is security-invoker; and prior warehouse, procurement, reservation and catalogue code remains present.

## Not represented as completed

- SQL execution / pgTAP against a live or disposable Postgres instance.
- Supabase deployment, Edge Function deployment, or production data verification.
- Lot-aware FEFO picking/checkout and automatic depletion of lot quantities.
- Variant-specific stock and variant checkout/order-line pricing.
- Automated purchase-order creation or forecasting from sales velocity.

These are explicit follow-on gates, not silently assumed functionality.
