BEGIN;

-- The Daily Shop 2.0 — Part 03: database-enforced staff RBAC.
-- Additive migration: keeps staff.role and existing Auth identities for legacy compatibility.
-- Direct access to RBAC tables is intentionally blocked; authenticated clients use RPCs.

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.access_roles (
  role_key text PRIMARY KEY,
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  is_system boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT access_roles_key_format CHECK (role_key ~ '^[a-z][a-z0-9_]{1,47}$')
);

CREATE TABLE IF NOT EXISTS public.access_permissions (
  permission_key text PRIMARY KEY,
  module text NOT NULL,
  action text NOT NULL,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT access_permissions_key_format CHECK (permission_key ~ '^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$')
);

CREATE TABLE IF NOT EXISTS public.access_role_permissions (
  role_key text NOT NULL REFERENCES public.access_roles(role_key) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES public.access_permissions(permission_key) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_key, permission_key)
);

CREATE TABLE IF NOT EXISTS public.staff_access_roles (
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  role_key text NOT NULL REFERENCES public.access_roles(role_key) ON DELETE RESTRICT,
  assigned_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_id, role_key)
);

CREATE TABLE IF NOT EXISTS public.staff_permission_overrides (
  staff_id uuid NOT NULL REFERENCES public.staff(id) ON DELETE CASCADE,
  permission_key text NOT NULL REFERENCES public.access_permissions(permission_key) ON DELETE CASCADE,
  effect boolean NOT NULL,
  reason text NOT NULL,
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (staff_id, permission_key),
  CONSTRAINT staff_permission_override_reason CHECK (length(btrim(reason)) >= 5)
);

CREATE TABLE IF NOT EXISTS public.admin_approval_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_type text NOT NULL,
  entity_type text NOT NULL,
  entity_id text,
  reason text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'pending',
  requested_by uuid NOT NULL REFERENCES auth.users(id) ON DELETE RESTRICT,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE RESTRICT,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  CONSTRAINT admin_approval_status CHECK (status IN ('pending','approved','rejected','cancelled','expired')),
  CONSTRAINT admin_approval_reason CHECK (length(btrim(reason)) >= 5),
  CONSTRAINT admin_approval_payload_object CHECK (jsonb_typeof(payload) = 'object')
);

