-- Grant permissions on notifications table to anon and authenticated roles
GRANT SELECT, INSERT, UPDATE, DELETE ON notifications TO anon, authenticated;

-- Grant EXECUTE on RPC functions (ensure they're accessible)
GRANT EXECUTE ON FUNCTION deduct_stock(uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION restore_stock(uuid, int) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION increment_coupon_usage(text) TO anon, authenticated;

-- Grant on new order columns (existing orders table already has grants, 
-- but ensure the new columns are accessible)
GRANT SELECT, INSERT, UPDATE, DELETE ON orders TO anon, authenticated;

-- Reload PostgREST schema cache
NOTIFY pgrst, 'reload schema';