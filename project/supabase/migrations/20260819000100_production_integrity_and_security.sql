/*
  Production integrity and authorization hardening.

  This migration is additive: it preserves existing rows, adds missing
  relationships, and replaces permissive demo-era RLS policies with role-aware
  policies. Run it after the existing migrations.
*/

-- ---------- Store configuration ----------
ALTER TABLE store_settings
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS opening_time time,
  ADD COLUMN IF NOT EXISTS closing_time time,
  ADD COLUMN IF NOT EXISTS contact_information text,
  ADD COLUMN IF NOT EXISTS offers_text text,
  ADD COLUMN IF NOT EXISTS return_policy text,
  ADD COLUMN IF NOT EXISTS refund_policy text,
  ADD COLUMN IF NOT EXISTS delivery_policy text,
  ADD COLUMN IF NOT EXISTS terms_text text,
  ADD COLUMN IF NOT EXISTS privacy_policy text,
  ADD COLUMN IF NOT EXISTS order_tracking_information text,
  ADD COLUMN IF NOT EXISTS help_center_information text;

UPDATE store_settings
SET delivery_radius_km = 3,
    updated_at = now()
WHERE id = 1 AND delivery_radius_km = 2;

-- Coordinates are deliberately captured at address creation; text matching is
-- not a delivery eligibility mechanism.
ALTER TABLE addresses
  ADD COLUMN IF NOT EXISTS latitude numeric(10,7),
  ADD COLUMN IF NOT EXISTS longitude numeric(10,7);

ALTER TABLE addresses DROP CONSTRAINT IF EXISTS addresses_coordinates_paired;
ALTER TABLE addresses ADD CONSTRAINT addresses_coordinates_paired CHECK (
  (latitude IS NULL AND longitude IS NULL) OR (latitude IS NOT NULL AND longitude IS NOT NULL)
);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS updated_at timestamptz DEFAULT now();
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_status_created_at ON orders(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_user_created_at ON orders(user_id, created_at DESC);

-- Align historical records with the supported lifecycle without deleting data.
UPDATE orders
SET status = CASE status
  WHEN 'Packed' THEN 'Ready for Delivery'
  WHEN 'Assigned' THEN 'Ready for Delivery'
  WHEN 'Shipped' THEN 'Out for Delivery'
  ELSE status
END
WHERE status IN ('Packed', 'Assigned', 'Shipped');

ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN (
  'Pending', 'Confirmed', 'Preparing', 'Ready for Delivery',
  'Out for Delivery', 'Delivered', 'Cancelled', 'Rejected'
));

ALTER TABLE offers
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz,
  ADD COLUMN IF NOT EXISTS cta_label text,
  ADD COLUMN IF NOT EXISTS cta_url text,
  ADD COLUMN IF NOT EXISTS priority integer NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_offers_active_schedule ON offers(is_active, starts_at, ends_at, priority DESC);

-- ---------- Customer records ----------
CREATE TABLE IF NOT EXISTS profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text,
  email text,
  phone text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_profiles_created_at ON profiles(created_at DESC);