CREATE INDEX IF NOT EXISTS idx_staff_access_roles_staff ON public.staff_access_roles(staff_id);
CREATE INDEX IF NOT EXISTS idx_staff_access_roles_role ON public.staff_access_roles(role_key);
CREATE INDEX IF NOT EXISTS idx_staff_permission_overrides_staff ON public.staff_permission_overrides(staff_id);
CREATE INDEX IF NOT EXISTS idx_admin_approval_status_created ON public.admin_approval_requests(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_approval_requester ON public.admin_approval_requests(requested_by, created_at DESC);

ALTER TABLE public.access_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_access_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_approval_requests ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.access_roles, public.access_permissions,
  public.access_role_permissions, public.staff_access_roles,
  public.staff_permission_overrides, public.admin_approval_requests
FROM PUBLIC, anon, authenticated;

-- Permission catalogue. Keys are stable API/database contracts; descriptions may evolve.
INSERT INTO public.access_permissions(permission_key, module, action, description) VALUES
('admin.access','Administration','Access','Enter the administrative application'),
('dashboard.read','Administration','Read','View the business command centre'),
('staff.read','People & access','Read','View staff directory and role assignments'),
('staff.invite','People & access','Invite','Create authenticated staff accounts'),
('staff.manage','People & access','Manage','Activate and deactivate staff accounts'),
('staff.roles.assign','People & access','Assign roles','Assign existing access roles to staff'),
('staff.roles.manage','People & access','Manage roles','Create and manage access-role definitions'),
('staff.permissions.manage','People & access','Manage permissions','Change role-to-permission mappings'),
('staff.owner.assign','People & access','Assign owner','Assign the protected owner role'),
('system.audit.read','System','Read audit','Read administrative audit history'),
('system.audit.write','System','Write audit','Write authenticated administrative audit events'),
('system.settings.read','System','Read settings','View operational settings'),
('system.settings.manage','System','Manage settings','Change business and platform settings'),
('system.integrations.manage','System','Manage integrations','Configure external service integrations'),
('system.health.read','System','Read health','View platform health and diagnostics'),
('system.approvals.request','System','Request approval','Submit a sensitive-operation approval request'),
('system.approvals.review','System','Review approvals','Approve or reject eligible approval requests'),
('system.developer_tools.access','System','Developer access','Access the separate developer control centre'),
('catalogue.read','Catalogue','Read','View products and product information'),
('catalogue.create','Catalogue','Create','Create products and variants'),
('catalogue.update','Catalogue','Update','Edit product information and pricing metadata'),
('catalogue.publish','Catalogue','Publish','Publish or unpublish products'),
('catalogue.archive','Catalogue','Archive','Archive products'),
('categories.read','Catalogue','Read categories','View product categories'),
('categories.manage','Catalogue','Manage categories','Create, edit and archive categories'),
('brands.manage','Catalogue','Manage brands','Manage product brands'),
('media.read','Content','Read media','View media assets'),
('media.manage','Content','Manage media','Upload, replace and manage media assets'),
('inventory.read','Inventory','Read','View stock balances and stock movements'),
('inventory.adjust','Inventory','Adjust','Perform approved stock adjustments'),
('inventory.transfer','Inventory','Transfer','Transfer stock between locations'),
('inventory.reserve','Inventory','Reserve','Manage stock reservations'),
('inventory.configure','Inventory','Configure','Change inventory-wide configuration such as the default warehouse'),
('procurement.read','Procurement','Read','View suppliers, purchase orders and receipts'),
('procurement.manage','Procurement','Manage','Create and manage purchase orders and receipts'),
('suppliers.manage','Procurement','Manage suppliers','Create and update supplier records'),
('orders.read','Orders','Read','View orders and order details'),
('orders.update','Orders','Update','Process permitted order status changes'),
('orders.cancel','Orders','Cancel','Cancel eligible orders'),
('pos.use','POS','Use','Create in-store point-of-sale transactions'),
('payments.read','Finance','Read payments','View payment transactions and reconciliation'),
('payments.record','Finance','Record payment','Record a verified in-person or offline payment against an order'),
('refunds.read','Finance','Read refunds','View refund requests and status'),
('refunds.request','Finance','Request refunds','Create refund requests'),
('refunds.approve','Finance','Approve refunds','Approve eligible refund requests'),
('refunds.execute','Finance','Execute refunds','Execute approved refund operations'),
('fulfilment.read','Fulfilment','Read','View picking, packing and dispatch queues'),
('fulfilment.manage','Fulfilment','Manage','Manage picking, packing and dispatch'),
('delivery.read_assigned','Delivery','Read assigned','View assigned deliveries only'),
('delivery.update_assigned','Delivery','Update assigned','Update own assigned delivery status'),
('marketing.read','Marketing','Read','View campaigns and marketing content'),
('campaigns.manage','Marketing','Manage campaigns','Create and edit campaigns'),
('campaigns.publish','Marketing','Publish campaigns','Approve, schedule and publish campaigns'),
('offers.read','Marketing','Read offers','View offers'),
('offers.manage','Marketing','Manage offers','Create and update offers'),
('coupons.read','Marketing','Read coupons','View coupon configurations'),
('coupons.manage','Marketing','Manage coupons','Create and manage coupons'),
('homepage.read','Content','Read homepage','View homepage content configuration'),
('homepage.manage','Content','Manage homepage','Edit homepage sections and content'),
('homepage.publish','Content','Publish homepage','Publish homepage changes'),
('customers.read','Customers','Read','View customer records needed for operations'),
('customers.manage','Customers','Manage','Manage customer support metadata'),
('support.read','Support','Read','View customer support conversations'),
('support.manage','Support','Manage','Respond to and resolve support conversations'),
('reviews.read','Reviews','Read','View customer reviews'),
('reviews.moderate','Reviews','Moderate','Approve, reject or remove reviews'),
('analytics.read','Analytics','Read','View business reports and dashboards'),
('analytics.export','Analytics','Export','Export authorized reports'),
('notifications.read','Notifications','Read','View operational notifications'),
('notifications.send','Notifications','Send','Send approved customer communications through configured providers')
ON CONFLICT (permission_key) DO UPDATE SET
  module = EXCLUDED.module,
  action = EXCLUDED.action,
  description = EXCLUDED.description;

INSERT INTO public.access_roles(role_key, name, description, is_system) VALUES
('owner','Business owner','Full business authority, including role and permission governance.',true),
('system_admin','System administrator','Platform configuration and staff administration without owner transfer.',true),
('operations_manager','Operations manager','Legacy manager compatibility role with broad store operations.',true),
('catalogue_manager','Catalogue manager','Product, category, brand and catalogue media operations.',true),
('inventory_manager','Inventory manager','Stock visibility and inventory operations.',true),
('procurement_manager','Procurement manager','Supplier, purchase-order and goods-receipt operations.',true),
('order_manager','Order manager','Order processing and customer order operations.',true),
('fulfilment_manager','Fulfilment manager','Picking, packing, dispatch and delivery assignment.',true),
('marketing_manager','Marketing manager','Campaigns, offers, coupons and homepage content.',true),
('customer_support','Customer support','Customer records, support cases and review visibility.',true),
('finance_manager','Finance manager','Payments, refunds and finance reporting.',true),
('analyst','Analyst','Read-only business analytics and reporting.',true),
('delivery_operator','Delivery operator','Assigned delivery access only.',true),
('operations_staff','Operations staff','General staff identity with no privileged workspace by default.',true),
('developer','Developer','Developer console plus explicitly delegated operational support; no owner or staff-governance authority.',true)
ON CONFLICT (role_key) DO UPDATE SET
  name = EXCLUDED.name,
  description = EXCLUDED.description,
  is_system = true,
  updated_at = now();

-- Owner receives the full catalog. Every other role receives explicit grants.
INSERT INTO public.access_role_permissions(role_key, permission_key)
SELECT 'owner', permission_key FROM public.access_permissions
ON CONFLICT DO NOTHING;

WITH role_grants(role_key, permission_key) AS (VALUES
-- System administrator
('system_admin','admin.access'),('system_admin','dashboard.read'),('system_admin','staff.read'),('system_admin','staff.invite'),('system_admin','staff.manage'),('system_admin','staff.roles.assign'),('system_admin','staff.roles.manage'),('system_admin','staff.permissions.manage'),('system_admin','system.audit.read'),('system_admin','system.audit.write'),('system_admin','system.settings.read'),('system_admin','system.settings.manage'),('system_admin','system.integrations.manage'),('system_admin','system.health.read'),('system_admin','system.approvals.request'),('system_admin','system.approvals.review'),('system_admin','catalogue.read'),('system_admin','catalogue.create'),('system_admin','catalogue.update'),('system_admin','catalogue.publish'),('system_admin','catalogue.archive'),('system_admin','categories.read'),('system_admin','categories.manage'),('system_admin','brands.manage'),('system_admin','media.read'),('system_admin','media.manage'),('system_admin','inventory.read'),('system_admin','inventory.adjust'),('system_admin','inventory.transfer'),('system_admin','inventory.reserve'),('system_admin','procurement.read'),('system_admin','procurement.manage'),('system_admin','suppliers.manage'),('system_admin','orders.read'),('system_admin','orders.update'),('system_admin','orders.cancel'),('system_admin','pos.use'),('system_admin','payments.read'),('system_admin','refunds.read'),('system_admin','refunds.request'),('system_admin','refunds.approve'),('system_admin','refunds.execute'),('system_admin','fulfilment.read'),('system_admin','fulfilment.manage'),('system_admin','marketing.read'),('system_admin','campaigns.manage'),('system_admin','campaigns.publish'),('system_admin','offers.read'),('system_admin','offers.manage'),('system_admin','coupons.read'),('system_admin','coupons.manage'),('system_admin','homepage.read'),('system_admin','homepage.manage'),('system_admin','homepage.publish'),('system_admin','customers.read'),('system_admin','customers.manage'),('system_admin','support.read'),('system_admin','support.manage'),('system_admin','reviews.read'),('system_admin','reviews.moderate'),('system_admin','analytics.read'),('system_admin','analytics.export'),('system_admin','notifications.read'),('system_admin','notifications.send'),('system_admin','inventory.configure'),('system_admin','payments.record'),
-- Legacy manager: preserve current broad operational capability; no staff or permission governance.
('operations_manager','admin.access'),('operations_manager','dashboard.read'),('operations_manager','staff.read'),('operations_manager','system.audit.read'),('operations_manager','catalogue.read'),('operations_manager','catalogue.create'),('operations_manager','catalogue.update'),('operations_manager','catalogue.publish'),('operations_manager','catalogue.archive'),('operations_manager','categories.read'),('operations_manager','categories.manage'),('operations_manager','brands.manage'),('operations_manager','media.read'),('operations_manager','media.manage'),('operations_manager','inventory.read'),('operations_manager','inventory.adjust'),('operations_manager','inventory.transfer'),('operations_manager','inventory.reserve'),('operations_manager','procurement.read'),('operations_manager','procurement.manage'),('operations_manager','suppliers.manage'),('operations_manager','orders.read'),('operations_manager','orders.update'),('operations_manager','orders.cancel'),('operations_manager','pos.use'),('operations_manager','fulfilment.read'),('operations_manager','fulfilment.manage'),('operations_manager','marketing.read'),('operations_manager','campaigns.manage'),('operations_manager','campaigns.publish'),('operations_manager','offers.read'),('operations_manager','offers.manage'),('operations_manager','coupons.read'),('operations_manager','coupons.manage'),('operations_manager','homepage.read'),('operations_manager','homepage.manage'),('operations_manager','homepage.publish'),('operations_manager','customers.read'),('operations_manager','support.read'),('operations_manager','support.manage'),('operations_manager','reviews.read'),('operations_manager','reviews.moderate'),('operations_manager','analytics.read'),('operations_manager','notifications.read'),('operations_manager','notifications.send'),('operations_manager','inventory.configure'),('operations_manager','payments.record'),
-- Catalogue manager
('catalogue_manager','admin.access'),('catalogue_manager','dashboard.read'),('catalogue_manager','catalogue.read'),('catalogue_manager','catalogue.create'),('catalogue_manager','catalogue.update'),('catalogue_manager','catalogue.publish'),('catalogue_manager','catalogue.archive'),('catalogue_manager','categories.read'),('catalogue_manager','categories.manage'),('catalogue_manager','brands.manage'),('catalogue_manager','media.read'),('catalogue_manager','media.manage'),('catalogue_manager','analytics.read'),
-- Inventory manager
('inventory_manager','admin.access'),('inventory_manager','dashboard.read'),('inventory_manager','inventory.read'),('inventory_manager','inventory.adjust'),('inventory_manager','inventory.transfer'),('inventory_manager','inventory.reserve'),('inventory_manager','inventory.configure'),('inventory_manager','procurement.read'),('inventory_manager','suppliers.manage'),('inventory_manager','orders.read'),('inventory_manager','analytics.read'),
-- Procurement manager
('procurement_manager','admin.access'),('procurement_manager','dashboard.read'),('procurement_manager','procurement.read'),('procurement_manager','procurement.manage'),('procurement_manager','suppliers.manage'),('procurement_manager','inventory.read'),('procurement_manager','analytics.read'),
-- Order manager
('order_manager','admin.access'),('order_manager','dashboard.read'),('order_manager','orders.read'),('order_manager','orders.update'),('order_manager','orders.cancel'),('order_manager','customers.read'),('order_manager','fulfilment.read'),('order_manager','analytics.read'),('order_manager','notifications.read'),
-- Fulfilment manager
('fulfilment_manager','admin.access'),('fulfilment_manager','dashboard.read'),('fulfilment_manager','orders.read'),('fulfilment_manager','orders.update'),('fulfilment_manager','fulfilment.read'),('fulfilment_manager','fulfilment.manage'),('fulfilment_manager','inventory.read'),('fulfilment_manager','notifications.read'),
-- Marketing manager
('marketing_manager','admin.access'),('marketing_manager','dashboard.read'),('marketing_manager','marketing.read'),('marketing_manager','campaigns.manage'),('marketing_manager','campaigns.publish'),('marketing_manager','offers.read'),('marketing_manager','offers.manage'),('marketing_manager','coupons.read'),('marketing_manager','coupons.manage'),('marketing_manager','homepage.read'),('marketing_manager','homepage.manage'),('marketing_manager','homepage.publish'),('marketing_manager','media.read'),('marketing_manager','media.manage'),('marketing_manager','analytics.read'),
-- Customer support
('customer_support','admin.access'),('customer_support','dashboard.read'),('customer_support','customers.read'),('customer_support','support.read'),('customer_support','support.manage'),('customer_support','orders.read'),('customer_support','refunds.read'),('customer_support','refunds.request'),('customer_support','reviews.read'),('customer_support','notifications.read'),('customer_support','notifications.send'),
-- Finance manager
('finance_manager','admin.access'),('finance_manager','dashboard.read'),('finance_manager','orders.read'),('finance_manager','payments.read'),('finance_manager','payments.record'),('finance_manager','refunds.read'),('finance_manager','refunds.request'),('finance_manager','refunds.approve'),('finance_manager','refunds.execute'),('finance_manager','analytics.read'),('finance_manager','analytics.export'),
-- Analyst
('analyst','admin.access'),('analyst','dashboard.read'),('analyst','catalogue.read'),('analyst','inventory.read'),('analyst','orders.read'),('analyst','payments.read'),('analyst','analytics.read'),('analyst','analytics.export'),
-- Delivery and operations staff
('delivery_operator','delivery.read_assigned'),('delivery_operator','delivery.update_assigned'),('operations_staff','fulfilment.read'),('operations_staff','pos.use'),
-- Developer remains separate from business owner authority.
('developer','system.developer_tools.access'),('developer','system.health.read'),('developer','system.audit.read'),('developer','system.audit.write'),('developer','system.settings.read'),('developer','catalogue.read'),('developer','catalogue.create'),('developer','catalogue.update'),('developer','catalogue.publish'),('developer','catalogue.archive'),('developer','categories.read'),('developer','categories.manage'),('developer','brands.manage'),('developer','media.read'),('developer','media.manage'),('developer','inventory.read'),('developer','inventory.adjust'),('developer','inventory.transfer'),('developer','inventory.configure'),('developer','procurement.read'),('developer','procurement.manage'),('developer','orders.read'),('developer','orders.update'),('developer','orders.cancel'),('developer','payments.read'),('developer','payments.record'),('developer','pos.use'),('developer','customers.read'),('developer','fulfilment.read'),('developer','analytics.read'),('developer','offers.read'),('developer','coupons.read'),('developer','marketing.read')
)
INSERT INTO public.access_role_permissions(role_key, permission_key)
SELECT g.role_key, g.permission_key
FROM role_grants g
JOIN public.access_permissions p ON p.permission_key = g.permission_key
ON CONFLICT DO NOTHING;

-- Map current legacy staff role values without changing existing staff.role data.
CREATE OR REPLACE FUNCTION private.legacy_access_role(p_legacy_role text)
RETURNS text
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $$
  SELECT CASE p_legacy_role
    WHEN 'admin' THEN 'owner'
    WHEN 'manager' THEN 'operations_manager'
    WHEN 'delivery' THEN 'delivery_operator'
    WHEN 'staff' THEN 'operations_staff'
    WHEN 'billing' THEN 'finance_manager'
    WHEN 'developer' THEN 'developer'
    ELSE NULL
  END
$$;

CREATE OR REPLACE FUNCTION private.sync_legacy_staff_access_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_role_key text;
BEGIN
  v_role_key := private.legacy_access_role(NEW.role);
  IF v_role_key IS NOT NULL THEN
    INSERT INTO public.staff_access_roles(staff_id, role_key, assigned_by)
    VALUES (NEW.id, v_role_key, NULL)
    ON CONFLICT (staff_id, role_key) DO NOTHING;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS sync_legacy_staff_access_role ON public.staff;
CREATE TRIGGER sync_legacy_staff_access_role
AFTER INSERT ON public.staff
FOR EACH ROW EXECUTE FUNCTION private.sync_legacy_staff_access_role();

INSERT INTO public.staff_access_roles(staff_id, role_key, assigned_by)
SELECT s.id, private.legacy_access_role(s.role), NULL
FROM public.staff s
WHERE private.legacy_access_role(s.role) IS NOT NULL
ON CONFLICT (staff_id, role_key) DO NOTHING;

CREATE OR REPLACE FUNCTION private.staff_has_permission(p_staff_id uuid, p_permission_key text)
RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_active boolean;
  v_override boolean;
BEGIN
  IF p_staff_id IS NULL OR p_permission_key IS NULL OR length(btrim(p_permission_key)) = 0 THEN
    RETURN false;
  END IF;

  SELECT s.is_active INTO v_active
  FROM public.staff s
  WHERE s.id = p_staff_id;

  IF NOT COALESCE(v_active, false) THEN
    RETURN false;
  END IF;

  SELECT o.effect INTO v_override
  FROM public.staff_permission_overrides o
  WHERE o.staff_id = p_staff_id AND o.permission_key = p_permission_key;

  IF FOUND THEN
    RETURN v_override;
  END IF;

  RETURN EXISTS (
    SELECT 1
    FROM public.staff_access_roles sr
    JOIN public.access_roles r ON r.role_key = sr.role_key AND r.is_active IS TRUE
    JOIN public.access_role_permissions rp ON rp.role_key = sr.role_key
    WHERE sr.staff_id = p_staff_id AND rp.permission_key = p_permission_key
  );
END;
$$;
REVOKE ALL ON FUNCTION private.staff_has_permission(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.legacy_access_role(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.sync_legacy_staff_access_role() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.has_permission(p_permission_key text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT private.staff_has_permission((SELECT auth.uid()), p_permission_key)
$$;

CREATE OR REPLACE FUNCTION public.has_any_permission(p_permission_keys text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(bool_or(private.staff_has_permission((SELECT auth.uid()), key)), false)
  FROM unnest(COALESCE(p_permission_keys, ARRAY[]::text[])) AS key
$$;

CREATE OR REPLACE FUNCTION public.get_my_access_context()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_uid uuid := auth.uid();
  v_staff public.staff%ROWTYPE;
  v_roles jsonb;
  v_permissions jsonb;
BEGIN
  IF v_uid IS NULL THEN
    RETURN jsonb_build_object('authenticated', false, 'active', false, 'legacy_role', NULL, 'roles', '[]'::jsonb, 'permissions', '[]'::jsonb);
  END IF;

  SELECT * INTO v_staff FROM public.staff WHERE id = v_uid;
  IF NOT FOUND OR v_staff.is_active IS NOT TRUE THEN
    RETURN jsonb_build_object('authenticated', true, 'active', false, 'legacy_role', CASE WHEN FOUND THEN v_staff.role ELSE NULL END, 'roles', '[]'::jsonb, 'permissions', '[]'::jsonb);
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object('key', r.role_key, 'name', r.name) ORDER BY r.name), '[]'::jsonb)
  INTO v_roles
  FROM public.staff_access_roles sr
  JOIN public.access_roles r ON r.role_key = sr.role_key AND r.is_active IS TRUE
  WHERE sr.staff_id = v_uid;

  SELECT COALESCE(jsonb_agg(p.permission_key ORDER BY p.permission_key), '[]'::jsonb)
  INTO v_permissions
  FROM public.access_permissions p
  WHERE private.staff_has_permission(v_uid, p.permission_key);

  RETURN jsonb_build_object(
    'authenticated', true,
    'active', true,
    'legacy_role', v_staff.role,
    'roles', v_roles,
    'permissions', v_permissions
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_staff_access()
RETURNS TABLE (
  id uuid,
  email text,
  full_name text,
  phone text,
  legacy_role text,
  is_active boolean,
  vehicle text,
  created_at timestamptz,
  role_keys text[],
  overrides jsonb
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_permission('staff.read') THEN
    RAISE EXCEPTION 'Not authorized to view staff' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT s.id, s.email, s.full_name, s.phone, s.role, s.is_active, s.vehicle, s.created_at,
    COALESCE(array_agg(DISTINCT sr.role_key ORDER BY sr.role_key) FILTER (WHERE sr.role_key IS NOT NULL), ARRAY[]::text[]),
    COALESCE((SELECT jsonb_agg(jsonb_build_object('permission_key', o.permission_key, 'effect', o.effect, 'reason', o.reason, 'changed_at', o.changed_at) ORDER BY o.permission_key)
      FROM public.staff_permission_overrides o WHERE o.staff_id = s.id), '[]'::jsonb)
  FROM public.staff s
  LEFT JOIN public.staff_access_roles sr ON sr.staff_id = s.id
  GROUP BY s.id
  ORDER BY s.created_at DESC;
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_list_delivery_staff()
RETURNS TABLE (id uuid, full_name text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_permission('fulfilment.manage') THEN RAISE EXCEPTION 'Not authorized to assign delivery work' USING ERRCODE = '42501'; END IF;
  RETURN QUERY
  SELECT DISTINCT s.id, s.full_name
  FROM public.staff s
  JOIN public.staff_access_roles sr ON sr.staff_id = s.id AND sr.role_key = 'delivery_operator'
  JOIN public.access_roles r ON r.role_key = sr.role_key AND r.is_active IS TRUE
  WHERE s.is_active IS TRUE
  ORDER BY s.full_name;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_get_access_matrix()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_roles jsonb; v_permissions jsonb; v_staff jsonb;
BEGIN
  IF NOT public.has_permission('staff.permissions.manage') THEN
    RAISE EXCEPTION 'Not authorized to manage access permissions' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'role_key', r.role_key, 'name', r.name, 'description', r.description,
    'is_system', r.is_system, 'is_active', r.is_active,
    'permissions', COALESCE((SELECT jsonb_agg(rp.permission_key ORDER BY rp.permission_key)
      FROM public.access_role_permissions rp WHERE rp.role_key = r.role_key), '[]'::jsonb)
  ) ORDER BY r.is_system DESC, r.name), '[]'::jsonb)
  INTO v_roles FROM public.access_roles r;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'permission_key', p.permission_key, 'module', p.module, 'action', p.action, 'description', p.description
  ) ORDER BY p.module, p.action, p.permission_key), '[]'::jsonb)
  INTO v_permissions FROM public.access_permissions p;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', s.id, 'full_name', s.full_name, 'email', s.email, 'legacy_role', s.role,
    'is_active', s.is_active,
    'role_keys', COALESCE((SELECT jsonb_agg(sr.role_key ORDER BY sr.role_key)
      FROM public.staff_access_roles sr WHERE sr.staff_id = s.id), '[]'::jsonb)
  ) ORDER BY s.full_name), '[]'::jsonb)
  INTO v_staff FROM public.staff s;

  RETURN jsonb_build_object('roles', v_roles, 'permissions', v_permissions, 'staff', v_staff);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_access_role(
  p_role_key text,
  p_name text,
  p_description text DEFAULT ''
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_key text := lower(btrim(COALESCE(p_role_key, ''))); v_name text := btrim(COALESCE(p_name, ''));
BEGIN
  IF NOT public.has_permission('staff.roles.manage') THEN
    RAISE EXCEPTION 'Not authorized to create roles' USING ERRCODE = '42501';
  END IF;
  IF v_key !~ '^[a-z][a-z0-9_]{1,47}$' OR v_name = '' OR length(v_name) > 80 THEN
    RAISE EXCEPTION 'Role key or name is invalid' USING ERRCODE = '22023';
  END IF;
  IF v_key IN ('owner','admin','system_admin','developer','manager','delivery','staff','billing') THEN
    RAISE EXCEPTION 'This role key is reserved' USING ERRCODE = '23505';
  END IF;
  INSERT INTO public.access_roles(role_key, name, description, is_system, is_active)
  VALUES (v_key, v_name, left(COALESCE(p_description, ''), 500), false, true);
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'access_role_created', 'access_roles', v_key,
    jsonb_build_object('name', v_name, 'description', left(COALESCE(p_description, ''), 500)), 'warning');
  RETURN jsonb_build_object('success', true, 'role_key', v_key);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_role_permissions(
  p_role_key text,
  p_permission_keys text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_role public.access_roles%ROWTYPE; v_distinct_count integer;
BEGIN
  IF NOT public.has_permission('staff.permissions.manage') THEN
    RAISE EXCEPTION 'Not authorized to modify role permissions' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_role FROM public.access_roles WHERE role_key = p_role_key FOR UPDATE;
  IF NOT FOUND OR v_role.is_active IS NOT TRUE THEN RAISE EXCEPTION 'Role not found or inactive' USING ERRCODE = 'P0002'; END IF;
  IF p_role_key = 'owner' THEN RAISE EXCEPTION 'Owner permissions are protected' USING ERRCODE = '42501'; END IF;
  IF p_role_key = 'system_admin' AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only the owner can modify system administrator permissions' USING ERRCODE = '42501';
  END IF;
  IF p_permission_keys IS NULL THEN RAISE EXCEPTION 'Permission list is required' USING ERRCODE = '22023'; END IF;
  SELECT count(DISTINCT x) INTO v_distinct_count FROM unnest(p_permission_keys) AS x;
  IF v_distinct_count <> cardinality(p_permission_keys) THEN RAISE EXCEPTION 'Duplicate permissions are not allowed' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_permission_keys) AS x LEFT JOIN public.access_permissions p ON p.permission_key = x WHERE p.permission_key IS NULL) THEN
    RAISE EXCEPTION 'Unknown permission key supplied' USING ERRCODE = '22023';
  END IF;
  IF 'staff.owner.assign' = ANY(p_permission_keys) AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an owner can grant owner-assignment permission' USING ERRCODE = '42501';
  END IF;
  DELETE FROM public.access_role_permissions WHERE role_key = p_role_key;
  INSERT INTO public.access_role_permissions(role_key, permission_key)
  SELECT p_role_key, x FROM unnest(p_permission_keys) AS x;
  UPDATE public.access_roles SET updated_at = now() WHERE role_key = p_role_key;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'access_role_permissions_updated', 'access_roles', p_role_key,
    jsonb_build_object('role', p_role_key), jsonb_build_object('permissions', p_permission_keys), 'warning');
  RETURN jsonb_build_object('success', true, 'role_key', p_role_key, 'permission_count', cardinality(p_permission_keys));
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_assign_staff_roles(
  p_staff_id uuid,
  p_role_keys text[]
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_before text[]; v_has_owner boolean; v_has_system_admin boolean;
BEGIN
  IF NOT public.has_permission('staff.roles.assign') THEN
    RAISE EXCEPTION 'Not authorized to assign staff roles' USING ERRCODE = '42501';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtext('daily_shop_owner_membership'));
  IF p_staff_id IS NULL OR p_staff_id = auth.uid() THEN
    RAISE EXCEPTION 'You cannot change your own access roles' USING ERRCODE = '42501';
  END IF;
  IF p_role_keys IS NULL OR cardinality(p_role_keys) = 0 THEN
    RAISE EXCEPTION 'At least one access role is required' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(DISTINCT k) FROM unnest(p_role_keys) AS k) <> cardinality(p_role_keys) THEN
    RAISE EXCEPTION 'Duplicate role keys are not allowed' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff WHERE id = p_staff_id FOR UPDATE) THEN
    RAISE EXCEPTION 'Staff account not found' USING ERRCODE = 'P0002';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_role_keys) AS k LEFT JOIN public.access_roles r ON r.role_key = k AND r.is_active IS TRUE WHERE r.role_key IS NULL) THEN
    RAISE EXCEPTION 'One or more roles are invalid or inactive' USING ERRCODE = '22023';
  END IF;
  v_has_owner := 'owner' = ANY(p_role_keys);
  v_has_system_admin := 'system_admin' = ANY(p_role_keys);
  IF v_has_system_admin AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an owner can assign the system administrator role' USING ERRCODE = '42501';
  END IF;
  SELECT COALESCE(array_agg(role_key ORDER BY role_key), ARRAY[]::text[]) INTO v_before
  FROM public.staff_access_roles WHERE staff_id = p_staff_id;
  IF (('system_admin' = ANY(v_before)) OR v_has_system_admin) AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an owner can change system administrator assignments' USING ERRCODE = '42501';
  END IF;
  IF v_has_owner AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an existing owner can assign the owner role' USING ERRCODE = '42501';
  END IF;
  IF 'owner' = ANY(v_before) AND NOT ('owner' = ANY(p_role_keys)) THEN
    IF NOT public.has_permission('staff.owner.assign') THEN
      RAISE EXCEPTION 'Only an owner can change another owner role' USING ERRCODE = '42501';
    END IF;
    IF (SELECT count(*) FROM public.staff s JOIN public.staff_access_roles sr ON sr.staff_id = s.id AND sr.role_key = 'owner' WHERE s.is_active IS TRUE) <= 1 THEN
      RAISE EXCEPTION 'The last active owner cannot lose the owner role' USING ERRCODE = '42501';
    END IF;
  END IF;
  DELETE FROM public.staff_access_roles WHERE staff_id = p_staff_id;
  INSERT INTO public.staff_access_roles(staff_id, role_key, assigned_by)
  SELECT p_staff_id, k, auth.uid() FROM unnest(p_role_keys) AS k;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'staff_access_roles_changed', 'staff', p_staff_id::text,
    jsonb_build_object('role_keys', v_before), jsonb_build_object('role_keys', p_role_keys), 'warning');
  RETURN jsonb_build_object('success', true, 'staff_id', p_staff_id, 'role_keys', p_role_keys);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_staff_active(p_staff_id uuid, p_is_active boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_old boolean; v_owner boolean; v_system_admin boolean; v_active_owners integer;
BEGIN
  IF NOT public.has_permission('staff.manage') THEN RAISE EXCEPTION 'Not authorized to manage staff' USING ERRCODE = '42501'; END IF;
  IF p_is_active IS NULL THEN RAISE EXCEPTION 'Staff active status is required' USING ERRCODE = '22023'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('daily_shop_owner_membership'));
  IF p_staff_id IS NULL OR p_staff_id = auth.uid() THEN RAISE EXCEPTION 'You cannot change your own active status' USING ERRCODE = '42501'; END IF;
  SELECT is_active INTO v_old FROM public.staff WHERE id = p_staff_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Staff account not found' USING ERRCODE = 'P0002'; END IF;
  SELECT EXISTS (SELECT 1 FROM public.staff_access_roles WHERE staff_id = p_staff_id AND role_key = 'owner') INTO v_owner;
  SELECT EXISTS (SELECT 1 FROM public.staff_access_roles WHERE staff_id = p_staff_id AND role_key = 'system_admin') INTO v_system_admin;
  IF v_system_admin AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an owner can change system administrator active status' USING ERRCODE = '42501';
  END IF;
  IF v_owner AND p_is_active IS FALSE THEN
    SELECT count(*) INTO v_active_owners FROM public.staff s
    JOIN public.staff_access_roles sr ON sr.staff_id = s.id AND sr.role_key = 'owner'
    WHERE s.is_active IS TRUE;
    IF v_active_owners <= 1 THEN RAISE EXCEPTION 'The last active owner cannot be deactivated' USING ERRCODE = '42501'; END IF;
    IF NOT public.has_permission('staff.owner.assign') THEN RAISE EXCEPTION 'Only an owner can deactivate another owner' USING ERRCODE = '42501'; END IF;
  END IF;
  UPDATE public.staff SET is_active = p_is_active, updated_at = now() WHERE id = p_staff_id;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'staff_active_status_changed', 'staff', p_staff_id::text,
    jsonb_build_object('is_active', v_old), jsonb_build_object('is_active', p_is_active), 'warning');
  RETURN jsonb_build_object('success', true, 'staff_id', p_staff_id, 'is_active', p_is_active);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_set_staff_permission_override(
  p_staff_id uuid,
  p_permission_key text,
  p_effect boolean,
  p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_previous boolean;
BEGIN
  IF NOT public.has_permission('staff.permissions.manage') THEN RAISE EXCEPTION 'Not authorized to manage permission overrides' USING ERRCODE = '42501'; END IF;
  IF p_staff_id IS NULL OR p_staff_id = auth.uid() THEN RAISE EXCEPTION 'You cannot override your own permissions' USING ERRCODE = '42501'; END IF;
  IF p_effect IS NULL OR length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'A permission effect and reason between 5 and 1,000 characters are required' USING ERRCODE = '22023'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.staff WHERE id = p_staff_id) THEN RAISE EXCEPTION 'Staff account not found' USING ERRCODE = 'P0002'; END IF;
  IF EXISTS (SELECT 1 FROM public.staff_access_roles WHERE staff_id = p_staff_id AND role_key = 'owner') THEN
    RAISE EXCEPTION 'Direct permission overrides cannot be applied to protected owner accounts' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.staff_access_roles WHERE staff_id = p_staff_id AND role_key = 'system_admin')
    AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an owner can override system administrator permissions' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.access_permissions WHERE permission_key = p_permission_key) THEN RAISE EXCEPTION 'Unknown permission' USING ERRCODE = '22023'; END IF;
  IF p_permission_key IN ('staff.owner.assign','staff.permissions.manage') AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Owner-level permissions cannot be overridden by this administrator' USING ERRCODE = '42501';
  END IF;
  SELECT effect INTO v_previous FROM public.staff_permission_overrides WHERE staff_id = p_staff_id AND permission_key = p_permission_key;
  INSERT INTO public.staff_permission_overrides(staff_id, permission_key, effect, reason, changed_by, changed_at)
  VALUES (p_staff_id, p_permission_key, p_effect, btrim(p_reason), auth.uid(), now())
  ON CONFLICT (staff_id, permission_key) DO UPDATE SET effect = EXCLUDED.effect, reason = EXCLUDED.reason, changed_by = EXCLUDED.changed_by, changed_at = now();
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'staff_permission_override_changed', 'staff', p_staff_id::text,
    jsonb_build_object('permission_key', p_permission_key, 'effect', v_previous),
    jsonb_build_object('permission_key', p_permission_key, 'effect', p_effect, 'reason', btrim(p_reason)), 'warning');
  RETURN jsonb_build_object('success', true, 'staff_id', p_staff_id, 'permission_key', p_permission_key, 'effect', p_effect);
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_clear_staff_permission_override(
  p_staff_id uuid, p_permission_key text, p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_old boolean;
BEGIN
  IF NOT public.has_permission('staff.permissions.manage') THEN RAISE EXCEPTION 'Not authorized to manage permission overrides' USING ERRCODE = '42501'; END IF;
  IF p_staff_id IS NULL OR p_staff_id = auth.uid() THEN RAISE EXCEPTION 'You cannot change your own permission overrides' USING ERRCODE = '42501'; END IF;
  IF length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'A reason between 5 and 1,000 characters is required' USING ERRCODE = '22023'; END IF;
  IF EXISTS (SELECT 1 FROM public.staff_access_roles WHERE staff_id = p_staff_id AND role_key = 'owner') THEN
    RAISE EXCEPTION 'Permission overrides cannot be changed for protected owner accounts' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM public.staff_access_roles WHERE staff_id = p_staff_id AND role_key = 'system_admin')
    AND NOT public.has_permission('staff.owner.assign') THEN
    RAISE EXCEPTION 'Only an owner can clear system administrator permission overrides' USING ERRCODE = '42501';
  END IF;
  SELECT effect INTO v_old FROM public.staff_permission_overrides WHERE staff_id = p_staff_id AND permission_key = p_permission_key FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('success', true, 'cleared', false, 'permission_key', p_permission_key); END IF;
  DELETE FROM public.staff_permission_overrides WHERE staff_id = p_staff_id AND permission_key = p_permission_key;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'staff_permission_override_cleared', 'staff', p_staff_id::text,
    jsonb_build_object('permission_key', p_permission_key, 'effect', v_old), jsonb_build_object('permission_key', p_permission_key, 'reason', btrim(p_reason)), 'warning');
  RETURN jsonb_build_object('success', true, 'cleared', true, 'permission_key', p_permission_key);
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_list_approval_requests(p_status text DEFAULT 'pending')
RETURNS SETOF public.admin_approval_requests
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_permission('system.approvals.review') THEN RAISE EXCEPTION 'Not authorized to review approvals' USING ERRCODE = '42501'; END IF;
  IF p_status NOT IN ('pending','approved','rejected','cancelled','expired','all') THEN RAISE EXCEPTION 'Invalid approval status' USING ERRCODE = '22023'; END IF;
  RETURN QUERY SELECT * FROM public.admin_approval_requests a
    WHERE (p_status = 'all' OR a.status = p_status)
    ORDER BY CASE WHEN a.status = 'pending' THEN 0 ELSE 1 END, a.created_at DESC
    LIMIT 500;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_create_approval_request(
  p_request_type text,
  p_entity_type text,
  p_entity_id text,
  p_reason text,
  p_payload jsonb DEFAULT '{}'::jsonb
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.has_permission('system.approvals.request') THEN RAISE EXCEPTION 'Not authorized to request approval' USING ERRCODE = '42501'; END IF;
  IF p_request_type NOT IN ('refund','stock_adjustment','price_change','staff_role_change','staff_deactivation','system_change') THEN RAISE EXCEPTION 'Unsupported approval request type' USING ERRCODE = '22023'; END IF;
  IF length(btrim(COALESCE(p_entity_type,''))) NOT BETWEEN 2 AND 80 OR length(btrim(COALESCE(p_reason,''))) NOT BETWEEN 5 AND 1000 THEN RAISE EXCEPTION 'Approval request details are invalid' USING ERRCODE = '22023'; END IF;
  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' OR pg_column_size(p_payload) > 16384 THEN RAISE EXCEPTION 'Approval payload must be an object no larger than 16 KB' USING ERRCODE = '22023'; END IF;
  INSERT INTO public.admin_approval_requests(request_type, entity_type, entity_id, reason, payload, requested_by)
  VALUES (p_request_type, btrim(p_entity_type), NULLIF(btrim(COALESCE(p_entity_id,'')),''), btrim(p_reason), p_payload, auth.uid())
  RETURNING id INTO v_id;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'approval_requested', 'admin_approval_requests', v_id::text,
    jsonb_build_object('request_type', p_request_type, 'entity_type', p_entity_type, 'entity_id', p_entity_id), 'warning');
  RETURN v_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_review_approval_request(p_request_id uuid, p_decision text, p_note text DEFAULT '')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE v_request public.admin_approval_requests%ROWTYPE;
