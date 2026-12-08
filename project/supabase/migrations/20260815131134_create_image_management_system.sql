/*
# Image Management System — image_slots table + storage bucket
*/

CREATE TABLE IF NOT EXISTS image_slots (
  id text PRIMARY KEY,
  slot_key text UNIQUE NOT NULL,
  image_url text,
  fallback_url text,
  alt_text text,
  description text,
  section text NOT NULL DEFAULT 'general',
  page text,
  storage_path text,
  file_name text,
  file_size bigint,
  mime_type text,
  width int,
  height int,
  is_active boolean DEFAULT true,
  previous_url text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE image_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_image_slots" ON image_slots;
CREATE POLICY "read_image_slots" ON image_slots FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_image_slots" ON image_slots;
CREATE POLICY "write_image_slots" ON image_slots
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_image_slots_section ON image_slots(section);

-- Seed default image slots
INSERT INTO image_slots (id, slot_key, image_url, fallback_url, alt_text, section, page) VALUES
  ('home_hero', 'HOME_HERO', 'https://images.pexels.com/photos/7879965/pexels-photo-7879965.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'https://images.pexels.com/photos/7879965/pexels-photo-7879965.jpeg?auto=compress&cs=tinysrgb&h=650&w=940', 'Fresh groceries', 'homepage', 'home'),
  ('home_hero_mobile', 'HOME_HERO_MOBILE', NULL, 'https://images.pexels.com/photos/7879965/pexels-photo-7879965.jpeg?auto=compress&cs=tinysrgb&h=400&w=600', 'Fresh groceries mobile', 'homepage', 'home'),
  ('home_promo_1', 'HOME_PROMO_BANNER_1', NULL, NULL, 'Promotional banner 1', 'homepage', 'home'),
  ('home_promo_2', 'HOME_PROMO_BANNER_2', NULL, NULL, 'Promotional banner 2', 'homepage', 'home'),
  ('home_experience', 'HOME_EXPERIENCE', NULL, NULL, '10+ years experience', 'homepage', 'home'),
  ('home_contact', 'HOME_CONTACT', NULL, NULL, 'Store location', 'homepage', 'home'),
  ('footer_logo', 'FOOTER_LOGO', NULL, NULL, 'The Daily Shop logo', 'footer', 'global'),
  ('auth_login', 'AUTH_LOGIN', NULL, NULL, 'Login illustration', 'authentication', 'login'),
  ('auth_signup', 'AUTH_SIGNUP', NULL, NULL, 'Signup illustration', 'authentication', 'signup'),
  ('contact_section', 'CONTACT_SECTION', NULL, NULL, 'Contact section image', 'contact', 'contact'),
  ('about_image', 'ABOUT_IMAGE', NULL, NULL, 'About store image', 'about', 'about'),
  ('order_tracking', 'ORDER_TRACKING', NULL, NULL, 'Order tracking illustration', 'orders', 'tracking')
ON CONFLICT (id) DO NOTHING;

-- Create media storage bucket
INSERT INTO storage.buckets (id, name, public)
VALUES ('media', 'media', true)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS: public read, authenticated write
DROP POLICY IF EXISTS "read_media_bucket" ON storage.objects;
CREATE POLICY "read_media_bucket" ON storage.objects
  FOR SELECT TO anon, authenticated USING (bucket_id = 'media');

DROP POLICY IF EXISTS "write_media_bucket" ON storage.objects;
CREATE POLICY "write_media_bucket" ON storage.objects
  FOR INSERT TO authenticated WITH CHECK (bucket_id = 'media');

DROP POLICY IF EXISTS "update_media_bucket" ON storage.objects;
CREATE POLICY "update_media_bucket" ON storage.objects
  FOR UPDATE TO authenticated USING (bucket_id = 'media');

DROP POLICY IF EXISTS "delete_media_bucket" ON storage.objects;
CREATE POLICY "delete_media_bucket" ON storage.objects
  FOR DELETE TO authenticated USING (bucket_id = 'media');
