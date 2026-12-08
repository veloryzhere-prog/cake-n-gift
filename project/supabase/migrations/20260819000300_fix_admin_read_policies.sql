/*
# Fix RLS policies for admin/developer views

1. Purpose
   - Allow store operators (admin, manager, developer) to read all staff and profiles.
   - The previous migration dropped the broad read policies and left only owner-scoped reads,
     which broke admin list pages (AdminStaff, AdminCustomers, AdminDashboard).

2. New Policies
   - operators_read_all_staff: operators can SELECT all staff rows.
   - operators_read_all_profiles: operators can SELECT all profiles rows.
   - operators_manage_staff remains for writes.

3. Security
   - Reads are restricted to authenticated operators via is_store_operator().
   - No anonymous access.
*/

DROP POLICY IF EXISTS "operators_read_all_staff" ON staff;
CREATE POLICY "operators_read_all_staff" ON staff FOR SELECT TO authenticated
  USING (public.is_store_operator());

DROP POLICY IF EXISTS "operators_read_all_profiles" ON profiles;
CREATE POLICY "operators_read_all_profiles" ON profiles FOR SELECT TO authenticated
  USING (public.is_store_operator());
