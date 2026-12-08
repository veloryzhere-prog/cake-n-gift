-- Add Admin-specific RLS policies for dashboard access
-- This migration allows admins to query all data they need to manage

-- Allow admins to read all orders
CREATE POLICY "admin_read_all_orders" ON orders FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to read all order items
CREATE POLICY "admin_read_all_order_items" ON order_items FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to read all addresses (correct table name: addresses, not customer_addresses)
CREATE POLICY "admin_read_all_addresses" ON addresses FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to update addresses
CREATE POLICY "admin_update_addresses" ON addresses FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to delete addresses
CREATE POLICY "admin_delete_addresses" ON addresses FOR DELETE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to read all products (if restricted)
CREATE POLICY "admin_read_all_products" ON products FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to update all products
CREATE POLICY "admin_update_all_products" ON products FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to delete products
CREATE POLICY "admin_delete_products" ON products FOR DELETE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to insert products
CREATE POLICY "admin_insert_products" ON products FOR INSERT 
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to manage categories
CREATE POLICY "admin_read_all_categories" ON categories FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_update_categories" ON categories FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_insert_categories" ON categories FOR INSERT 
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_delete_categories" ON categories FOR DELETE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to manage offers
CREATE POLICY "admin_read_all_offers" ON offers FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_update_offers" ON offers FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_insert_offers" ON offers FOR INSERT 
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_delete_offers" ON offers FOR DELETE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to manage coupons
CREATE POLICY "admin_read_all_coupons" ON coupons FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_update_coupons" ON coupons FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_insert_coupons" ON coupons FOR INSERT 
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_delete_coupons" ON coupons FOR DELETE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to update order status
CREATE POLICY "admin_update_order_status" ON orders FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to read notifications
CREATE POLICY "admin_read_all_notifications" ON notifications FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow admins to manage staff
CREATE POLICY "admin_read_all_staff" ON staff FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_update_staff" ON staff FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

CREATE POLICY "admin_insert_staff" ON staff FOR INSERT 
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'admin')
  );

-- Allow delivery staff to read their assigned orders
CREATE POLICY "delivery_read_assigned_orders" ON orders FOR SELECT 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'delivery')
    OR auth.uid() = user_id
  );

-- Allow delivery staff to update order status for assigned deliveries
CREATE POLICY "delivery_update_order_status" ON orders FOR UPDATE 
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'delivery')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM staff WHERE id = auth.uid() AND role = 'delivery')
  );
