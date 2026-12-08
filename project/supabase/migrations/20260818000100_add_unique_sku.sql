-- Add unique constraint on products.sku (barcode)
ALTER TABLE products
  ALTER COLUMN sku TYPE text;

-- Create unique index only if not null values allowed; use unique WHERE sku IS NOT NULL to allow multiple nulls
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_sku_unique ON products( sku ) WHERE sku IS NOT NULL;

-- Ensure sku column is text (already is) and add comment
COMMENT ON COLUMN products.sku IS 'Product barcode / SKU stored as text';
