# The Daily Shop 2.0 — Phase 00 Repository Audit

**Audit basis:** uploaded `the daily shopmast.11.rar`, inner `project/` application directory  
**Audit type:** static source and local-tooling audit  
**Status:** source inspection completed; runtime and live-environment verification remain blocked  
**Business model:** inventory-owned retail  
**Fulfilment:** hybrid (internal operations plus configured third-party providers; pickup only if the business enables it)  
**Implementation priority:** admin-first

## 1. Executive summary

The archive contains an existing React/Supabase commerce application, not an empty storefront template. It already has customer shopping routes, a substantial admin area, a separate delivery portal, a developer control centre, Supabase Edge Functions, and 29 database migrations. The recent migrations add meaningful first-party retail operations such as warehouses, inventory balances and movements, supplier purchasing, goods receipts, payment transaction records, transactional order creation, homepage campaigns and catalogue import support.

The appropriate strategy is to strengthen and integrate the existing product. Do not replace it with a new template or create a second independent commerce stack.

The first admin-first code slice has been implemented in the working copy:

- Reworked the admin shell into grouped operational workspaces.
- Added a keyboard-accessible command palette (`Ctrl/Cmd + K`, or `/` when focus is not in an editable field).
- Added an admin homepage-section editor using the existing `homepage_sections` records.
- Added an admin media-slot manager using the existing `image_slots` table and `media` storage bucket.
- Improved loading/error/refresh handling in the existing CMS hooks.
- Corrected audit-event attribution so the authenticated user's email (or user ID fallback) is recorded instead of the literal `developer`.
- Removed a duplicate toast insertion that caused each toast to be appended twice.
- Removed three `.log` files from the public static-assets directory so they are not copied into a production build.

No database migration was added or applied. No live Supabase database was queried, no payment provider was contacted, and no deployment was performed.

## 2. Actual technology and repository inventory

| Area | Observed implementation |
|---|---|
| Frontend | React 18 + TypeScript |
| Build | Vite 5 |
| Routing | React Router 7 |
| Backend/data | Supabase JS client and Supabase Edge Functions |
| Database | PostgreSQL through Supabase migrations/RPCs |
| UI styling | Tailwind CSS 3 and project CSS tokens |
| Motion | Framer Motion 13 |
| Icons | lucide-react |
| Authentication | Supabase Auth, staff-role hydration, custom admin/developer entry functions |
| Storage | Supabase Storage `media` bucket |
| Edge runtime | Deno functions |
| Migrations | 29 SQL migration files |
| Edge functions | 12 deployable function directories with `index.ts`; two empty ERPNext-named placeholders and one `_shared` folder |
| Test command | `deno test tests/ supabase/functions/fetch-product-metadata/index_test.ts` |

The inner application package still has a generic Vite starter package name/version. That is metadata housekeeping, not a runtime defect.

### Existing customer routes

Home, products, product detail, category, offers, search, checkout, order success, order history, order tracking, wishlist, account, addresses, authentication, help, contact, privacy, terms, about, refund policy and delivery policy.

### Existing admin pages

Dashboard, orders, POS, products, categories, inventory, purchasing, customers, offers, marketing, coupons, delivery, reviews, analytics, staff and settings.

### Existing delivery pages

Delivery login, delivery dashboard and delivery profile.

### Existing developer pages

Developer dashboard, homepage builder, feature manager, system health, developer settings, documentation, audit log, content manager, roadmap, developer orders/analytics and media manager.

### Existing backend functions

`admin-auth`, `assign-order`, `cancel-order`, `create-staff`, `developer-auth`, `expire-order-reservations`, `fetch-product-metadata`, `get-billing-orders`, `get-delivery-orders`, `place-order`, `send-whatsapp` and `update-order-status`. Two ERPNext-named directories are empty placeholders with no `index.ts`; they are not implemented integrations. The `_shared` directory is not a deployable function.

## 3. Existing retail capabilities confirmed in source

The current migration chain includes:

- Product SKU uniqueness and barcode support.
- Store settings and customer delivery coordinates.
- Staff records and role checks.
- Order lifecycle and status transition functions.
- Refund and cancellation infrastructure.
- Warehouses and inventory balances.
- Inventory movement ledger.
- Suppliers, purchase orders and goods receipts.
- Payment transaction records.
- POS sale RPC.
- Transactional order creation with inventory decrement.
- Storefront campaign fields, scheduled campaign dates, popup controls, priority and responsive hero image fields.
- Homepage sections, feature flags, developer settings, image slots and audit log.

