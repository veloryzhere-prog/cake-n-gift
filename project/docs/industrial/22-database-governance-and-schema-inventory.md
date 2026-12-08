# Part 02.1 — Database Governance and Existing Schema Inventory

## 1. Existing database platform

The repository uses Supabase PostgreSQL, SQL migrations under `supabase/migrations/`, PostgREST through `@supabase/supabase-js`, and SQL RPC functions for transactional operations. The codebase contains **29 SQL migration files** in lexicographic/timestamp order.

Static extraction from those files finds **37 table declarations** and **35 function declarations**. These are source-declared objects, not proof that all 37 tables or all 35 functions exist on a hosted database. The live schema and migration history have not been queried in this workstream.

## 2. Existing tables by domain

| Domain | Existing source-declared tables |
|---|---|
| Customer and identity | `profiles`, `addresses`, `staff`, `wishlist` |
| Catalogue | `products`, `categories`, `offers`, `coupons`, `reviews` |
| Commerce | `orders`, `order_items`, `refund_requests`, `notifications` |
| Inventory | `warehouses`, `inventory_balances`, `inventory_movements`, `order_stock_reservations` |
| Procurement | `suppliers`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items` |
| Payments | `payment_transactions`, `coupon_redemptions`, `commerce_idempotency` |
| Store configuration and content | `store_settings`, `legal_pages`, `developer_links`, `homepage_sections`, `feature_flags`, `dev_settings`, `image_slots` |
| Support | `support_conversations`, `support_messages` |
| Governance and audit | `audit_log`, `admin_access_attempts`, `developer_access_attempts` |

`auth.users` and `storage.objects` are Supabase-managed tables referenced by migrations; they are not counted as application-created `public` tables above.

## 3. Migration inventory

The existing ordered migration files are:

1. `20260814170553_create_grocery_schema.sql`
2. `20260814170645_add_sku_unique.sql`
3. `20260815103525_create_store_config_tables.sql`
4. `20260815120820_add_refund_and_cancellation.sql`
5. `20260815122050_expand_developer_links_veloryz.sql`
6. `20260815130553_create_developer_cms_tables.sql`
7. `20260815131134_create_image_management_system.sql`
8. `20260815141300_create_staff_table.sql`
9. `20260815142137_add_order_lifecycle_infrastructure.sql`
10. `20260815142232_create_rpc_functions.sql`
11. `20260815145121_fix_notifications_grants_and_reload_schema.sql`
12. `20260815145149_force_schema_reload.sql`
13. `20260815145203_fix_rpc_functions_schema.sql`
14. `20260817_add_admin_rls_policies.sql`
15. `20260818000000_add_order_delivery_assignment.sql`
16. `20260818000100_add_unique_sku.sql`
17. `20260819000000_developer_access_rate_limit.sql`
18. `20260819000100_production_integrity_and_security.sql`
19. `20260819000200_seed_whatsapp_settings.sql`
20. `20260819000300_fix_admin_read_policies.sql`
21. `20260820_seed_initial_admin.sql`
22. `20261113121000_production_access_hardening.sql`
23. `20261113130000_storefront_marketing_campaigns.sql`
24. `20261113170000_validate_order_support_links.sql`
25. `20261114100000_first_party_commerce_operations.sql`
26. `20261114190000_homepage_hero_campaigns.sql`
27. `20261114202000_product_marketplace_import.sql`
28. `20261115103000_active_warehouse_inventory_integrity.sql`
29. `20261115120000_inventory_reservation_lifecycle.sql`

Two filenames use legacy eight-digit date prefixes (`20260817_...` and `20260820_...`). Do not rename historical migration files: Supabase identifies migrations by version, and renaming an already-applied migration risks local/remote history divergence.

## 4. Historical migration debt discovered

### 4.1 Duplicate SKU uniqueness enforcement

`20260814170645_add_sku_unique.sql` creates the `products_sku_unique` table constraint. `20260818000100_add_unique_sku.sql` later creates a partial unique index on `products(sku)` where SKU is not null. These enforce overlapping uniqueness rules and may create redundant indexes. Preserve both historical files. Before removing either object in a future migration, inspect actual constraints/indexes and the remote migration history in staging and production.

### 4.2 Mixed transaction wrappers

Many historical migrations do not explicitly include `BEGIN`/`COMMIT`; the newest reservation lifecycle migration does. Do not retrofit transaction wrappers into already-deployed historical files. New migrations must use a 14-digit timestamp prefix and be transactional where the SQL operations support it. A non-transactional migration requires an explicit reason, rollback/forward-recovery plan and reviewer sign-off (for example, operations PostgreSQL does not allow in a transaction block).

### 4.3 Early permissive policies

The initial grocery schema creates broad write policies for several public catalogue/marketing tables. Later hardening migrations drop named demo-era write policies and introduce operator-aware policies. Correct effective access depends on the entire ordered migration chain. Do not judge final access from the first migration or from a single later file. The final result must be inspected with `pg_policies` and tested against `anon`, customer and staff roles in staging.

### 4.4 Early stock/coupon RPC grants

The initial stock/coupon RPC migration grants execution to `anon` and `authenticated`; later production hardening revokes public execution and grants service-role execution. This demonstrates why the final state must be assessed after all migrations and function replacement/grant changes.

## 5. Data ownership and sources of truth

| Data | Authoritative owner | Notes |
|---|---|---|
| Product identity and display | `products` + `categories` | Preserve existing product IDs and storefront query contract |
| Purchasable SKU/variant | Current model is product/SKU-centric | A normalized variant model is still an open Part 05 decision; do not infer that variants already exist |
| Physical stock | `inventory_balances` + `inventory_movements` | Movement ledger explains quantity changes |
| Held stock | `order_stock_reservations` | Warehouse-level reservation source; reservation worker requires deployment/scheduling |
| Storefront stock compatibility field | `products.stock` | Derived/synchronized sellable aggregate; not the independent physical-stock ledger |
| Purchase and receiving | `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items` | Existing RPCs perform transactional operations |
| Order records | `orders`, `order_items` | Item and price snapshots are essential for history |
| Payment attempts/records | `payment_transactions` | Current checkout is COD-only; broad method columns do not mean online methods are integrated |
| Coupons | `coupons`, `coupon_redemptions` | Coupon definition and redemption usage are separate concerns |
| Campaign/presentation metadata | `offers`, `homepage_sections`, `feature_flags` | Display metadata must not itself grant a discount; discount eligibility is a separate rule |
| Staff role | `staff` | Current fixed role values are not yet granular RBAC |
| Store configuration | `store_settings`, `dev_settings`, `feature_flags` | Keep public settings separate from private provider secrets |
| Media metadata | `image_slots` and Storage bucket | Object access is controlled by Storage policies |

## 6. Migration governance rules adopted in Part 02

1. Never edit a migration that may already have been applied to a shared or hosted environment.
2. Use `supabase migration new <descriptive_name>` with the installed CLI to create future migrations; inspect the generated timestamp and filename.
3. New migrations must be additive by default and carry an explicit compatibility plan.
4. Use explicit schemas (`public.` or other intended schema) in new SQL.
5. Enable RLS on all exposed application tables and define policies that match the business role/ownership model.
6. For `UPDATE`, define both `USING` and `WITH CHECK` when ownership or protected columns can change.
7. Treat views as privileged surfaces; explicitly choose invoker security or restrict access.
8. Prefer `SECURITY INVOKER`. When `SECURITY DEFINER` is justified, set a safe search path (prefer empty search path with fully schema-qualified references), check actor/resource authorization inside the function, revoke default execute privileges and grant only to required roles.
9. Preserve old RPC signatures or provide compatibility wrappers when application callers already use them.
10. Test the full migration chain on a disposable staging Supabase project before any shared environment.
11. Compare `supabase_migrations.schema_migrations` with the repository before repair/push. Migration repair changes tracking state; it does not execute or undo SQL.
12. Back up and verify restore procedures before production migrations.

## 7. Migration command policy

Supabase's November 4, 2026 changelog documents a CLI v3 breaking change: CLI v3 is local by default and confirms hosted-project changes. CI scripts must therefore use an explicitly reviewed CLI version and explicit remote targeting where appropriate. Never rely on a developer's implicit default target.

Recommended staging sequence (after confirming the installed CLI's `--help`):

- Inspect `supabase --version` and `supabase db --help`.
- Authenticate/link only the intended disposable staging project.
- List local/remote migration state.
- Back up staging if it contains meaningful data.
- Apply the migration chain to disposable staging using the explicitly remote command supported by the pinned CLI.
- Verify schema objects, functions, grants, policies and storage policies.
- Run SQL and application integration tests.
- Record the exact applied migration versions and results.

No command in this document authorizes applying migrations to production.

## 8. Important limitation

This inventory is generated from repository SQL source. It does not establish that the configured `project_id` is the production database, that any particular migration is live, or that SQL executes successfully. Those are staging/live verification tasks, not facts inferable from the migration files.
