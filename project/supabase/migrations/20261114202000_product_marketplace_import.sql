-- Store an image gallery and source link without changing existing product data.
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS images text[] NOT NULL DEFAULT '{}',
  ADD COLUMN IF NOT EXISTS source_url text;

UPDATE public.products
SET images = ARRAY[NULLIF(btrim(image), '')]
WHERE image IS NOT NULL
  AND btrim(image) <> ''
  AND cardinality(images) = 0;

NOTIFY pgrst, 'reload schema';
