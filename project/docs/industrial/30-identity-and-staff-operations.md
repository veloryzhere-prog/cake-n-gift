# Part 03 — Identity and Staff Operations

## Existing identity is preserved

Daily Shop continues to use Supabase Auth and the existing `public.staff` identity record. This migration does not introduce a second authentication provider or rewrite existing staff IDs.

The existing staff directory remains the operational source for staff contact and account status. RBAC role assignments live in `staff_access_roles` and do not require changing `staff.role`.

## Admin RPCs

- `admin_list_staff_access()` — authorized staff directory with legacy role, assigned access roles and override summary.
- `admin_list_delivery_staff()` — restricted active delivery-operator lookup for fulfilment assignment; it does not expose the whole staff directory.
- `admin_get_access_matrix()` — roles, permissions and staff map for an authorized access administrator.
- `admin_create_access_role()` — creates a validated custom role key and definition.
- `admin_update_role_permissions()` — replaces the grant set after validating keys and protected-role rules.
- `admin_assign_staff_roles()` — replaces a staff member's role set with owner/system-admin protections.
- `admin_set_staff_active()` — audited activation/deactivation with self and protected-account guards.
- `admin_set_staff_permission_override()` — adds an explicit allow or deny with reason.
- `admin_clear_staff_permission_override()` — removes an override with a reason.

## Staff UI

`src/pages/admin/AdminAccess.tsx` manages role definitions, permission grants, staff role assignment and per-person overrides. The existing `AdminStaff.tsx` directory remains in place; its activation control uses the audited RPC, not a direct `staff.is_active` update.

## Role assignment semantics

- Staff can have more than one active access role.
- The effective grant set is the union of assigned role grants, unless an explicit per-person override exists for a permission; that override wins.
- Assigning a custom role is distinct from modifying the legacy role value.
- The owner role is protected from ordinary edits and overrides.
- A user cannot manage their own roles or overrides.

## Staff creation compatibility

The existing `create-staff` Edge Function still accepts the established legacy staff-role values and uses its existing Auth-user provisioning flow. The migration's insert trigger maps the new staff row to the corresponding access role. Custom role assignment can be performed afterward through the access-control UI/RPC.

## Open identity checks

- Verify `ADMIN_EMAIL` and `ADMIN_ACCESS_CODE` behavior in staging.
- Confirm all legacy admin accounts that will be mapped to `owner`.
- Confirm no inactive staff retains effective permissions; `staff_has_permission` rejects inactive staff.
- Test account creation rollback if the Auth user is created but staff insertion fails.
- Test staff deactivation against active sessions; database permissions become false immediately, while the browser's cached permission display refreshes on the next auth-context refresh/session reload.
