# Part 03 — Route and Edge Function Authorization

## Frontend route gates

`src/App.tsx` uses `ProtectedRoute.requiredPermission` for:

- `/admin` → `admin.access`
- `/delivery` → `delivery.read_assigned`
- `/developer` → `system.developer_tools.access`

Nested admin workspaces use `PermissionGate`, including orders, POS, catalogue, inventory, purchasing, customer, marketing, analytics, staff, access control, approvals, settings, homepage and media. The `PermissionGate` supports one required permission or an any-of set.

`StoreContext` hydrates `get_my_access_context`; on RPC failure it clears privileged permissions rather than granting a fallback role. The browser permission cache only controls navigation and presentation. It is not the security boundary.

## Edge Function and RPC integration

The shared helper `supabase/functions/_shared/permissions.ts` checks the authenticated caller through the permission RPC using the caller JWT.

| Function / boundary | Permission / rule |
|---|---|
| `create-staff` | `staff.invite` |
| `assign-order` | `fulfilment.manage`; target must be active and assigned `delivery_operator` |
| `update-order-status` | `orders.update`, `orders.cancel` or `delivery.update_assigned` as applicable; database transition RPC revalidates actor and assignment |
| `get-delivery-orders` | `delivery.read_assigned`; returned orders remain restricted to caller assignment |
| `get-billing-orders` | `payments.read` |
| `fetch-product-metadata` | `catalogue.update` |
| `send-whatsapp` | `notifications.send` and enabled feature flag; provider secret remains server-side |
| `transition_order_status` | callable only by `service_role`; caller identity and current RBAC are checked in the Edge Function and again inside the transaction RPC |

Customer-owned cancellation remains separately authenticated and must pass order ownership checks in the existing cancellation RPC; it is not a staff-admin permission.

## Developer workspace compatibility

The developer role retains explicit permissions needed by the existing Developer Control Center pages (catalogue, inventory, order, customer, fulfilment and reporting screens), while remaining separate from owner and staff-governance authority. Its entry route is now gated by `system.developer_tools.access` rather than only a legacy role label.

## Important distinction

A hidden navigation item or disabled button does not authorize a transaction. Every sensitive query/mutation must retain its server-side RPC, Edge Function or RLS permission check. A custom role should be granted only the specific permissions required by its actual workspace.

## Deployment configuration

Some refactored functions (including assignment and WhatsApp) require `APP_ORIGINS` as a comma-separated exact-origin Supabase Edge Function secret. Do not leave it empty or wildcard all origins in production. Configure exact production and approved staging origins. Provider secrets remain Supabase secrets, never `VITE_` variables.
