# Part 07 — Checkout, Payments & Financial Infrastructure

## Scope delivered

Part 07 extends the Part 06 source without rewriting the existing checkout/order/inventory lifecycle. It adds a provider payment-attempt ledger, idempotent provider-event inbox, customer refund request workflow, a server-side Razorpay order-creation Edge Function, and a signed Razorpay webhook settlement Edge Function.

### Payment attempt lifecycle

1. Customer's existing authenticated order is located by both order ID and authenticated user ID.
2. The server derives amount in paise from the stored order total; the browser cannot submit an amount.
3. A unique idempotency key is required and stored with the attempt.
4. Razorpay order creation uses server-only `RAZORPAY_KEY_ID` and `RAZORPAY_KEY_SECRET` secrets.
5. The browser receives only the public key ID, provider order ID, amount, currency and internal attempt ID. No secret or card/UPI credentials are stored by this application.
6. Razorpay webhook HMAC is checked against the exact raw request body before JSON parsing.
7. Settlement matches provider order ID, internal attempt, and exact paise amount; provider event IDs and provider payment IDs prevent duplicate settlement.
8. The existing `payment_transactions` ledger is updated and the order is marked paid only after verified capture.

## Refund governance

Customers can request a refund against their own paid order through `request_order_refund`. The database locks the order, totals succeeded payments, subtracts pending/approved/processed refund requests, and rejects requests exceeding the refundable balance. Staff review and provider execution are intentionally separate from customer submission; no refund is automatically sent to a payment provider by this migration.

## Deployment configuration

Set these as Supabase Edge Function secrets, never as `VITE_` browser variables:

- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Deploy `create-razorpay-order` and `razorpay-webhook`, configure the Razorpay webhook URL to `/functions/v1/razorpay-webhook`, and subscribe to `payment.captured`. Run the SQL migration on staging first. Test duplicate webhooks, wrong signatures, mismatched amounts, failed provider requests, and replayed idempotency keys before enabling online checkout.

## Explicit integration gate

The existing `place-order` Edge Function intentionally remains COD-only. The current checkout UI does not create an online-payment order and then open Razorpay Checkout. Therefore online payment is not advertised as available merely because provider infrastructure exists. A follow-up integration must introduce a server-owned `payment_pending` order lifecycle, launch Razorpay Checkout, verify callback signatures, and handle abandoned/expired attempts without weakening stock reservations. Until that integration and staging verification are complete, customers should use the existing COD flow.

## Production acceptance still required

- Apply migration on a staging Supabase project and run SQL/RLS tests.
- Deploy both Edge Functions and configure secrets/webhook in Razorpay Dashboard.
- Add and test online checkout UI/order lifecycle before enabling online payment.
- Add staff refund review and provider refund execution with dual-control/permission checks.
- Verify reconciliation against Razorpay settlement reports and accounting records.
- Run full dependency-backed typecheck, lint, and production build.

No live database or payment account was accessed or modified during source implementation.
