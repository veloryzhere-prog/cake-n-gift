BEGIN;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS secondary_phone text,
 ADD COLUMN IF NOT EXISTS swiggy_url text, ADD COLUMN IF NOT EXISTS zomato_url text;
NOTIFY pgrst, 'reload schema';
COMMIT;
