BEGIN;

-- Part 05 — Product Catalogue & Merchandising.
-- Additive only: keep products.id, legacy is_active, product.images, categories.slug,
-- inventory balances and all historical order-item references unchanged.

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS catalogue_status text NOT NULL DEFAULT 'published',
  ADD COLUMN IF NOT EXISTS published_at timestamptz,
  ADD COLUMN IF NOT EXISTS archived_at timestamptz,
  ADD COLUMN IF NOT EXISTS seo_title text,
  ADD COLUMN IF NOT EXISTS seo_description text,
  ADD COLUMN IF NOT EXISTS search_keywords text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.products
  DROP CONSTRAINT IF EXISTS products_catalogue_status_check;
ALTER TABLE public.products
  ADD CONSTRAINT products_catalogue_status_check
  CHECK (catalogue_status IN ('draft', 'published', 'archived'));

-- Map the existing active flag into the explicit lifecycle without changing visibility.
UPDATE public.products
SET catalogue_status = CASE WHEN is_active IS TRUE THEN 'published' ELSE 'draft' END,
    published_at = CASE WHEN is_active IS TRUE THEN COALESCE(published_at, created_at, now()) ELSE published_at END,
    archived_at = NULL;

CREATE OR REPLACE FUNCTION private.sync_product_catalogue_status()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.catalogue_status = 'published' AND NOT public.has_permission('catalogue.publish') THEN
      RAISE EXCEPTION 'Catalogue publish permission is required to create a published product.' USING ERRCODE = '42501';
    ELSIF NEW.catalogue_status = 'archived' AND NOT public.has_permission('catalogue.archive') THEN
      RAISE EXCEPTION 'Catalogue archive permission is required to create an archived product.' USING ERRCODE = '42501';
    END IF;
    IF NEW.catalogue_status = 'archived' THEN
      NEW.is_active := false;
      NEW.archived_at := COALESCE(NEW.archived_at, now());
    ELSIF NEW.catalogue_status = 'draft' THEN
      NEW.is_active := false;
      NEW.archived_at := NULL;
    ELSE
      NEW.is_active := true;
      NEW.published_at := COALESCE(NEW.published_at, now());
      NEW.archived_at := NULL;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.catalogue_status IS DISTINCT FROM OLD.catalogue_status THEN
    IF NEW.catalogue_status = 'published' AND NOT public.has_permission('catalogue.publish') THEN
      RAISE EXCEPTION 'Catalogue publish permission is required.' USING ERRCODE = '42501';
    ELSIF NEW.catalogue_status = 'archived' AND NOT public.has_permission('catalogue.archive') THEN
      RAISE EXCEPTION 'Catalogue archive permission is required.' USING ERRCODE = '42501';
    END IF;
    NEW.is_active := (NEW.catalogue_status = 'published');
    IF NEW.catalogue_status = 'published' THEN
      NEW.published_at := COALESCE(NEW.published_at, now());
      NEW.archived_at := NULL;
    ELSIF NEW.catalogue_status = 'archived' THEN
      NEW.archived_at := COALESCE(NEW.archived_at, now());
    ELSE
      NEW.archived_at := NULL;
    END IF;
  ELSIF NEW.is_active IS DISTINCT FROM OLD.is_active THEN
    IF NEW.is_active IS TRUE AND NOT public.has_permission('catalogue.publish') THEN
      RAISE EXCEPTION 'Catalogue publish permission is required.' USING ERRCODE = '42501';
    END IF;
    NEW.catalogue_status := CASE WHEN NEW.is_active IS TRUE THEN 'published' ELSE 'draft' END;
    IF NEW.is_active IS TRUE THEN
      NEW.published_at := COALESCE(NEW.published_at, now());
      NEW.archived_at := NULL;
    ELSE
      NEW.archived_at := NULL;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_sync_catalogue_status ON public.products;
CREATE TRIGGER products_sync_catalogue_status
BEFORE INSERT OR UPDATE OF catalogue_status, is_active
ON public.products
FOR EACH ROW EXECUTE FUNCTION private.sync_product_catalogue_status();

CREATE INDEX IF NOT EXISTS idx_products_catalogue_status
  ON public.products (catalogue_status, published_at DESC);
CREATE INDEX IF NOT EXISTS idx_products_search_keywords
  ON public.products USING gin (search_keywords);

-- Category hierarchy is optional; existing flat categories remain root-level.
ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS parent_id uuid REFERENCES public.categories(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_categories_parent_sort
  ON public.categories (parent_id, sort_order, name);
ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_not_own_parent;
ALTER TABLE public.categories
  ADD CONSTRAINT categories_not_own_parent CHECK (parent_id IS NULL OR parent_id <> id);


-- Protect the optional category tree from self-parenting and ancestor cycles.
CREATE OR REPLACE FUNCTION private.prevent_category_parent_cycles()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_cycle boolean;
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.is_active IS TRUE AND NEW.is_active IS FALSE
    AND EXISTS (SELECT 1 FROM public.categories child WHERE child.parent_id = NEW.id AND child.is_active IS TRUE) THEN
    RAISE EXCEPTION 'Reassign or archive active child categories before archiving this parent.' USING ERRCODE = '23514';
  END IF;
  IF NEW.parent_id IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.parent_id = NEW.id THEN
    RAISE EXCEPTION 'A category cannot be its own parent.' USING ERRCODE = '23514';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(761234567);
  IF NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = NEW.parent_id AND c.is_active IS TRUE) THEN
    RAISE EXCEPTION 'Parent category must exist and be active.' USING ERRCODE = '23503';
  END IF;
  WITH RECURSIVE ancestors(id, parent_id, visited) AS (
    SELECT c.id, c.parent_id, ARRAY[c.id]
    FROM public.categories c
    WHERE c.id = NEW.parent_id
    UNION ALL
    SELECT parent.id, parent.parent_id, ancestors.visited || parent.id
    FROM public.categories parent
    JOIN ancestors ON parent.id = ancestors.parent_id
    WHERE NOT parent.id = ANY(ancestors.visited)
  )
  SELECT EXISTS (SELECT 1 FROM ancestors WHERE id = NEW.id) INTO v_cycle;
  IF v_cycle THEN
    RAISE EXCEPTION 'Category parent change would create a circular hierarchy.' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS categories_parent_cycle_guard ON public.categories;
