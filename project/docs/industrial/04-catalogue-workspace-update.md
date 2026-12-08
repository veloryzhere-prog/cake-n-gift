# The Daily Shop 2.0 — Catalogue workspace update

**Workstream:** Admin-first catalogue management  
**Source baseline:** `THE_DAILY_SHOP_2_0_ADMIN_FOUNDATION.zip` from the uploaded `the daily shopmast.11.rar`  
**Scope:** Product administration and category administration using existing Supabase tables  
**Database migration:** None added  
**Live database changes:** None performed

## 1. Product workspace

The existing product editor and product data contracts have been retained. The listing workspace now adds:

- Catalogue summary cards for total, active, inactive and low-stock products.
- Data-quality counters for missing SKU, missing primary image and uncategorised products.
- Search across product name, brand, SKU, barcode, description and category name.
- Category filter.
- Active, inactive, low-stock and bestseller filters.
- Name, price, stock and newest sorting.
- Page-based display of 25 products per page.
- Selection across visible rows and pages.
- Confirmed bulk activate/deactivate using one Supabase update statement.
- CSV export of the filtered catalogue or selected filtered records.
- CSV formula-injection mitigation for text cells beginning with formula characters.
- Category name shown in product rows and exports.
- Product archive wording instead of claiming a hard delete.

The existing inactive state is preserved when an inactive product is edited. This prevents the previous save path from silently reactivating the product.

## 2. Category workspace

The previous category cards and modal have been replaced with a more complete category management view:

- Total, active and archived counts.
- Search by name and slug.
- All/active/archived filters.
- Ordered category cards.
- Editable name and image URL.
- Configurable display order.
- Active/archived state.
- Archive and restore actions.
- Loading, empty and error states.

Category removal is now a soft archive through `is_active=false`, not a hard database deletion. This avoids unnecessarily removing category records referenced by historical products or routes. Existing category slugs remain stable on rename so previously shared URLs are not changed by an administrative name edit. New categories still receive a generated slug.

## 3. Commerce service changes

`src/lib/commerce.ts` now includes:

- `setProductsActive(ids, isActive)` for a single-statement bulk status update.
- `setCategoryActive(id, isActive)` for category archive/restore.
- Product and category save operations that request the affected row back and detect zero-row/RLS no-op outcomes.
- Clearer duplicate SKU/barcode and category slug errors.
- Product and category status updates that fail visibly when the row was not changed.

No new database tables, roles, permissions or RLS policies were created. Existing role-aware policies remain the enforcement boundary.

## 4. Source files changed

- `src/pages/admin/AdminProducts.tsx`
- `src/pages/admin/AdminCategories.tsx`
- `src/lib/commerce.ts`
- `README.md`
- `docs/industrial/04-catalogue-workspace-update.md`
- `docs/industrial/02-priority-defect-register.md`

## 5. Safety decisions

- Existing catalogue records are not deleted.
- Product archival uses the existing `is_active` field.
- Category archival uses the existing `is_active` field.
- Existing category slugs are preserved on rename.
- Bulk product status changes use one database update request, not a sequence of partially successful client-side writes.
- The operation checks returned row counts so an RLS-filtered no-op is not reported as a successful update.
- No live database was modified.

## 6. Validation

- TypeScript/TSX transpilation syntax check: passed for all three changed source files.
- Full `tsc --noEmit -p tsconfig.app.json`: blocked because `node_modules` is incomplete and TypeScript type packages such as React definitions are missing.
- `npm ci`: could not complete because the environment cannot resolve `registry.npmjs.org`.
- ESLint: not rerun in this workspace because the dependency installation is incomplete.
- Production build: not rerun because Vite/Rollup dependencies are unavailable in this workspace.
- Supabase RLS and live write verification: not performed.
- Browser interaction tests: not performed.

This update is source code prepared for review. It is not yet release-verified or deployed.

## 7. Follow-up work

1. Complete clean dependency installation in an environment with registry access.
2. Run typecheck, ESLint and production build.
3. Test product filters, pagination, CSV export, bulk status updates and category archive/restore in a staging Supabase project.
4. Add browser tests for the catalogue workspace.
5. Continue with the product variant and SKU model only after mapping current catalogue and checkout dependencies.
6. Continue with the inventory reservation and active-warehouse correction workstream after reviewing the existing SQL functions and state lifecycles.