This is a meaningful base, but not yet a complete industrial commerce operation.

## 4. Important observed gaps and risks

### P0 — Production/release blockers

1. **Online payment is not integrated.** The checkout Edge Function accepts only `COD`; the customer checkout UI also communicates that online payment is unavailable. The payment table can record several method names, but a provider adapter, signed webhook handling, provider event lifecycle and automated reconciliation are not present in the inspected application. Do not enable UPI/card flags until a real provider integration is implemented and verified.
2. **Build could not be verified in this Linux workspace.** The captured dependency tree did not contain Rollup's Linux x64 optional native package, although the lockfile declares the platform package. A clean reinstall is required. The later reinstall attempt could not reach `registry.npmjs.org` because DNS resolution is unavailable in this environment. The distributable source ZIP intentionally excludes `node_modules`. This is an unresolved dependency/runtime validation blocker, not a confirmed application source-code build defect.
3. **Automated tests could not run.** The project's test script uses Deno; Deno is not installed in this environment. TypeScript and ESLint were run independently.
4. **Live services were not verified.** The archive does not provide an authenticated, safe staging session for querying the actual database or running provider callbacks. Do not infer production schema state or claim live integration success from static SQL alone.

### P1 — High-priority commerce architecture gaps

1. **Stock is deducted at order creation.** The transactional order RPC decrements warehouse `on_hand` during creation of a pending COD order. There is no complete expiring reservation lifecycle for abandoned/pending checkouts. Pending orders can therefore hold stock until cancelled/rejected or otherwise resolved.
2. **Inactive warehouse filtering needs correction.** The order RPC's availability sum and allocation loop do not consistently exclude warehouses where `is_active = false`. A deactivated location should not supply customer orders. Correct this in a reviewed additive migration and test against a staging database before production.
3. **Sales tax is hard-coded to zero in order creation.** The order RPC writes `tax = 0`; purchase-order item tax fields exist, but customer sales tax is not calculated from a product tax classification/rule engine. This must be resolved for the actual product assortment and business tax obligations before live sales.
4. **No actual product variant model was found.** SKU and barcode are currently attached to products. The planned platform needs separately purchasable variants if pack sizes/volumes are separate SKUs.
5. **No third-party delivery provider adapter was found.** The application supports an internal delivery role/portal and manually recorded courier/tracking information, but not provider serviceability/job creation/webhook integrations.
6. **Serviceability is currently based on one store coordinate/radius.** A hybrid and future multi-location operation needs explicit service zones, location eligibility, fulfilment routing and capacity rules.
7. **Customer carts are browser-local.** `StoreContext` persists carts in `localStorage`; there is no server-persisted customer cart for cross-device continuity or server-side cart recovery.
8. **Role destinations are incomplete.** `manager`, `billing` and general `staff` do not receive dedicated operational landing pages from the current auth landing function. The admin route is guarded for `admin` only. A billing Edge Function exists, but no dedicated billing UI route was found. Do not broadly grant `/admin` to every role; implement a granular permission matrix first.

### P2 — Admin, marketing and content gaps

1. **Homepage builder and media management were originally only in the developer area.** The existing RLS helper already allows the admin role to manage homepage sections and image slots. The first code slice adds business-admin pages for these two existing capabilities without exposing developer-only feature flags or system configuration.
2. **Campaigns share the `offers` record model.** The admin campaign editor supports offer/announcement/ad campaign types, schedules, CTA, priority, desktop/mobile image URL and popup frequency, but the migration constrains campaign placements to `homepage_hero`.
3. **No campaign event analytics were found.** Impression, click, add-to-cart and attributed-order event tracking is not implemented in the storefront marketing component inspected.
4. **No audience/segment targeting was found** in the existing campaign schema/UI.
5. **Popup selection is basic.** The storefront currently selects a popup-enabled offer and applies the configured visit/session/daily frequency. It is not yet a targeting/rules engine.
6. **Coupon rules are basic.** The transactional SQL validates global usage count, expiry, minimum order, discount type/value and maximum discount. A customer-level redemption ledger and richer eligibility/stacking policies were not found.
7. **Homepage section changes go live immediately.** A full draft, approval, schedule, preview-diff and rollback/version lifecycle is still required.
8. **Admin navigation was a flat list.** The first code slice changes it to grouped workspaces with a responsive sidebar and command navigation, but this does not yet implement global record search, saved views, custom table columns or granular per-action permissions.

