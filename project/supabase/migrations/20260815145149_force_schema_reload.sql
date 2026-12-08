-- Force PostgREST schema cache reload
NOTIFY pgrst, 'reload schema';

-- Also ensure the auth schema has proper grants (sometimes needed after migrations)
DO $$ BEGIN
  -- Ensure the anon role can access the auth schema
  GRANT USAGE ON SCHEMA auth TO anon, authenticated;
  GRANT SELECT ON auth.users TO anon, authenticated;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Reload again after grants
NOTIFY pgrst, 'reload schema';