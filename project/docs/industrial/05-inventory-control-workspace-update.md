# The Daily Shop 2.0 — Inventory Control Workspace Update

## Scope implemented in the working source

File: `src/pages/admin/AdminInventory.tsx`

The existing inventory page was expanded into an inventory control workspace using the existing Supabase tables and RPC functions. No new database migration was added and no live database write was performed as part of this source change.

### Workspace improvements

- Product search by name, SKU, barcode and brand.
- Stock-state filters for all, low stock and out of stock at the selected active warehouse.
- Warehouse selection uses active locations only for receiving, adjustment and transfer operations.
- Product inventory list is sorted by the selected warehouse's stock and paginated at 25 products per page.
- CSV export includes selected-warehouse stock and the sum across active locations. CSV values are quoted and formula-leading values are escaped.
- The aggregate stock metric is labelled **On-hand units**, not available units, because the current schema has no reservation quantity and the total does not deduct reservations.
- Low-stock and out-of-stock KPI values are explicitly tied to the selected warehouse. They display a placeholder if no active warehouse is selected.
- Recent stock movement history displays the latest 50 records, including movements tied to inactive warehouses.
- Warehouse labels in historical movements identify inactive locations instead of hiding them as unknown.
- Clear no-warehouse, no-products, no-filter-results and load-error states are provided.
- Warehouse creation, default selection and transfer operations now handle thrown network errors and restore button states in `finally` blocks.

### Existing operations reused

- `apply_inventory_adjustment`
- `set_default_warehouse`
- `transfer_inventory`
- `warehouses`
- `inventory_balances`
- `inventory_movements`

The relevant base schema and functions are defined in `supabase/migrations/20261114100000_first_party_commerce_operations.sql`.

## Known constraints and defects deliberately not hidden

1. The schema currently exposes `on_hand` but no reservation ledger/quantity. Therefore the workspace must not report on-hand stock as available-to-promise stock.
2. The current order and POS RPCs deduct stock immediately during order creation/sale; a full expiring reservation lifecycle has not yet been implemented.
3. The current checkout/POS allocation logic needs a reviewed migration to exclude inactive warehouses consistently. The admin summary already excludes inactive locations, but this does not yet repair the checkout RPC.
4. The complete build, package-based typecheck, lint and browser tests remain blocked until dependencies are installed in a Node 24+ environment with registry access. The present container has Node 22, an incomplete dependency tree and cannot resolve the npm registry.
5. No staging database or production credentials were used. RLS and RPC behaviour must be verified in an authorized staging project before release.

## Validation performed for this change

- TypeScript/TSX syntax transpilation: 112 source files, zero transpilation diagnostics.
- Full project typecheck: not verified.
- ESLint: not rerun after this inventory change.
- Vite production build: not verified.
- Deno tests: not run; Deno is unavailable in the execution environment.
- Browser/UI tests: not run.
- Live Supabase tests: not run.

## Next dependency-safe work

1. Review and correct inactive-warehouse allocation in the order/POS RPCs through a new additive migration.
2. Design a real reservation model with reserve, confirm/commit, expire and release transitions before changing checkout stock semantics.
3. Add stock counts and controlled reconciliation workflows.
4. Improve purchasing/receiving so receipt posting records stock movements and updates inventory atomically.
5. Add granular staff permissions for inventory viewing, adjustment, transfers and warehouse configuration.
