# 08 — Integrated inventory reservation lifecycle

## Scope

This change extends the existing Daily Shop commerce paths rather than introducing a parallel stock system. It connects customer checkout, POS, warehouse balances, stock adjustments, warehouse transfers, order status transitions, cancellation, coupon usage and admin order detail.

## Source changes

- `supabase/migrations/20261115120000_inventory_reservation_lifecycle.sql`
- `supabase/functions/place-order/index.ts`
- `supabase/functions/expire-order-reservations/index.ts`
- `supabase/config.toml`
- `src/lib/idempotency.ts`
- `src/pages/Checkout.tsx`
- `src/pages/admin/AdminPOS.tsx`
- `src/pages/admin/AdminOrders.tsx`
- `scripts/verify-inventory-reservations.mjs`
- `package.json`

## Reservation model

`order_stock_reservations` records the product, warehouse, quantity and lifecycle for each order allocation.

Statuses:

- `held`: checkout has reserved quantity; physical `inventory_balances.on_hand` is unchanged.
- `committed`: order entered preparation and physical on-hand was deducted.
- `released`: a pending hold was released by cancellation/rejection.
- `expired`: a pending/confirmed hold expired and was released.
- `returned`: previously committed stock was restored as part of order cancellation/rejection.

Pending web checkouts receive a 30-minute hold. When staff confirms the order, the hold is extended to 24 hours. Moving a new reservation-backed order to `Preparing` commits stock. The expiry worker processes expired `Pending` and `Confirmed` orders in bounded batches using `FOR UPDATE SKIP LOCKED`.

## Stock authority and compatibility

- `inventory_balances` remains the physical on-hand source of truth.
- `order_stock_reservations` is the source of live held quantities.
- `products.stock` remains a compatibility aggregate for existing storefront/POS components and is recalculated as active-warehouse on-hand less unexpired held reservations.
- POS consumes only unreserved units.
- Stock adjustment and transfer RPCs protect units held for orders.
- Existing historical orders without reservation rows retain the legacy movement-ledger restoration path.
- The original `create_order_with_inventory` and `create_pos_sale` RPC signatures remain as compatibility wrappers.
- Reservation and coupon ledgers use `ON DELETE RESTRICT` against orders so a hard delete cannot erase the audit evidence and stock reconciliation history.

## Idempotency

Checkout and POS use a scoped idempotency key plus a server-side request hash. The browser stores only a payload fingerprint and request key in session storage, not the checkout address or cart payload. The fingerprint includes the active customer/staff identity to avoid reusing the same tab key after an account switch. Repeated identical requests return the original result. Reusing a key with a different request is rejected. Keys have a 30-day retention window; the protected expiry worker reclaims expired rows in bounded batches, and expired keys can be safely reused.

Checkout resolves a committed retry before checking mutable store hours, fees or delivery-radius settings. This avoids returning a false failure when the original database transaction committed but the HTTP response was lost.

## Coupon handling

New checkout coupon use is represented in `coupon_redemptions`. The coupon counter is reserved when the order is placed, marked redeemed when the order enters preparation, and released on cancellation/expiry. Existing historical orders have no newly created redemption rows and are not retroactively guessed or decremented.

## Notifications

Order-placement customer/operator notifications are inserted in the checkout SQL transaction. The Edge Function no longer inserts duplicate notifications after the RPC returns, so an idempotent replay does not create extra order-placement notifications.

## Scheduled worker

The Edge Function `expire-order-reservations` is configured with `verify_jwt = false` because it uses its own secret check. Before enabling automatic expiry:

1. Deploy the migration to staging and verify it there.
2. Deploy the Edge Function.
3. Set the Edge Function secret `ORDER_RESERVATION_CRON_SECRET` to a long, random value using the secret manager; never put it in frontend configuration or source control.
4. Configure a trusted scheduler to POST to the function at a regular interval (recommended: once per minute) with `x-cron-secret` and an optional JSON body such as `{"limit":100}`.
5. Confirm the worker reports successful runs and expired-order counts.
6. Alert on non-2xx responses and monitor backlog.

The worker is **not deployed or scheduled by this source change**. Until that operational step is completed, expired rows are excluded from sellable stock calculations by timestamp but their order status/ledger rows will not be transitioned automatically.

## Important limitations and rollout notes

- The migration has not been executed against PostgreSQL or Supabase in this environment.
- The Edge Functions have not been deployed.
- No live checkout, POS, cancellation or concurrency test has been performed.
- The existing checkout still accepts COD only. Online provider payments remain outside this change.
- Pending hold durations (30 minutes and 24 hours after confirmation) are currently coded policy values, not admin-configurable settings.
- If a warehouse is deactivated while an order has a live reservation there, the commit path fails closed rather than silently sourcing stock elsewhere. An admin reallocation workflow is a future requirement.
- Historical coupon redemptions are not reconstructed because the old order records do not consistently retain the required coupon identity.
- The legacy product stock aggregate is a compatibility value; inventory staff should use warehouse balances and the movement ledger for physical stock.

## Static validation

Run:

```bash
npm run verify:commerce
```

The scripts verify source-level migration contracts, expected function names, access checks, RPC linkage, worker configuration, and basic SQL lexical balance. They are **not a substitute** for PostgreSQL execution, Deno tests, concurrency tests, RLS verification or a live staging acceptance run.