CREATE TRIGGER categories_parent_cycle_guard
BEFORE INSERT OR UPDATE OF parent_id, is_active ON public.categories
FOR EACH ROW EXECUTE FUNCTION private.prevent_category_parent_cycles();

-- Product variants are catalogue identifiers/options in this part. Independent
-- variant inventory and checkout selection are intentionally deferred to Parts 06–07.
CREATE TABLE IF NOT EXISTS public.product_variants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  variant_name text NOT NULL,
  sku text,
  barcode text,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  price_override numeric(10,2),
  mrp_override numeric(10,2),
  unit text,
  sort_order integer NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_variants_name_not_empty CHECK (length(btrim(variant_name)) BETWEEN 1 AND 120),
  CONSTRAINT product_variants_sku_length CHECK (sku IS NULL OR length(sku) <= 100),
  CONSTRAINT product_variants_barcode_length CHECK (barcode IS NULL OR length(barcode) <= 64),
  CONSTRAINT product_variants_unit_length CHECK (unit IS NULL OR length(unit) <= 40),
  CONSTRAINT product_variants_attributes_object CHECK (jsonb_typeof(attributes) = 'object' AND pg_catalog.pg_column_size(attributes) <= 2048),
  CONSTRAINT product_variants_price_nonnegative CHECK (price_override IS NULL OR price_override >= 0),
  CONSTRAINT product_variants_mrp_nonnegative CHECK (mrp_override IS NULL OR mrp_override >= 0),
  CONSTRAINT product_variants_mrp_gte_price CHECK (mrp_override IS NULL OR price_override IS NULL OR mrp_override >= price_override),
  CONSTRAINT product_variants_sort_order_nonnegative CHECK (sort_order BETWEEN 0 AND 100000)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_sku_unique
  ON public.product_variants (lower(btrim(sku))) WHERE sku IS NOT NULL AND btrim(sku) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_variants_barcode_unique
  ON public.product_variants (lower(btrim(barcode))) WHERE barcode IS NOT NULL AND btrim(barcode) <> '';
CREATE INDEX IF NOT EXISTS idx_product_variants_product_order
  ON public.product_variants (product_id, is_active, sort_order);

-- Fail clearly before trigger installation if historical product identifiers
-- contain case/whitespace-only duplicates that the legacy exact indexes allowed.
DO $$
BEGIN
  IF EXISTS (
    SELECT pg_catalog.lower(pg_catalog.btrim(sku))
    FROM public.products
    WHERE sku IS NOT NULL AND pg_catalog.btrim(sku) <> ''
    GROUP BY pg_catalog.lower(pg_catalog.btrim(sku))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Part 05 preflight failed: duplicate normalized product SKUs exist. Resolve duplicates before applying this migration.';
  END IF;
  IF EXISTS (
    SELECT pg_catalog.lower(pg_catalog.btrim(barcode))
    FROM public.products
    WHERE barcode IS NOT NULL AND pg_catalog.btrim(barcode) <> ''
    GROUP BY pg_catalog.lower(pg_catalog.btrim(barcode))
    HAVING count(*) > 1
  ) THEN
    RAISE EXCEPTION 'Part 05 preflight failed: duplicate normalized product barcodes exist. Resolve duplicates before applying this migration.';
  END IF;
END;
$$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_catalogue_sku_normalized_unique
  ON public.products (pg_catalog.lower(pg_catalog.btrim(sku))) WHERE sku IS NOT NULL AND pg_catalog.btrim(sku) <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_catalogue_barcode_normalized_unique
  ON public.products (pg_catalog.lower(pg_catalog.btrim(barcode))) WHERE barcode IS NOT NULL AND pg_catalog.btrim(barcode) <> '';

-- Keep product-level SKU/barcode unique across the product and variant namespaces.
CREATE OR REPLACE FUNCTION private.prevent_duplicate_catalogue_identifiers()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  duplicate_found boolean;
BEGIN
  IF NULLIF(pg_catalog.btrim(NEW.sku), '') IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('daily-shop:catalogue:sku:' || pg_catalog.lower(pg_catalog.btrim(NEW.sku)), 0));
    IF TG_TABLE_NAME = 'products' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.products p
        WHERE pg_catalog.lower(pg_catalog.btrim(p.sku)) = pg_catalog.lower(pg_catalog.btrim(NEW.sku)) AND p.id <> NEW.id
      ) OR EXISTS (
        SELECT 1 FROM public.product_variants v
        WHERE pg_catalog.lower(pg_catalog.btrim(v.sku)) = pg_catalog.lower(pg_catalog.btrim(NEW.sku))
      ) INTO duplicate_found;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM public.products p
        WHERE pg_catalog.lower(pg_catalog.btrim(p.sku)) = pg_catalog.lower(pg_catalog.btrim(NEW.sku))
      ) OR EXISTS (
        SELECT 1 FROM public.product_variants v
        WHERE pg_catalog.lower(pg_catalog.btrim(v.sku)) = pg_catalog.lower(pg_catalog.btrim(NEW.sku)) AND v.id <> NEW.id
      ) INTO duplicate_found;
    END IF;
    IF duplicate_found THEN
      RAISE EXCEPTION 'SKU is already assigned to another product or variant' USING ERRCODE = '23505';
    END IF;
  END IF;

  IF NULLIF(pg_catalog.btrim(NEW.barcode), '') IS NOT NULL THEN
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('daily-shop:catalogue:barcode:' || pg_catalog.lower(pg_catalog.btrim(NEW.barcode)), 0));
    IF TG_TABLE_NAME = 'products' THEN
      SELECT EXISTS (
        SELECT 1 FROM public.products p
        WHERE pg_catalog.lower(pg_catalog.btrim(p.barcode)) = pg_catalog.lower(pg_catalog.btrim(NEW.barcode)) AND p.id <> NEW.id
      ) OR EXISTS (
        SELECT 1 FROM public.product_variants v
        WHERE pg_catalog.lower(pg_catalog.btrim(v.barcode)) = pg_catalog.lower(pg_catalog.btrim(NEW.barcode))
      ) INTO duplicate_found;
    ELSE
      SELECT EXISTS (
        SELECT 1 FROM public.products p
        WHERE pg_catalog.lower(pg_catalog.btrim(p.barcode)) = pg_catalog.lower(pg_catalog.btrim(NEW.barcode))
      ) OR EXISTS (
        SELECT 1 FROM public.product_variants v
        WHERE pg_catalog.lower(pg_catalog.btrim(v.barcode)) = pg_catalog.lower(pg_catalog.btrim(NEW.barcode)) AND v.id <> NEW.id
      ) INTO duplicate_found;
    END IF;
    IF duplicate_found THEN
      RAISE EXCEPTION 'Barcode is already assigned to another product or variant' USING ERRCODE = '23505';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS products_catalogue_identifier_guard ON public.products;
