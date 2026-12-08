# The Daily Shop 2.0 — Active-Warehouse Inventory Integrity

## Scope

This implementation slice addresses one P1 defect discovered in the existing checkout and POS RPCs: inventory availability checks and allocation did not consistently exclude inactive warehouses.

Migration added:

`supabase/migrations/20261115103000_active_warehouse_inventory_integrity.sql`

## Source findings

The existing `create_order_with_inventory` and `create_pos_sale` functions:

- Locked and summed `inventory_balances` across all warehouses during the availability check.
- Joined `warehouses` during stock allocation, but did not require `warehouses.is_active = true` in the allocation query.
- Updated the legacy `products.stock` value from all warehouse balances.

This created two risks:

1. A product could appear available because stock was held in a warehouse that had been deactivated.
2. The allocation query could consume stock from an inactive warehouse.

## Implemented in the additive migration

### 1. Active-warehouse availability checks

Both checkout and POS now:

- Lock only balances belonging to active warehouses.
- Calculate available aggregate stock only from active warehouses.
- Reject an order/sale if active warehouses cannot fulfil the requested quantity.
- Allocate stock only from active warehouses.
- Keep the existing default-warehouse-first allocation order among eligible warehouses.
- Reject malformed product/quantity lines that resolve to null.

### 2. Product stock compatibility field

The existing storefront and POS continue reading `products.stock`. The migration makes that denormalized field represent the aggregate on-hand quantity across active warehouses only.

It adds:

- A `BEFORE INSERT OR UPDATE OF stock` trigger that prevents stale or manually supplied `products.stock` values from diverging from active inventory balances.
- An inventory-balance trigger that recalculates the product aggregate after insert, update or delete.
- A warehouse status trigger that recalculates affected product aggregates when a warehouse is activated or deactivated.
- A one-time aggregate recalculation during migration.

The `inventory_balances` records remain the physical warehouse-level source of truth. The `products.stock` field is a compatibility aggregate used by existing storefront components.

### 3. Existing operational flows

The new stock synchronization applies to existing adjustment, receiving, order, POS, transfer and cancellation paths because their balance changes fire the inventory synchronization trigger. Existing functions still perform their own authorization and transaction logic.

Order cancellation restores stock to the original warehouse movement records. If that warehouse has since become inactive, the restored quantity remains recorded there but is excluded from sellable `products.stock` until that warehouse is reactivated.

## Reservation lifecycle is not included in this migration

The current online checkout supports Cash on Delivery only. It deducts inventory at order creation and restores it through the existing eligible cancellation path. POS sales deduct stock immediately.

The legacy `products.reserved_quantity` column is not used as a warehouse-level reservation ledger.

A proper reservation lifecycle remains a separate P1 workstream. It requires warehouse-level reservation records, expiry rules, commit/release semantics, order transition integration and a scheduled expiry worker. It must not be approximated by merely changing a counter on `products`.

## Staging acceptance tests required before production

Use a disposable staging database with fixture products and warehouses. Do not perform these tests against production stock.

1. Product has 4 units in an active warehouse and 7 in an inactive warehouse. The storefront stock aggregate must be 4.
2. Attempt to place an order for 5 units. It must fail with insufficient stock.
3. Attempt a POS sale for 5 units. It must fail with insufficient stock.
4. Place an order for 4 units. Allocation must reference only the active warehouse.
5. Deactivate a warehouse with stock. Its quantities must immediately be excluded from `products.stock`.
6. Reactivate that warehouse. Its quantities must again be included.
7. Restore a cancelled order to a warehouse that has since become inactive. The movement and balance must be restored there, while the product aggregate continues excluding it.
8. Receive stock into an active warehouse. The aggregate must increase by the accepted receipt quantity.
9. Transfer between two active warehouses. The active aggregate must remain unchanged.
10. Confirm all existing RLS and RPC authorization boundaries remain intact.
11. Confirm duplicate order-return protection remains intact.
12. Compare balances, movements and product aggregates after each test.

## Verification status

- Migration authored: yes.
- SQL source review: completed at source level.
- Static contract checks: passed (16 structural checks, plus the repository script `npm run verify:inventory-migration`).
- PostgreSQL syntax/execution: not performed; no PostgreSQL server/parser is available in this environment.
- Supabase staging application: not performed.
- Live RLS/RPC checks: not performed.
- Production deployment: not performed.

This is an implementation-ready migration candidate, not a claim of a verified live database change. Apply it to a backed-up staging database first, run the acceptance tests, then approve production deployment separately.
