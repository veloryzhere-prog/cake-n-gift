-- Add delivery assignment fields to orders
ALTER TABLE orders
  ADD COLUMN IF NOT EXISTS delivery_boy_id uuid REFERENCES staff(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS assigned_at timestamptz,
  ADD COLUMN IF NOT EXISTS assigned_by uuid,
  ADD COLUMN IF NOT EXISTS delivery_status text;

CREATE INDEX IF NOT EXISTS idx_orders_delivery_boy_id ON orders(delivery_boy_id);
CREATE INDEX IF NOT EXISTS idx_orders_assigned_at ON orders(assigned_at);

-- Note: Admin functions should use service role key to update these fields. RLS policies remain owner-scoped for customers.