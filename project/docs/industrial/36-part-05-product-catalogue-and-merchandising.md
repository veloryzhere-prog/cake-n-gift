# THE DAILY SHOP 2.0 — Part 05: Product Catalogue & Merchandising

## 1. Purpose and WBS alignment

Part 05 implements the catalogue and merchandising work package defined in `03-industrial-work-breakdown.md`:

- Product master and required attributes.
- Variant, SKU and barcode model.
- Product media metadata and client-side image optimization.
- Product draft/publish/archive lifecycle.
- CSV import preview, row-level validation and export.
- Manual curated and deterministic rule-based collections.
- Customer-facing catalogue, product detail SEO and collection presentation.

The project is an owned-retail store: The Daily Shop owns the products and inventory. This part does not introduce third-party seller listings or marketplace fulfilment.

## 2. Existing features preserved and extended

The existing product editor, categories, barcode scanner, marketplace metadata lookup, product gallery, store product cards, product details, catalogue filtering, saved admin views and CSV export were retained. Part 05 extends the product editor rather than replacing it.

The existing compatibility fields remain in use:

- `products.is_active` continues to determine customer visibility for legacy storefront queries.
- `products.stock` remains the active-warehouse aggregate maintained by the inventory integrity migration.
- Existing product IDs remain the order-line reference for current checkout and POS.
- Existing product image URLs and `images` array remain the storefront-compatible media fields.

## 3. Product lifecycle

`products.catalogue_status` is the explicit state (`draft`, `published`, `archived`). A database trigger keeps `is_active` synchronized so older queries remain consistent. Existing active products are backfilled as published; existing inactive products become drafts to avoid changing their visibility during migration.

Publishing and archiving are separate from physical stock adjustment. Archiving hides a product from the public catalogue but retains the product row and historical order references. It does not delete inventory or historical order lines.

## 4. Variants and identifier integrity

`product_variants` stores a parent product's selectable catalogue options, human-readable label, optional SKU/barcode, attributes JSON, optional reference price/MRP, unit and sort order. Product and variant identifiers are normalized and protected against duplicate SKU/barcode assignment across both tables. Advisory transaction locks serialize cross-table identifier checks.

**Purchasing boundary:** variants are stored as catalogue metadata only. The current order and POS contract uses the parent `product_id`, and warehouse inventory is keyed to the current product model. Variant-specific stock, order-line snapshots, POS selection and checkout price validation are intentionally not activated in Part 05. They require coordinated Part 06 inventory and Part 07 checkout/order changes. The admin editor visibly communicates this limitation.

## 5. Product media

`product_media` stores image URL, storage path, alt text, MIME type, file size, dimensions, primary-image state and sort order. New local uploads are resized to a maximum 1800-pixel longest edge and converted to WebP when the browser can decode and the result is smaller. Original file data is retained when browser support or compression results do not justify conversion. Upload size remains bounded; oversized decoded pixel dimensions are rejected.

Existing `products.image` and `products.images` remain the canonical storefront compatibility values. The media metadata replacement is performed through a transactionally atomic `SECURITY INVOKER` RPC; table RLS remains in force. Storage bucket write authorization remains controlled by the existing media storage policies and staff permission model.

No automatic public image-proxy/CDN transformation provider was configured. Browser-side optimization is the implemented scope; production CDN transformations remain a deployment/provider decision.

## 6. Category taxonomy

Categories now support an optional `parent_id` while preserving existing root-level categories. The admin editor allows choosing an active parent. A database trigger prevents self-parenting, parent assignment to inactive categories and circular ancestry. Existing category slugs remain stable on rename so saved links do not break.

## 7. Bulk catalogue import/export

The import dialog accepts UTF-8 CSV up to 2 MB and 500 rows. It validates the full file before importing, including required headers, prices, category names, duplicate SKU/barcode, HTTPS image URLs and quoted CSV cells. Invalid rows are excluded and shown with their source line and validation message. Valid rows are created sequentially; existing products are never overwritten. Products default to draft unless the CSV explicitly says `published`.