CREATE OR REPLACE FUNCTION public.handle_profile_on_signup()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, email, phone)
  VALUES (
    NEW.id,
    NULLIF(COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name'), ''),
    NEW.email,
    NULLIF(NEW.raw_user_meta_data ->> 'phone', '')
  )
  ON CONFLICT (id) DO UPDATE
    SET email = EXCLUDED.email,
        full_name = COALESCE(EXCLUDED.full_name, profiles.full_name),
        phone = COALESCE(EXCLUDED.phone, profiles.phone),
        updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE PROCEDURE public.handle_profile_on_signup();

-- ---------- Persistent customer support ----------
CREATE TABLE IF NOT EXISTS support_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  order_id uuid REFERENCES orders(id) ON DELETE SET NULL,
  subject text NOT NULL DEFAULT 'Customer inquiry',
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  last_message_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES staff(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS support_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES support_conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  body text NOT NULL CHECK (char_length(trim(body)) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_support_conversations_customer ON support_conversations(customer_id, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_conversations_open ON support_conversations(status, last_message_at DESC);
CREATE INDEX IF NOT EXISTS idx_support_messages_conversation ON support_messages(conversation_id, created_at);

-- ---------- Secure role helpers ----------
ALTER TABLE staff DROP CONSTRAINT IF EXISTS staff_role_check;
ALTER TABLE staff ADD CONSTRAINT staff_role_check CHECK (role IN ('admin', 'manager', 'delivery', 'staff', 'billing', 'developer'));

CREATE OR REPLACE FUNCTION public.current_staff_role()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM public.staff WHERE id = auth.uid() AND is_active IS TRUE LIMIT 1
$$;

CREATE OR REPLACE FUNCTION public.is_store_operator()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_staff_role() IN ('admin', 'manager', 'developer')
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_developer()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.current_staff_role() IN ('admin', 'developer')
$$;

REVOKE ALL ON FUNCTION public.current_staff_role() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_store_operator() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin_or_developer() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.current_staff_role(), public.is_store_operator(), public.is_admin_or_developer() TO authenticated;

-- Remove demo policies that granted anonymous/public writes.
DROP POLICY IF EXISTS "write_categories" ON categories;
DROP POLICY IF EXISTS "write_products" ON products;
DROP POLICY IF EXISTS "write_reviews" ON reviews;
DROP POLICY IF EXISTS "write_offers" ON offers;
DROP POLICY IF EXISTS "write_coupons" ON coupons;
DROP POLICY IF EXISTS "write_store_settings" ON store_settings;
DROP POLICY IF EXISTS "write_legal_pages" ON legal_pages;
DROP POLICY IF EXISTS "write_developer_links" ON developer_links;
DROP POLICY IF EXISTS "write_homepage_sections" ON homepage_sections;
DROP POLICY IF EXISTS "write_feature_flags" ON feature_flags;
DROP POLICY IF EXISTS "write_dev_settings" ON dev_settings;
DROP POLICY IF EXISTS "write_image_slots" ON image_slots;
DROP POLICY IF EXISTS "insert_own_notifications" ON notifications;
DROP POLICY IF EXISTS "update_refunds" ON refund_requests;
DROP POLICY IF EXISTS "update_own_orders" ON orders;
DROP POLICY IF EXISTS "delete_own_orders" ON orders;
DROP POLICY IF EXISTS "insert_own_orders" ON orders;
DROP POLICY IF EXISTS "insert_own_order_items" ON order_items;
DROP POLICY IF EXISTS "admin_read_all_products" ON products;
DROP POLICY IF EXISTS "admin_update_all_products" ON products;
DROP POLICY IF EXISTS "admin_delete_products" ON products;
DROP POLICY IF EXISTS "admin_insert_products" ON products;
DROP POLICY IF EXISTS "admin_read_all_categories" ON categories;
DROP POLICY IF EXISTS "admin_update_categories" ON categories;
DROP POLICY IF EXISTS "admin_insert_categories" ON categories;
DROP POLICY IF EXISTS "admin_delete_categories" ON categories;
DROP POLICY IF EXISTS "admin_read_all_orders" ON orders;
DROP POLICY IF EXISTS "admin_update_order_status" ON orders;
DROP POLICY IF EXISTS "admin_read_all_order_items" ON order_items;
DROP POLICY IF EXISTS "admin_read_all_addresses" ON addresses;
DROP POLICY IF EXISTS "admin_update_addresses" ON addresses;
DROP POLICY IF EXISTS "admin_delete_addresses" ON addresses;
DROP POLICY IF EXISTS "admin_read_all_staff" ON staff;
DROP POLICY IF EXISTS "admin_update_staff" ON staff;
DROP POLICY IF EXISTS "admin_insert_staff" ON staff;
DROP POLICY IF EXISTS "read_staff" ON staff;
DROP POLICY IF EXISTS "insert_staff" ON staff;
DROP POLICY IF EXISTS "update_staff" ON staff;
DROP POLICY IF EXISTS "delete_staff" ON staff;
DROP POLICY IF EXISTS "delivery_read_assigned_orders" ON orders;
DROP POLICY IF EXISTS "delivery_update_order_status" ON orders;

-- Role-aware policies for the operational tables.
CREATE POLICY "operators_manage_categories" ON categories FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());
CREATE POLICY "operators_manage_products" ON products FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());
CREATE POLICY "operators_manage_offers" ON offers FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());
CREATE POLICY "operators_manage_coupons" ON coupons FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());
CREATE POLICY "operators_manage_reviews" ON reviews FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());

