# Part 04 — Admin Design System and Control Centre

## Delivery summary

Part 04 implements the admin design-system and control-centre work package from `03-industrial-work-breakdown.md`. It builds on the Part 03 RBAC source and the existing admin modules. It does not replace the retail domain model or introduce a database migration.

## 1. UX and screen inventory

The admin shell groups the current workspaces into Command, Commerce Operations, Catalogue & Stock, Storefront & Growth, Customers & Insight, and Administration. Navigation entries are filtered using the current database-backed permission context. Existing detail drawers and operational screens remain the owners of their domain actions.

## 2. Design system

`src/index.css` now includes a reusable admin token layer for surface, text, muted text, borders, spacing/radius conventions, and card elevation. Shared styles cover page headings, secondary actions, saved-view controls, dashboard cards, task queues, charts, empty/error/loading states and pagination. Responsive breakpoints adapt the dashboard and saved-view controls for tablet and mobile widths.

Accessibility support includes a skip-to-content link, focus-visible outlines, dialog semantics, keyboard focus containment in the command dialog, explicit labels for search and controls, and reduced-motion overrides for the new dashboard motion/skeleton elements.

## 3. Responsive application shell

`src/pages/admin/AdminLayout.tsx` retains the existing responsive mobile navigation and grouped workspace navigation. Desktop sidebar collapse state is persisted as a non-sensitive browser preference. The command dialog can be opened from the header, Ctrl/Cmd+K or `/` when focus is not in a text-entry control.

## 4. Command palette and global record search

The command palette combines permission-filtered workspace navigation and quick actions with a debounced search of actual product, order and customer records. Product, order and customer requests are sent only when the current user has the matching read permission (`catalogue.read`, `orders.read`, `customers.read`). The customer search reuses the Part 03 `get_customer_summaries` RPC. Product columns use separate parameterized `ilike` filters rather than concatenating user input into a PostgREST `.or()` expression. Results navigate to the corresponding workspace using a query string that the destination page consumes.

Global search is limited to five results per record field/type and a bounded 80-character search term. It is a convenience search, not a replacement for server-side authorization or the full workspace's filters.

## 5. Tables, saved views and pagination

`src/components/admin/SavedViewsBar.tsx` provides reusable saved filters for product and order lists. Views are scoped by module and authenticated user ID and stored in that user's current browser storage. They are limited to 12 per scope and 32 characters per view name. The UI explicitly describes them as device-local; they are not synchronized across browsers or devices.

The product catalogue retains its existing filters, sort, selection, bulk active-state operations, export and 25-row pagination. The orders list adds 25-row pagination, order-number/status saved views and deep-link query support. The customer workspace consumes `?q=` global-search links and retains its server-paginated result list.

## 6. Dashboard and work queues

`src/pages/admin/AdminDashboard.tsx` is a task-oriented control centre using the existing `get_dashboard_snapshot` RPC and existing product/order tables. It includes business summary metrics, permission-filtered operational queues, a seven-calendar-day revenue visualization, quick actions, recent orders and product performance. It has loading, error, retry, and empty states. Order and product detail panels are rendered only when the current user has the corresponding read permission.

The chart is a CSS/DOM visualization with an accessible text description; it does not add a charting dependency. Revenue excludes cancelled and rejected orders. Values and labels are sourced from existing project data; no sample/demo data is inserted.

## 7. Data and security boundary

- No database schema migration was added.
- No live Supabase database was modified.
- No Edge Function was deployed.
- The dashboard and record search reuse existing RBAC permission checks and RPC contracts.
- UI permission filtering is not treated as the security boundary; the underlying Supabase RLS/RPC authorization remains authoritative.
- Saved views contain only the list's current filter/sort text and are stored locally; they do not contain order/customer records.

## 8. Source files changed

- `src/pages/admin/AdminLayout.tsx`
- `src/pages/admin/AdminDashboard.tsx`
- `src/pages/admin/AdminOrders.tsx`
- `src/pages/admin/AdminProducts.tsx`
- `src/pages/admin/AdminCustomers.tsx`
- `src/components/admin/SavedViewsBar.tsx` (new)
- `src/index.css`
- `scripts/verify-part-04-admin-control-centre.mjs` (new)
- `package.json`
- `docs/industrial/34-part-04-admin-design-system-and-control-centre.md` (new)
- `docs/industrial/35-part-04-verification-and-open-gates.md` (new)

## 9. Completion boundary

This is a source-level Part 04 implementation. It is not a claim of a completed production release. The package-based typecheck/build, browser/device QA, and staging permission/RLS checks must pass in the project's supported Node/dependency environment and an authorized staging Supabase project before deployment.
