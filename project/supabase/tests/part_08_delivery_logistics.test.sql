BEGIN;
SELECT plan(27);

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_zones'::regclass), 'delivery zones have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_shipments'::regclass), 'shipments have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_tracking_events'::regclass), 'tracking events have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_proofs'::regclass), 'proofs have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.delivery_exceptions'::regclass), 'exceptions have RLS enabled');

SELECT ok(has_table_privilege('anon','public.delivery_zones','SELECT'), 'anonymous customers can read active delivery zones subject to RLS');
SELECT ok(NOT has_table_privilege('anon','public.delivery_zones','INSERT'), 'anonymous customers cannot create delivery zones');
SELECT ok(has_table_privilege('authenticated','public.delivery_shipments','SELECT'), 'authenticated users receive scoped shipment read access');
SELECT ok(NOT has_table_privilege('authenticated','public.delivery_shipments','INSERT'), 'authenticated users cannot directly insert shipments');
SELECT ok(has_table_privilege('authenticated','public.delivery_tracking_events','SELECT'), 'authenticated users receive scoped timeline read access');
SELECT ok(NOT has_table_privilege('authenticated','public.delivery_tracking_events','INSERT'), 'authenticated users cannot directly forge timeline events');
SELECT ok(has_table_privilege('authenticated','public.delivery_proofs','SELECT'), 'staff receive scoped proof read access');
SELECT ok(NOT has_table_privilege('anon','public.delivery_proofs','SELECT'), 'anonymous users cannot read proof-of-delivery records');
SELECT ok(has_table_privilege('authenticated','public.delivery_exceptions','SELECT'), 'staff receive scoped exception read access');
SELECT ok(NOT has_table_privilege('anon','public.delivery_exceptions','SELECT'), 'anonymous users cannot read operational exceptions');

SELECT ok(has_function_privilege('anon','public.delivery_quote_for_postcode(text,numeric)','EXECUTE'), 'anonymous checkout can request a postal-code quote');
SELECT ok(has_function_privilege('authenticated','public.delivery_quote_for_postcode(text,numeric)','EXECUTE'), 'authenticated checkout can request a postal-code quote');
SELECT ok(has_function_privilege('authenticated','public.delivery_create_shipment(uuid,text,text,text,timestamp with time zone,uuid)','EXECUTE'), 'authenticated staff can invoke permission-checked shipment creation');
SELECT ok(NOT has_function_privilege('anon','public.delivery_create_shipment(uuid,text,text,text,timestamp with time zone,uuid)','EXECUTE'), 'anonymous users cannot create shipments');
SELECT ok(has_function_privilege('authenticated','public.delivery_append_tracking_event(uuid,text,text,text,text,boolean,text)','EXECUTE'), 'authenticated staff or assigned drivers can append timeline events');
SELECT ok(NOT has_function_privilege('anon','public.delivery_append_tracking_event(uuid,text,text,text,text,boolean,text)','EXECUTE'), 'anonymous users cannot forge timeline events');
SELECT ok(has_function_privilege('authenticated','public.delivery_report_exception(uuid,text,text)','EXECUTE'), 'authenticated assigned drivers can report exceptions');
SELECT ok(has_function_privilege('authenticated','public.delivery_resolve_exception(uuid,text,text)','EXECUTE'), 'authenticated staff can resolve exceptions');
SELECT ok(has_function_privilege('authenticated','public.delivery_record_proof_of_delivery(uuid,text,text,text,text)','EXECUTE'), 'authenticated assigned drivers can record delivery proof');

SELECT ok((SELECT prosecdef AND COALESCE(array_to_string(proconfig,','),'') LIKE '%search_path=""%'
  FROM pg_proc WHERE oid='public.delivery_create_shipment(uuid,text,text,text,timestamp with time zone,uuid)'::regprocedure), 'shipment creation is SECURITY DEFINER with an empty search_path');
SELECT ok((SELECT prosecdef AND COALESCE(array_to_string(proconfig,','),'') LIKE '%search_path=""%'
  FROM pg_proc WHERE oid='public.delivery_record_proof_of_delivery(uuid,text,text,text,text)'::regprocedure), 'proof recording is SECURITY DEFINER with an empty search_path');
SELECT ok(NOT has_function_privilege('anon','public.delivery_record_proof_of_delivery(uuid,text,text,text,text)','EXECUTE'), 'anonymous users cannot mark orders delivered');

SELECT * FROM finish();
ROLLBACK;
