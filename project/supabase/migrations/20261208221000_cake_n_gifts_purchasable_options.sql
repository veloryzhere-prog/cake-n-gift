BEGIN;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS option_group text, ADD COLUMN IF NOT EXISTS option_label text;
ALTER TABLE public.products ADD CONSTRAINT cng_product_option_pair CHECK (
 (option_group IS NULL AND option_label IS NULL) OR
 (option_group IS NOT NULL AND option_label IS NOT NULL AND option_group ~ '^[a-z0-9][a-z0-9-]{0,79}$' AND length(btrim(option_label)) BETWEEN 1 AND 80)
);
CREATE INDEX IF NOT EXISTS idx_cng_product_option_group ON public.products(option_group,category_id) WHERE option_group IS NOT NULL;
NOTIFY pgrst, 'reload schema';
COMMIT;
