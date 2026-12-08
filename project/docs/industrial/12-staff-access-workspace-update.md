# 12 — Staff & Access workspace update

## Scope

The existing staff feature was enhanced in place. The current database role values and `create-staff` Edge Function contract are preserved. No new staff schema or permission migration was added.

## Implemented in source

- Explicit staff field selection instead of `select('*')`.
- Search by full name, email, phone and vehicle.
- Role and active/inactive status filters.
- Bounded 12-row pagination.
- CSV export of the currently filtered directory.
- CSV formula-injection mitigation for cells beginning with formula characters.
- Summary cards for total, active and inactive staff.
- Refresh, loading, empty and error states.
- Safe compare-and-update of account status with a check against the previously read status.
- Prevent self-deactivation in the UI.
- Protect administrator accounts from the ordinary staff activation toggle.
- Preserve the existing `create-staff` Edge Function creation path.
- Explicitly explain that the current staff roles are fixed legacy roles, not a granular permission matrix.

## Existing authorization facts discovered

- The `/admin` route is protected by `ProtectedRoute` with `allowedRoles={['admin']}`.
- Delivery has a separate route and accepts delivery/admin roles.
- Developer tools have a separate developer route.
- The existing `is_store_operator()` helper recognizes admin, manager and developer.
- The staff management write policy is guarded by `is_admin_or_developer()`.
- The `create-staff` Edge Function independently checks that the caller is admin or developer before using service-role auth operations.
- Existing roles include admin, manager, delivery, staff, billing and developer.
- Manager, billing and general staff do not yet have a complete granular admin workspace. They must not be granted broad `/admin` access until module-level backend authorization is implemented.

## Important non-goals in this slice

- No database-enforced permission matrix.
- No role editing or role promotion UI.
- No expanded manager admin route access.
- No staff deletion.
- No live RLS policy changes.
- No deployment or live staff data changes.

These are intentionally deferred. Enabling role names in the frontend without matching database authorization would be misleading and unsafe.

## Static verification

`npm run verify:staff-admin` checks 14 source contracts covering field minimization, search, filters, pagination, CSV safety, self/admin protection, optimistic update behaviour, existing Edge Function integration and existing route/role guards.

This is static source verification only. Browser interaction, Supabase RLS and Edge Function behaviour still require staging tests.
