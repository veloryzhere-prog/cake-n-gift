# The Daily Shop 2.0 — Priority Defect and Gap Register

Severity meanings:
- **P0:** must be resolved before enabling production transactions/release.
- **P1:** high-priority architecture or operational gap.
- **P2:** needed for the intended industrial admin/marketing experience.
- **P3:** later enhancement.

| ID | Priority | Area | Finding | Required work |
|---|---|---|---|---|
| TDS-001 | P0 | Build | Production build is not currently verifiable: the captured dependency tree lacked Rollup’s Linux optional binary, the deliverable intentionally excludes node_modules, and this environment cannot resolve registry.npmjs.org for a clean install | Reinstall from package-lock.json in a Node 24+ environment with registry access, then rerun production build |
| TDS-002 | P0 | Tests | Deno runner is absent in the current environment | Run existing test suite in a Deno-enabled environment and add CI coverage |
| TDS-003 | P0 | Payments | Actual checkout accepts COD only; online provider adapter/webhook/reconciliation is absent | Select provider, implement signed webhook/idempotency and sandbox tests before enabling online methods |
| TDS-004 | P0 | Tax/pricing | Sales order RPC writes tax as zero | Define product tax classification/rules and verify with the business's tax adviser before live sales |
| TDS-005 | P0 | Live validation | Live database and deployment state not verified | Connect to authorized staging, validate migration history/RLS/storage, then stage release |
| TDS-006 | P1 | Inventory | Order/POS RPCs previously included inactive warehouses in stock checks/allocation | Additive migration `20261115103000_active_warehouse_inventory_integrity.sql` now filters checks and allocation to active warehouses and synchronizes the storefront stock aggregate; staging execution and acceptance tests remain pending |
| TDS-007 | P1 | Inventory | Stock is decremented at pending order creation; no expiring reservation lifecycle | Implement reservation, expiry, confirm/commit and release paths |
| TDS-008 | P1 | Catalogue | No distinct product variant model found | Add variants if independent pack sizes/SKUs are required by the real catalogue |
| TDS-009 | P1 | Fulfilment | No third-party delivery adapter found | Add provider interface, serviceability, job creation, callback and cancellation adapter |
| TDS-010 | P1 | Serviceability | Existing customer eligibility is a single radius from one configured store | Implement service zones and fulfilment location/capacity rules for hybrid operation |
| TDS-011 | P1 | Cart | Customer cart persists in localStorage only | Add account-backed cart persistence and guest-cart merge if cross-device continuity is required |
| TDS-012 | P1 | Roles | `manager`/`billing` staff roles have incomplete web destinations/portals | Design granular permissions and role-specific operational workspaces; do not broadly grant admin |
| TDS-013 | P2 | Marketing | Campaign model reuses offers; current placement constrained to homepage hero | Separate campaign, creative, placement, audience and promotion-rule entities |
| TDS-014 | P2 | Marketing | Impression/click/conversion event tracking not found | Add deduplicated events and defined attribution model |
| TDS-015 | P2 | Marketing | No audience targeting/segments in current campaign model | Add validated audience rules and preview eligibility |
| TDS-016 | P2 | CMS | Homepage edits publish immediately | Add drafts, preview, approvals, scheduling, version history and rollback |
| TDS-017 | P2 | Coupons | Existing coupon rules do not show a customer-level redemption ledger | Add redemption rows and per-customer limits/stacking rules if business policy requires them |
| TDS-018 | P2 | Admin | Admin shell originally had flat navigation and no command palette | First slice implemented grouped navigation and command navigation; continue with saved views/global record search and contextual actions |
| TDS-019 | P2 | Admin | Business-facing homepage/media tools originally lived in developer area | First slice adds admin routes for homepage sections and media slots; expand content/page builder next |
| TDS-020 | P3 | Code quality | Repository has duplicate barcode scanner component files and 80 lint warnings | Review duplication and remove warnings incrementally without broad refactoring |

## Catalogue workspace update (source changes prepared)

- TDS-021 (P2): product list had only basic name/SKU/barcode search and no category/status filters, pagination or export. The current source adds category/status filters, sorting, pagination, multi-selection, bulk active-state updates and filtered CSV export.
- TDS-022 (P2): category management performed hard deletion and prevented category renaming. The current source uses soft archival/restoration and editable names while preserving existing category slugs.
- TDS-023 (P2): editing an inactive product sent `is_active: true`, unintentionally reactivating it. The current save path preserves the existing active state.
- TDS-024 (P2): product/category update calls could report success for zero affected rows when RLS filtered the mutation. The current service functions request returned IDs and detect no-op outcomes.

These changes have passed syntax transpilation only. Full typecheck, build, browser testing and live RLS validation are still pending because the current execution environment has no complete dependency installation or Supabase staging session.


## Inventory control workspace update

- TDS-025 (P2): inventory workspace lacked effective catalogue search, status filtering, pagination, warehouse-aware export and movement history presentation. The current source adds these controls, active-warehouse aggregation and explicit on-hand terminology.
- TDS-026 (P2): historical inventory movements could not label inactive warehouses because the UI fetched only active warehouse rows. The current source fetches warehouse metadata for history while restricting operational selectors to active warehouses.
- TDS-027 (P2): warehouse create/default/transfer UI could leave saving state stuck after a thrown network exception. The current source wraps these operations in catch/finally handling.

The inventory workspace update has passed TypeScript/TSX syntax transpilation across 112 files. Full type checking, lint, build, Deno tests, browser tests and live RLS/RPC validation remain pending. No new migration or live database mutation was performed.


## Purchasing and receiving workspace update

- TDS-028 (P2): purchasing UI did not expose the existing supplier `tax_id` field, despite the backend storing it. The current source adds the Tax ID / GSTIN input.
- TDS-029 (P2): purchase-order queue had no search, status filtering or pagination. The current source adds PO/supplier search, status filtering and 10-row pages over the latest 50 records.
- TDS-030 (P2): purchase-order detail fetches could leave stale line items visible or allow an earlier response to overwrite a later selection. The current source clears detail state and suppresses stale responses.
- TDS-031 (P2): supplier creation, PO creation and goods receipt could leave saving state set after a thrown network error. The current source uses explicit exception handling and `finally` cleanup.
- TDS-032 (P2): receipt quantity validation existed primarily in the database RPC and HTML max attribute. The current source also checks whole-number quantities against outstanding quantities before submission; the RPC remains authoritative.
- TDS-033 (P2): purchase order internal notes were always sent as null and no draft total preview existed. The current source adds internal notes and clearly labelled client-side estimates; authoritative totals remain database-calculated.

These purchasing changes passed TypeScript/TSX syntax transpilation only. Full type checking, lint, production build, browser tests and live Supabase RLS/RPC verification remain outstanding. No schema migration or live write was performed.


## Active-warehouse inventory integrity update

- TDS-006: source remediation is implemented in `20261115103000_active_warehouse_inventory_integrity.sql`. Checkout and POS availability checks, row locks and allocation now use active warehouses only. `products.stock` is synchronized to active-warehouse on-hand totals by database triggers, including warehouse activation/deactivation.
- The migration has not been applied to staging or production. PostgreSQL execution and RLS/RPC acceptance tests remain pending.
- TDS-007 remains open: a true warehouse-level expiring reservation ledger, reservation expiry, commit and release lifecycle still needs a separate migration and coordinated order/fulfilment changes. The current COD checkout decrements stock at order creation, and POS decrements stock at sale.