CSV export uses the import-compatible product master columns. Stock, quantity and on-hand columns are intentionally omitted and rejected by the catalogue importer because stock must be changed through inventory movement, receiving, transfer and adjustment workflows. This prevents catalogue import from silently bypassing the stock ledger.

## 8. Collections and merchandising

`product_collections` supports:

- Manual curated lists with explicit product order.
- Rule collections using a bounded JSON structure: category, brand, min/max selling price, in-stock, bestseller and keywords.
- Draft, published and archived lifecycle.
- URL-safe unique slugs, sort order, title, description and optional HTTPS image.

`product_collection_items` stores manual membership. Rule collections are evaluated from published products in the storefront. Collection save and manual item replacement use one `SECURITY INVOKER` RPC, preserving RLS while ensuring all-or-nothing persistence.

The admin route is `/admin/collections`; public pages use `/collections/:slug`. Up to twelve published collections are loaded for the homepage module. The public route only resolves published collections.

## 9. Security and data access

All new public-schema tables have RLS enabled and explicit table grants. Public reads are limited to active product variants/media and published collections with active parent products. Staff reads require `catalogue.read` or the minimum visibility needed by a create/update workflow; new catalogue records can be created with `catalogue.create`, existing records require `catalogue.update`, and publication requires `catalogue.publish`. Direct writes remain subject to database constraints and RLS. Publication requires `catalogue.publish`. Storage uploads continue through the existing protected `media` bucket.

The collection/media RPCs are `SECURITY INVOKER`, not `SECURITY DEFINER`; they do not bypass RLS. Their execute privileges are revoked from `PUBLIC` and `anon` and granted to `authenticated` only. They validate input bounds and permission before changing rows.

## 10. Important scope boundaries

- No live database migration was applied by this source task.
- No production/staging Supabase credentials were used.
- No variant-level stock or checkout selection was activated.
- No third-party image transformation/CDN provider was connected.
- No existing products, categories, orders or stock balances were destructively rewritten by this source task.
- The migration backfill only creates the new lifecycle metadata based on existing `is_active` values when the migration is applied.

## 11. Files added or changed

- `supabase/migrations/20261117031500_part_05_product_catalogue_merchandising.sql`
- `src/lib/types.ts`
- `src/lib/commerce.ts`
- `src/lib/productCsv.ts`
- `src/pages/admin/AdminProducts.tsx`
- `src/pages/admin/AdminCategories.tsx`
- `src/pages/admin/AdminCollections.tsx`
- `src/components/admin/ProductVariantsEditor.tsx`
- `src/components/admin/ProductCsvImportDialog.tsx`
- `src/pages/Collection.tsx`
- `src/pages/Home.tsx`
- `src/pages/Products.tsx`
- `src/pages/ProductDetail.tsx`
- `src/pages/admin/AdminLayout.tsx`
- `src/App.tsx`

## 12. Staging acceptance checklist

1. Apply the full ordered migration chain to a disposable staging project, not production.
2. Verify catalogue permissions using customer, catalogue-manager, inventory-manager and no-permission test identities.
3. Confirm anonymous clients cannot read draft or archived products/collections.
4. Confirm customers can read only active published product/collection data.
5. Confirm duplicate SKU/barcode is rejected across products and variants, including case-only duplicates and concurrent insert tests.
6. Confirm category cycle writes fail, while a normal parent-child tree succeeds.
7. Confirm collection and media RPC calls roll back all writes when a row is invalid or permission is missing.
8. Verify WebP upload, original-file fallback, image orientation and public URL access on supported browsers.
9. Import a CSV with valid and invalid rows; verify valid rows create as drafts and invalid rows do not write.
10. Verify CSV export can be re-imported without stock fields and does not mutate stock.
11. Confirm variant identifiers are not used as checkout/POS inventory keys until Parts 06–07.
12. Run typecheck, lint, production build, browser tests and database/RLS integration tests before release.
