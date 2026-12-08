/*
# Add refund requests table and order cancellation columns

1. New Tables
   - refund_requests: customer refund requests for eligible orders.
     Captures order ID, product, reason, description, status, admin notes.

2. Modified Tables
   - orders: add cancelled_at (timestamptz) and cancellation_reason (text) columns.
     These record when and why a customer cancelled an order before dispatch.

3. Security
   - refund_requests: owner-scoped SELECT/INSERT for authenticated users.
     Admin (anon, authenticated) can UPDATE for status changes.
   - orders: existing RLS policies already cover UPDATE; new columns inherit.
   - RLS enabled on refund_requests.

4. Important Notes
   - Cancellation is only allowed before "Out for Delivery" status.
   - Refund requests are separate from cancellations (post-delivery only).
   - Cancelled orders are preserved (soft delete) for admin history.
*/

-- ---------- Add cancellation columns to orders ----------
DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'cancelled_at'
  ) THEN
    ALTER TABLE orders ADD COLUMN cancelled_at timestamptz;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'orders' AND column_name = 'cancellation_reason'
  ) THEN
    ALTER TABLE orders ADD COLUMN cancellation_reason text;
  END IF;
END $$;

-- ---------- refund_requests ----------
CREATE TABLE IF NOT EXISTS refund_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  product_name text NOT NULL,
  reason text NOT NULL,
  description text,
  status text NOT NULL DEFAULT 'pending',
  admin_notes text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE refund_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "select_own_refunds" ON refund_requests;
CREATE POLICY "select_own_refunds" ON refund_requests FOR SELECT
  TO authenticated USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "insert_own_refunds" ON refund_requests;
CREATE POLICY "insert_own_refunds" ON refund_requests FOR INSERT
  TO authenticated WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "update_refunds" ON refund_requests;
CREATE POLICY "update_refunds" ON refund_requests FOR UPDATE
  TO anon, authenticated USING (true) WITH CHECK (true);

CREATE INDEX IF NOT EXISTS idx_refund_requests_order ON refund_requests(order_id);
CREATE INDEX IF NOT EXISTS idx_refund_requests_user ON refund_requests(user_id);
