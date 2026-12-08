# Part 03 — Test and Deployment Gates

## Source-level checks

Run:

```bash
npm run verify:part3
npm run verify:all-static
```

`verify:part3` asserts the presence of the RBAC migration contracts, route gates, staff/access/approval UI RPC calls, protected owner/system-admin rules, RLS policy cleanup, Edge Function permission integration and service-role-only order transition boundary.

## Required staging tests

1. Apply the complete migration chain to an empty disposable Supabase project.
2. Apply the migration to a staging clone with representative staff records.
3. Inspect the backfill: every legacy `admin` becomes `owner`; manually review each account.
4. Verify owner, system administrator, operations manager, catalogue manager, inventory manager, procurement manager, order manager, fulfilment manager, marketing manager, finance manager, customer support, analyst, delivery operator, operations staff and developer permission sets.
5. Verify inactive staff receives no permissions.
6. Verify explicit allow and deny overrides, including deny overriding a role grant.
7. Verify no user can change their own role, active status or overrides.
8. Verify the last active owner cannot be removed/deactivated.
9. Verify non-owner system administrators cannot assign/remove system administrators, change their status or override their permissions.
10. Verify a delivery operator sees only assigned orders and cannot update another operator's order.
11. Verify order transitions remain on the existing legal state machine and reservation commit/release behavior.
12. Verify specialist staff cannot read or mutate unrelated modules through Data API, Edge Functions or RPCs.
13. Verify direct RBAC table access is denied and the intended RPCs work.
14. Verify broad legacy permissive policies were removed; remember permissive RLS policies combine with OR.
15. Verify `transition_order_status` cannot be called by `anon` or `authenticated` and works only through the trusted Edge Function path.
16. Verify approval requests cannot be self-reviewed and approved records do not execute underlying operations.
17. Verify storage media upload/update/delete permissions with the actual bucket and object operations.
18. Verify exact `APP_ORIGINS` CORS behavior and Edge Function secrets.
19. Verify staff creation, Auth cleanup on failed row creation, and role-mapping trigger behavior.
20. Run browser E2E tests for each role's routes, menus, forbidden pages and actual mutations.
21. Verify that creating a new legacy `admin` account requires `staff.owner.assign`, because the legacy role is mapped to the protected `owner` role.

## Current validation state (2026-11-17)

- Part 03 RBAC source-contract verification: 54 checks passed after adding explicit checks for owner-only legacy-admin creation and caller-JWT propagation to the product importer permission RPC.
- The full `npm run verify:all-static` suite was rerun against the merged Part 02 + Part 03 source. It covers commerce/inventory, reservation integrity, server integrations, staff administration, migration governance, backend foundation, Edge Function syntax, Part 02 documentation, HTTP contract behavior, Part 01 architecture and Part 03 RBAC.
- The migration governance checker reports 37 passed, 0 failed and 10 review warnings. The warnings call for manual review of existing `SECURITY DEFINER` functions and legacy migration filenames; they are not assertions that those migrations executed.
- Edge Function TypeScript syntax checks cover 15 files and passed. This is syntax-only validation, not Deno typechecking or execution.
- Dependency installation (`npm ci`) did not complete in this environment. The extracted source therefore has no complete project dependency tree. `npm run typecheck` is blocked by missing React and related type packages; the Vite build and ESLint could not run because their executables are unavailable. The available Node runtime is 22.16.0, below the `@zxing/library` Node >=24 engine requirement stated by the package.
- Deno, PostgreSQL/`psql`, and Supabase CLI runtimes are unavailable here. No PostgreSQL migration execution, live JWT/RLS test, Edge Function deployment, live Supabase modification or browser E2E test was performed.

## Production deployment gate

Do not apply `20261116100000_staff_rbac_and_access_control.sql` to production until the migration is tested on staging, the full legacy-admin-to-owner backfill is reviewed, the RLS tests pass with real JWTs, the exact `APP_ORIGINS` list is configured, all Edge Function deployments are ready, and a production backup/restore path is verified.
