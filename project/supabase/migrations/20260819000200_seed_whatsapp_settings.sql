/*
# Seed WhatsApp notification configuration
*/
INSERT INTO dev_settings (key, value, category, description) VALUES
  ('whatsapp_provider_url', '', 'notifications', 'WhatsApp provider API endpoint'),
  ('whatsapp_token', '', 'notifications', 'WhatsApp provider authentication token'),
  ('store_whatsapp_number', '', 'notifications', 'Store WhatsApp number for order notifications')
ON CONFLICT (key) DO NOTHING;
