# Part 02.3 — Data Access, RLS and Database Function Governance

## 1. Existing access model

The application currently combines:

1. Browser-side Supabase queries for reads and selected admin operations, protected by PostgreSQL grants and RLS.
2. Edge Functions that authenticate the caller and perform privileged or transactional operations.
3. PostgreSQL RPC functions for transactional inventory, purchasing, payment-record, order and fulfilment changes.
4. Storage policies for media operations.

These boundaries must remain explicit. Do not move a privileged mutation into a browser query to make a permission error disappear.

## 2. Current role foundation

The `staff` table stores fixed role labels constrained in the historical schema to:

- `admin`
- `manager`
- `delivery`
- `staff`
- `billing`
- `developer`

`current_staff_role()`, `is_store_operator()` and `is_admin_or_developer()` are existing SQL authorization helpers. The application currently has a conservative `/admin` route guard for `admin`; the broader `is_store_operator()` helper includes `admin`, `manager`, and `developer`. This mismatch is documented in Part 01 and must be resolved through Part 03 database-backed RBAC, not by widening the frontend route guard alone.

## 3. RLS governance

Every exposed application table in `public` must have RLS enabled and policies that reflect resource ownership and business permissions.

Required rules for future work:

- `TO authenticated` alone means an authenticated Postgres role, not authorization to every row.
- Customer tables need explicit ownership predicates.
- Staff and business tables need a verified staff/permission predicate.
- `UPDATE` should use both `USING` and `WITH CHECK` to prevent ownership reassignment.
- Anonymous public reads should be narrowly defined by data class.
- Public insert/update/delete policies must not be added to make frontend writes convenient.
- Views must not accidentally bypass RLS; inspect view security mode and grants.
- Storage policies must be audited independently from table RLS.

The historical first migration created demo-era broad write policies. Later migration files drop multiple named policies and add operator-aware policies. The final effective policy set still needs staging inspection using `pg_policies` plus negative tests as `anon`, customer, delivery staff and each administrative role.

## 4. PostgreSQL function rules

Prefer `SECURITY INVOKER` (the default). Use `SECURITY DEFINER` only when a documented cross-policy or trigger requirement makes it necessary.

For every new SECURITY DEFINER function:

1. Explain why definer rights are required.
2. Use `SET search_path = ''` where possible.
3. Fully qualify every referenced relation/function.
4. Validate `auth.uid()` or trusted service role inside the function.
5. Validate resource ownership and allowed state transitions inside the function.
6. Revoke default EXECUTE from `PUBLIC` and unnecessary roles.
7. Grant EXECUTE only to intended roles.
8. Check owner, volatility, side effects and error behaviour.
9. Add SQL integration tests for allowed and denied callers.

Existing migration functions often pin `search_path = public` and use `SECURITY DEFINER`. This is better than an unpinned search path but does not meet the stricter current baseline for new functions. Refactoring these historical functions is a separate reviewed migration task. Do not mass-edit them without checking every dependency and grant.

## 5. Privileged RPC boundary

Existing commerce RPCs include:

- `apply_inventory_adjustment`
- `set_default_warehouse`
- `transfer_inventory`
- `create_purchase_order`
- `receive_purchase_order`
- `record_order_payment`
- `create_order_with_inventory`
- `create_pos_sale`
- `restore_inventory_for_order`
- `cancel_order_and_restore_inventory`
- `transition_order_status`
- reservation lifecycle/idempotency functions such as `create_order_with_inventory_idempotent`, `create_pos_sale_idempotent` and `expire_stale_order_reservations`

Preserve established signatures while callers exist. New versions should use compatibility wrappers or a planned versioned RPC contract.

Important rule: a service-role Edge Function must first verify the actual caller with `auth.getUser(token)` and then perform a staff/permission check before using a service-role client. A service-role credential does not automatically authorize the person who called the Edge Function.

## 6. Audit logging

Record security-sensitive operations with:
- Actor user ID or a clearly identified system actor.
- Action code.
- Entity type and ID.
- Timestamp.
- Before/after summary where safe.
- Request/correlation ID.
- Reason/approval reference for sensitive actions.

Do not log passwords, OTPs, bearer tokens, provider credentials, full customer message bodies or unnecessary personal information.

Audit records should be append-oriented and inaccessible for modification by ordinary staff. Audit insertion failure policy must be explicit: for financial/security-critical operations, decide whether audit failure aborts the mutation or creates a durable retry path.

## 7. Views and data exposure

Before introducing reporting views or RPCs:
- Confirm Postgres version and supported `security_invoker` behaviour.
- Prefer invoker-secured views for ordinary reporting.
- Keep sensitive supplier cost and payment metadata out of public storefront APIs.
- Restrict EXECUTE and SELECT grants independently of UI visibility.
- Verify the actual PostgREST-exposed schemas and grants.

## 8. Security documentation references

Supabase's current database function guidance recommends preferring invoker rights, setting a safe search path for definer functions, verifying ownership inside the function and explicitly narrowing EXECUTE grants. The project will use this as the baseline for new SQL functions. Existing code is to be remediated through reviewed migrations and staging tests, not assumed secure from source inspection alone.