CREATE POLICY "operator_read_orders" ON orders FOR SELECT TO authenticated USING (public.is_store_operator());
CREATE POLICY "operator_read_order_items" ON order_items FOR SELECT TO authenticated USING (public.is_store_operator());
CREATE POLICY "operator_read_addresses" ON addresses FOR SELECT TO authenticated USING (public.is_store_operator());
CREATE POLICY "read_own_staff_record" ON staff FOR SELECT TO authenticated USING (id = auth.uid());
CREATE POLICY "operator_manage_staff" ON staff FOR ALL TO authenticated
  USING (public.is_admin_or_developer()) WITH CHECK (public.is_admin_or_developer());

CREATE POLICY "profile_owner_or_operator_read" ON profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR public.is_store_operator());
CREATE POLICY "profile_owner_update" ON profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE POLICY "operators_manage_profiles" ON profiles FOR ALL TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());

CREATE POLICY "admin_manage_store_settings" ON store_settings FOR ALL TO authenticated
  USING (public.is_admin_or_developer()) WITH CHECK (public.is_admin_or_developer());
CREATE POLICY "admin_manage_legal_pages" ON legal_pages FOR ALL TO authenticated
  USING (public.is_admin_or_developer()) WITH CHECK (public.is_admin_or_developer());
CREATE POLICY "developer_manage_links" ON developer_links FOR ALL TO authenticated
  USING (public.current_staff_role() = 'developer') WITH CHECK (public.current_staff_role() = 'developer');
CREATE POLICY "operator_manage_homepage_sections" ON homepage_sections FOR ALL TO authenticated
  USING (public.is_admin_or_developer()) WITH CHECK (public.is_admin_or_developer());
CREATE POLICY "developer_manage_feature_flags" ON feature_flags FOR ALL TO authenticated
  USING (public.current_staff_role() = 'developer') WITH CHECK (public.current_staff_role() = 'developer');
CREATE POLICY "developer_manage_dev_settings" ON dev_settings FOR ALL TO authenticated
  USING (public.current_staff_role() = 'developer') WITH CHECK (public.current_staff_role() = 'developer');
CREATE POLICY "operator_manage_image_slots" ON image_slots FOR ALL TO authenticated
  USING (public.is_admin_or_developer()) WITH CHECK (public.is_admin_or_developer());
CREATE POLICY "operator_read_audit_log" ON audit_log FOR SELECT TO authenticated USING (public.is_admin_or_developer());
CREATE POLICY "operator_write_audit_log" ON audit_log FOR INSERT TO authenticated WITH CHECK (public.is_admin_or_developer());
CREATE POLICY "operator_read_notifications" ON notifications FOR SELECT TO authenticated USING (public.is_store_operator());
CREATE POLICY "operator_read_refunds" ON refund_requests FOR SELECT TO authenticated USING (public.is_store_operator());
CREATE POLICY "operator_manage_refunds" ON refund_requests FOR UPDATE TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;

CREATE POLICY "customer_or_operator_read_conversations" ON support_conversations FOR SELECT TO authenticated
  USING (customer_id = auth.uid() OR public.is_store_operator());
CREATE POLICY "customer_create_conversations" ON support_conversations FOR INSERT TO authenticated
  WITH CHECK (customer_id = auth.uid());