## 5. Security observations

- The earliest CMS migration created permissive write policies for anonymous/authenticated users. A later production-hardening migration explicitly drops those named demo write policies and replaces them with role-aware policies. Review the final ordered migration chain when validating any staging/production project; do not judge the live policy set from the earliest migration in isolation.
- Homepage sections and image slots have admin/developer write permissions in the later security migration, which supports the new admin routes.
- Media storage mutations are restricted to admin/developer roles in the later hardening migration.
- The archive included a Supabase CLI local-access file by name. Its contents were deliberately not inspected or copied into the working source. Treat the original archive as sensitive; if it has been shared outside a trusted private workspace, revoke/rotate the associated CLI access credential.
- Three `.log` files were stored in `public/`, which Vite copies to distributable static output. They were removed from the working copy. Their contents were not reproduced in this audit.

## 6. First admin-first implementation in this working copy

| File | Change |
|---|---|
| `src/pages/admin/AdminLayout.tsx` | Rebuilt grouped navigation, responsive/collapsible sidebar, active route context, command palette, keyboard shortcut and quick navigation |
| `src/pages/admin/AdminHomepageBuilder.tsx` | New light-theme admin page for the existing homepage-section records; edit content, toggle visibility, reorder and preview the storefront |
| `src/pages/admin/AdminMediaLibrary.tsx` | New light-theme admin page for existing image slots; search/filter, preview, safe image replacement, alt text and previous-image restoration |
| `src/App.tsx` | Added `/admin/homepage` and `/admin/media` routes under the existing admin-only route guard |
| `src/lib/useDeveloperCMS.ts` | Added visible load errors/refresh to homepage and media hooks; improved audit actor attribution and before/after records |
| `src/store/StoreContext.tsx` | Removed duplicate toast insertion |
| `public/Untitled-1.log`, `public/Untitled-2.log`, `public/Untitled-3.log` | Removed from public static assets |

No SQL migrations were added in this slice. Existing database permissions and tables are reused.

## 7. Validation results

| Check | Result | Notes |
|---|---|---|
| TypeScript | PASS | `tsc --noEmit -p tsconfig.app.json` |
| ESLint | PASS WITH WARNINGS | 0 errors, 80 warnings across the repository; most warnings predate the new admin pages |
| Vite production build | BLOCKED | Captured dependency tree lacked `@rollup/rollup-linux-x64-gnu`; clean reinstall could not run because npm registry DNS is unavailable |
| Project test script | BLOCKED | `deno: not found` |
| Live Supabase verification | NOT RUN | No authenticated staging/production access used |
| Payment provider tests | NOT RUN | No configured provider session/credentials used |
| Third-party delivery tests | NOT RUN | No provider adapter/configuration found |
| Deployment | NOT RUN | No deployment was performed |

## 8. Phase 00 exit status

**Static source audit: completed.**  
**Phase 00 overall release gate: not yet passed.**

The remaining baseline requirements are a reproducible clean dependency install, a successful production build, running the Deno tests in a Deno-enabled environment, and validating the intended staging database/migration state with an authorized project connection.

## 9. Immediate next implementation priorities

1. Finish the admin shell and permission matrix without granting excessive access to manager/billing/staff roles.
2. Move business-facing content/media management into the admin workspace while keeping developer-only feature flags and system controls restricted.
3. Review inventory/order RPCs and design expiring stock reservations, active-location filtering and safe cancellation recovery.
4. Implement a real sales tax/pricing model based on verified business/product requirements.
5. Build the product variant model if actual products require independent sellable pack sizes.
6. Add provider-independent payment and delivery adapters with idempotent callback processing.
7. Separate campaign/creative/placement/event records from discount entitlement rules.
8. Add homepage draft/publish/version workflow and marketing analytics.
9. Integrate customer storefront flows only after the corresponding admin/backend domains pass acceptance tests.
