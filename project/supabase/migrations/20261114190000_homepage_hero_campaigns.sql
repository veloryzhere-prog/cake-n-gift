-- Add responsive creative and an explicit placement for homepage ad campaigns.
ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS placement text NOT NULL DEFAULT 'homepage_hero',
  ADD COLUMN IF NOT EXISTS mobile_image text;

ALTER TABLE public.offers DROP CONSTRAINT IF EXISTS offers_campaign_placement_check;
ALTER TABLE public.offers
  ADD CONSTRAINT offers_campaign_placement_check
  CHECK (placement IN ('homepage_hero'));

NOTIFY pgrst, 'reload schema';