CREATE POLICY "operator_manage_conversations" ON support_conversations FOR UPDATE TO authenticated
  USING (public.is_store_operator()) WITH CHECK (public.is_store_operator());
CREATE POLICY "customer_or_operator_read_messages" ON support_messages FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM support_conversations c
    WHERE c.id = conversation_id AND (c.customer_id = auth.uid() OR public.is_store_operator())
  ));
CREATE POLICY "conversation_participants_send_messages" ON support_messages FOR INSERT TO authenticated
  WITH CHECK (
    sender_id = auth.uid() AND EXISTS (
      SELECT 1 FROM support_conversations c
      WHERE c.id = conversation_id AND (c.customer_id = auth.uid() OR public.is_store_operator())
    )
  );

-- Tighten media storage mutations to authorized operators.
DROP POLICY IF EXISTS "write_media_bucket" ON storage.objects;
DROP POLICY IF EXISTS "update_media_bucket" ON storage.objects;
DROP POLICY IF EXISTS "delete_media_bucket" ON storage.objects;
CREATE POLICY "operators_upload_media" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'media' AND public.is_admin_or_developer());
CREATE POLICY "operators_update_media" ON storage.objects FOR UPDATE TO authenticated
  USING (bucket_id = 'media' AND public.is_admin_or_developer())
  WITH CHECK (bucket_id = 'media' AND public.is_admin_or_developer());
CREATE POLICY "operators_delete_media" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'media' AND public.is_admin_or_developer());

CREATE OR REPLACE FUNCTION public.get_customer_summaries(p_limit integer DEFAULT 50, p_offset integer DEFAULT 0, p_search text DEFAULT NULL)
RETURNS TABLE (
  id uuid, full_name text, email text, phone text, is_active boolean, registered_at timestamptz,
  order_count bigint, total_spent numeric, last_order_at timestamptz
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_store_operator() THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  RETURN QUERY
  SELECT p.id, p.full_name, p.email, p.phone, p.is_active, p.created_at,
    COUNT(o.id), COALESCE(SUM(o.total), 0), MAX(o.created_at)
  FROM profiles p
  LEFT JOIN orders o ON o.user_id = p.id
  WHERE p_search IS NULL OR p_search = '' OR
    p.full_name ILIKE '%' || p_search || '%' OR p.email ILIKE '%' || p_search || '%' OR p.phone ILIKE '%' || p_search || '%'
  GROUP BY p.id
  ORDER BY MAX(o.created_at) DESC NULLS LAST, p.created_at DESC
  LIMIT LEAST(GREATEST(p_limit, 1), 100) OFFSET GREATEST(p_offset, 0);
END;
$$;
REVOKE ALL ON FUNCTION public.get_customer_summaries(integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_customer_summaries(integer, integer, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_dashboard_snapshot()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE snapshot jsonb;
BEGIN
  IF NOT public.is_store_operator() THEN RAISE EXCEPTION 'Not authorized'; END IF;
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
  ) INTO snapshot FROM orders;
  RETURN snapshot || jsonb_build_object(
    'customers', (SELECT COUNT(*) FROM profiles),
    'products', (SELECT COUNT(*) FROM products WHERE is_active),
    'lowStock', (SELECT COUNT(*) FROM products WHERE is_active AND stock <= low_stock_threshold),
    'staff', (SELECT COUNT(*) FROM staff WHERE is_active),
    'deliveryBoys', (SELECT COUNT(*) FROM staff WHERE is_active AND role = 'delivery'),
    'recentOrders', COALESCE((SELECT jsonb_agg(row_to_json(recent)) FROM (SELECT id, order_number, total, status, created_at FROM orders ORDER BY created_at DESC LIMIT 10) recent), '[]'::jsonb)
  );
END;
$$;
REVOKE ALL ON FUNCTION public.get_dashboard_snapshot() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_dashboard_snapshot() TO authenticated;

NOTIFY pgrst, 'reload schema';
