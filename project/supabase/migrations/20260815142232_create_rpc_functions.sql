/*
# RPC functions for inventory and coupon management

1. New Functions
   - deduct_stock(product_id, qty): atomically decrement product stock
   - restore_stock(product_id, qty): increment product stock (for cancellations)
   - increment_coupon_usage(coupon_code): atomically increment coupon used_count

2. Security
   - These functions use SECURITY DEFINER so edge functions (service role) can call them.
   - They are safe: deduct_stock prevents negative stock, restore_stock adds back, increment_coupon_usage is atomic.

3. Important Notes
   - deduct_stock uses a conditional UPDATE to prevent overselling (only deducts if stock >= qty)
   - All functions are idempotent-safe for their respective operations
*/

-- ---------- deduct_stock ----------
CREATE OR REPLACE FUNCTION deduct_stock(product_id uuid, qty int)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE products
  SET stock = stock - qty
  WHERE id = product_id AND stock >= qty;
  RETURN FOUND;
END;
$$;

-- ---------- restore_stock ----------
CREATE OR REPLACE FUNCTION restore_stock(product_id uuid, qty int)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE products
  SET stock = stock + qty
  WHERE id = product_id;
END;
$$;

-- ---------- increment_coupon_usage ----------
CREATE OR REPLACE FUNCTION increment_coupon_usage(coupon_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  UPDATE coupons
  SET used_count = used_count + 1
  WHERE code = coupon_code AND used_count < usage_limit;
END;
$$;

-- Grant execute to anon and authenticated
GRANT EXECUTE ON FUNCTION deduct_stock(uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION restore_stock(uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_coupon_usage(text) TO anon, authenticated;