BEGIN
  IF NOT public.has_permission('system.approvals.review') THEN RAISE EXCEPTION 'Not authorized to review approvals' USING ERRCODE = '42501'; END IF;
  IF p_decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Decision must be approved or rejected' USING ERRCODE = '22023'; END IF;
  SELECT * INTO v_request FROM public.admin_approval_requests WHERE id = p_request_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Approval request not found' USING ERRCODE = 'P0002'; END IF;
  IF v_request.status <> 'pending' THEN RAISE EXCEPTION 'Approval request is no longer pending' USING ERRCODE = '55000'; END IF;
  IF v_request.expires_at <= now() THEN
    UPDATE public.admin_approval_requests SET status = 'expired' WHERE id = p_request_id;
    RETURN jsonb_build_object('success', false, 'request_id', p_request_id, 'status', 'expired');
  END IF;
  IF v_request.requested_by = auth.uid() THEN RAISE EXCEPTION 'A requester cannot approve their own request' USING ERRCODE = '42501'; END IF;
  UPDATE public.admin_approval_requests SET status = p_decision, reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(COALESCE(p_note,''),1000)
  WHERE id = p_request_id;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (COALESCE(auth.jwt()->>'email', auth.uid()::text), 'approval_' || p_decision, 'admin_approval_requests', p_request_id::text,
    jsonb_build_object('status', 'pending'), jsonb_build_object('status', p_decision, 'review_note', left(COALESCE(p_note,''),1000)), 'warning');
  RETURN jsonb_build_object('success', true, 'request_id', p_request_id, 'status', p_decision);
