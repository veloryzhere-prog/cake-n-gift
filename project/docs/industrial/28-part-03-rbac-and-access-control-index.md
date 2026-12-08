# Part 03 — Identity, Administration and Permissions

## Scope

Part 03 adds database-backed staff role and permission management to the existing Daily Shop application. It preserves the legacy `public.staff.role` field and existing sign-in entry points while introducing role assignments, a stable permission catalogue, per-person allow/deny overrides, administrative approval records, and route/Edge Function integration.

**Business decisions:** inventory-owned retail; hybrid fulfilment; admin-first development. Existing admin, catalogue, inventory, purchasing, reservation, POS, order, delivery and developer areas remain in scope and are not replaced.

## Work packages

| Work package | Implementation | Evidence |
|---|---|---|
| 03.1 Admin authentication | Existing Supabase Auth flows retained; admin bootstrap remains bound to configured `ADMIN_EMAIL` and legacy `admin` staff identity | `supabase/functions/admin-auth/index.ts`, `src/store/StoreContext.tsx` |
| 03.2 Staff management | Existing staff directory remains; audited status changes use `admin_set_staff_active` | `src/pages/admin/AdminStaff.tsx`, RBAC migration |
| 03.3 Role catalogue | System and custom access roles with database assignments | `public.access_roles`, `public.staff_access_roles` |
| 03.4 Permissions | Stable permission keys and role grants, with per-staff allow/deny overrides | `public.access_permissions`, `public.access_role_permissions`, `public.staff_permission_overrides` |
| 03.5 Audit | RBAC actions write audit entries; direct staff/audit table access is restricted | RBAC migration |
| 03.6 Approvals | Request/review queue, expiry and no-self-review rule | `public.admin_approval_requests`, `AdminApprovals.tsx` |
| 03.7 Route/API integration | Admin, delivery and developer entry points plus sensitive Edge Functions use permission contracts | `src/App.tsx`, `_shared/permissions.ts`, Edge Functions |

## Important architecture decisions

1. The database is authoritative for staff activity, assigned roles, active role grants and per-person overrides. The browser permission list is only for interface rendering.
2. Authorization does not trust `user_metadata` or a client-supplied role.
3. Legacy roles are retained for compatibility and mapped to access roles by migration/backfill and an insert trigger.
4. Direct browser access to new RBAC tables is revoked. Administrative operations use narrowly scoped, validating RPCs.
5. Sensitive order transition RPC execution is restricted to `service_role`; the authenticated Edge Function validates the caller first, and the RPC revalidates current permission and delivery assignment.
6. `owner` and `system_admin` are protected. Only an owner can grant owner-level permission, assign/remove system administrators, or alter system-administrator overrides/status.
7. The approval queue records an approval decision. **An approved record does not itself execute a refund, price change, stock adjustment or other business transaction.** Transaction-level approval enforcement remains a dependent work item in the relevant business parts.
8. The developer area remains separate from the ordinary admin shell, and the developer role retains the domain access needed by its existing operational screens. It does not receive owner or staff-governance authority by default.

## Migration

`supabase/migrations/20261116100000_staff_rbac_and_access_control.sql`

This is an additive migration candidate. It has not been applied to a live or staging database in this execution. It must be reviewed and applied to a disposable/staging Supabase project first.

## Verification

Run:

```bash
npm run verify:part3
npm run verify:all-static
```

The Part 03 verifier checks source and migration contracts. It does not execute PostgreSQL, validate RLS behavior against actual JWTs, deploy Edge Functions, or verify a production project.

## Open release gates

- Apply the migration to a staging database and verify the entire ordered migration chain.
- Confirm which legacy `staff.role = 'admin'` accounts should become owners. The migration maps every such account to `owner`; review this before production.
- Test owner bootstrap and last-owner protections with separate test accounts.
- Test RLS using real customer, specialist, delivery, system-admin and owner JWTs.
- Deploy and test all changed Edge Functions with exact `APP_ORIGINS` and secret configuration.
- Verify direct table grants, audit behavior and storage policies.
- Connect approval decisions to the underlying transaction workflows before describing any sensitive operation as approval-enforced.
- Complete dependency-backed TypeScript, lint, Vite build, Deno tests and browser end-to-end tests.
