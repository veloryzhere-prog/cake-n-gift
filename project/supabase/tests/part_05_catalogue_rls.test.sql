BEGIN;
SELECT plan(27);

SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.product_variants'::regclass),
  'product_variants has row-level security enabled'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.product_media'::regclass),
  'product_media has row-level security enabled'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.product_collections'::regclass),
  'product_collections has row-level security enabled'
);
SELECT ok(
  (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.product_collection_items'::regclass),
  'product_collection_items has row-level security enabled'
);

SELECT ok(has_table_privilege('anon', 'public.product_variants', 'SELECT'), 'anon can read public product variants');
SELECT ok(has_table_privilege('anon', 'public.product_media', 'SELECT'), 'anon can read public product media');
SELECT ok(has_table_privilege('anon', 'public.product_collections', 'SELECT'), 'anon can read published collections subject to RLS');
SELECT ok(has_table_privilege('anon', 'public.product_collection_items', 'SELECT'), 'anon can read published collection membership subject to RLS');
SELECT ok(NOT has_table_privilege('anon', 'public.product_variants', 'INSERT'), 'anon cannot insert variants');
SELECT ok(NOT has_table_privilege('anon', 'public.product_media', 'INSERT'), 'anon cannot insert product media');
SELECT ok(NOT has_table_privilege('anon', 'public.product_collections', 'INSERT'), 'anon cannot create collections');
SELECT ok(NOT has_table_privilege('anon', 'public.product_collection_items', 'INSERT'), 'anon cannot change collection membership');

SELECT ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.save_product_collection(uuid,text,text,text,text,text,jsonb,text,integer,uuid[])'::regprocedure),
  'save_product_collection runs as SECURITY INVOKER'
);
SELECT ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.replace_product_media(uuid,jsonb)'::regprocedure),
  'replace_product_media runs as SECURITY INVOKER'
);
SELECT ok(
  (SELECT NOT prosecdef FROM pg_proc WHERE oid = 'public.save_product_variants(uuid,jsonb)'::regprocedure),
  'save_product_variants runs as SECURITY INVOKER'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.save_product_collection(uuid,text,text,text,text,text,jsonb,text,integer,uuid[])', 'EXECUTE'),
  'authenticated can invoke the permission-checked collection RPC'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.save_product_collection(uuid,text,text,text,text,text,jsonb,text,integer,uuid[])', 'EXECUTE'),
  'anon cannot invoke the collection RPC'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.replace_product_media(uuid,jsonb)', 'EXECUTE'),
  'authenticated can invoke the permission-checked media RPC'
);
SELECT ok(
  has_function_privilege('authenticated', 'public.save_product_variants(uuid,jsonb)', 'EXECUTE'),
  'authenticated can invoke the permission-checked variant RPC'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.replace_product_media(uuid,jsonb)', 'EXECUTE'),
  'anon cannot invoke the media RPC'
);
SELECT ok(
  NOT has_function_privilege('anon', 'public.save_product_variants(uuid,jsonb)', 'EXECUTE'),
  'anon cannot invoke the variant RPC'
);

SELECT ok(
  (SELECT prosecdef AND COALESCE(array_to_string(proconfig, ','), '') LIKE '%search_path=""%'
   FROM pg_proc WHERE oid = 'private.prevent_category_parent_cycles()'::regprocedure),
  'category cycle trigger uses a private SECURITY DEFINER with an empty search_path'
);
SELECT ok(
  (SELECT prosecdef AND COALESCE(array_to_string(proconfig, ','), '') LIKE '%search_path=""%'
   FROM pg_proc WHERE oid = 'private.prevent_duplicate_catalogue_identifiers()'::regprocedure),
  'cross-table identifier trigger uses a private SECURITY DEFINER with an empty search_path'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'private.prevent_category_parent_cycles()', 'EXECUTE'),
  'authenticated cannot call the category trigger helper directly'
);
SELECT ok(
  NOT has_function_privilege('authenticated', 'private.prevent_duplicate_catalogue_identifiers()', 'EXECUTE'),
  'authenticated cannot call the identifier trigger helper directly'
);

SELECT ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.categories'::regclass AND tgname = 'categories_parent_cycle_guard' AND NOT tgisinternal),
  'category parent cycle guard trigger is installed'
);
SELECT ok(
  EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.products'::regclass AND tgname = 'products_catalogue_identifier_guard' AND NOT tgisinternal)
  AND EXISTS (SELECT 1 FROM pg_trigger WHERE tgrelid = 'public.product_variants'::regclass AND tgname = 'product_variants_catalogue_identifier_guard' AND NOT tgisinternal),
  'cross-table SKU and barcode guards are installed on products and variants'
);

SELECT * FROM finish();
ROLLBACK;