END;
$$;


CREATE OR REPLACE FUNCTION public.admin_list_my_approval_requests()
RETURNS SETOF public.admin_approval_requests
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF NOT public.has_permission('system.approvals.request') THEN RAISE EXCEPTION 'Not authorized to view your approval requests' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT * FROM public.admin_approval_requests a WHERE a.requested_by = auth.uid() ORDER BY a.created_at DESC LIMIT 200;
END;
$$;



-- Existing commerce RPCs now consume the RBAC permissions defined in this migration.
CREATE OR REPLACE FUNCTION public.apply_inventory_adjustment(
  p_product_id uuid, p_warehouse_id uuid, p_quantity_delta integer, p_reason text
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_balance integer;
  v_stock integer;
  v_held integer;
BEGIN
  IF NOT public.has_permission('inventory.adjust') THEN RAISE EXCEPTION 'Not authorized: inventory.adjust permission required'; END IF;
  IF p_quantity_delta IS NULL OR p_quantity_delta = 0 OR NULLIF(trim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'A non-zero adjustment and reason are required';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Warehouse is unavailable';
  END IF;
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  INSERT INTO public.inventory_balances(product_id, warehouse_id, on_hand)
  VALUES (p_product_id, p_warehouse_id, 0)
  ON CONFLICT (product_id, warehouse_id) DO NOTHING;
  SELECT COALESCE(sum(quantity), 0)::integer INTO v_held
  FROM public.order_stock_reservations
  WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id
    AND status = 'held' AND expires_at > now();
  UPDATE public.inventory_balances
  SET on_hand = on_hand + p_quantity_delta, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_warehouse_id
    AND on_hand + p_quantity_delta >= v_held;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Adjustment would reduce stock below the % units reserved for orders', v_held;
  END IF;
  SELECT public.refresh_product_sellable_stock(p_product_id) INTO v_stock;
  INSERT INTO public.inventory_movements(
    product_id, warehouse_id, movement_type, quantity_delta, reference_type, reason, actor_id
  ) VALUES (p_product_id, p_warehouse_id, 'adjustment', p_quantity_delta,
    'adjustment', trim(p_reason), auth.uid());
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value, severity)
  VALUES (auth.uid()::text, 'inventory_adjusted', 'products', p_product_id::text,
    jsonb_build_object('warehouse_id', p_warehouse_id, 'quantity_delta', p_quantity_delta,
      'sellable_stock', v_stock, 'held_quantity', v_held, 'reason', trim(p_reason)), 'warning');
  RETURN v_stock;
END;
$$;

CREATE OR REPLACE FUNCTION public.transfer_inventory(
  p_product_id uuid, p_from_warehouse_id uuid, p_to_warehouse_id uuid,
  p_quantity integer, p_reason text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transfer_id uuid := gen_random_uuid();
  v_source_on_hand integer;
  v_source_available integer;
  v_held integer;
BEGIN
  IF NOT public.has_permission('inventory.transfer') THEN RAISE EXCEPTION 'Not authorized: inventory.transfer permission required'; END IF;
  IF p_from_warehouse_id = p_to_warehouse_id OR p_quantity IS NULL OR p_quantity <= 0
     OR NULLIF(trim(p_reason), '') IS NULL THEN
    RAISE EXCEPTION 'Choose different warehouses, a positive quantity, and a reason';
  END IF;
  PERFORM 1 FROM public.products WHERE id = p_product_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product not found'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_to_warehouse_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Destination warehouse is unavailable';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_from_warehouse_id AND is_active IS TRUE) THEN
    RAISE EXCEPTION 'Source warehouse is unavailable';
  END IF;
  INSERT INTO public.inventory_balances(product_id, warehouse_id, on_hand)
  VALUES (p_product_id, p_from_warehouse_id, 0), (p_product_id, p_to_warehouse_id, 0)
  ON CONFLICT (product_id, warehouse_id) DO NOTHING;
  PERFORM 1 FROM public.inventory_balances
  WHERE product_id = p_product_id AND warehouse_id IN (p_from_warehouse_id, p_to_warehouse_id)
  ORDER BY warehouse_id FOR UPDATE;
  SELECT COALESCE(sum(quantity), 0)::integer INTO v_held
  FROM public.order_stock_reservations
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id
    AND status = 'held' AND expires_at > now();
  SELECT on_hand INTO v_source_on_hand FROM public.inventory_balances
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id;
  v_source_available := GREATEST(v_source_on_hand - v_held, 0);
  IF v_source_available < p_quantity THEN
    RAISE EXCEPTION 'Source warehouse has only % unreserved units; % units are held for orders', v_source_available, v_held;
  END IF;
  UPDATE public.inventory_balances
  SET on_hand = on_hand - p_quantity, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_from_warehouse_id;
  UPDATE public.inventory_balances
  SET on_hand = on_hand + p_quantity, updated_at = now()
  WHERE product_id = p_product_id AND warehouse_id = p_to_warehouse_id;
  INSERT INTO public.inventory_movements(
    product_id, warehouse_id, movement_type, quantity_delta, reference_type,
    reference_id, reason, actor_id
  ) VALUES
    (p_product_id, p_from_warehouse_id, 'transfer_out', -p_quantity, 'transfer', v_transfer_id, trim(p_reason), auth.uid()),
    (p_product_id, p_to_warehouse_id, 'transfer_in', p_quantity, 'transfer', v_transfer_id, trim(p_reason), auth.uid());
  PERFORM public.refresh_product_sellable_stock(p_product_id);
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'inventory_transferred', 'products', p_product_id::text,
    jsonb_build_object('from_warehouse_id', p_from_warehouse_id,
      'to_warehouse_id', p_to_warehouse_id, 'quantity', p_quantity,
      'unreserved_source_before', v_source_available, 'reason', trim(p_reason), 'transfer_id', v_transfer_id));
  RETURN jsonb_build_object('transfer_id', v_transfer_id, 'quantity', p_quantity,
    'source_remaining_unreserved', v_source_available - p_quantity);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_default_warehouse(p_warehouse_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_permission('inventory.configure') THEN RAISE EXCEPTION 'Not authorized: inventory.configure permission required'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active
  ) THEN RAISE EXCEPTION 'An active warehouse is required'; END IF;
  UPDATE public.warehouses SET is_default = false, updated_at = now() WHERE is_default;
  UPDATE public.warehouses SET is_default = true, updated_at = now() WHERE id = p_warehouse_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.create_purchase_order(
  p_supplier_id uuid,
  p_expected_at timestamptz,
  p_lines jsonb,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_line record;
  v_subtotal numeric(12,2) := 0;
  v_tax numeric(12,2) := 0;
  v_line_subtotal numeric(12,2);
  v_line_tax numeric(12,2);
BEGIN
  IF NOT public.has_permission('procurement.manage') THEN RAISE EXCEPTION 'Not authorized: procurement.manage permission required'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.suppliers WHERE id = p_supplier_id AND is_active) THEN
    RAISE EXCEPTION 'An active supplier is required';
  END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'At least one purchase line is required';
  END IF;

  v_order_number := 'PO-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.purchase_order_number_seq')::text, 6, '0');
  INSERT INTO public.purchase_orders (
    id, purchase_order_number, supplier_id, expected_at, notes, created_by
  ) VALUES (v_order_id, v_order_number, p_supplier_id, p_expected_at, p_notes, auth.uid());

  FOR v_line IN
    SELECT product_id, quantity, unit_cost, COALESCE(tax_rate, 0) AS tax_rate
    FROM jsonb_to_recordset(p_lines)
      AS line(product_id uuid, quantity integer, unit_cost numeric, tax_rate numeric)
  LOOP
    IF v_line.quantity <= 0 OR v_line.unit_cost < 0 OR v_line.tax_rate < 0 OR v_line.tax_rate > 100 THEN
      RAISE EXCEPTION 'Purchase line values are invalid';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = v_line.product_id) THEN
      RAISE EXCEPTION 'Purchase line contains an unknown product';
    END IF;
    v_line_subtotal := round(v_line.quantity * v_line.unit_cost, 2);
    v_line_tax := round(v_line_subtotal * v_line.tax_rate / 100, 2);
    v_subtotal := v_subtotal + v_line_subtotal;
    v_tax := v_tax + v_line_tax;
    INSERT INTO public.purchase_order_items (
      purchase_order_id, product_id, quantity_ordered, unit_cost, tax_rate,
      line_subtotal, line_tax
    ) VALUES (
      v_order_id, v_line.product_id, v_line.quantity, v_line.unit_cost,
      v_line.tax_rate, v_line_subtotal, v_line_tax
    );
  END LOOP;

  UPDATE public.purchase_orders
  SET subtotal = v_subtotal, tax_total = v_tax, total = v_subtotal + v_tax,
      updated_at = now()
  WHERE id = v_order_id;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'purchase_order_created', 'purchase_orders', v_order_id::text,
    jsonb_build_object('purchase_order_number', v_order_number, 'total', v_subtotal + v_tax));
  RETURN jsonb_build_object('id', v_order_id, 'purchase_order_number', v_order_number,
    'status', 'ordered', 'subtotal', v_subtotal, 'tax_total', v_tax, 'total', v_subtotal + v_tax);
