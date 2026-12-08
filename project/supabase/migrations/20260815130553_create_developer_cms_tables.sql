/*
# Developer Control Center CMS tables

1. New Tables
   - homepage_sections: ordered, toggleable homepage sections with config JSON
   - feature_flags: enable/disable features with metadata and config
   - dev_settings: key-value store for developer-configurable settings
   - audit_log: tracks admin/developer actions with before/after values

2. Security
   - All tables: public read (anon+authenticated) so the storefront can read
     homepage section config and feature flags. Write access to anon+authenticated
     since admin panel uses the anon-key client (same pattern as existing tables).
   - RLS enabled on all tables.

3. Important Notes
   - homepage_sections stores per-section configuration as JSONB so the schema
     stays flexible without migrations for each new field.
   - feature_flags only controls UI visibility/config — enabling a toggle does NOT
     create backend functionality that doesn't exist.
   - audit_log records actions without storing secrets.
*/

-- ---------- homepage_sections ----------
CREATE TABLE IF NOT EXISTS homepage_sections (
  id text PRIMARY KEY,
  name text NOT NULL,
  type text NOT NULL DEFAULT 'section',
  title text,
  subtitle text,
  description text,
  cta_label text,
  cta_url text,
  image_url text,
  is_enabled boolean DEFAULT true,
  sort_order int DEFAULT 0,
  config jsonb DEFAULT '{}'::jsonb,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE homepage_sections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_homepage_sections" ON homepage_sections;
CREATE POLICY "read_homepage_sections" ON homepage_sections FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_homepage_sections" ON homepage_sections;
CREATE POLICY "write_homepage_sections" ON homepage_sections
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_homepage_sections_sort ON homepage_sections(sort_order);

-- ---------- feature_flags ----------
CREATE TABLE IF NOT EXISTS feature_flags (
  id text PRIMARY KEY,
  name text NOT NULL,
  description text,
  is_enabled boolean DEFAULT false,
  config jsonb DEFAULT '{}'::jsonb,
  status text DEFAULT 'active',
  version text DEFAULT '1.0',
  category text DEFAULT 'general',
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE feature_flags ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_feature_flags" ON feature_flags;
CREATE POLICY "read_feature_flags" ON feature_flags FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_feature_flags" ON feature_flags;
CREATE POLICY "write_feature_flags" ON feature_flags
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ---------- dev_settings ----------
CREATE TABLE IF NOT EXISTS dev_settings (
  key text PRIMARY KEY,
  value text,
  value_json jsonb,
  category text DEFAULT 'general',
  description text,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE dev_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_dev_settings" ON dev_settings;
CREATE POLICY "read_dev_settings" ON dev_settings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_dev_settings" ON dev_settings;
CREATE POLICY "write_dev_settings" ON dev_settings
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ---------- audit_log ----------
CREATE TABLE IF NOT EXISTS audit_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor text,
  action text NOT NULL,
  entity text,
  entity_id text,
  previous_value jsonb,
  new_value jsonb,
  severity text DEFAULT 'info',
  created_at timestamptz DEFAULT now()
);

ALTER TABLE audit_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_audit_log" ON audit_log;
CREATE POLICY "read_audit_log" ON audit_log FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_audit_log" ON audit_log;
CREATE POLICY "write_audit_log" ON audit_log
  FOR INSERT TO anon, authenticated WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_audit_log_created ON audit_log(created_at DESC);

-- ---------- Seed default homepage sections ----------
INSERT INTO homepage_sections (id, name, type, title, subtitle, is_enabled, sort_order, config) VALUES
  ('hero', 'Hero Banner', 'hero', 'Your Daily Needs. Delivered Fast.', 'Groceries, fruits, vegetables and everyday essentials delivered to your doorstep.', true, 1, '{"cta_label":"Shop Now","cta_url":"/products","secondary_cta_label":"Explore Categories","secondary_cta_url":"/products"}'::jsonb),
  ('categories', 'Shop by Category', 'categories', 'Shop by Category', NULL, true, 2, '{}'::jsonb),
  ('bestsellers', 'Best Sellers', 'products', 'Best Sellers', 'Most popular products our customers love', true, 3, '{"filter":"bestseller","limit":10}'::jsonb),
  ('deals', 'Today''s Deals', 'products', 'Today''s Deals', 'Save more on products with active discounts', true, 4, '{"filter":"deals","limit":10}'::jsonb),
  ('offers', 'Special Offers', 'offers', 'Special Offers', NULL, true, 5, '{}'::jsonb),
  ('shop_all', 'Shop Everything', 'products', 'Shop Everything', 'Browse our full selection of products', true, 6, '{"filter":"all","limit":10}'::jsonb),
  ('why_us', 'Why Choose The Daily Shop', 'features', 'Why Choose The Daily Shop?', 'Your trusted local grocery partner', true, 7, '{}'::jsonb),
  ('experience', '10+ Years Experience', 'experience', '10+ Years of Experience', NULL, true, 8, '{}'::jsonb),
  ('reviews', 'Customer Reviews', 'reviews', 'What Our Customers Say', 'Real reviews from our local community', true, 9, '{}'::jsonb),
  ('contact', 'Store Info & Contact', 'contact', 'Visit Our Store', NULL, true, 10, '{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

-- ---------- Seed default feature flags ----------
INSERT INTO feature_flags (id, name, description, is_enabled, status, category) VALUES
  ('whatsapp', 'WhatsApp Automation', 'Automated order notifications and admin alerts via WhatsApp Business API.', false, 'not_configured', 'automation'),
  ('cod', 'Cash on Delivery', 'Allow customers to pay with cash on delivery.', true, 'active', 'payment'),
  ('upi', 'UPI Payments', 'Accept UPI payments (PhonePe, Google Pay, Paytm).', true, 'active', 'payment'),
  ('wishlist', 'Wishlist', 'Customers can save products to a wishlist for later.', true, 'active', 'customer'),
  ('reviews', 'Customer Reviews', 'Product reviews and ratings from customers.', true, 'active', 'customer'),
  ('guest_checkout', 'Guest Checkout', 'Allow ordering without creating an account.', true, 'active', 'customer'),
  ('refunds', 'Refund Workflow', 'Customers can request refunds for eligible orders.', true, 'active', 'order'),
  ('cancellation', 'Order Cancellation', 'Customers can cancel orders before dispatch.', true, 'active', 'order'),
  ('coupons', 'Coupon System', 'Discount codes for checkout.', true, 'active', 'marketing'),
  ('realtime_tracking', 'Real-time Order Tracking', 'Live order status updates without page refresh.', true, 'active', 'order'),
  ('announcement_bar', 'Announcement Bar', 'Promotional banner at the top of the site.', false, 'active', 'appearance'),
  ('loyalty', 'Loyalty Program', 'Points and rewards for repeat customers.', false, 'not_installed', 'customer')
ON CONFLICT (id) DO NOTHING;

-- ---------- Seed default dev_settings ----------
INSERT INTO dev_settings (key, value, category, description) VALUES
  ('store_status', 'open', 'store', 'Store operational status: open, closed, maintenance'),
  ('store_status_message', '', 'store', 'Message shown when store is closed or under maintenance'),
  ('announcement_text', 'Free delivery on orders above Rs.199', 'appearance', 'Announcement bar text'),
  ('announcement_enabled', 'false', 'appearance', 'Show/hide announcement bar'),
  ('announcement_link', '', 'appearance', 'Optional link for announcement bar'),
  ('delivery_fee', '0', 'delivery', 'Standard delivery fee in INR'),
  ('free_delivery_threshold', '199', 'delivery', 'Minimum order value for free delivery'),
  ('min_order_value', '0', 'delivery', 'Minimum order value to checkout'),
  ('cod_enabled', 'true', 'payment', 'Enable/disable Cash on Delivery'),
  ('cod_min', '0', 'payment', 'Minimum order amount for COD'),
  ('cod_max', '5000', 'payment', 'Maximum order amount for COD'),
  ('upi_enabled', 'true', 'payment', 'Enable/disable UPI payments'),
  ('upi_id', '', 'payment', 'UPI ID for receiving payments'),
  ('order_prefix', 'DS-', 'order', 'Prefix for order numbers'),
  ('cancellation_window', 'before_dispatch', 'order', 'When cancellation is allowed'),
  ('refund_window_hours', '12', 'order', 'Hours after delivery for refund eligibility'),
  ('primary_accent', '#16a34a', 'appearance', 'Primary accent color'),
  ('secondary_accent', '#ea580c', 'appearance', 'Secondary accent color'),
  ('border_radius', '12', 'appearance', 'Border radius in px'),
  ('animation_intensity', 'medium', 'appearance', 'Animation intensity: low, medium, high')
ON CONFLICT (key) DO NOTHING;
