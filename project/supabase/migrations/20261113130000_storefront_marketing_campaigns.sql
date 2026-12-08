-- Extend existing offers into scheduled storefront campaigns.
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS campaign_type text NOT NULL DEFAULT 'offer',
  ADD COLUMN IF NOT EXISTS popup_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS popup_frequency text NOT NULL DEFAULT 'session',
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.offers DROP CONSTRAINT IF EXISTS offers_campaign_type_check;
ALTER TABLE public.offers
  ADD CONSTRAINT offers_campaign_type_check
  CHECK (campaign_type IN ('offer', 'announcement', 'ad'));

ALTER TABLE public.offers DROP CONSTRAINT IF EXISTS offers_popup_frequency_check;
ALTER TABLE public.offers
  ADD CONSTRAINT offers_popup_frequency_check
  CHECK (popup_frequency IN ('every_visit', 'session', 'daily'));

ALTER TABLE public.offers DROP CONSTRAINT IF EXISTS offers_popup_offer_only_check;
ALTER TABLE public.offers
  ADD CONSTRAINT offers_popup_offer_only_check
  CHECK (NOT popup_enabled OR campaign_type = 'offer');

CREATE INDEX IF NOT EXISTS idx_offers_campaign_display
  ON public.offers (campaign_type, is_active, priority DESC, starts_at, ends_at);

-- Public visitors can read only campaigns that are currently published.
DROP POLICY IF EXISTS "read_offers" ON public.offers;
DROP POLICY IF EXISTS "write_offers" ON public.offers;
DROP POLICY IF EXISTS "public_read_active_campaigns" ON public.offers;
CREATE POLICY "public_read_active_campaigns" ON public.offers
  FOR SELECT TO anon, authenticated
  USING (
    COALESCE(is_active, false)
    AND (starts_at IS NULL OR starts_at <= now())
    AND (ends_at IS NULL OR ends_at >= now())
  );

-- Campaign editing remains available only to authorized store operators.
DROP POLICY IF EXISTS "operators_manage_offers" ON public.offers;
CREATE POLICY "operators_manage_offers" ON public.offers
  FOR ALL TO authenticated
  USING (public.is_store_operator())
  WITH CHECK (public.is_store_operator());

CREATE OR REPLACE FUNCTION public.set_offer_campaign_metadata()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_offer_campaign_metadata ON public.offers;
CREATE TRIGGER set_offer_campaign_metadata
  BEFORE UPDATE ON public.offers
  FOR EACH ROW EXECUTE FUNCTION public.set_offer_campaign_metadata();

CREATE OR REPLACE FUNCTION public.audit_offer_campaign_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  campaign_id uuid;
BEGIN
  campaign_id := COALESCE(NEW.id, OLD.id);

  INSERT INTO public.audit_log (
    actor, action, entity, entity_id, previous_value, new_value, severity
  )
  VALUES (
    COALESCE(auth.jwt() ->> 'email', auth.uid()::text, 'unknown'),
    lower(TG_OP),
    'storefront_campaign',
    campaign_id::text,
    CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END,
    CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END,
    'info'
  );

  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.audit_offer_campaign_change() FROM PUBLIC;
DROP TRIGGER IF EXISTS audit_offer_campaign_change ON public.offers;
CREATE TRIGGER audit_offer_campaign_change
  AFTER INSERT OR UPDATE OR DELETE ON public.offers
  FOR EACH ROW EXECUTE FUNCTION public.audit_offer_campaign_change();

-- Refresh the seeded homepage headline without overwriting admin-customized copy.
UPDATE public.homepage_sections
SET title = 'Your neighborhood shop, at your fingertips',
    subtitle = 'Fresh essentials. Local delivery.',
    description = 'Browse the current catalog, check prices, and choose a delivery address in the store service area.',
    updated_at = now()
WHERE id = 'hero'
  AND title = 'Your Daily Needs. Delivered Fast.';

NOTIFY pgrst, 'reload schema';