END;
$$;

CREATE OR REPLACE FUNCTION public.receive_purchase_order(
  p_purchase_order_id uuid,
  p_warehouse_id uuid,
  p_lines jsonb,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_receipt_id uuid := gen_random_uuid();
  v_receipt_number text;
  v_order record;
  v_line record;
  v_po_item public.purchase_order_items%ROWTYPE;
  v_new_status text;
BEGIN
  IF NOT public.has_permission('procurement.manage') THEN RAISE EXCEPTION 'Not authorized: procurement.manage permission required'; END IF;
  SELECT * INTO v_order FROM public.purchase_orders
  WHERE id = p_purchase_order_id FOR UPDATE;
  IF NOT FOUND OR v_order.status IN ('received', 'cancelled') THEN
    RAISE EXCEPTION 'Purchase order cannot receive stock';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.warehouses WHERE id = p_warehouse_id AND is_active) THEN
    RAISE EXCEPTION 'An active warehouse is required';
  END IF;
  IF jsonb_typeof(p_lines) IS DISTINCT FROM 'array' OR jsonb_array_length(p_lines) = 0 THEN
    RAISE EXCEPTION 'At least one received line is required';
  END IF;

  v_receipt_number := 'GRN-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.goods_receipt_number_seq')::text, 6, '0');
  INSERT INTO public.goods_receipts (
    id, receipt_number, purchase_order_id, warehouse_id, notes, received_by
  ) VALUES (v_receipt_id, v_receipt_number, p_purchase_order_id, p_warehouse_id,
    p_notes, auth.uid());

  FOR v_line IN
    SELECT purchase_order_item_id, quantity
    FROM jsonb_to_recordset(p_lines)
      AS line(purchase_order_item_id uuid, quantity integer)
  LOOP
    IF v_line.quantity <= 0 THEN RAISE EXCEPTION 'Received quantity must be greater than zero'; END IF;
    SELECT * INTO v_po_item FROM public.purchase_order_items
    WHERE id = v_line.purchase_order_item_id
      AND purchase_order_id = p_purchase_order_id
    FOR UPDATE;
    IF NOT FOUND OR v_po_item.quantity_received + v_line.quantity > v_po_item.quantity_ordered THEN
      RAISE EXCEPTION 'Received quantity exceeds the outstanding purchase quantity';
    END IF;

    UPDATE public.purchase_order_items
    SET quantity_received = quantity_received + v_line.quantity
    WHERE id = v_po_item.id;
    PERFORM 1 FROM public.products WHERE id = v_po_item.product_id FOR UPDATE;
    INSERT INTO public.goods_receipt_items (
      goods_receipt_id, purchase_order_item_id, product_id, quantity_received, unit_cost
    ) VALUES (v_receipt_id, v_po_item.id, v_po_item.product_id, v_line.quantity, v_po_item.unit_cost);

    INSERT INTO public.inventory_balances (product_id, warehouse_id, on_hand)
    VALUES (v_po_item.product_id, p_warehouse_id, v_line.quantity)
    ON CONFLICT (product_id, warehouse_id)
    DO UPDATE SET on_hand = public.inventory_balances.on_hand + EXCLUDED.on_hand,
      updated_at = now();
    UPDATE public.products
    SET stock = (SELECT COALESCE(sum(on_hand), 0)::integer FROM public.inventory_balances
      WHERE product_id = v_po_item.product_id),
      cost_price = v_po_item.unit_cost,
      updated_at = now()
    WHERE id = v_po_item.product_id;

    INSERT INTO public.inventory_movements (
      product_id, warehouse_id, movement_type, quantity_delta, unit_cost,
      reference_type, reference_id, reason, actor_id
    ) VALUES (
      v_po_item.product_id, p_warehouse_id, 'purchase_receipt', v_line.quantity,
      v_po_item.unit_cost, 'goods_receipt', v_receipt_id, v_receipt_number, auth.uid()
    );
  END LOOP;

  IF EXISTS (
    SELECT 1 FROM public.purchase_order_items
    WHERE purchase_order_id = p_purchase_order_id
      AND quantity_received < quantity_ordered
  ) THEN
    v_new_status := 'partially_received';
  ELSE
    v_new_status := 'received';
  END IF;
  UPDATE public.purchase_orders
  SET status = v_new_status, updated_at = now()
  WHERE id = p_purchase_order_id;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'goods_received', 'goods_receipts', v_receipt_id::text,
    jsonb_build_object('receipt_number', v_receipt_number,
      'purchase_order_id', p_purchase_order_id, 'status', v_new_status));
  RETURN jsonb_build_object('id', v_receipt_id, 'receipt_number', v_receipt_number,
    'purchase_order_id', p_purchase_order_id, 'purchase_order_status', v_new_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_order_payment(
  p_order_id uuid,
  p_method text,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_notes text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment_id uuid := gen_random_uuid();
  v_paid numeric(12,2);
  v_previous_payment_status text;
  v_order public.orders%ROWTYPE;
BEGIN
  IF NOT public.has_permission('payments.record') THEN RAISE EXCEPTION 'Not authorized: payments.record permission required'; END IF;
  IF p_method IS NULL OR p_method NOT IN ('Cash', 'UPI', 'Card')
     OR p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment method or amount is invalid';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  IF v_order.status IN ('Cancelled', 'Rejected') THEN
    RAISE EXCEPTION 'Cannot record payment for a cancelled or rejected order';
  END IF;
  v_previous_payment_status := v_order.payment_status;
  SELECT COALESCE(sum(amount) FILTER (WHERE status = 'succeeded'), 0)
    INTO v_paid FROM public.payment_transactions
    WHERE order_id = p_order_id AND method <> 'Refund';
  IF v_paid + p_amount > v_order.total THEN
    RAISE EXCEPTION 'Payment amount exceeds the remaining order balance';
  END IF;

  INSERT INTO public.payment_transactions (
    id, order_id, method, status, amount, provider_reference, notes, recorded_by
  ) VALUES (v_payment_id, p_order_id, p_method, 'succeeded', p_amount,
    NULLIF(trim(p_reference), ''), NULLIF(trim(p_notes), ''), auth.uid());
  SELECT COALESCE(sum(amount) FILTER (WHERE status = 'succeeded' AND method <> 'Refund'), 0)
    INTO v_paid FROM public.payment_transactions WHERE order_id = p_order_id;

  UPDATE public.orders
  SET payment_method = p_method,
      payment_status = CASE
        WHEN v_paid >= total THEN 'Paid'
        ELSE 'Partially Paid'
      END,
      updated_at = now()
  WHERE id = p_order_id
  RETURNING * INTO v_order;
  INSERT INTO public.audit_log (actor, action, entity, entity_id, previous_value, new_value)
  VALUES (auth.uid()::text, 'order_payment_recorded', 'orders', p_order_id::text,
    jsonb_build_object('payment_status', v_previous_payment_status),
    jsonb_build_object('method', p_method, 'amount', p_amount,
      'provider_reference', NULLIF(trim(p_reference), ''), 'payment_id', v_payment_id));
  RETURN jsonb_build_object('payment_id', v_payment_id, 'payment_status', v_order.payment_status,
    'order_id', p_order_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_pos_sale_idempotent(
  p_items jsonb,
  p_method text,
  p_tendered numeric,
  p_idempotency_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order_id uuid := gen_random_uuid();
  v_order_number text;
  v_item record;
  v_balance record;
  v_product public.products%ROWTYPE;
  v_staff public.staff%ROWTYPE;
  v_subtotal numeric(12,2) := 0;
  v_remaining integer;
  v_take integer;
  v_order public.orders%ROWTYPE;
  v_hash text;
  v_idem public.commerce_idempotency%ROWTYPE;
  v_result jsonb;
BEGIN
  IF NOT public.has_permission('pos.use') THEN RAISE EXCEPTION 'Not authorized: pos.use permission required'; END IF;
  IF p_idempotency_key IS NULL OR p_idempotency_key !~ '^[A-Za-z0-9._:-]{8,128}$' THEN
    RAISE EXCEPTION 'A valid POS idempotency key is required';
  END IF;
  IF p_method IS NULL OR p_method NOT IN ('Cash', 'UPI', 'Card') THEN
    RAISE EXCEPTION 'Choose Cash, verified UPI, or verified Card';
  END IF;
  IF jsonb_typeof(p_items) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'Sale items must be a JSON array';
  END IF;
  IF jsonb_array_length(p_items) = 0 OR jsonb_array_length(p_items) > 100 THEN
    RAISE EXCEPTION 'Sale must contain between 1 and 100 lines';
  END IF;
  IF p_tendered IS NULL OR p_tendered <= 0 THEN RAISE EXCEPTION 'Tendered amount is invalid'; END IF;
  SELECT * INTO v_staff FROM public.staff WHERE id = auth.uid() AND is_active IS TRUE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Active staff account required'; END IF;

  v_hash := md5(jsonb_build_object('actor', auth.uid(), 'items', p_items,
    'method', p_method, 'tendered', p_tendered)::text);
  INSERT INTO public.commerce_idempotency(scope, idempotency_key, request_hash, actor_id)
  VALUES ('pos', p_idempotency_key, v_hash, auth.uid())
  ON CONFLICT (scope, idempotency_key) DO UPDATE
    SET request_hash = EXCLUDED.request_hash, actor_id = EXCLUDED.actor_id,
        order_id = NULL, result_payload = NULL, created_at = now(), expires_at = now() + interval '30 days'
    WHERE public.commerce_idempotency.expires_at <= now();
  SELECT * INTO v_idem FROM public.commerce_idempotency
  WHERE scope = 'pos' AND idempotency_key = p_idempotency_key FOR UPDATE;
  IF v_idem.actor_id <> auth.uid() OR v_idem.request_hash <> v_hash THEN
    RAISE EXCEPTION 'This POS key was already used for a different sale';
  END IF;
  IF v_idem.result_payload IS NOT NULL THEN RETURN v_idem.result_payload; END IF;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    IF v_item.product_id IS NULL OR v_item.quantity IS NULL OR v_item.quantity < 1 OR v_item.quantity > 100 THEN
      RAISE EXCEPTION 'Sale quantity or product is invalid';
    END IF;
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id FOR UPDATE;
    IF NOT FOUND OR NOT v_product.is_active THEN RAISE EXCEPTION 'Product is unavailable'; END IF;
    PERFORM 1
    FROM public.inventory_balances b
    JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
    WHERE b.product_id = v_product.id ORDER BY b.warehouse_id FOR UPDATE OF b;
    IF COALESCE((
      SELECT sum(GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0))
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
      LEFT JOIN LATERAL (
        SELECT sum(res.quantity)::integer AS held_quantity
        FROM public.order_stock_reservations res
        WHERE res.product_id = b.product_id AND res.warehouse_id = b.warehouse_id
          AND res.status = 'held' AND res.expires_at > now()
      ) r ON true
      WHERE b.product_id = v_product.id
    ), 0) < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient unreserved stock for %', v_product.name;
    END IF;
    v_subtotal := v_subtotal + v_product.price * v_item.quantity;
  END LOOP;

  IF v_subtotal <= 0 THEN RAISE EXCEPTION 'Sale total must be greater than zero'; END IF;
  IF p_tendered < v_subtotal OR (p_method <> 'Cash' AND p_tendered <> v_subtotal) THEN
    RAISE EXCEPTION 'Tendered amount must cover the sale; non-cash tender must equal the total';
  END IF;

  v_order_number := 'TDS-POS-' || to_char(now(), 'YYMMDD') || '-' ||
    lpad(nextval('public.store_order_number_seq')::text, 6, '0');
  INSERT INTO public.orders(
    id, order_number, user_id, status, subtotal, discount, delivery_fee, tax,
    total, payment_method, payment_status, address, delivered_at, updated_at, channel
  ) VALUES (
    v_order_id, v_order_number, auth.uid(), 'Delivered', v_subtotal, 0, 0, 0,
    v_subtotal, p_method, 'Paid',
    jsonb_build_object('label', 'In-store', 'name', v_staff.full_name, 'address', 'In-store POS'),
    now(), now(), 'pos'
  ) RETURNING * INTO v_order;

  FOR v_item IN
    SELECT product_id, sum(quantity)::integer AS quantity
    FROM jsonb_to_recordset(p_items) AS line(product_id uuid, quantity integer)
    GROUP BY product_id ORDER BY product_id
  LOOP
    SELECT * INTO v_product FROM public.products WHERE id = v_item.product_id;
    INSERT INTO public.order_items(order_id, product_id, name, image, unit, price, quantity)
    VALUES (v_order_id, v_product.id, v_product.name, v_product.image, v_product.unit, v_product.price, v_item.quantity);

    v_remaining := v_item.quantity;
    FOR v_balance IN
      SELECT b.product_id, b.warehouse_id, b.on_hand,
        GREATEST(b.on_hand - COALESCE(r.held_quantity, 0), 0) AS available
      FROM public.inventory_balances b
      JOIN public.warehouses w ON w.id = b.warehouse_id AND w.is_active IS TRUE
      LEFT JOIN LATERAL (
        SELECT sum(res.quantity)::integer AS held_quantity
        FROM public.order_stock_reservations res
        WHERE res.product_id = b.product_id AND res.warehouse_id = b.warehouse_id
          AND res.status = 'held' AND res.expires_at > now()
      ) r ON true
      WHERE b.product_id = v_product.id AND b.on_hand > COALESCE(r.held_quantity, 0)
      ORDER BY w.is_default DESC, w.name, b.warehouse_id
      FOR UPDATE OF b
    LOOP
      EXIT WHEN v_remaining = 0;
      v_take := least(v_remaining, v_balance.available);
      IF v_take > 0 THEN
        UPDATE public.inventory_balances
        SET on_hand = on_hand - v_take, updated_at = now()
        WHERE product_id = v_balance.product_id AND warehouse_id = v_balance.warehouse_id
          AND on_hand >= v_take;
        IF NOT FOUND THEN RAISE EXCEPTION 'Stock changed during POS sale'; END IF;
        INSERT INTO public.inventory_movements(
          product_id, warehouse_id, movement_type, quantity_delta,
          reference_type, reference_id, reason, actor_id
        ) VALUES (
          v_product.id, v_balance.warehouse_id, 'order_sale', -v_take,
          'order', v_order_id, v_order_number, auth.uid()
        );
        INSERT INTO public.order_stock_reservations(
          order_id, product_id, warehouse_id, quantity, status, committed_at, created_by
        ) VALUES (
          v_order_id, v_product.id, v_balance.warehouse_id, v_take, 'committed', now(), auth.uid()
        );
        v_remaining := v_remaining - v_take;
      END IF;
    END LOOP;
    IF v_remaining > 0 THEN RAISE EXCEPTION 'Stock changed during POS sale for %', v_product.name; END IF;
  END LOOP;

  INSERT INTO public.payment_transactions(order_id, method, status, amount, recorded_by, notes)
  VALUES (v_order_id, p_method, 'succeeded', v_subtotal, auth.uid(), 'Recorded at point of sale');
  INSERT INTO public.audit_log(actor, action, entity, entity_id, new_value)
  VALUES (auth.uid()::text, 'pos_sale_created', 'orders', v_order_id::text,
    jsonb_build_object('order_number', v_order_number, 'total', v_subtotal,
      'method', p_method, 'tendered', p_tendered, 'change', p_tendered - v_subtotal));

  v_result := jsonb_build_object(
    'id', v_order.id,
    'order_number', v_order.order_number,
    'total', v_order.total,
    'method', p_method,
    'change', p_tendered - v_subtotal,
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'id', oi.product_id, 'name', oi.name, 'quantity', oi.quantity, 'price', oi.price
      ) ORDER BY oi.name)
      FROM public.order_items oi WHERE oi.order_id = v_order_id
    ), '[]'::jsonb)
  );
  UPDATE public.commerce_idempotency
  SET order_id = v_order_id, result_payload = v_result, expires_at = now() + interval '30 days'
  WHERE scope = 'pos' AND idempotency_key = p_idempotency_key;
  RETURN v_result;
