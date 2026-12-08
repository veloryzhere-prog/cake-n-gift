-- Drop and recreate the RPC functions with proper signatures
-- This ensures they're properly registered in the schema cache

DROP FUNCTION IF EXISTS deduct_stock(uuid, int) CASCADE;
DROP FUNCTION IF EXISTS restore_stock(uuid, int) CASCADE;
DROP FUNCTION IF EXISTS increment_coupon_usage(text) CASCADE;

CREATE OR REPLACE FUNCTION deduct_stock(product_id uuid, qty int)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE products
  SET stock = stock - qty
  WHERE id = product_id AND stock >= qty;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION restore_stock(product_id uuid, qty int)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE products
  SET stock = stock + qty
  WHERE id = product_id;
END;
$$;

CREATE OR REPLACE FUNCTION increment_coupon_usage(coupon_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE coupons
  SET used_count = used_count + 1
  WHERE code = coupon_code AND used_count < usage_limit;
END;
$$;

GRANT EXECUTE ON FUNCTION deduct_stock(uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION restore_stock(uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_coupon_usage(text) TO anon, authenticated;

-- Force PostgREST to pick up the changes
NOTIFY pgrst, 'reload schema';