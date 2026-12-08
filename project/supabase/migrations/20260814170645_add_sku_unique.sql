/*
# Add unique constraint on products.sku

1. Changes
   - Add UNIQUE constraint on products.sku column to support ON CONFLICT (sku) upserts.
2. Security
   - No security changes.
*/
ALTER TABLE products ADD CONSTRAINT products_sku_unique UNIQUE (sku);