END;
$$;

CREATE OR REPLACE FUNCTION public.transition_order_status(
  p_order_id uuid,
  p_actor_id uuid,
  p_status text,
  p_courier text DEFAULT NULL,
  p_tracking_number text DEFAULT NULL,
  p_tracking_url text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_previous_status text;
  v_order public.orders%ROWTYPE;
  v_allowed boolean := false;
  v_delivery_only boolean := false;
BEGIN
  IF current_setting('request.jwt.claim.role', true) IS DISTINCT FROM 'service_role' THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  IF p_actor_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.staff s WHERE s.id = p_actor_id AND s.is_active IS TRUE) THEN
    RAISE EXCEPTION 'Active staff account required';
  END IF;
  v_delivery_only := private.staff_has_permission(p_actor_id, 'delivery.update_assigned')
    AND NOT private.staff_has_permission(p_actor_id, 'orders.update');
  IF v_delivery_only AND NOT private.staff_has_permission(p_actor_id, 'delivery.read_assigned') THEN
    RAISE EXCEPTION 'Delivery read permission is required';
  END IF;
  IF NOT v_delivery_only AND NOT private.staff_has_permission(p_actor_id, 'orders.update') THEN
    RAISE EXCEPTION 'Not authorized: orders.update permission required';
  END IF;
  IF p_status IN ('Cancelled','Rejected') AND NOT private.staff_has_permission(p_actor_id, 'orders.cancel') THEN
    RAISE EXCEPTION 'Not authorized: orders.cancel permission required';
  END IF;
  SELECT * INTO v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order not found'; END IF;
  v_previous_status := v_order.status;
  IF v_delivery_only AND v_order.delivery_boy_id IS DISTINCT FROM p_actor_id THEN
    RAISE EXCEPTION 'You are not assigned to this order';
  END IF;
  v_allowed := CASE v_order.status
    WHEN 'Pending' THEN p_status IN ('Confirmed', 'Rejected')
    WHEN 'Confirmed' THEN p_status IN ('Preparing', 'Cancelled')
    WHEN 'Preparing' THEN p_status IN ('Ready for Delivery', 'Cancelled')
    WHEN 'Ready for Delivery' THEN p_status IN ('Out for Delivery', 'Cancelled')
    WHEN 'Out for Delivery' THEN p_status = 'Delivered'
    ELSE false
  END;
  IF NOT v_allowed THEN RAISE EXCEPTION 'Cannot transition from % to %', v_order.status, p_status; END IF;
  IF v_delivery_only AND p_status NOT IN ('Out for Delivery', 'Delivered') THEN
    RAISE EXCEPTION 'Delivery partners can only dispatch or deliver assigned orders';
  END IF;
  IF p_status = 'Out for Delivery' AND v_order.delivery_boy_id IS NULL THEN
    RAISE EXCEPTION 'Assign an active delivery partner before dispatching this order';
  END IF;
  IF p_tracking_url IS NOT NULL AND p_tracking_url !~ '^https://[^[:space:]]+$' THEN
    RAISE EXCEPTION 'Tracking URL must use HTTPS';
  END IF;
  IF p_status = 'Preparing' THEN
    PERFORM public.commit_order_stock_reservations(p_order_id);
    UPDATE public.coupon_redemptions SET status = 'redeemed', redeemed_at = now()
    WHERE order_id = p_order_id AND status = 'held';
  ELSIF p_status = 'Confirmed' THEN
    IF EXISTS (SELECT 1 FROM public.order_stock_reservations WHERE order_id = p_order_id AND status = 'held' AND expires_at <= now()) THEN
      RAISE EXCEPTION 'Order stock reservation has expired; cancel and recreate the order';
    END IF;
    UPDATE public.order_stock_reservations SET expires_at = now() + interval '24 hours'
    WHERE order_id = p_order_id AND status = 'held';
  END IF;
  UPDATE public.orders
  SET status = p_status,
      courier = COALESCE(NULLIF(trim(p_courier), ''), courier),
      tracking_number = COALESCE(NULLIF(trim(p_tracking_number), ''), tracking_number),
      tracking_url = COALESCE(NULLIF(trim(p_tracking_url), ''), tracking_url),
      shipped_at = CASE WHEN p_status = 'Out for Delivery' THEN now() ELSE shipped_at END,
      delivery_status = CASE WHEN p_status = 'Out for Delivery' THEN 'OUT_FOR_DELIVERY' ELSE delivery_status END,
      delivered_at = CASE WHEN p_status = 'Delivered' THEN now() ELSE delivered_at END,
      updated_at = now()
  WHERE id = p_order_id RETURNING * INTO v_order;
  IF p_status IN ('Cancelled', 'Rejected') THEN
    UPDATE public.orders SET cancelled_at = now(), cancellation_reason = COALESCE(cancellation_reason, lower(p_status)), updated_at = now()
    WHERE id = p_order_id RETURNING * INTO v_order;
    PERFORM public.release_order_inventory_and_coupon(p_order_id, false, 'Stock restored after order ' || lower(p_status));
  END IF;
  INSERT INTO public.audit_log(actor, action, entity, entity_id, previous_value, new_value, severity)
  VALUES (p_actor_id::text, 'order_status_changed', 'orders', p_order_id::text,
    jsonb_build_object('status', v_previous_status),
    jsonb_build_object('status', p_status, 'courier', p_courier, 'tracking_number', p_tracking_number, 'tracking_url', p_tracking_url),
    CASE WHEN p_status IN ('Cancelled', 'Rejected') THEN 'warning' ELSE 'info' END);
  RETURN to_jsonb(v_order);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_customer_summaries(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_search text DEFAULT NULL)
RETURNS TABLE (
  id uuid, full_name text, email text, phone text, is_active boolean, registered_at timestamptz,
  order_count bigint, total_spent numeric, last_order_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF NOT public.has_permission('customers.read') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  RETURN QUERY
  SELECT p.id, p.full_name, p.email, p.phone, p.is_active, p.created_at,
    COUNT(o.id), COALESCE(SUM(o.total), 0), MAX(o.created_at)
  FROM public.profiles p
  LEFT JOIN public.orders o ON o.user_id = p.id
  WHERE p_search IS NULL OR p_search = '' OR
    p.full_name ILIKE '%' || p_search || '%' OR p.email ILIKE '%' || p_search || '%' OR p.phone ILIKE '%' || p_search || '%'
  GROUP BY p.id
  ORDER BY MAX(o.created_at) DESC NULLS LAST, p.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100) OFFSET GREATEST(p_offset, 0);
END;
$$;

CREATE OR REPLACE FUNCTION public.get_dashboard_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE snapshot jsonb;
BEGIN
  IF NOT public.has_permission('dashboard.read') THEN RAISE EXCEPTION 'Not authorized'; END IF;
  SELECT jsonb_build_object(
    'todayOrders', COUNT(*) FILTER (WHERE created_at >= date_trunc('day', now())),
    'todayRevenue', COALESCE(SUM(total) FILTER (WHERE created_at >= date_trunc('day', now()) AND status NOT IN ('Cancelled', 'Rejected')), 0),
    'pendingOrders', COUNT(*) FILTER (WHERE status = 'Pending'),
    'confirmedOrders', COUNT(*) FILTER (WHERE status = 'Confirmed'),
    'preparingOrders', COUNT(*) FILTER (WHERE status = 'Preparing'),
    'readyOrders', COUNT(*) FILTER (WHERE status = 'Ready for Delivery'),
    'outForDelivery', COUNT(*) FILTER (WHERE status = 'Out for Delivery'),
    'deliveredOrders', COUNT(*) FILTER (WHERE status = 'Delivered'),
    'cancelledOrders', COUNT(*) FILTER (WHERE status IN ('Cancelled', 'Rejected')),
    'totalRevenue', COALESCE(SUM(total) FILTER (WHERE status NOT IN ('Cancelled', 'Rejected')), 0)
  ) INTO snapshot FROM public.orders;
  RETURN snapshot || jsonb_build_object(
    'customers', (SELECT COUNT(*) FROM public.profiles),
    'products', (SELECT COUNT(*) FROM public.products WHERE is_active),
    'lowStock', (SELECT COUNT(*) FROM public.products WHERE is_active AND stock <= low_stock_threshold),
    'staff', (SELECT COUNT(*) FROM public.staff WHERE is_active),
    'deliveryBoys', (SELECT COUNT(DISTINCT s.id) FROM public.staff s JOIN public.staff_access_roles sr ON sr.staff_id = s.id AND sr.role_key = 'delivery_operator' JOIN public.access_roles ar ON ar.role_key = sr.role_key AND ar.is_active IS TRUE WHERE s.is_active IS TRUE),
    'recentOrders', COALESCE((SELECT jsonb_agg(row_to_json(recent)) FROM (SELECT id, order_number, total, status, created_at FROM public.orders ORDER BY created_at DESC LIMIT 10) recent), '[]'::jsonb)
  );
END;
$$;

-- Explicit function exposure. Tables themselves remain inaccessible to direct clients.
REVOKE ALL ON FUNCTION public.has_permission(text), public.has_any_permission(text[]), public.get_my_access_context(),
  public.admin_list_staff_access(), public.admin_list_delivery_staff(), public.admin_get_access_matrix(), public.admin_create_access_role(text,text,text),
  public.admin_update_role_permissions(text,text[]), public.admin_assign_staff_roles(uuid,text[]),
  public.admin_set_staff_active(uuid,boolean), public.admin_set_staff_permission_override(uuid,text,boolean,text),
  public.admin_clear_staff_permission_override(uuid,text,text), public.admin_list_approval_requests(text), public.admin_list_my_approval_requests(), public.admin_create_approval_request(text,text,text,text,jsonb),
  public.admin_review_approval_request(uuid,text,text)
FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_permission(text), public.has_any_permission(text[]), public.get_my_access_context() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_staff_access(), public.admin_list_delivery_staff(), public.admin_get_access_matrix(),
  public.admin_create_access_role(text,text,text), public.admin_update_role_permissions(text,text[]),
  public.admin_assign_staff_roles(uuid,text[]), public.admin_set_staff_active(uuid,boolean),
  public.admin_set_staff_permission_override(uuid,text,boolean,text), public.admin_clear_staff_permission_override(uuid,text,text), public.admin_list_approval_requests(text), public.admin_list_my_approval_requests(),
  public.admin_create_approval_request(text,text,text,text,jsonb), public.admin_review_approval_request(uuid,text,text)
