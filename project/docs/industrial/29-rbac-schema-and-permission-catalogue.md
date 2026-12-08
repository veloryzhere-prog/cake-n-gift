# Part 03 — RBAC Schema and Permission Catalogue

## Schema objects

The migration introduces a private helper schema and six public tables that are not directly exposed to browser clients:

| Table | Purpose |
|---|---|
| `access_roles` | System and custom role definitions |
| `access_permissions` | Stable permission key catalogue with module/action descriptions |
| `access_role_permissions` | Role-to-permission grants |
| `staff_access_roles` | One or more roles assigned to a staff identity |
| `staff_permission_overrides` | Per-staff explicit allow/deny, reason and change attribution |
| `admin_approval_requests` | Sensitive-operation request/review records |

All six tables have RLS enabled, and direct `PUBLIC`, `anon` and `authenticated` table privileges are revoked. The intended interface is through permission-check and admin-management RPCs.

## Authorization evaluation

`private.staff_has_permission(staff_id, permission_key)`:

1. Rejects missing staff ID or empty permission key.
2. Requires the staff record to be active.
3. Checks for a per-person override; an existing override wins whether it is `true` or `false`.
4. Otherwise requires an assigned active access role with the requested permission.

Public current-user helpers expose `has_permission`, `has_any_permission` and `get_my_access_context`. `auth.uid()` is used as the identity source; user-editable metadata is not an authorization source.

## Default system role catalogue

- `owner`
- `system_admin`
- `operations_manager`
- `catalogue_manager`
- `inventory_manager`
- `procurement_manager`
- `order_manager`
- `fulfilment_manager`
- `marketing_manager`
- `customer_support`
- `finance_manager`
- `analyst`
- `delivery_operator`
- `operations_staff`
- `developer`

## Legacy compatibility mapping

| Existing `staff.role` | New access role |
|---|---|
| `admin` | `owner` |
| `manager` | `operations_manager` |
| `delivery` | `delivery_operator` |
| `staff` | `operations_staff` |
| `billing` | `finance_manager` |
| `developer` | `developer` |

The legacy column is not rewritten. The migration backfills current staff and installs an `AFTER INSERT` trigger to map future legacy staff records. Custom access-role assignments remain separate from the legacy role field.

**Production caution:** every existing legacy `admin` account is mapped to `owner`, not just a single configured email. Review the staging backfill and explicitly decide which accounts should retain owner authority before production rollout.

## Permission families

The catalogue includes permissions for:

- Admin access and dashboard.
- Staff read/invite/manage, role assignment, role definitions, permission overrides and owner assignment.
- Audit, settings, integrations, health and approvals.
- Catalogue, categories, brands and media.
- Inventory read/adjust/transfer/reserve/configure.
- Procurement and suppliers.
- Orders, cancellation and POS.
- Payments and refunds.
- Fulfilment and assigned delivery.
- Marketing, campaigns, offers, coupons and homepage content.
- Customers, support, reviews, analytics and notifications.
- Developer control-centre access.

## Protection boundaries

- Owner permissions cannot be edited through ordinary role administration.
- The last active owner cannot lose the owner role or be deactivated.
- Only an existing owner can assign/remove owner and system-admin assignments.
- Only an owner can modify the system-admin role grants or change a system-admin account's active status/overrides.
- A user cannot change their own roles, active status or permission overrides through these RPCs.
- Delivery operators are only permitted to update assigned deliveries, and the transition RPC checks the order's assigned delivery identity.
- Physical deletion of products, categories, suppliers and staff through ordinary client operations is not the supported retirement model; use archive/status workflows.
