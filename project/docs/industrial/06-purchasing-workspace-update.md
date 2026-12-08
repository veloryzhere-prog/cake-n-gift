# The Daily Shop 2.0 — Purchasing & Receiving Workspace Update

## Scope implemented in the working source

File: `src/pages/admin/AdminPurchasing.tsx`

The existing purchasing page was strengthened around the current database-backed purchase-order and goods-receipt RPCs. No new database migration was added and no live database write was performed as part of this source change.

### Admin workflow improvements

- Added overview cards for recent purchase-order volume, open purchase orders, received purchase orders and active suppliers. The order cards explicitly refer to the latest 50 fetched records.
- Added purchase-order search by PO number and supplier.
- Added status filters and pagination over the fetched purchase-order queue.
- Added a supplier tax ID / GSTIN field to the supplier form; the existing form already persisted `tax_id` but did not expose an input for it.
- Added internal purchase-order notes and passed them to the existing `create_purchase_order` RPC.
- Added client-side estimated subtotal, tax and total. The UI labels these as estimates; the database remains authoritative. Line-level estimate rounding follows the existing SQL calculation pattern.
- Added flexible handling of embedded supplier and product relationships whether the Supabase client returns a one-to-one object or an array.
- Added an active-warehouse selection guard so a previously selected warehouse is not retained if it disappears from the active result set.
- Added a clear warehouse-required state for goods receipt.
- Added line-loading, retry and error states when inspecting a purchase order.
- Added stale-request protection so a slow response for a previously selected purchase order cannot overwrite the currently selected order's lines.
- Added explicit client-side validation that receipt quantities are whole numbers and do not exceed the outstanding purchase quantity. The database RPC remains authoritative and repeats the validation under transaction/row locks.
- Added `try/catch/finally` handling to supplier creation, purchase-order creation and goods receipt so network exceptions do not leave saving indicators stuck.
- Added refresh control and a load-error retry state.

### Existing database operations reused

- `create_purchase_order`
- `receive_purchase_order`
- `suppliers`
- `purchase_orders`
- `purchase_order_items`
- `goods_receipts`
- `goods_receipt_items`
- `inventory_movements`

The existing RPC definitions are in `supabase/migrations/20261114100000_first_party_commerce_operations.sql`.

## Scope intentionally not claimed

- Supplier edit/archive management is not included in this slice.
- Purchase-order approval, supplier invoicing, supplier payment and purchase returns are not included.
- No third-party supplier integration was added.
- No live RLS or RPC test was performed.
- No new migration was created.

## Validation

- TypeScript/TSX syntax transpilation: 112 source files, zero transpilation diagnostics.
- Full project build/typecheck: blocked by incomplete dependency/type packages and unavailable npm registry in the current environment.
- ESLint: not rerun after this change.
- Browser tests: not run.
- Deno tests: not run; Deno is unavailable.
- Live Supabase tests: not run.

## Next work

1. Add supplier edit/archive and duplicate/tax-ID validation rules.
2. Add purchase-order details, expected-date visibility, attachment support and approval states if required by the operating policy.
3. Add receipt history and print/export of goods receipt notes.
4. Add supplier invoice reconciliation and purchase returns only after the accounting and operational rules are defined.
5. Verify RPC permissions and partial-receipt behaviour in staging.