TO authenticated;

GRANT EXECUTE ON FUNCTION public.admin_list_my_approval_requests() TO authenticated;
GRANT EXECUTE ON FUNCTION public.apply_inventory_adjustment(uuid,uuid,integer,text), public.set_default_warehouse(uuid),
  public.transfer_inventory(uuid,uuid,uuid,integer,text), public.create_purchase_order(uuid,timestamptz,jsonb,text),
  public.receive_purchase_order(uuid,uuid,jsonb,text), public.record_order_payment(uuid,text,numeric,text,text),
  public.create_pos_sale_idempotent(jsonb,text,numeric,text),
  public.get_customer_summaries(integer,integer,text), public.get_dashboard_snapshot() TO authenticated;

-- Order transitions are invoked by the authenticated Edge Function through the service-role client.
-- Never expose this SECURITY DEFINER transaction RPC directly to browser sessions.
REVOKE ALL ON FUNCTION public.transition_order_status(uuid,uuid,text,text,text,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.transition_order_status(uuid,uuid,text,text,text,text) TO service_role;

-- Staff directory: self-read by default; full directory requires staff.read.
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT polname FROM pg_policy WHERE polrelid = 'public.staff'::regclass LOOP
    EXECUTE format('DROP POLICY %I ON public.staff', p.polname);
  END LOOP;
END $$;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
CREATE POLICY staff_self_or_authorized_read ON public.staff FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR public.has_permission('staff.read'));
CREATE POLICY staff_update_own_profile ON public.staff FOR UPDATE TO authenticated
  USING (id = (SELECT auth.uid())) WITH CHECK (id = (SELECT auth.uid()));
CREATE OR REPLACE FUNCTION private.touch_staff_updated_at() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$ BEGIN NEW.updated_at := now(); RETURN NEW; END; $$;
DROP TRIGGER IF EXISTS touch_staff_updated_at ON public.staff;
CREATE TRIGGER touch_staff_updated_at BEFORE UPDATE ON public.staff FOR EACH ROW EXECUTE FUNCTION private.touch_staff_updated_at();
REVOKE ALL ON FUNCTION private.touch_staff_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.staff FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.staff TO authenticated;
GRANT UPDATE (full_name, phone, vehicle, updated_at) ON TABLE public.staff TO authenticated;

-- Audit log: no anonymous access, no direct edits/deletes, and writes must identify the JWT actor.
DO $$ DECLARE p record; BEGIN
  FOR p IN SELECT polname FROM pg_policy WHERE polrelid = 'public.audit_log'::regclass LOOP
    EXECUTE format('DROP POLICY %I ON public.audit_log', p.polname);
  END LOOP;
END $$;
ALTER TABLE public.audit_log ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_log_read_authorized ON public.audit_log FOR SELECT TO authenticated
  USING (public.has_permission('system.audit.read'));
CREATE POLICY audit_log_insert_authorized ON public.audit_log FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('system.audit.write') AND actor = (SELECT auth.jwt()->>'email'));
REVOKE ALL ON TABLE public.audit_log FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON TABLE public.audit_log TO authenticated;

-- Replace broad legacy policies with domain-specific permission contracts.
DROP POLICY IF EXISTS "operators_manage_categories" ON public.categories;
CREATE POLICY categories_manage_rbac ON public.categories FOR ALL TO authenticated
  USING (public.has_permission('categories.manage')) WITH CHECK (public.has_permission('categories.manage'));
DROP POLICY IF EXISTS "operators_manage_products" ON public.products;
CREATE POLICY products_manage_rbac ON public.products FOR ALL TO authenticated
  USING (public.has_any_permission(ARRAY['catalogue.create','catalogue.update','catalogue.publish','catalogue.archive']))
  WITH CHECK (public.has_any_permission(ARRAY['catalogue.create','catalogue.update','catalogue.publish','catalogue.archive']));
DROP POLICY IF EXISTS "operators_manage_offers" ON public.offers;
CREATE POLICY offers_manage_rbac ON public.offers FOR ALL TO authenticated
  USING (public.has_permission('offers.manage')) WITH CHECK (public.has_permission('offers.manage'));
DROP POLICY IF EXISTS "operators_manage_coupons" ON public.coupons;
CREATE POLICY coupons_manage_rbac ON public.coupons FOR ALL TO authenticated
  USING (public.has_permission('coupons.manage')) WITH CHECK (public.has_permission('coupons.manage'));
DROP POLICY IF EXISTS "operators_manage_reviews" ON public.reviews;
CREATE POLICY reviews_moderate_rbac ON public.reviews FOR ALL TO authenticated
  USING (public.has_permission('reviews.moderate')) WITH CHECK (public.has_permission('reviews.moderate'));

DROP POLICY IF EXISTS "operator_read_orders" ON public.orders;
CREATE POLICY orders_read_rbac ON public.orders FOR SELECT TO authenticated
  USING (public.has_permission('orders.read'));
DROP POLICY IF EXISTS "operator_read_order_items" ON public.order_items;
CREATE POLICY order_items_read_rbac ON public.order_items FOR SELECT TO authenticated
  USING (public.has_permission('orders.read'));
DROP POLICY IF EXISTS "operator_read_addresses" ON public.addresses;
CREATE POLICY addresses_read_rbac ON public.addresses FOR SELECT TO authenticated
  USING (public.has_permission('customers.read') OR public.has_permission('orders.read'));

DROP POLICY IF EXISTS "profile_owner_or_operator_read" ON public.profiles;
DROP POLICY IF EXISTS "operators_read_all_profiles" ON public.profiles;
DROP POLICY IF EXISTS "operators_manage_profiles" ON public.profiles;
CREATE POLICY profiles_owner_or_customer_read ON public.profiles FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR public.has_permission('customers.read'));
CREATE POLICY profiles_manage_rbac ON public.profiles FOR UPDATE TO authenticated
  USING (public.has_permission('customers.manage')) WITH CHECK (public.has_permission('customers.manage'));

DROP POLICY IF EXISTS "admin_manage_store_settings" ON public.store_settings;
CREATE POLICY store_settings_manage_rbac ON public.store_settings FOR ALL TO authenticated
  USING (public.has_permission('system.settings.manage')) WITH CHECK (public.has_permission('system.settings.manage'));
DROP POLICY IF EXISTS "admin_manage_legal_pages" ON public.legal_pages;
CREATE POLICY legal_pages_manage_rbac ON public.legal_pages FOR ALL TO authenticated
  USING (public.has_permission('homepage.manage')) WITH CHECK (public.has_permission('homepage.manage'));
DROP POLICY IF EXISTS "operator_manage_homepage_sections" ON public.homepage_sections;
CREATE POLICY homepage_sections_manage_rbac ON public.homepage_sections FOR ALL TO authenticated
  USING (public.has_permission('homepage.manage')) WITH CHECK (public.has_permission('homepage.manage'));
DROP POLICY IF EXISTS "operator_manage_image_slots" ON public.image_slots;
CREATE POLICY image_slots_manage_rbac ON public.image_slots FOR ALL TO authenticated
  USING (public.has_permission('media.manage')) WITH CHECK (public.has_permission('media.manage'));
DROP POLICY IF EXISTS "operator_read_notifications" ON public.notifications;
CREATE POLICY notifications_read_rbac ON public.notifications FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_permission('notifications.read'));
DROP POLICY IF EXISTS "operator_read_refunds" ON public.refund_requests;
DROP POLICY IF EXISTS "operator_manage_refunds" ON public.refund_requests;
CREATE POLICY refunds_read_rbac ON public.refund_requests FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()) OR public.has_permission('refunds.read'));
CREATE POLICY refunds_update_rbac ON public.refund_requests FOR UPDATE TO authenticated
  USING (public.has_permission('refunds.approve')) WITH CHECK (public.has_permission('refunds.approve'));

-- Support domain permissions remain scoped to the customer or support staff.
DROP POLICY IF EXISTS "customer_or_operator_read_conversations" ON public.support_conversations;
DROP POLICY IF EXISTS "operator_manage_conversations" ON public.support_conversations;
CREATE POLICY support_conversations_read_rbac ON public.support_conversations FOR SELECT TO authenticated
  USING (customer_id = (SELECT auth.uid()) OR public.has_permission('support.read'));
CREATE POLICY support_conversations_update_rbac ON public.support_conversations FOR UPDATE TO authenticated
  USING (public.has_permission('support.manage')) WITH CHECK (public.has_permission('support.manage'));
DROP POLICY IF EXISTS "customer_or_operator_read_messages" ON public.support_messages;
DROP POLICY IF EXISTS "conversation_participants_send_messages" ON public.support_messages;
CREATE POLICY support_messages_read_rbac ON public.support_messages FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.support_conversations c WHERE c.id = conversation_id
    AND (c.customer_id = (SELECT auth.uid()) OR public.has_permission('support.read'))));
CREATE POLICY support_messages_insert_rbac ON public.support_messages FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.support_conversations c WHERE c.id = conversation_id
    AND (c.customer_id = (SELECT auth.uid()) OR public.has_permission('support.manage'))));

-- Inventory, procurement and finance tables receive domain-specific read policies.
DROP POLICY IF EXISTS "operator_read_warehouses" ON public.warehouses;
CREATE POLICY warehouses_read_rbac ON public.warehouses FOR SELECT TO authenticated
  USING (public.has_permission('inventory.read'));
DROP POLICY IF EXISTS "operator_manage_warehouses" ON public.warehouses;
CREATE POLICY warehouses_manage_rbac ON public.warehouses FOR ALL TO authenticated
  USING (public.has_permission('inventory.adjust')) WITH CHECK (public.has_permission('inventory.adjust'));
DROP POLICY IF EXISTS "operator_read_inventory_balances" ON public.inventory_balances;
CREATE POLICY inventory_balances_read_rbac ON public.inventory_balances FOR SELECT TO authenticated
  USING (public.has_permission('inventory.read'));
DROP POLICY IF EXISTS "operator_read_inventory_movements" ON public.inventory_movements;
CREATE POLICY inventory_movements_read_rbac ON public.inventory_movements FOR SELECT TO authenticated
  USING (public.has_permission('inventory.read'));
DROP POLICY IF EXISTS "operator_manage_suppliers" ON public.suppliers;
DROP POLICY IF EXISTS suppliers_manage_rbac ON public.suppliers;
CREATE POLICY suppliers_insert_rbac ON public.suppliers FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('suppliers.manage'));
CREATE POLICY suppliers_update_rbac ON public.suppliers FOR UPDATE TO authenticated
  USING (public.has_permission('suppliers.manage')) WITH CHECK (public.has_permission('suppliers.manage'));
REVOKE DELETE ON public.suppliers FROM anon, authenticated;
DROP POLICY IF EXISTS "operator_read_purchase_orders" ON public.purchase_orders;
CREATE POLICY purchase_orders_read_rbac ON public.purchase_orders FOR SELECT TO authenticated
  USING (public.has_permission('procurement.read'));
DROP POLICY IF EXISTS "operator_read_purchase_order_items" ON public.purchase_order_items;
CREATE POLICY purchase_order_items_read_rbac ON public.purchase_order_items FOR SELECT TO authenticated
  USING (public.has_permission('procurement.read'));
DROP POLICY IF EXISTS "operator_read_goods_receipts" ON public.goods_receipts;
CREATE POLICY goods_receipts_read_rbac ON public.goods_receipts FOR SELECT TO authenticated
  USING (public.has_permission('procurement.read'));
DROP POLICY IF EXISTS "operator_read_goods_receipt_items" ON public.goods_receipt_items;
CREATE POLICY goods_receipt_items_read_rbac ON public.goods_receipt_items FOR SELECT TO authenticated
  USING (public.has_permission('procurement.read'));
DROP POLICY IF EXISTS "operator_read_payment_transactions" ON public.payment_transactions;
CREATE POLICY payment_transactions_read_rbac ON public.payment_transactions FOR SELECT TO authenticated
  USING (public.has_permission('payments.read') OR EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = (SELECT auth.uid())
  ));

-- Storage media operations are permission-bound; preserve public reads of public assets.
DROP POLICY IF EXISTS "admin_upload_media" ON storage.objects;
DROP POLICY IF EXISTS "admin_update_media" ON storage.objects;
DROP POLICY IF EXISTS "admin_delete_media" ON storage.objects;
DROP POLICY IF EXISTS "media_upload_admin" ON storage.objects;
DROP POLICY IF EXISTS "media_update_admin" ON storage.objects;
DROP POLICY IF EXISTS "media_delete_admin" ON storage.objects;
DROP POLICY IF EXISTS "operators_upload_media" ON storage.objects;
DROP POLICY IF EXISTS "operators_update_media" ON storage.objects;
DROP POLICY IF EXISTS "operators_delete_media" ON storage.objects;
DROP POLICY IF EXISTS "write_media_bucket" ON storage.objects;
DROP POLICY IF EXISTS "update_media_bucket" ON storage.objects;
DROP POLICY IF EXISTS "delete_media_bucket" ON storage.objects;
CREATE POLICY daily_shop_media_insert_rbac ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media' AND public.has_permission('media.manage'));
CREATE POLICY daily_shop_media_update_rbac ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'media' AND public.has_permission('media.manage'))
  WITH CHECK (bucket_id = 'media' AND public.has_permission('media.manage'));
