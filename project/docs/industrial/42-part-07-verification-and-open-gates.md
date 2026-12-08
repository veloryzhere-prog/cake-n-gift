# Part 07 — Verification & Open Gates

Static verification is provided by `scripts/verify-part-07-payments.mjs` and is included in `npm run verify:all-static`.

The checks cover additive migration governance, payment attempt idempotency, customer/order ownership, trusted server-side amount calculation, webhook raw-body HMAC verification, duplicate-event handling, amount matching, refund balance caps, RLS/grants, and preservation of the existing COD-only order endpoint.

Static checks do not execute PostgreSQL, call Razorpay, deploy Edge Functions, or prove live credentials/configuration. SQL execution, webhook integration, provider settlement reconciliation, UI online-checkout integration and refund execution remain staging/production gates.