CREATE TRIGGER products_catalogue_identifier_guard
BEFORE INSERT OR UPDATE OF sku, barcode ON public.products
FOR EACH ROW EXECUTE FUNCTION private.prevent_duplicate_catalogue_identifiers();
DROP TRIGGER IF EXISTS product_variants_catalogue_identifier_guard ON public.product_variants;
CREATE TRIGGER product_variants_catalogue_identifier_guard
BEFORE INSERT OR UPDATE OF sku, barcode ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION private.prevent_duplicate_catalogue_identifiers();


REVOKE ALL ON FUNCTION private.prevent_category_parent_cycles() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.prevent_duplicate_catalogue_identifiers() FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS public.product_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  image_url text NOT NULL,
  storage_path text,
  alt_text text NOT NULL DEFAULT '',
  mime_type text,
  file_size_bytes bigint,
  width integer,
  height integer,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_media_image_url_not_empty CHECK (length(btrim(image_url)) BETWEEN 1 AND 2048),
  CONSTRAINT product_media_image_url_https CHECK (image_url ~ '^https://'),
  CONSTRAINT product_media_alt_text_length CHECK (length(alt_text) <= 500),
  CONSTRAINT product_media_storage_path_length CHECK (storage_path IS NULL OR length(storage_path) <= 500),
  CONSTRAINT product_media_mime_image CHECK (mime_type IS NULL OR mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif')),
  CONSTRAINT product_media_size_bounded CHECK (file_size_bytes IS NULL OR file_size_bytes BETWEEN 0 AND 5242880),
  CONSTRAINT product_media_dimensions_bounded CHECK ((width IS NULL OR width BETWEEN 1 AND 10000) AND (height IS NULL OR height BETWEEN 1 AND 10000)),
  CONSTRAINT product_media_sort_order_bounded CHECK (sort_order BETWEEN 0 AND 100000)
);
CREATE INDEX IF NOT EXISTS idx_product_media_product_order
  ON public.product_media (product_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS idx_product_media_one_primary
  ON public.product_media (product_id) WHERE is_primary IS TRUE;

-- Manual curated collections and deterministic, data-only rule collections.
CREATE TABLE IF NOT EXISTS public.product_collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  slug text NOT NULL UNIQUE,
  description text NOT NULL DEFAULT '',
  image_url text,
  collection_type text NOT NULL DEFAULT 'manual',
  rule_definition jsonb NOT NULL DEFAULT '{}'::jsonb,
  catalogue_status text NOT NULL DEFAULT 'draft',
  sort_order integer NOT NULL DEFAULT 0,
  published_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT product_collections_title_not_empty CHECK (length(btrim(title)) BETWEEN 1 AND 160),
  CONSTRAINT product_collections_slug_format CHECK (length(slug) BETWEEN 1 AND 120 AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT product_collections_description_length CHECK (length(description) <= 2000),
  CONSTRAINT product_collections_image_https CHECK (image_url IS NULL OR (length(image_url) <= 2048 AND image_url ~ '^https://')),
  CONSTRAINT product_collections_type CHECK (collection_type IN ('manual', 'rule')),
  CONSTRAINT product_collections_status CHECK (catalogue_status IN ('draft', 'published', 'archived')),
  CONSTRAINT product_collections_rule_object CHECK (jsonb_typeof(rule_definition) = 'object' AND pg_catalog.pg_column_size(rule_definition) <= 4096),
  CONSTRAINT product_collections_sort_order CHECK (sort_order BETWEEN 0 AND 100000)
);
CREATE INDEX IF NOT EXISTS idx_product_collections_status_sort
  ON public.product_collections (catalogue_status, sort_order, title);

CREATE TABLE IF NOT EXISTS public.product_collection_items (
  collection_id uuid NOT NULL REFERENCES public.product_collections(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (collection_id, product_id),
  CONSTRAINT product_collection_items_sort_order CHECK (sort_order BETWEEN 0 AND 100000)
);
CREATE INDEX IF NOT EXISTS idx_product_collection_items_order
  ON public.product_collection_items (collection_id, sort_order);

-- PostgreSQL UPDATE/DELETE evaluation also needs a matching SELECT policy.
-- Grant record visibility to the specific mutation roles without widening access
-- for staff who have no catalogue/category authority.
DROP POLICY IF EXISTS products_catalogue_mutation_read ON public.products;
CREATE POLICY products_catalogue_mutation_read ON public.products
FOR SELECT TO authenticated
USING (public.has_any_permission(ARRAY['catalogue.create', 'catalogue.update', 'catalogue.publish', 'catalogue.archive']));
DROP POLICY IF EXISTS categories_management_read ON public.categories;
CREATE POLICY categories_management_read ON public.categories
FOR SELECT TO authenticated USING (public.has_permission('categories.manage'));

-- All exposed tables have RLS and explicit API grants; policies enforce business permissions.
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_collection_items ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE public.product_variants, public.product_media,
  public.product_collections, public.product_collection_items FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.product_variants, public.product_media,
  public.product_collections, public.product_collection_items TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON TABLE public.product_variants, public.product_media,
  public.product_collections, public.product_collection_items TO authenticated;

DROP POLICY IF EXISTS product_variants_public_read ON public.product_variants;
CREATE POLICY product_variants_public_read ON public.product_variants
FOR SELECT TO anon, authenticated
USING (is_active IS TRUE AND EXISTS (
  SELECT 1 FROM public.products p
  WHERE p.id = product_variants.product_id AND p.is_active IS TRUE
));
DROP POLICY IF EXISTS product_variants_staff_read ON public.product_variants;
CREATE POLICY product_variants_staff_read ON public.product_variants
FOR SELECT TO authenticated
USING (public.has_any_permission(ARRAY['catalogue.read', 'catalogue.create', 'catalogue.update']));
DROP POLICY IF EXISTS product_variants_staff_insert ON public.product_variants;
CREATE POLICY product_variants_staff_insert ON public.product_variants
FOR INSERT TO authenticated
WITH CHECK (public.has_permission('catalogue.create') OR public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_variants_staff_update ON public.product_variants;
CREATE POLICY product_variants_staff_update ON public.product_variants
FOR UPDATE TO authenticated
USING (public.has_permission('catalogue.update'))
WITH CHECK (public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_variants_staff_delete ON public.product_variants;
CREATE POLICY product_variants_staff_delete ON public.product_variants
FOR DELETE TO authenticated
USING (public.has_permission('catalogue.update'));

DROP POLICY IF EXISTS product_media_public_read ON public.product_media;
CREATE POLICY product_media_public_read ON public.product_media
FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.products p
  WHERE p.id = product_media.product_id AND p.is_active IS TRUE
));
DROP POLICY IF EXISTS product_media_staff_read ON public.product_media;
CREATE POLICY product_media_staff_read ON public.product_media
FOR SELECT TO authenticated
USING (public.has_any_permission(ARRAY['catalogue.read', 'catalogue.create', 'catalogue.update']));
DROP POLICY IF EXISTS product_media_staff_insert ON public.product_media;
CREATE POLICY product_media_staff_insert ON public.product_media
FOR INSERT TO authenticated
WITH CHECK (public.has_permission('catalogue.create') OR public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_media_staff_update ON public.product_media;
CREATE POLICY product_media_staff_update ON public.product_media
FOR UPDATE TO authenticated
USING (public.has_permission('catalogue.update'))
WITH CHECK (public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_media_staff_delete ON public.product_media;
CREATE POLICY product_media_staff_delete ON public.product_media
FOR DELETE TO authenticated
USING (public.has_permission('catalogue.update'));

DROP POLICY IF EXISTS product_collections_public_read ON public.product_collections;
CREATE POLICY product_collections_public_read ON public.product_collections
FOR SELECT TO anon, authenticated USING (catalogue_status = 'published');
DROP POLICY IF EXISTS product_collections_staff_read ON public.product_collections;
CREATE POLICY product_collections_staff_read ON public.product_collections
FOR SELECT TO authenticated USING (public.has_any_permission(ARRAY['catalogue.read', 'catalogue.create', 'catalogue.update', 'catalogue.publish', 'catalogue.archive']));
DROP POLICY IF EXISTS product_collections_staff_insert ON public.product_collections;
CREATE POLICY product_collections_staff_insert ON public.product_collections
FOR INSERT TO authenticated WITH CHECK (public.has_permission('catalogue.create') OR public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_collections_staff_update ON public.product_collections;
CREATE POLICY product_collections_staff_update ON public.product_collections
FOR UPDATE TO authenticated
USING (public.has_permission('catalogue.update') OR public.has_permission('catalogue.publish'))
WITH CHECK (public.has_permission('catalogue.update') OR public.has_permission('catalogue.publish'));
DROP POLICY IF EXISTS product_collections_staff_delete ON public.product_collections;
CREATE POLICY product_collections_staff_delete ON public.product_collections
FOR DELETE TO authenticated USING (public.has_permission('catalogue.update'));

DROP POLICY IF EXISTS product_collection_items_public_read ON public.product_collection_items;
CREATE POLICY product_collection_items_public_read ON public.product_collection_items
FOR SELECT TO anon, authenticated
USING (EXISTS (
  SELECT 1 FROM public.product_collections c
  JOIN public.products p ON p.id = product_collection_items.product_id
  WHERE c.id = product_collection_items.collection_id
    AND c.catalogue_status = 'published'
    AND p.is_active IS TRUE
));
DROP POLICY IF EXISTS product_collection_items_staff_read ON public.product_collection_items;
CREATE POLICY product_collection_items_staff_read ON public.product_collection_items
FOR SELECT TO authenticated USING (public.has_any_permission(ARRAY['catalogue.read', 'catalogue.create', 'catalogue.update']));
DROP POLICY IF EXISTS product_collection_items_staff_insert ON public.product_collection_items;
CREATE POLICY product_collection_items_staff_insert ON public.product_collection_items
FOR INSERT TO authenticated WITH CHECK (public.has_permission('catalogue.create') OR public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_collection_items_staff_update ON public.product_collection_items;
CREATE POLICY product_collection_items_staff_update ON public.product_collection_items
FOR UPDATE TO authenticated
USING (public.has_permission('catalogue.update'))
WITH CHECK (public.has_permission('catalogue.update'));
DROP POLICY IF EXISTS product_collection_items_staff_delete ON public.product_collection_items;
CREATE POLICY product_collection_items_staff_delete ON public.product_collection_items
FOR DELETE TO authenticated USING (public.has_permission('catalogue.update'));


-- Atomic collection and media writes. SECURITY INVOKER preserves table RLS;
-- these RPCs coordinate multiple statements without granting privilege bypass.
CREATE OR REPLACE FUNCTION public.save_product_collection(
  p_id uuid,
  p_title text,
  p_slug text,
  p_description text,
  p_image_url text,
  p_collection_type text,
  p_rule_definition jsonb,
  p_catalogue_status text,
  p_sort_order integer,
  p_product_ids uuid[]
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_collection_id uuid;
  v_rows integer;
  v_product_ids uuid[] := COALESCE(p_product_ids, ARRAY[]::uuid[]);
BEGIN
  IF p_id IS NULL THEN
    IF NOT public.has_permission('catalogue.create') AND NOT public.has_permission('catalogue.update') THEN
      RAISE EXCEPTION 'Catalogue create permission is required to create a collection.' USING ERRCODE = '42501';
    END IF;
  ELSE
    IF NOT public.has_permission('catalogue.update') THEN
      RAISE EXCEPTION 'Catalogue update permission is required to edit a collection.' USING ERRCODE = '42501';
    END IF;
    PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('daily-shop:collection:' || p_id::text, 0));
  END IF;
  IF p_title IS NULL OR length(btrim(p_title)) = 0 THEN
    RAISE EXCEPTION 'Collection title is required.' USING ERRCODE = '22023';
  END IF;
  IF p_slug IS NULL OR p_slug !~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' THEN
    RAISE EXCEPTION 'Collection slug is invalid.' USING ERRCODE = '22023';
  END IF;
  IF p_collection_type IS NULL OR p_collection_type NOT IN ('manual', 'rule')
    OR p_catalogue_status IS NULL OR p_catalogue_status NOT IN ('draft', 'published', 'archived') THEN
    RAISE EXCEPTION 'Collection type or status is invalid.' USING ERRCODE = '22023';
  END IF;
  IF p_collection_type = 'rule' THEN
    IF p_rule_definition IS NULL OR jsonb_typeof(p_rule_definition) <> 'object' OR pg_catalog.pg_column_size(p_rule_definition) > 4096 THEN
      RAISE EXCEPTION 'Collection rule definition must be a small JSON object.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(p_rule_definition) AS rule_keys(rule_key)
      WHERE rule_key NOT IN ('category_id', 'brand', 'min_price', 'max_price', 'in_stock', 'bestseller', 'keywords')
    ) THEN
      RAISE EXCEPTION 'Collection rule contains an unsupported field.' USING ERRCODE = '22023';
    END IF;
    IF p_rule_definition ? 'category_id' THEN
      IF jsonb_typeof(p_rule_definition->'category_id') <> 'string'
        OR (p_rule_definition->>'category_id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Collection category rule must contain a valid category ID.' USING ERRCODE = '22023';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.categories c WHERE c.id = (p_rule_definition->>'category_id')::uuid AND c.is_active IS TRUE) THEN
        RAISE EXCEPTION 'Collection category rule must reference an active category.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_rule_definition ? 'brand' THEN
      IF jsonb_typeof(p_rule_definition->'brand') <> 'string'
        OR length(p_rule_definition->>'brand') > 120 THEN
        RAISE EXCEPTION 'Collection brand rule must be text with at most 120 characters.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_rule_definition ? 'in_stock' AND jsonb_typeof(p_rule_definition->'in_stock') <> 'boolean' THEN
      RAISE EXCEPTION 'Collection in-stock rule must be boolean.' USING ERRCODE = '22023';
    END IF;
    IF p_rule_definition ? 'bestseller' AND jsonb_typeof(p_rule_definition->'bestseller') <> 'boolean' THEN
      RAISE EXCEPTION 'Collection bestseller rule must be boolean.' USING ERRCODE = '22023';
    END IF;
    IF p_rule_definition ? 'keywords' THEN
      IF jsonb_typeof(p_rule_definition->'keywords') <> 'array' THEN
        RAISE EXCEPTION 'Collection keyword rule must be an array.' USING ERRCODE = '22023';
      END IF;
      IF jsonb_array_length(p_rule_definition->'keywords') > 20 THEN
        RAISE EXCEPTION 'Collection keyword rule can contain at most 20 items.' USING ERRCODE = '22023';
      END IF;
      IF EXISTS (
        SELECT 1 FROM jsonb_array_elements(p_rule_definition->'keywords') AS terms(term)
        WHERE jsonb_typeof(term) <> 'string' OR length(term #>> '{}') = 0 OR length(term #>> '{}') > 80
      ) THEN
        RAISE EXCEPTION 'Collection keywords must be non-empty text values of at most 80 characters.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_rule_definition ? 'min_price' THEN
      IF jsonb_typeof(p_rule_definition->'min_price') NOT IN ('number', 'string')
        OR (p_rule_definition->>'min_price') IS NULL
        OR (p_rule_definition->>'min_price') !~ '^[0-9]+([.][0-9]{1,2})?$' THEN
        RAISE EXCEPTION 'Collection minimum price is invalid.' USING ERRCODE = '22023';
      END IF;
      IF (p_rule_definition->>'min_price')::numeric < 0 THEN
        RAISE EXCEPTION 'Collection minimum price cannot be negative.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_rule_definition ? 'max_price' THEN
      IF jsonb_typeof(p_rule_definition->'max_price') NOT IN ('number', 'string')
        OR (p_rule_definition->>'max_price') IS NULL
        OR (p_rule_definition->>'max_price') !~ '^[0-9]+([.][0-9]{1,2})?$' THEN
        RAISE EXCEPTION 'Collection maximum price is invalid.' USING ERRCODE = '22023';
      END IF;
      IF (p_rule_definition->>'max_price')::numeric < 0 THEN
        RAISE EXCEPTION 'Collection maximum price cannot be negative.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF p_rule_definition ? 'min_price' AND p_rule_definition ? 'max_price'
      AND (p_rule_definition->>'max_price')::numeric < (p_rule_definition->>'min_price')::numeric THEN
      RAISE EXCEPTION 'Collection maximum price must be at least its minimum price.' USING ERRCODE = '22023';
    END IF;
  END IF;
  IF p_sort_order IS NULL OR p_sort_order < 0 OR p_sort_order > 100000 THEN
    RAISE EXCEPTION 'Collection sort order is invalid.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_product_ids) > 200 THEN
    RAISE EXCEPTION 'A manual collection can contain at most 200 products.' USING ERRCODE = '22023';
  END IF;
  IF p_collection_type = 'manual' AND cardinality(v_product_ids) = 0 THEN
    RAISE EXCEPTION 'Select at least one product for a manual collection.' USING ERRCODE = '22023';
  END IF;
  IF cardinality(v_product_ids) <> (SELECT count(DISTINCT selected.product_id) FROM unnest(v_product_ids) AS selected(product_id)) THEN
    RAISE EXCEPTION 'A product can appear only once in a manual collection.' USING ERRCODE = '22023';
  END IF;
  IF p_catalogue_status = 'published' AND NOT public.has_permission('catalogue.publish') THEN
    RAISE EXCEPTION 'Catalogue publish permission is required.' USING ERRCODE = '42501';
  END IF;
  IF p_catalogue_status = 'archived' AND NOT public.has_permission('catalogue.archive') THEN
    RAISE EXCEPTION 'Catalogue archive permission is required.' USING ERRCODE = '42501';
  END IF;
  IF NULLIF(btrim(p_image_url), '') IS NOT NULL AND p_image_url !~ '^https://' THEN
    RAISE EXCEPTION 'Collection image URL must use HTTPS.' USING ERRCODE = '22023';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO public.product_collections (
      title, slug, description, image_url, collection_type, rule_definition,
      catalogue_status, sort_order, published_at, archived_at
    ) VALUES (
      btrim(p_title), lower(btrim(p_slug)), COALESCE(p_description, ''), NULLIF(btrim(p_image_url), ''),
      p_collection_type, CASE WHEN p_collection_type = 'rule' THEN COALESCE(p_rule_definition, '{}'::jsonb) ELSE '{}'::jsonb END,
      p_catalogue_status, p_sort_order,
      CASE WHEN p_catalogue_status = 'published' THEN now() ELSE NULL END,
      CASE WHEN p_catalogue_status = 'archived' THEN now() ELSE NULL END
    ) RETURNING id INTO v_collection_id;
  ELSE
    UPDATE public.product_collections SET
      title = btrim(p_title), slug = lower(btrim(p_slug)), description = COALESCE(p_description, ''),
      image_url = NULLIF(btrim(p_image_url), ''), collection_type = p_collection_type,
      rule_definition = CASE WHEN p_collection_type = 'rule' THEN COALESCE(p_rule_definition, '{}'::jsonb) ELSE '{}'::jsonb END,
      catalogue_status = p_catalogue_status, sort_order = p_sort_order,
      published_at = CASE WHEN p_catalogue_status = 'published' THEN COALESCE(published_at, now()) ELSE NULL END,
      archived_at = CASE WHEN p_catalogue_status = 'archived' THEN COALESCE(archived_at, now()) ELSE NULL END,
      updated_at = now()
    WHERE id = p_id RETURNING id INTO v_collection_id;
    IF v_collection_id IS NULL THEN
      RAISE EXCEPTION 'Collection not found or access denied.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  DELETE FROM public.product_collection_items WHERE collection_id = v_collection_id;
  IF p_collection_type = 'manual' THEN
    INSERT INTO public.product_collection_items (collection_id, product_id, sort_order)
    SELECT v_collection_id, selected.product_id, (selected.ordinality - 1)::integer * 10
    FROM unnest(v_product_ids) WITH ORDINALITY AS selected(product_id, ordinality)
    JOIN public.products product ON product.id = selected.product_id AND product.is_active IS TRUE;
    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows <> cardinality(v_product_ids) THEN
      RAISE EXCEPTION 'One or more selected products are unavailable. Refresh the catalogue and try again.' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN v_collection_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.save_product_variants(p_product_id uuid, p_variants jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_item jsonb;
  v_id uuid;
  v_ids uuid[] := ARRAY[]::uuid[];
  v_name text;
  v_sku text;
  v_barcode text;
  v_unit text;
  v_price_text text;
  v_mrp_text text;
  v_price numeric;
  v_mrp numeric;
  v_sort_text text;
  v_sort integer;
  v_active boolean;
  v_attributes jsonb;
  v_rows integer := 0;
BEGIN
  IF p_product_id IS NULL THEN
    RAISE EXCEPTION 'Product ID is required.' USING ERRCODE = '22023';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('daily-shop:product-variants:' || p_product_id::text, 0));
  IF NOT public.has_permission('catalogue.update')
    AND (NOT public.has_permission('catalogue.create') OR EXISTS (SELECT 1 FROM public.product_variants WHERE product_id = p_product_id)) THEN
    RAISE EXCEPTION 'Catalogue update permission is required to modify existing product variants.' USING ERRCODE = '42501';
  END IF;
  IF p_variants IS NULL OR jsonb_typeof(p_variants) <> 'array' THEN
    RAISE EXCEPTION 'Product variants must be a JSON array.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_variants) > 30 THEN
    RAISE EXCEPTION 'A product can have at most 30 variants.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  -- Validate all entries and ownership before any row is changed.
  FOR v_item IN SELECT elements.item FROM jsonb_array_elements(p_variants) AS elements(item)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Each variant must be a JSON object.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_object_keys(v_item) AS keys(key)
      WHERE key NOT IN ('id', 'variant_name', 'sku', 'barcode', 'attributes', 'price_override', 'mrp_override', 'unit', 'sort_order', 'is_active')
    ) THEN
      RAISE EXCEPTION 'Variant contains an unsupported field.' USING ERRCODE = '22023';
    END IF;
    v_name := NULLIF(pg_catalog.btrim(v_item->>'variant_name'), '');
    IF v_name IS NULL OR pg_catalog.length(v_name) > 120 THEN
      RAISE EXCEPTION 'Variant name is required and must be at most 120 characters.' USING ERRCODE = '22023';
    END IF;
    v_sku := NULLIF(pg_catalog.btrim(v_item->>'sku'), '');
    v_barcode := NULLIF(pg_catalog.btrim(v_item->>'barcode'), '');
    v_unit := NULLIF(pg_catalog.btrim(v_item->>'unit'), '');
    IF v_sku IS NOT NULL AND pg_catalog.length(v_sku) > 100 THEN
      RAISE EXCEPTION 'Variant SKU must be at most 100 characters.' USING ERRCODE = '22023';
    END IF;
    IF v_barcode IS NOT NULL AND pg_catalog.length(v_barcode) > 64 THEN
      RAISE EXCEPTION 'Variant barcode must be at most 64 characters.' USING ERRCODE = '22023';
    END IF;
    IF v_unit IS NOT NULL AND pg_catalog.length(v_unit) > 40 THEN
      RAISE EXCEPTION 'Variant unit must be at most 40 characters.' USING ERRCODE = '22023';
    END IF;
    v_attributes := COALESCE(v_item->'attributes', '{}'::jsonb);
    IF jsonb_typeof(v_attributes) <> 'object' OR pg_catalog.pg_column_size(v_attributes) > 2048 THEN
      RAISE EXCEPTION 'Variant attributes must be a JSON object no larger than 2 KB.' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_each(v_attributes) AS attrs(attribute_key, attribute_value)
      WHERE pg_catalog.length(attribute_key) > 60 OR jsonb_typeof(attribute_value) <> 'string' OR pg_catalog.length(attribute_value #>> '{}') > 120) THEN
      RAISE EXCEPTION 'Variant attributes must contain short text keys and values.' USING ERRCODE = '22023';
    END IF;
    v_price_text := v_item->>'price_override';
    v_mrp_text := v_item->>'mrp_override';
    v_price := NULL;
    v_mrp := NULL;
    IF v_price_text IS NOT NULL THEN
      IF jsonb_typeof(v_item->'price_override') NOT IN ('number', 'string') OR v_price_text !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' THEN
        RAISE EXCEPTION 'Variant price override is invalid.' USING ERRCODE = '22023';
      END IF;
      v_price := v_price_text::numeric;
    END IF;
    IF v_mrp_text IS NOT NULL THEN
      IF jsonb_typeof(v_item->'mrp_override') NOT IN ('number', 'string') OR v_mrp_text !~ '^[0-9]{1,8}([.][0-9]{1,2})?$' THEN
        RAISE EXCEPTION 'Variant MRP override is invalid.' USING ERRCODE = '22023';
      END IF;
      v_mrp := v_mrp_text::numeric;
    END IF;
    IF v_price IS NOT NULL AND v_mrp IS NOT NULL AND v_mrp < v_price THEN
      RAISE EXCEPTION 'Variant MRP must be at least its price.' USING ERRCODE = '22023';
    END IF;
    v_sort_text := COALESCE(v_item->>'sort_order', '0');
    IF v_sort_text !~ '^[0-9]{1,6}$' THEN
      RAISE EXCEPTION 'Variant sort order is invalid.' USING ERRCODE = '22023';
    END IF;
    IF v_sort_text::integer > 100000 THEN
      RAISE EXCEPTION 'Variant sort order is outside the allowed range.' USING ERRCODE = '22023';
    END IF;
    IF v_item ? 'is_active' AND jsonb_typeof(v_item->'is_active') <> 'boolean' THEN
      RAISE EXCEPTION 'Variant active flag must be boolean.' USING ERRCODE = '22023';
    END IF;
    IF v_item ? 'id' AND jsonb_typeof(v_item->'id') <> 'null' THEN
      IF jsonb_typeof(v_item->'id') <> 'string' OR (v_item->>'id') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN
        RAISE EXCEPTION 'Variant ID is invalid.' USING ERRCODE = '22023';
      END IF;
      v_id := (v_item->>'id')::uuid;
      IF v_id = ANY(v_ids) THEN
        RAISE EXCEPTION 'Variant ID is duplicated in the request.' USING ERRCODE = '22023';
      END IF;
      IF NOT EXISTS (SELECT 1 FROM public.product_variants WHERE id = v_id AND product_id = p_product_id) THEN
        RAISE EXCEPTION 'Variant does not belong to this product.' USING ERRCODE = '42501';
      END IF;
      v_ids := pg_catalog.array_append(v_ids, v_id);
    END IF;
  END LOOP;

  -- Temporarily clear identifiers only on retained rows so legitimate swaps
  -- between variants can be applied without weakening uniqueness constraints.
  UPDATE public.product_variants
  SET is_active = false, updated_at = now()
  WHERE product_id = p_product_id AND NOT (id = ANY(v_ids));
  UPDATE public.product_variants
  SET sku = NULL, barcode = NULL
  WHERE product_id = p_product_id AND id = ANY(v_ids);

  FOR v_item IN SELECT elements.item FROM jsonb_array_elements(p_variants) AS elements(item)
  LOOP
    v_id := NULL;
    IF v_item ? 'id' AND jsonb_typeof(v_item->'id') <> 'null' THEN
      v_id := (v_item->>'id')::uuid;
    END IF;
    v_name := pg_catalog.btrim(v_item->>'variant_name');
    v_sku := NULLIF(pg_catalog.btrim(v_item->>'sku'), '');
    v_barcode := NULLIF(pg_catalog.btrim(v_item->>'barcode'), '');
    v_unit := NULLIF(pg_catalog.btrim(v_item->>'unit'), '');
    v_attributes := COALESCE(v_item->'attributes', '{}'::jsonb);
    v_price := NULLIF(v_item->>'price_override', '')::numeric;
    v_mrp := NULLIF(v_item->>'mrp_override', '')::numeric;
    v_sort := COALESCE(NULLIF(v_item->>'sort_order', '')::integer, 0);
    v_active := COALESCE((v_item->>'is_active')::boolean, true);
    IF v_id IS NULL THEN
      INSERT INTO public.product_variants (
        product_id, variant_name, sku, barcode, attributes, price_override,
        mrp_override, unit, sort_order, is_active, updated_at
      ) VALUES (
        p_product_id, v_name, v_sku, v_barcode, v_attributes, v_price,
        v_mrp, v_unit, v_sort, v_active, now()
      );
    ELSE
      UPDATE public.product_variants SET
        variant_name = v_name, sku = v_sku, barcode = v_barcode,
        attributes = v_attributes, price_override = v_price, mrp_override = v_mrp,
        unit = v_unit, sort_order = v_sort, is_active = v_active, updated_at = now()
      WHERE id = v_id AND product_id = p_product_id;
      IF NOT FOUND THEN
        RAISE EXCEPTION 'Variant changed while saving. Reload and try again.' USING ERRCODE = '40001';
      END IF;
    END IF;
    v_rows := v_rows + 1;
  END LOOP;
  RETURN v_rows;
END;
$$;

CREATE OR REPLACE FUNCTION public.replace_product_media(p_product_id uuid, p_items jsonb)
RETURNS integer
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public
AS $$
DECLARE
  v_rows integer;
  v_item jsonb;
  v_value text;
  v_primary_count integer := 0;
BEGIN
  IF NOT public.has_permission('catalogue.update')
    AND (NOT public.has_permission('catalogue.create') OR EXISTS (SELECT 1 FROM public.product_media WHERE product_id = p_product_id)) THEN
    RAISE EXCEPTION 'Catalogue update permission is required to replace existing product media.' USING ERRCODE = '42501';
  END IF;
  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' THEN
    RAISE EXCEPTION 'Product media must be a JSON array.' USING ERRCODE = '22023';
  END IF;
  IF jsonb_array_length(p_items) > 8 THEN
    RAISE EXCEPTION 'Product media can contain at most 8 images.' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.products WHERE id = p_product_id) THEN
    RAISE EXCEPTION 'Product not found or access denied.' USING ERRCODE = 'P0002';
  END IF;

  -- Validate the entire payload before deleting existing metadata. Explicit
  -- type checks avoid unsafe casts on malformed JSON values.
  FOR v_item IN SELECT elements.item FROM jsonb_array_elements(p_items) AS elements(item)
  LOOP
    IF jsonb_typeof(v_item) <> 'object' THEN
      RAISE EXCEPTION 'Each product media entry must be a JSON object.' USING ERRCODE = '22023';
    END IF;
    v_value := v_item->>'image_url';
    IF v_value IS NULL OR length(v_value) > 2048 OR v_value !~ '^https://' THEN
      RAISE EXCEPTION 'Each product image must have a valid HTTPS URL.' USING ERRCODE = '22023';
    END IF;
    v_value := COALESCE(v_item->>'alt_text', '');
    IF length(v_value) > 500 THEN
      RAISE EXCEPTION 'Product image alt text must be at most 500 characters.' USING ERRCODE = '22023';
    END IF;
    v_value := NULLIF(v_item->>'storage_path', '');
    IF v_value IS NOT NULL AND length(v_value) > 500 THEN
      RAISE EXCEPTION 'Product image storage path is too long.' USING ERRCODE = '22023';
    END IF;
    v_value := NULLIF(v_item->>'mime_type', '');
    IF v_value IS NOT NULL AND v_value NOT IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif') THEN
      RAISE EXCEPTION 'Unsupported product image MIME type.' USING ERRCODE = '22023';
    END IF;
    v_value := NULLIF(v_item->>'file_size_bytes', '');
    IF v_value IS NOT NULL THEN
      IF v_value !~ '^[0-9]{1,8}$' THEN
        RAISE EXCEPTION 'Product image file size is invalid.' USING ERRCODE = '22023';
      END IF;
      IF v_value::bigint > 5242880 THEN
        RAISE EXCEPTION 'Product image file size must not exceed 5 MB.' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_value := NULLIF(v_item->>'width', '');
    IF v_value IS NOT NULL THEN
      IF v_value !~ '^[0-9]{1,5}$' THEN
        RAISE EXCEPTION 'Product image width is invalid.' USING ERRCODE = '22023';
      END IF;
      IF v_value::integer < 1 OR v_value::integer > 10000 THEN
        RAISE EXCEPTION 'Product image width is outside the allowed range.' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_value := NULLIF(v_item->>'height', '');
    IF v_value IS NOT NULL THEN
      IF v_value !~ '^[0-9]{1,5}$' THEN
        RAISE EXCEPTION 'Product image height is invalid.' USING ERRCODE = '22023';
      END IF;
      IF v_value::integer < 1 OR v_value::integer > 10000 THEN
        RAISE EXCEPTION 'Product image height is outside the allowed range.' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_value := NULLIF(v_item->>'sort_order', '');
    IF v_value IS NOT NULL THEN
      IF v_value !~ '^[0-9]{1,6}$' THEN
        RAISE EXCEPTION 'Product image sort order is invalid.' USING ERRCODE = '22023';
      END IF;
      IF v_value::integer > 100000 THEN
        RAISE EXCEPTION 'Product image sort order is outside the allowed range.' USING ERRCODE = '22023';
      END IF;
    END IF;
    IF v_item ? 'is_primary' AND jsonb_typeof(v_item->'is_primary') <> 'boolean' THEN
      RAISE EXCEPTION 'Product image primary flag must be boolean.' USING ERRCODE = '22023';
    END IF;
    IF COALESCE((v_item->>'is_primary')::boolean, false) THEN
      v_primary_count := v_primary_count + 1;
    END IF;
  END LOOP;
  IF v_primary_count > 1 THEN
    RAISE EXCEPTION 'Only one primary product image is allowed.' USING ERRCODE = '22023';
  END IF;

  DELETE FROM public.product_media WHERE product_id = p_product_id;
  INSERT INTO public.product_media (
    product_id, image_url, storage_path, alt_text, mime_type,
    file_size_bytes, width, height, sort_order, is_primary
  )
  SELECT
    p_product_id,
    item->>'image_url',
    NULLIF(item->>'storage_path', ''),
    COALESCE(item->>'alt_text', ''),
    NULLIF(item->>'mime_type', ''),
    NULLIF(item->>'file_size_bytes', '')::bigint,
    NULLIF(item->>'width', '')::integer,
    NULLIF(item->>'height', '')::integer,
    COALESCE(NULLIF(item->>'sort_order', '')::integer, 0),
    COALESCE((item->>'is_primary')::boolean, false)
  FROM jsonb_array_elements(p_items) AS elements(item);
  GET DIAGNOSTICS v_rows = ROW_COUNT;
  RETURN v_rows;
END;
$$;

REVOKE ALL ON FUNCTION public.save_product_collection(uuid, text, text, text, text, text, jsonb, text, integer, uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_product_collection(uuid, text, text, text, text, text, jsonb, text, integer, uuid[]) TO authenticated;
REVOKE ALL ON FUNCTION public.save_product_variants(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.save_product_variants(uuid, jsonb) TO authenticated;
REVOKE ALL ON FUNCTION public.replace_product_media(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.replace_product_media(uuid, jsonb) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
