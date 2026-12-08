CREATE TABLE IF NOT EXISTS public.admin_access_attempts (
  ip_address text PRIMARY KEY,
  failed_attempts integer NOT NULL DEFAULT 0 CHECK (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_access_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE public.admin_access_attempts FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.admin_access_attempts TO service_role;

REVOKE ALL PRIVILEGES ON FUNCTION public.deduct_stock(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.restore_stock(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON FUNCTION public.increment_coupon_usage(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.deduct_stock(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.restore_stock(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.increment_coupon_usage(text) TO service_role;

REVOKE ALL PRIVILEGES ON TABLE auth.users FROM PUBLIC, anon, authenticated;