CREATE POLICY daily_shop_media_delete_rbac ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media' AND public.has_permission('media.manage'));



-- Final RLS convergence: remove permissive legacy policies whose OR semantics
-- would otherwise bypass the new permission checks.
DROP POLICY IF EXISTS "write_categories" ON public.categories;
DROP POLICY IF EXISTS "admin_read_all_categories" ON public.categories;
DROP POLICY IF EXISTS "admin_update_categories" ON public.categories;
DROP POLICY IF EXISTS "admin_insert_categories" ON public.categories;
DROP POLICY IF EXISTS "admin_delete_categories" ON public.categories;
DROP POLICY IF EXISTS categories_manage_rbac ON public.categories;
DROP POLICY IF EXISTS "read_categories" ON public.categories;
CREATE POLICY categories_public_read_active ON public.categories FOR SELECT TO anon, authenticated USING (is_active IS TRUE);
CREATE POLICY categories_read_authorized ON public.categories FOR SELECT TO authenticated USING (public.has_permission('categories.read'));
CREATE POLICY categories_insert_authorized ON public.categories FOR INSERT TO authenticated WITH CHECK (public.has_permission('categories.manage'));
CREATE POLICY categories_update_authorized ON public.categories FOR UPDATE TO authenticated USING (public.has_permission('categories.manage')) WITH CHECK (public.has_permission('categories.manage'));
REVOKE DELETE ON public.categories FROM anon, authenticated;

DROP POLICY IF EXISTS "write_products" ON public.products;
DROP POLICY IF EXISTS "admin_read_all_products" ON public.products;
DROP POLICY IF EXISTS "admin_update_all_products" ON public.products;
DROP POLICY IF EXISTS "admin_delete_products" ON public.products;
DROP POLICY IF EXISTS "admin_insert_products" ON public.products;
DROP POLICY IF EXISTS products_manage_rbac ON public.products;
DROP POLICY IF EXISTS "read_products" ON public.products;
CREATE POLICY products_public_read_active ON public.products FOR SELECT TO anon, authenticated USING (is_active IS TRUE);
CREATE POLICY products_read_authorized ON public.products FOR SELECT TO authenticated USING (public.has_permission('catalogue.read'));
CREATE POLICY products_insert_authorized ON public.products FOR INSERT TO authenticated WITH CHECK (public.has_permission('catalogue.create'));
CREATE POLICY products_update_authorized ON public.products FOR UPDATE TO authenticated
  USING (public.has_any_permission(ARRAY['catalogue.update','catalogue.publish','catalogue.archive']))
  WITH CHECK (public.has_any_permission(ARRAY['catalogue.update','catalogue.publish','catalogue.archive']));
-- Product retirement is a soft status change; direct physical deletion is not an admin operation.
REVOKE DELETE ON public.products FROM anon, authenticated;

DROP POLICY IF EXISTS "write_reviews" ON public.reviews;
DROP POLICY IF EXISTS "admin_read_all_reviews" ON public.reviews;
-- Review submission is not exposed as an anonymous write. A future verified-purchase review flow
-- must add customer ownership and moderation state before enabling customer INSERT.
REVOKE INSERT, UPDATE, DELETE ON public.reviews FROM anon;

DROP POLICY IF EXISTS "write_offers" ON public.offers;
DROP POLICY IF EXISTS "admin_read_all_offers" ON public.offers;
DROP POLICY IF EXISTS "admin_update_offers" ON public.offers;
DROP POLICY IF EXISTS "admin_insert_offers" ON public.offers;
DROP POLICY IF EXISTS "admin_delete_offers" ON public.offers;
DROP POLICY IF EXISTS "read_offers" ON public.offers;
DROP POLICY IF EXISTS "public_read_active_campaigns" ON public.offers;
CREATE POLICY offers_public_read_active ON public.offers FOR SELECT TO anon, authenticated USING (is_active IS TRUE);
CREATE POLICY offers_read_authorized ON public.offers FOR SELECT TO authenticated USING (public.has_permission('offers.read'));
DROP POLICY IF EXISTS offers_manage_rbac ON public.offers;
CREATE POLICY offers_manage_rbac ON public.offers FOR ALL TO authenticated
  USING (public.has_permission('offers.manage')) WITH CHECK (public.has_permission('offers.manage'));

DROP POLICY IF EXISTS "write_coupons" ON public.coupons;
DROP POLICY IF EXISTS "admin_read_all_coupons" ON public.coupons;
DROP POLICY IF EXISTS "admin_update_coupons" ON public.coupons;
DROP POLICY IF EXISTS "admin_insert_coupons" ON public.coupons;
DROP POLICY IF EXISTS "admin_delete_coupons" ON public.coupons;
DROP POLICY IF EXISTS "read_coupons" ON public.coupons;
CREATE POLICY coupons_public_read_active ON public.coupons FOR SELECT TO anon, authenticated
  USING (is_active IS TRUE AND (expiry IS NULL OR expiry >= CURRENT_DATE)
    AND (usage_limit IS NULL OR used_count < usage_limit));
CREATE POLICY coupons_read_authorized ON public.coupons FOR SELECT TO authenticated USING (public.has_permission('coupons.read'));
DROP POLICY IF EXISTS coupons_manage_rbac ON public.coupons;
CREATE POLICY coupons_manage_rbac ON public.coupons FOR ALL TO authenticated
  USING (public.has_permission('coupons.manage')) WITH CHECK (public.has_permission('coupons.manage'));

-- Customer order records are immutable through the Data API. All creation, status and line-item
-- mutations run through the authenticated Edge Function + transactional service RPC boundary.
DROP POLICY IF EXISTS "insert_own_orders" ON public.orders;
DROP POLICY IF EXISTS "update_own_orders" ON public.orders;
DROP POLICY IF EXISTS "delete_own_orders" ON public.orders;
DROP POLICY IF EXISTS "admin_read_all_orders" ON public.orders;
DROP POLICY IF EXISTS "admin_update_order_status" ON public.orders;
DROP POLICY IF EXISTS "delivery_read_assigned_orders" ON public.orders;
DROP POLICY IF EXISTS "delivery_update_order_status" ON public.orders;
REVOKE INSERT, UPDATE, DELETE ON public.orders FROM anon, authenticated;
GRANT SELECT ON public.orders TO authenticated;

DROP POLICY IF EXISTS "insert_own_order_items" ON public.order_items;
DROP POLICY IF EXISTS "admin_read_all_order_items" ON public.order_items;
REVOKE INSERT, UPDATE, DELETE ON public.order_items FROM anon, authenticated;
GRANT SELECT ON public.order_items TO authenticated;

DROP POLICY IF EXISTS "admin_read_all_addresses" ON public.addresses;
DROP POLICY IF EXISTS "admin_update_addresses" ON public.addresses;
DROP POLICY IF EXISTS "admin_delete_addresses" ON public.addresses;

DROP POLICY IF EXISTS "admin_read_all_notifications" ON public.notifications;

-- Staff-facing warehouse mutation uses the explicit configuration permission, not generic stock adjustment.
DROP POLICY IF EXISTS warehouses_manage_rbac ON public.warehouses;
DROP POLICY IF EXISTS "operator_manage_warehouses" ON public.warehouses;
CREATE POLICY warehouses_insert_configure ON public.warehouses FOR INSERT TO authenticated
  WITH CHECK (public.has_permission('inventory.configure'));
CREATE POLICY warehouses_update_configure ON public.warehouses FOR UPDATE TO authenticated
  USING (public.has_permission('inventory.configure')) WITH CHECK (public.has_permission('inventory.configure'));
REVOKE DELETE ON public.warehouses FROM anon, authenticated;

-- Remove direct blanket refund writes. Customer-created requests can only reference their own orders;
-- privileged status processing remains behind server-side finance workflows.
DROP POLICY IF EXISTS "update_refunds" ON public.refund_requests;
DROP POLICY IF EXISTS "operator_manage_refunds" ON public.refund_requests;
DROP POLICY IF EXISTS refunds_update_rbac ON public.refund_requests;
DROP POLICY IF EXISTS "insert_own_refunds" ON public.refund_requests;
CREATE POLICY refunds_insert_own_order ON public.refund_requests FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()) AND EXISTS (
    SELECT 1 FROM public.orders o WHERE o.id = order_id AND o.user_id = (SELECT auth.uid())
  ));
CREATE POLICY refunds_update_approved ON public.refund_requests FOR UPDATE TO authenticated
  USING (public.has_permission('refunds.approve'))
  WITH CHECK (public.has_permission('refunds.approve') AND status IN ('approved','rejected'));
REVOKE UPDATE ON public.refund_requests FROM anon, authenticated;
GRANT UPDATE (status, admin_notes, updated_at) ON public.refund_requests TO authenticated;
REVOKE INSERT ON public.refund_requests FROM anon, authenticated;
GRANT INSERT (order_id, user_id, product_name, reason, description) ON public.refund_requests TO authenticated;

-- Homepage, legal and media write policies from the old broad operator model must not survive beside RBAC.
DROP POLICY IF EXISTS "write_store_settings" ON public.store_settings;
DROP POLICY IF EXISTS "write_legal_pages" ON public.legal_pages;
DROP POLICY IF EXISTS "write_homepage_sections" ON public.homepage_sections;
DROP POLICY IF EXISTS "write_image_slots" ON public.image_slots;
DROP POLICY IF EXISTS "admin_manage_legal_pages" ON public.legal_pages;
DROP POLICY IF EXISTS "admin_manage_store_settings" ON public.store_settings;
DROP POLICY IF EXISTS "operator_manage_homepage_sections" ON public.homepage_sections;
DROP POLICY IF EXISTS "operator_manage_image_slots" ON public.image_slots;
DROP POLICY IF EXISTS "operator_read_orders" ON public.orders;
DROP POLICY IF EXISTS "operator_read_order_items" ON public.order_items;
DROP POLICY IF EXISTS "operator_read_addresses" ON public.addresses;
DROP POLICY IF EXISTS "operator_manage_staff" ON public.staff;
DROP POLICY IF EXISTS "operators_manage_profiles" ON public.profiles;
DROP POLICY IF EXISTS "operators_read_all_profiles" ON public.profiles;
DROP POLICY IF EXISTS "operator_read_notifications" ON public.notifications;
DROP POLICY IF EXISTS "operator_read_refunds" ON public.refund_requests;
DROP POLICY IF EXISTS "operator_manage_conversations" ON public.support_conversations;
DROP POLICY IF EXISTS "customer_or_operator_read_conversations" ON public.support_conversations;
DROP POLICY IF EXISTS "customer_or_operator_read_messages" ON public.support_messages;
DROP POLICY IF EXISTS "conversation_participants_send_messages" ON public.support_messages;
DROP POLICY IF EXISTS "operator_read_warehouses" ON public.warehouses;
DROP POLICY IF EXISTS "operator_read_inventory_balances" ON public.inventory_balances;
DROP POLICY IF EXISTS "operator_read_inventory_movements" ON public.inventory_movements;
DROP POLICY IF EXISTS "operator_manage_suppliers" ON public.suppliers;
DROP POLICY IF EXISTS "operator_read_purchase_orders" ON public.purchase_orders;
DROP POLICY IF EXISTS "operator_read_purchase_order_items" ON public.purchase_order_items;
DROP POLICY IF EXISTS "operator_read_goods_receipts" ON public.goods_receipts;
DROP POLICY IF EXISTS "operator_read_goods_receipt_items" ON public.goods_receipt_items;
DROP POLICY IF EXISTS "operator_read_payment_transactions" ON public.payment_transactions;
DROP POLICY IF EXISTS "operator_read_order_stock_reservations" ON public.order_stock_reservations;
DROP POLICY IF EXISTS "operator_read_coupon_redemptions" ON public.coupon_redemptions;

-- Compatibility helper remains tied to the original legacy role model.
-- New specialist roles are granted direct, domain-specific policies above and must not
-- inherit broad legacy operator access just because they can read one module.

-- Approval table is RPC-only and cannot be directly edited through the Data API.
REVOKE ALL ON TABLE public.admin_approval_requests FROM PUBLIC, anon, authenticated;

COMMENT ON TABLE public.access_roles IS 'Database-backed staff roles for The Daily Shop RBAC. Legacy staff.role is retained for compatibility.';
COMMENT ON TABLE public.access_permissions IS 'Stable permission keys consumed by RLS, RPCs and the admin application.';
COMMENT ON TABLE public.staff_access_roles IS 'One or more database-enforced access roles per staff account.';
COMMENT ON TABLE public.staff_permission_overrides IS 'Explicit per-staff allow/deny overrides; deny/allow is audited and reasoned.';
COMMENT ON FUNCTION public.transition_order_status(uuid,uuid,text,text,text,text) IS 'Order lifecycle transition guarded by current database RBAC permissions; delivery operators are limited to their own assigned orders.';
COMMENT ON TABLE public.admin_approval_requests IS 'Generic approval queue. Approved records do not execute the underlying business operation by themselves.';

COMMIT;
