# 09 — Reservation staging test matrix

This matrix must be executed against a disposable/staging Supabase project after reviewing and applying the ordered migrations. Do not use production customer orders as test fixtures.

## A. Checkout holds

1. Create an active warehouse with stock for a test product.
2. Place a COD web order for less than or equal to available stock.
3. Verify an order and matching `held` reservation rows are created.
4. Verify `inventory_balances.on_hand` is unchanged.
5. Verify the sellable `products.stock` aggregate is reduced by the held quantity.
6. Attempt another checkout for more than remaining unreserved quantity; expect a controlled insufficiency error and no partial order.
7. Attempt checkout from an inactive warehouse only; it must not allocate there.

## B. Checkout idempotency

1. Send a checkout request with a fixed idempotency key.
2. Repeat the identical request with the same key after the first response.
3. Verify the same order ID/number is returned and only one order, one payment record (when amount > 0), one coupon redemption and one set of notifications exist.
4. Reuse the key with a different address, cart or coupon; expect HTTP 409 and no new order.
5. Simulate a lost HTTP response after a committed RPC; retry with the same key and verify replay succeeds even if store hours or fees changed after the original commit.
6. Confirm invalid key formats are rejected.
7. Confirm an expired (>30-day) key is treated as absent, can be reused for a new request, and its old ledger row is eventually pruned by the scheduled worker.

## C. POS interaction with holds

1. Hold stock from web checkout.
2. Attempt POS sale for the reserved units; expect insufficiency.
3. Sell only the unreserved remainder through POS.
4. Verify POS decrements on-hand and writes `order_sale` movements plus committed reservation evidence.
5. Retry POS with the same key and payload; verify the same receipt/order is returned.
6. Reuse key with changed method, quantity or tender; expect conflict.

## D. Commit and cancellation

1. Confirm a pending order before its hold expires; verify expiry is extended.
2. Move it to `Preparing`; verify every reservation is committed, on-hand is reduced exactly once and movement ledger records the sale.
3. Try preparing an order with incomplete or expired reservation coverage; expect transaction rollback.
4. Cancel an order while still held; verify held quantities are released without changing physical on-hand.
5. Cancel a preparation-stage order with committed reservations; verify stock is restored exactly once.
6. Repeat cancellation/release logic; verify no duplicate `order_return` movement or stock increase.
7. Confirm a pre-migration historical order without reservation rows uses the legacy restoration path and does not require new rows.

## E. Expiry worker

1. Create a test pending order with an already-expired hold in staging using approved test-only SQL.
2. Call the worker without the secret; expect 401.
3. Call with malformed JSON; expect 400.
4. Call with invalid batch limit; expect 400.
5. Call with valid secret and bounded limit; verify expired orders are cancelled, holds are marked expired, coupons are released and notifications/audit rows are created.
6. Invoke concurrently; verify `SKIP LOCKED` prevents duplicate processing.
7. Verify worker logs do not reveal the secret.

## F. Inventory operations

1. Attempt a stock adjustment that would reduce on-hand below live held quantity; expect rejection.
2. Perform a valid positive adjustment; verify balance, movement and product sellable aggregate.
3. Transfer unreserved stock between active warehouses; verify both movement rows and aggregate.
4. Attempt to transfer held quantity; expect rejection.
5. Receive goods through the existing purchase-order receiving RPC; verify movement and sellable aggregate remain accurate.
6. Activate/deactivate warehouse in a controlled scenario and verify stock aggregate changes. Test the race case where warehouse state changes during checkout; an order must never silently commit stock from an inactive location.

## G. Coupon and zero-payable order

1. Apply an eligible coupon and place an order; verify `used_count` increments once and a `held` redemption is created.
2. Confirm and prepare the order; verify redemption becomes `redeemed`.
3. Cancel/expire a held or redeemed order; verify the redemption is released once and usage count is decremented once.
4. Test coupon usage limit under concurrent checkouts.
5. Test a fully discounted order with a zero total; it must not attempt to insert a zero-amount payment transaction (the current payment transaction table requires a positive amount).
6. Verify the resulting payment status and customer/admin presentation are understandable.

## H. Admin and permissions

1. Authorized store operator can view reservation details in the admin order workspace.
2. Non-operator customer cannot query reservation or coupon-redemption tables.
3. Client roles cannot execute service-role checkout lookup or expiry RPCs.
4. POS RPC rejects non-staff customers.
5. Admin order detail request guards prevent data from a previously opened order appearing after a faster subsequent selection.

## I. Regression and reconciliation

- Run current project typecheck, lint, tests and build in the supported Node/Deno environment.
- Compare inventory balance sums, held reservation sums, `products.stock` aggregates and movement ledger totals after each fixture.
- Confirm purchase-order receipt, transfer, stock adjustment, customer cancellation, admin status transitions and POS behaviour still work.
- Test on a fresh database migration chain and on a copy of a database containing pre-migration orders.
- Record exact SQL output, test run IDs and any defects. Do not mark this migration production-ready until all critical cases pass.
