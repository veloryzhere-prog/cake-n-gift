BEGIN;

-- Parts 09–10: Growth + Storefront Studio. This migration is additive and keeps
-- offers/homepage_sections/image_slots and every historical migration intact.

-- The legacy CMS table was originally writable by anonymous/authenticated clients.
-- Keep its public read model, but remove direct writes so drafts can only go live
-- through the versioned, permission-checked publisher below.
DROP POLICY IF EXISTS "write_homepage_sections" ON public.homepage_sections;
DROP POLICY IF EXISTS "read_homepage_sections" ON public.homepage_sections;
CREATE POLICY "read_homepage_sections" ON public.homepage_sections
  FOR SELECT TO anon, authenticated USING (true);
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON TABLE public.homepage_sections FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.homepage_sections TO anon, authenticated;

-- A strict page/version model: drafts are staff-only; public pages are resolved
-- through the SECURITY DEFINER read function below.
CREATE TABLE IF NOT EXISTS public.cms_pages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_key text NOT NULL UNIQUE,
  slug text NOT NULL UNIQUE,
  page_type text NOT NULL DEFAULT 'standard',
  title text NOT NULL,
  is_enabled boolean NOT NULL DEFAULT true,
  published_version_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_pages_key_format CHECK (page_key ~ '^[a-z][a-z0-9_-]{1,63}$'),
  CONSTRAINT cms_pages_slug_format CHECK (slug = '/' OR slug ~ '^[a-z0-9][a-z0-9/_-]{0,127}$')
);

CREATE TABLE IF NOT EXISTS public.cms_page_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.cms_pages(id) ON DELETE CASCADE,
  version_number integer NOT NULL,
  parent_version_id uuid REFERENCES public.cms_page_versions(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'draft',
  content jsonb NOT NULL DEFAULT '{"schemaVersion":1,"sections":[]}'::jsonb,
  seo jsonb NOT NULL DEFAULT '{}'::jsonb,
  change_note text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  submitted_at timestamptz,
  reviewed_at timestamptz,
  published_at timestamptz,
  CONSTRAINT cms_page_versions_number_unique UNIQUE(page_id, version_number),
  CONSTRAINT cms_page_versions_status CHECK (status IN ('draft','pending_review','approved','published','rejected','superseded','archived')),
  CONSTRAINT cms_page_versions_content_object CHECK (jsonb_typeof(content) = 'object'),
  CONSTRAINT cms_page_versions_seo_object CHECK (jsonb_typeof(seo) = 'object')
);

ALTER TABLE public.cms_pages
  DROP CONSTRAINT IF EXISTS cms_pages_published_version_fk;
ALTER TABLE public.cms_pages
  ADD CONSTRAINT cms_pages_published_version_fk
  FOREIGN KEY (published_version_id) REFERENCES public.cms_page_versions(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.cms_page_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.cms_pages(id) ON DELETE CASCADE,
  version_id uuid NOT NULL REFERENCES public.cms_page_versions(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending',
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  review_note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_at timestamptz,
  CONSTRAINT cms_page_reviews_status CHECK (status IN ('pending','approved','rejected','withdrawn'))
);

CREATE TABLE IF NOT EXISTS public.cms_publication_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  page_id uuid NOT NULL REFERENCES public.cms_pages(id) ON DELETE CASCADE,
  version_id uuid REFERENCES public.cms_page_versions(id) ON DELETE SET NULL,
  event_type text NOT NULL,
  actor_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cms_publication_events_type CHECK (event_type IN ('draft_saved','review_requested','approved','rejected','published','rolled_back'))
);

