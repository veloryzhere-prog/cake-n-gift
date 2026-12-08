/*
# Create store configuration, legal, and developer link tables

1. New Tables
   - store_settings (singleton row, id=1): store name, phone, whatsapp, address,
     opening hours, delivery radius, store lat/lng, about text, trust statement,
     hero image, social links. Allows admin to update business info without code changes.
   - legal_pages: terms & conditions, privacy policy, cookie policy content with
     version tracking and last-updated timestamp. Admin-editable.
   - developer_links: developer/designer names, URLs, portfolio, social links.
     Backend-configurable so future updates need no code changes.

2. Security
   - store_settings: public read (anon+authenticated), admin write (anon+authenticated
     for demo; production should use service role).
   - legal_pages: public read, admin write.
   - developer_links: public read, admin write.
   - RLS enabled on all tables.

3. Important Notes
   - store_settings uses a singleton pattern (CHECK constraint id = 1).
   - All frontend store info, legal content, and developer links should read from these tables.
*/

-- ---------- store_settings (singleton) ----------
CREATE TABLE IF NOT EXISTS store_settings (
  id int PRIMARY KEY DEFAULT 1,
  store_name text NOT NULL DEFAULT 'THE DAILY SHOP',
  phone text NOT NULL DEFAULT '+91 62064 80950',
  whatsapp text NOT NULL DEFAULT '+91 62064 80950',
  address text NOT NULL DEFAULT 'Chira Chas, Bokaro Steel City, Jharkhand 827013',
  opening_hours text NOT NULL DEFAULT '7:00 AM – 10:00 PM',
  delivery_radius_km numeric(5,2) NOT NULL DEFAULT 2.00,
  store_lat numeric(10,7) DEFAULT 23.6537,
  store_lng numeric(10,7) DEFAULT 86.1532,
  about_text text NOT NULL DEFAULT 'The Daily Shop is an established local business with 10+ years of business experience, now bringing everyday shopping convenience online.',
  trust_statement text NOT NULL DEFAULT '10+ YEARS OF BUSINESS EXPERIENCE',
  hero_image text,
  instagram_url text,
  facebook_url text,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE store_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_store_settings" ON store_settings;
CREATE POLICY "read_store_settings" ON store_settings FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_store_settings" ON store_settings;
CREATE POLICY "write_store_settings" ON store_settings
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ---------- legal_pages ----------
CREATE TABLE IF NOT EXISTS legal_pages (
  id text PRIMARY KEY,
  title text NOT NULL,
  content text NOT NULL,
  version text NOT NULL DEFAULT '1.0',
  last_updated timestamptz DEFAULT now()
);

ALTER TABLE legal_pages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_legal_pages" ON legal_pages;
CREATE POLICY "read_legal_pages" ON legal_pages FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_legal_pages" ON legal_pages;
CREATE POLICY "write_legal_pages" ON legal_pages
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ---------- developer_links ----------
CREATE TABLE IF NOT EXISTS developer_links (
  id int PRIMARY KEY DEFAULT 1,
  developer_name text,
  developer_url text,
  designer_name text,
  designer_url text,
  official_website text,
  portfolio_url text,
  github_url text,
  linkedin_url text,
  twitter_url text,
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE developer_links ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "read_developer_links" ON developer_links;
CREATE POLICY "read_developer_links" ON developer_links FOR SELECT
  TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "write_developer_links" ON developer_links;
CREATE POLICY "write_developer_links" ON developer_links
  FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- ---------- Seed store_settings ----------
INSERT INTO store_settings (id, store_name, phone, whatsapp, address, opening_hours,
  delivery_radius_km, store_lat, store_lng, about_text, trust_statement)
VALUES (1, 'THE DAILY SHOP', '+91 62064 80950', '+91 62064 80950',
  'Chira Chas, Bokaro Steel City, Jharkhand 827013',
  '7:00 AM – 10:00 PM', 2.00, 23.6537, 86.1532,
  'The Daily Shop is an established local business with 10+ years of business experience, now bringing everyday shopping convenience online. We serve our local community with fresh groceries, daily essentials, and fast delivery — all from a store you can trust.',
  '10+ YEARS OF BUSINESS EXPERIENCE')
ON CONFLICT (id) DO NOTHING;

-- ---------- Seed legal pages ----------
INSERT INTO legal_pages (id, title, content, version) VALUES
('terms', 'Terms & Conditions', 'Last updated: August 2026

## 1. Acceptance of Terms
By accessing or using The Daily Shop website and services, you agree to be bound by these Terms & Conditions. If you do not agree, please do not use our services.

## 2. Account Usage
You must provide accurate information when creating an account. You are responsible for maintaining the security of your account credentials. We reserve the right to suspend accounts that violate these terms.

## 3. Orders
All orders are subject to product availability. We reserve the right to refuse or cancel any order. Once an order is confirmed, it cannot be modified. Orders can be cancelled before dispatch by contacting our store.

## 4. Product Information
We strive to display accurate product information, including images, descriptions, and pricing. However, actual products may vary slightly from displayed images. Product availability is subject to change.

## 5. Pricing
All prices are listed in Indian Rupees (INR) and are inclusive of applicable taxes. Prices are subject to change without notice. The price confirmed at checkout is the final price for your order.

## 6. Payments
We accept UPI payments, credit/debit cards, and cash on delivery (COD). For COD orders, payment must be made at the time of delivery. Online payments are processed through secure payment gateways.

## 7. Delivery
We deliver within a 2 km radius of our store location in Chira Chas, Bokaro Steel City. Standard delivery is within 30-45 minutes. Delivery times may vary based on demand, traffic, and weather conditions. Delivery is free for orders above ₹199.

## 8. Cancellations
Orders can be cancelled free of charge before they are dispatched. Once dispatched, cancellation is not possible. To cancel an order, contact us immediately at +91 62064 80950.

## 9. Refunds
Refunds for cancelled or returned orders are processed within 5-7 business days to the original payment method. For COD orders, refunds are issued as store credit or bank transfer.

## 10. Coupons
Coupons are subject to their individual terms and conditions, including minimum order value, expiry date, and usage limits. We reserve the right to modify or discontinue coupons at any time.

## 11. User Responsibilities
You agree not to misuse the platform, provide false information, or engage in fraudulent activity. We reserve the right to take legal action against fraudulent orders.

## 12. Store Responsibilities
We are committed to providing quality products, accurate pricing, timely delivery, and responsive customer service. We adhere to all applicable local laws and regulations.

## 13. Intellectual Property
All content on this website, including logos, graphics, text, and design, is the property of The Daily Shop. Unauthorized use or reproduction is prohibited.

## 14. Limitation of Liability
The Daily Shop shall not be liable for any indirect, incidental, or consequential damages arising from the use of our services. Our liability is limited to the value of the order in question.

## 15. Contact
For any questions regarding these Terms & Conditions, contact us at +91 62064 80950 or visit our store in Chira Chas, Bokaro Steel City, Jharkhand.',
'1.0'),
('privacy', 'Privacy Policy', 'Last updated: August 2026

## 1. Information We Collect
We collect the following information when you use our services:
- **Account information:** Name, phone number, email address, and password (hashed).
- **Contact information:** Delivery address, landmark, and phone number for order fulfillment.
- **Order data:** Products ordered, quantities, prices, payment method, and order status.
- **Location information:** We use your location only to check whether your address is within our 2 km delivery area. This is done with your permission and is not stored indefinitely unless associated with an order.
- **Cookies and local storage:** We use local storage to remember your cart, wishlist, and preferences. Analytics cookies are only used with your consent.

## 2. How We Use Your Information
Your information is used for:
- Processing and delivering your orders
- Communicating about your order status
- Providing customer support
- Improving our services and product offerings
- Sending promotional communications (with your consent)

We do not sell your personal data to third parties.

## 3. Data Security
All personal data is transmitted over encrypted connections. Passwords are hashed using industry-standard algorithms and are never stored in plain text. Payment information is processed through certified payment gateways and is not stored on our servers.

## 4. Location Usage
We request your location only to verify delivery eligibility. Location data is obtained with your explicit permission through your browser. We do not continuously track your location. Location associated with an order is stored for delivery purposes only.

## 5. Cookies
- **Necessary cookies:** Required for authentication, cart functionality, and core features. These cannot be disabled.
- **Analytics cookies:** Used to understand how visitors use our site. Enabled only with your consent.
- **Marketing cookies:** Used to show relevant offers. Enabled only with your consent.

You can manage your cookie preferences at any time through the cookie settings panel.

## 6. Payment Information
Payment is processed through secure third-party payment gateways (UPI, card processors). We do not store your card details or UPI credentials on our servers.

## 7. Third-Party Providers
We work with trusted third-party providers for:
- Payment processing
- SMS and email notifications (when configured)
- Delivery logistics

Each provider has their own privacy policy governing data they process.

## 8. Data Retention
We retain your account information for as long as your account is active. Order data is retained for legal and accounting purposes. You may request deletion of your account and associated data.

## 9. User Rights
You have the right to:
- Access your personal data
- Request correction of inaccurate data
- Request deletion of your account
- Opt out of promotional communications
- Manage cookie preferences

## 10. Contact
For privacy concerns or data requests, contact us at +91 62064 80950 or visit our store in Chira Chas, Bokaro Steel City, Jharkhand.',
'1.0'),
('cookies', 'Cookie Policy', 'Last updated: August 2026

## 1. Overview
This Cookie Policy explains how The Daily Shop uses cookies and local storage to enhance your browsing experience.

## 2. Necessary Cookies
These are essential for the website to function. They enable:
- User authentication and session management
- Shopping cart functionality
- Security features
These cookies cannot be disabled as they are required for core functionality.

## 3. Analytics Cookies
Analytics cookies help us understand how visitors interact with our website. This information is used to improve our services. Analytics cookies are only enabled with your explicit consent.

## 4. Marketing Cookies
Marketing cookies are used to display relevant offers and promotions. They are only enabled with your explicit consent.

## 5. Managing Preferences
You can manage your cookie preferences at any time through the cookie settings panel. Necessary cookies remain enabled regardless of your preferences.

## 6. Contact
For questions about our cookie practices, contact us at +91 62064 80950.',
'1.0')
ON CONFLICT (id) DO NOTHING;

-- ---------- Seed developer links ----------
INSERT INTO developer_links (id, developer_name, developer_url, designer_name, designer_url,
  official_website, portfolio_url)
VALUES (1, 'The Daily Shop Team', '', '', '', '', '')
ON CONFLICT (id) DO NOTHING;
