/*
# Staff management system for The Daily Shop

1. Purpose
   Enables role-based access for admin and delivery partner accounts.
   Admin can create delivery partner (and other staff) accounts from the admin panel.
   The staff table maps Supabase auth users to roles (admin, delivery, manager).

2. New Tables
   - staff: links auth.users to a role within The Daily Shop
     - id (uuid, PK, references auth.users)
     - email (text, unique)
     - full_name (text)
     - phone (text, nullable)
     - role (text: 'admin' | 'delivery' | 'manager')
     - is_active (boolean, default true)
     - vehicle (text, nullable — for delivery partners)
     - created_at (timestamptz)
     - updated_at (timestamptz)

3. Security
   - RLS enabled on staff.
   - Any authenticated user can read the staff table (so the frontend can check
     its own role). Only admin users can insert/update/delete.
   - Write policies check that the requesting user has role = 'admin' in the
     staff table.

4. Important Notes
   - The admin user (admin@thedailyshop.in) is created via Supabase auth by the
     edge function on first deploy, then this row is inserted.
   - Delivery partners sign up via the admin panel; the create-staff edge
     function creates the auth user and inserts a staff row.
*/

CREATE TABLE IF NOT EXISTS staff (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  full_name text NOT NULL DEFAULT 'Staff',
  phone text,
  role text NOT NULL DEFAULT 'delivery',
  is_active boolean DEFAULT true,
  vehicle text,
  created_at timestamptz DEFAULT now(),
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE staff ENABLE ROW LEVEL SECURITY;

-- Any authenticated user can read staff rows (needed to determine own role)
DROP POLICY IF EXISTS "read_staff" ON staff;
CREATE POLICY "read_staff" ON staff FOR SELECT
  TO authenticated USING (true);

-- Only admins can insert new staff
DROP POLICY IF EXISTS "insert_staff" ON staff;
CREATE POLICY "insert_staff" ON staff FOR INSERT
  TO authenticated WITH CHECK (
    EXISTS (SELECT 1 FROM staff s WHERE s.id = auth.uid() AND s.role = 'admin')
  );

-- Only admins can update staff
DROP POLICY IF EXISTS "update_staff" ON staff;
CREATE POLICY "update_staff" ON staff FOR UPDATE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff s WHERE s.id = auth.uid() AND s.role = 'admin')
  ) WITH CHECK (
    EXISTS (SELECT 1 FROM staff s WHERE s.id = auth.uid() AND s.role = 'admin')
  );

-- Only admins can delete staff
DROP POLICY IF EXISTS "delete_staff" ON staff;
CREATE POLICY "delete_staff" ON staff FOR DELETE
  TO authenticated USING (
    EXISTS (SELECT 1 FROM staff s WHERE s.id = auth.uid() AND s.role = 'admin')
  );

CREATE INDEX IF NOT EXISTS idx_staff_role ON staff(role);