CREATE INDEX IF NOT EXISTS idx_cms_versions_page_created ON public.cms_page_versions(page_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cms_reviews_status_created ON public.cms_page_reviews(status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cms_publication_page_created ON public.cms_publication_events(page_id, created_at DESC);

ALTER TABLE public.cms_pages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_page_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_page_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cms_publication_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.cms_pages, public.cms_page_versions,
  public.cms_page_reviews, public.cms_publication_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.cms_pages, public.cms_page_versions, public.cms_page_reviews, public.cms_publication_events TO authenticated;
-- Browser clients cannot mutate version, approval, publication or pointer rows directly.
-- All writes go through the permission-checked SECURITY DEFINER functions below.
DROP POLICY IF EXISTS cms_pages_insert_staff ON public.cms_pages;
DROP POLICY IF EXISTS cms_pages_update_staff ON public.cms_pages;
DROP POLICY IF EXISTS cms_versions_insert_staff ON public.cms_page_versions;
DROP POLICY IF EXISTS cms_versions_update_staff ON public.cms_page_versions;
DROP POLICY IF EXISTS cms_reviews_insert_staff ON public.cms_page_reviews;
DROP POLICY IF EXISTS cms_reviews_update_publisher ON public.cms_page_reviews;

DROP POLICY IF EXISTS cms_pages_read_staff ON public.cms_pages;
CREATE POLICY cms_pages_read_staff ON public.cms_pages FOR SELECT TO authenticated
  USING (public.has_permission('homepage.read'));

DROP POLICY IF EXISTS cms_versions_read_staff ON public.cms_page_versions;
CREATE POLICY cms_versions_read_staff ON public.cms_page_versions FOR SELECT TO authenticated
  USING (public.has_permission('homepage.read'));

DROP POLICY IF EXISTS cms_reviews_read_staff ON public.cms_page_reviews;
CREATE POLICY cms_reviews_read_staff ON public.cms_page_reviews FOR SELECT TO authenticated
  USING (public.has_permission('homepage.read'));

DROP POLICY IF EXISTS cms_publication_events_read_staff ON public.cms_publication_events;
CREATE POLICY cms_publication_events_read_staff ON public.cms_publication_events FOR SELECT TO authenticated
  USING (public.has_permission('homepage.read'));

-- Placement catalogue documents what a campaign can occupy. It never owns a price rule.
CREATE TABLE IF NOT EXISTS public.marketing_placements (
  placement_key text PRIMARY KEY,
  label text NOT NULL,
  description text NOT NULL DEFAULT '',
  recommended_aspect text NOT NULL DEFAULT '16:9',
  max_active integer NOT NULL DEFAULT 1,
  is_enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT marketing_placements_max_active CHECK (max_active BETWEEN 1 AND 20)
);
INSERT INTO public.marketing_placements(placement_key,label,description,recommended_aspect,max_active,is_enabled) VALUES
 ('homepage_hero','Homepage hero','Primary campaign carousel near the top of the homepage','16:9',4,true),
 ('homepage_secondary','Secondary banner','Supporting promotional banner or card group','3:1',2,true),
 ('category_header','Category header','Campaign banner for a selected category (renderer not yet enabled)','16:5',1,false),
 ('product_sponsored','Sponsored product','Sponsored catalogue placement; must remain clearly labelled (renderer not yet enabled)','1:1',8,false),
 ('collection_promo','Collection promotion','Promotion associated with a published collection (renderer not yet enabled)','16:9',4,false),
 ('announcement_bar','Announcement bar','Service or promotional message strip','Text',1,true),
 ('popup','Popup','Frequency-capped modal; never shown during checkout','4:3',1,true),
 ('homepage_video','Homepage video','Poster-led user-initiated promotional video (renderer not yet enabled)','16:9',1,false)
ON CONFLICT (placement_key) DO UPDATE SET
 label = EXCLUDED.label, description = EXCLUDED.description,
 recommended_aspect = EXCLUDED.recommended_aspect, max_active = EXCLUDED.max_active, is_enabled = EXCLUDED.is_enabled;
ALTER TABLE public.marketing_placements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.marketing_placements FROM PUBLIC, anon, authenticated;

ALTER TABLE public.offers
  ADD COLUMN IF NOT EXISTS objective text NOT NULL DEFAULT 'feature_products',
  ADD COLUMN IF NOT EXISTS audience_rules jsonb NOT NULL DEFAULT '{"preset":"all_visitors"}'::jsonb,
  ADD COLUMN IF NOT EXISTS creative_alt_text text,
  ADD COLUMN IF NOT EXISTS timezone text NOT NULL DEFAULT 'Asia/Kolkata';
ALTER TABLE public.offers DROP CONSTRAINT IF EXISTS offers_campaign_placement_check;
ALTER TABLE public.offers
  ADD CONSTRAINT offers_campaign_placement_check
  CHECK (placement IN ('homepage_hero','homepage_secondary','category_header','product_sponsored','collection_promo','announcement_bar','popup','homepage_video'));
ALTER TABLE public.offers DROP CONSTRAINT IF EXISTS offers_audience_rules_object;
ALTER TABLE public.offers ADD CONSTRAINT offers_audience_rules_object CHECK (jsonb_typeof(audience_rules) = 'object');
CREATE INDEX IF NOT EXISTS idx_offers_placement_schedule
  ON public.offers(placement, is_active, priority DESC, starts_at, ends_at);

CREATE TABLE IF NOT EXISTS public.marketing_campaign_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key uuid NOT NULL UNIQUE,
  campaign_id uuid NOT NULL REFERENCES public.offers(id) ON DELETE CASCADE,
  event_type text NOT NULL,
  placement text NOT NULL,
  session_key text,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  CONSTRAINT marketing_campaign_event_type CHECK (event_type IN ('impression','click','dismiss','add_to_cart','purchase','redemption','refund')),
  CONSTRAINT marketing_campaign_event_metadata_object CHECK (jsonb_typeof(metadata) = 'object'),
  CONSTRAINT marketing_campaign_event_session_length CHECK (session_key IS NULL OR length(session_key) <= 96)
);
CREATE INDEX IF NOT EXISTS idx_marketing_events_campaign_time ON public.marketing_campaign_events(campaign_id, occurred_at DESC);
ALTER TABLE public.marketing_campaign_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.marketing_campaign_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.marketing_campaign_events TO authenticated;
DROP POLICY IF EXISTS marketing_events_analyst_read ON public.marketing_campaign_events;
CREATE POLICY marketing_events_analyst_read ON public.marketing_campaign_events FOR SELECT TO authenticated
  USING (public.has_permission('analytics.read') OR public.has_permission('marketing.read'));

CREATE OR REPLACE FUNCTION public.record_marketing_campaign_event(
  p_event_key uuid, p_campaign_id uuid, p_event_type text, p_placement text,
  p_session_key text DEFAULT NULL, p_metadata jsonb DEFAULT '{}'::jsonb
) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  IF p_event_key IS NULL OR p_campaign_id IS NULL
     OR p_event_type NOT IN ('impression','click','dismiss','add_to_cart','purchase','redemption','refund')
     OR p_placement NOT IN ('homepage_hero','homepage_secondary','category_header','product_sponsored','collection_promo','announcement_bar','popup','homepage_video')
     OR jsonb_typeof(COALESCE(p_metadata,'{}'::jsonb)) <> 'object'
     OR length(COALESCE(p_session_key,'')) > 96 THEN
    RAISE EXCEPTION 'Invalid campaign event' USING ERRCODE = '22023';
  END IF;
  INSERT INTO public.marketing_campaign_events(event_key,campaign_id,event_type,placement,session_key,metadata)
  SELECT p_event_key,p_campaign_id,p_event_type,p_placement,NULLIF(p_session_key,''),COALESCE(p_metadata,'{}'::jsonb)
  FROM public.offers o
  WHERE o.id = p_campaign_id AND o.is_active IS TRUE
    AND COALESCE(o.placement,'homepage_hero') = p_placement
    AND (o.starts_at IS NULL OR o.starts_at <= now())
    AND (o.ends_at IS NULL OR o.ends_at >= now())
  ON CONFLICT (event_key) DO NOTHING;
  RETURN FOUND;
END;
$$;
REVOKE ALL ON FUNCTION public.record_marketing_campaign_event(uuid,uuid,text,text,text,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_marketing_campaign_event(uuid,uuid,text,text,text,jsonb) TO anon, authenticated;

-- Create the canonical homepage page identity; its first snapshot is created by
-- Storefront Studio from the existing homepage_sections rows, never by guessing.
INSERT INTO public.cms_pages(page_key,slug,page_type,title)
VALUES ('home','/','homepage','The Daily Shop homepage')
ON CONFLICT (page_key) DO NOTHING;

INSERT INTO public.homepage_sections(id,name,type,title,subtitle,is_enabled,sort_order,config) VALUES
 ('featured_collections','Featured Collections','collections','Explore collections','Curated ways to shop',true,3,'{}'::jsonb),
 ('delivery_guide','Delivery Guide','delivery_guide','Shop with confidence','How local delivery works',true,8,'{}'::jsonb)
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.resolve_published_cms_page(p_slug text)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_result jsonb;
BEGIN
  SELECT jsonb_build_object(
    'page_key',p.page_key,'slug',p.slug,'title',p.title,
    'version_id',v.id,'version_number',v.version_number,
    'content',v.content,'seo',v.seo,'published_at',v.published_at
  ) INTO v_result
  FROM public.cms_pages p
  JOIN public.cms_page_versions v ON v.id = p.published_version_id AND v.page_id = p.id
  WHERE p.slug = p_slug AND p.is_enabled IS TRUE AND v.status = 'published'
    AND (v.content ->> 'schemaVersion') = '1';
  RETURN v_result;
END;
$$;
REVOKE ALL ON FUNCTION public.resolve_published_cms_page(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_published_cms_page(text) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.save_cms_page_draft(
  p_page_id uuid,
  p_version_id uuid DEFAULT NULL,
  p_content jsonb DEFAULT '{"schemaVersion":1,"sections":[]}'::jsonb,
  p_seo jsonb DEFAULT '{}'::jsonb,
  p_change_note text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  v_page public.cms_pages%ROWTYPE;
  v_version public.cms_page_versions%ROWTYPE;
  v_new_id uuid;
  v_number integer;
  v_parent_id uuid;
BEGIN
  IF NOT public.has_permission('homepage.manage') THEN
    RAISE EXCEPTION 'Not authorized to edit storefront pages' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_page FROM public.cms_pages WHERE id=p_page_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Page not found' USING ERRCODE = 'P0002'; END IF;
  IF p_content IS NULL OR jsonb_typeof(p_content) IS DISTINCT FROM 'object'
     OR (p_content->>'schemaVersion') IS DISTINCT FROM '1'
     OR jsonb_typeof(p_content->'sections') IS DISTINCT FROM 'array'
     OR jsonb_typeof(COALESCE(p_seo,'{}'::jsonb)) IS DISTINCT FROM 'object' THEN
    RAISE EXCEPTION 'Invalid page draft payload' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_content->'sections') > 40 THEN
    RAISE EXCEPTION 'A page cannot contain more than 40 sections' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_content->'sections') AS item(value)
    WHERE jsonb_typeof(item.value) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item.value->'id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item.value->'type') IS DISTINCT FROM 'string'
       OR (item.value ? 'is_enabled' AND jsonb_typeof(item.value->'is_enabled') IS DISTINCT FROM 'boolean')
       OR jsonb_typeof(COALESCE(item.value->'config','{}'::jsonb)) IS DISTINCT FROM 'object'
  ) THEN
    RAISE EXCEPTION 'Invalid section object in page draft' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(p_content->'sections') AS item(value)
    GROUP BY item.value->>'id' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'A page cannot contain duplicate section identifiers' USING ERRCODE = '22023';
  END IF;

  IF p_version_id IS NOT NULL THEN
    SELECT * INTO v_version FROM public.cms_page_versions
      WHERE id=p_version_id AND page_id=p_page_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Draft revision not found for this page' USING ERRCODE = 'P0002'; END IF;
  END IF;

  IF p_version_id IS NOT NULL AND v_version.status='draft' THEN
    UPDATE public.cms_page_versions
      SET content=p_content, seo=COALESCE(p_seo,'{}'::jsonb),
          change_note=NULLIF(btrim(COALESCE(p_change_note,'')),''), updated_at=now()
      WHERE id=p_version_id;
    v_new_id := p_version_id;
    v_number := v_version.version_number;
    v_parent_id := v_version.parent_version_id;
  ELSE
    SELECT COALESCE(max(version_number),0)+1 INTO v_number
      FROM public.cms_page_versions WHERE page_id=p_page_id;
    v_parent_id := COALESCE(p_version_id, v_page.published_version_id);
    IF v_parent_id IS NULL THEN
      SELECT id INTO v_parent_id FROM public.cms_page_versions
        WHERE page_id=p_page_id ORDER BY version_number DESC LIMIT 1;
    END IF;
    INSERT INTO public.cms_page_versions(
      page_id,version_number,parent_version_id,status,content,seo,change_note,created_by
    ) VALUES (
      p_page_id,v_number,v_parent_id,'draft',p_content,COALESCE(p_seo,'{}'::jsonb),
      NULLIF(btrim(COALESCE(p_change_note,'')),''),auth.uid()
    ) RETURNING id INTO v_new_id;
  END IF;

  INSERT INTO public.cms_publication_events(page_id,version_id,event_type,actor_id,details)
    VALUES(p_page_id,v_new_id,'draft_saved',auth.uid(),jsonb_build_object('version_number',v_number));
  RETURN jsonb_build_object('id',v_new_id,'page_id',p_page_id,'version_number',v_number,'status','draft');
END;
$$;
REVOKE ALL ON FUNCTION public.save_cms_page_draft(uuid,uuid,jsonb,jsonb,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_cms_page_draft(uuid,uuid,jsonb,jsonb,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.request_cms_page_review(p_version_id uuid, p_change_note text DEFAULT NULL)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_page_id uuid; v_status text; v_review_id uuid;
BEGIN
  IF NOT public.has_permission('homepage.manage') THEN
    RAISE EXCEPTION 'Not authorized to request page review' USING ERRCODE = '42501';
  END IF;
  SELECT page_id,status INTO v_page_id,v_status FROM public.cms_page_versions WHERE id = p_version_id FOR UPDATE;
  IF v_page_id IS NULL OR v_status NOT IN ('draft','rejected') THEN
    RAISE EXCEPTION 'Only a draft or rejected revision can be submitted' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cms_page_versions SET status='pending_review', submitted_at=now(), change_note=COALESCE(NULLIF(btrim(p_change_note),''),change_note), updated_at=now() WHERE id=p_version_id;
  INSERT INTO public.cms_page_reviews(page_id,version_id,requested_by) VALUES(v_page_id,p_version_id,auth.uid()) RETURNING id INTO v_review_id;
  INSERT INTO public.cms_publication_events(page_id,version_id,event_type,actor_id,details)
    VALUES(v_page_id,p_version_id,'review_requested',auth.uid(),jsonb_build_object('note',p_change_note));
  RETURN v_review_id;
END;
$$;
REVOKE ALL ON FUNCTION public.request_cms_page_review(uuid,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_cms_page_review(uuid,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_cms_page_version(p_version_id uuid,p_decision text,p_note text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_page_id uuid;
BEGIN
  IF NOT public.has_permission('homepage.publish') THEN
    RAISE EXCEPTION 'Not authorized to review or publish homepage content' USING ERRCODE = '42501';
  END IF;
  IF p_decision NOT IN ('approved','rejected') THEN
    RAISE EXCEPTION 'Decision must be approved or rejected' USING ERRCODE = '22023';
  END IF;
  SELECT page_id INTO v_page_id FROM public.cms_page_versions WHERE id=p_version_id AND status='pending_review' FOR UPDATE;
  IF v_page_id IS NULL THEN RAISE EXCEPTION 'Pending revision not found' USING ERRCODE = 'P0002'; END IF;
  UPDATE public.cms_page_versions SET status=p_decision, reviewed_at=now(), updated_at=now() WHERE id=p_version_id;
  UPDATE public.cms_page_reviews SET status=p_decision, reviewed_by=auth.uid(), review_note=p_note, reviewed_at=now()
    WHERE version_id=p_version_id AND status='pending';
  INSERT INTO public.cms_publication_events(page_id,version_id,event_type,actor_id,details)
    VALUES(v_page_id,p_version_id,CASE WHEN p_decision='approved' THEN 'approved' ELSE 'rejected' END,auth.uid(),jsonb_build_object('note',p_note));
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.review_cms_page_version(uuid,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_cms_page_version(uuid,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.publish_cms_page_version(p_page_id uuid,p_version_id uuid)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_page public.cms_pages%ROWTYPE; v_version public.cms_page_versions%ROWTYPE;
        v_section jsonb; v_idx integer := 0; v_id text; v_type text; v_published_at timestamptz := now();
BEGIN
  IF NOT public.has_permission('homepage.publish') THEN
    RAISE EXCEPTION 'Not authorized to publish homepage content' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_page FROM public.cms_pages WHERE id=p_page_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Page not found' USING ERRCODE = 'P0002'; END IF;
  SELECT * INTO v_version FROM public.cms_page_versions WHERE id=p_version_id AND page_id=p_page_id FOR UPDATE;
  IF NOT FOUND OR v_version.status <> 'approved' THEN
    RAISE EXCEPTION 'Only an approved revision can be published' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(v_version.content->'sections') IS DISTINCT FROM 'array'
     OR (v_version.content->>'schemaVersion') IS DISTINCT FROM '1' THEN
    RAISE EXCEPTION 'Unsupported CMS page schema' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(v_version.content->'sections') = 0 OR jsonb_array_length(v_version.content->'sections') > 40 THEN
    RAISE EXCEPTION 'A page must contain between 1 and 40 sections' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_version.content->'sections') AS item(value)
    WHERE jsonb_typeof(item.value) IS DISTINCT FROM 'object'
       OR jsonb_typeof(item.value->'id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(item.value->'type') IS DISTINCT FROM 'string'
       OR (item.value ? 'is_enabled' AND jsonb_typeof(item.value->'is_enabled') IS DISTINCT FROM 'boolean')
  ) THEN
    RAISE EXCEPTION 'Each section must be an object with string identity/type and boolean visibility' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_version.content->'sections') AS item(value)
    WHERE COALESCE((item.value->>'is_enabled')::boolean,true) IS TRUE
  ) THEN
    RAISE EXCEPTION 'A published page must contain at least one visible section' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_version.content->'sections') AS item(value)
    GROUP BY item.value->>'id' HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'A page cannot contain duplicate section identifiers' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (
    SELECT 1 FROM jsonb_array_elements(v_version.content->'sections') AS item(value)
    WHERE jsonb_typeof(COALESCE(item.value->'config','{}'::jsonb)) <> 'object'
  ) THEN
    RAISE EXCEPTION 'Section settings must be a structured object' USING ERRCODE = '22023';
  END IF;
  UPDATE public.cms_page_versions SET status='superseded',updated_at=now()
    WHERE id=v_page.published_version_id AND id<>p_version_id;

  IF v_page.page_key='home' THEN
    UPDATE public.homepage_sections SET is_enabled=false, updated_at=now()
      WHERE id NOT IN (SELECT value->>'id' FROM jsonb_array_elements(v_version.content->'sections'));
    FOR v_section IN SELECT value FROM jsonb_array_elements(v_version.content->'sections') LOOP
      v_idx := v_idx + 1;
      v_id := v_section->>'id';
      v_type := v_section->>'type';
      IF v_id IS NULL OR length(v_id)>100 OR v_id !~ '^[a-zA-Z0-9_-]+$' THEN
        RAISE EXCEPTION 'Invalid section identity' USING ERRCODE = '22023';
      END IF;
      IF v_type IS NULL OR v_type NOT IN ('hero','categories','products','offers','features','experience','reviews','contact','collections','featured_collections','delivery_guide','rich_text','image_text','faq','benefit_strip') THEN
        RAISE EXCEPTION 'Unsupported storefront section type: %',v_type USING ERRCODE = '22023';
      END IF;
      IF length(COALESCE(v_section->>'title',''))>120 OR length(COALESCE(v_section->>'subtitle',''))>220
         OR length(COALESCE(v_section->>'description',''))>1200 OR length(COALESCE(v_section->>'cta_label',''))>40
         OR length(COALESCE(v_section->'config'->>'alt_text',''))>180 THEN
        RAISE EXCEPTION 'Section copy exceeds allowed length' USING ERRCODE = '22023';
      END IF;
      IF COALESCE(v_section->>'cta_url','')<>'' AND NOT ((left(v_section->>'cta_url',1)='/' AND left(v_section->>'cta_url',2)<>'//') OR (v_section->>'cta_url') ~* '^https://') THEN
        RAISE EXCEPTION 'Unsafe section destination' USING ERRCODE = '22023';
      END IF;
      IF COALESCE(v_section->>'image_url','')<>'' AND NOT ((left(v_section->>'image_url',1)='/' AND left(v_section->>'image_url',2)<>'//') OR (v_section->>'image_url') ~* '^https://') THEN
        RAISE EXCEPTION 'Unsafe image destination' USING ERRCODE = '22023';
      END IF;
      INSERT INTO public.homepage_sections(id,name,type,title,subtitle,description,cta_label,cta_url,image_url,is_enabled,sort_order,config,updated_at)
      VALUES(v_id,COALESCE(NULLIF(v_section->>'name',''),v_id),v_type,NULLIF(v_section->>'title',''),NULLIF(v_section->>'subtitle',''),
        NULLIF(v_section->>'description',''),NULLIF(v_section->>'cta_label',''),NULLIF(v_section->>'cta_url',''),NULLIF(v_section->>'image_url',''),
        COALESCE((v_section->>'is_enabled')::boolean,true),v_idx,COALESCE(v_section->'config','{}'::jsonb),now())
      ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,type=EXCLUDED.type,title=EXCLUDED.title,subtitle=EXCLUDED.subtitle,
        description=EXCLUDED.description,cta_label=EXCLUDED.cta_label,cta_url=EXCLUDED.cta_url,image_url=EXCLUDED.image_url,
        is_enabled=EXCLUDED.is_enabled,sort_order=EXCLUDED.sort_order,config=EXCLUDED.config,updated_at=now();
    END LOOP;
    UPDATE public.image_slots target
      SET previous_url = target.image_url,
          image_url = COALESCE(NULLIF((SELECT item.value->>'image_url' FROM jsonb_array_elements(v_version.content->'sections') AS item(value) WHERE item.value->>'id'='hero' LIMIT 1),''),target.image_url),
          alt_text = COALESCE(NULLIF((SELECT item.value->'config'->>'alt_text' FROM jsonb_array_elements(v_version.content->'sections') AS item(value) WHERE item.value->>'id'='hero' LIMIT 1),''),target.alt_text),
          updated_at = now()
      WHERE target.slot_key = 'HOME_HERO'
        AND EXISTS (SELECT 1 FROM jsonb_array_elements(v_version.content->'sections') AS item(value) WHERE item.value->>'id'='hero');
  END IF;

  UPDATE public.cms_page_versions SET status='published',published_at=v_published_at,updated_at=v_published_at WHERE id=p_version_id;
  UPDATE public.cms_pages SET published_version_id=p_version_id,updated_at=v_published_at WHERE id=p_page_id;
  INSERT INTO public.cms_publication_events(page_id,version_id,event_type,actor_id,details)
    VALUES(p_page_id,p_version_id,'published',auth.uid(),jsonb_build_object('version_number',v_version.version_number,'previous_version_id',v_page.published_version_id));
  RETURN jsonb_build_object('page_id',p_page_id,'version_id',p_version_id,'version_number',v_version.version_number,'published_at',v_published_at);
END;
$$;
REVOKE ALL ON FUNCTION public.publish_cms_page_version(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.publish_cms_page_version(uuid,uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
