# Part 04 — Verification and Open Gates

## Automated source verification

Run:

```bash
npm run verify:part4
npm run verify:part3
npm run verify:all-static
```

The Part 04 verifier checks the expected source integrations, permission gates, saved-view bounds and user scoping, deep-link consumption, pagination, dashboard states, design tokens, responsive breakpoints and reduced-motion styling. These are static source-contract checks; they do not execute a browser or query a live database.

## Results recorded for this source package (17 November 2026)

- Part 04 verifier: **36/36** checks passed.
- Full repository `npm run verify:all-static`: passed, including the Part 03 RBAC suite (**54 checks**) and existing inventory, reservation, integration, migration-governance, backend, HTTP-contract and Part 01 suites. The migration-governance suite still reports 10 non-failing review warnings for historical SECURITY DEFINER/legacy migration review; these are not introduced by Part 04.
- TypeScript/TSX parser scan: **102 source files, zero syntax diagnostics**.
- Dependency-backed typecheck, lint, production build, browser/device testing and staging database verification: not completed in this environment.

## Required local verification

Use the Node version specified by the repository's current project setup, install the lockfile-pinned dependencies, then run:

```bash
npm ci
npm run typecheck
npm run lint
npm run build
```

Run the browser tests used by the project after the development server is started. Verify at minimum:

1. Admin shell navigation at 360px, 768px, 1024px and desktop widths.
2. Sidebar collapse preference survives a refresh without covering the main content.
3. Ctrl/Cmd+K and `/` open the command dialog; Escape closes it; Tab remains inside it while open.
4. Search only requests record types for which the current staff user has the corresponding read permission.
5. Product, order and customer results navigate to a destination that applies the query.
6. Saved views can be created, applied, removed, and remain separated by user and module in local storage.
7. Orders paginate at 25 records and reset to page one when the filter/search changes.
8. Product list filters, bulk selection and CSV export remain functional after the shell/style changes.
9. Dashboard loading, retry, empty and permission-limited states render correctly.
10. Reduced-motion preference suppresses the newly introduced transitions/skeleton animation.
11. Keyboard-only access, screen-reader labels, contrast and focus visibility pass a manual review.

## Staging checks required

Use a disposable staging database and real test staff accounts with distinct permissions. Do not test permissions by editing user metadata. Verify that `get_dashboard_snapshot`, `get_customer_summaries`, and table queries return only the data allowed by the existing Part 03 database authorization/RLS. Confirm that a user without `orders.read`, `catalogue.read`, or `customers.read` does not trigger the matching global-search query and cannot bypass authorization by entering a direct route or invoking an RPC manually.

## Current execution-environment limitations

The implementation environment did not have a complete project dependency tree. A dependency-backed TypeScript check/build and browser test run therefore cannot be represented as passed. No live Supabase credentials or staging project were used, so database/RLS behavior and production deployment are not certified by this source package.

## Exit criteria

Part 04 can be marked release-ready only after the local typecheck, lint and build pass; the listed responsive/accessibility browser checks pass; and staging role-negative/positive tests confirm the server-side authorization boundary. Record the test output and environment with the release evidence.
