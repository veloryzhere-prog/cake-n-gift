BEGIN;
SELECT plan(28);

SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.cms_pages'::regclass), 'CMS pages have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.cms_page_versions'::regclass), 'CMS page versions have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.cms_page_reviews'::regclass), 'CMS page reviews have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.cms_publication_events'::regclass), 'CMS publication events have RLS enabled');

SELECT ok(NOT has_table_privilege('anon','public.cms_pages','SELECT'), 'anonymous users cannot read CMS page records directly');
SELECT ok(NOT has_table_privilege('anon','public.cms_page_versions','SELECT'), 'anonymous users cannot read drafts or revision history');
SELECT ok(has_table_privilege('authenticated','public.cms_pages','SELECT'), 'authorized staff can read CMS page records subject to RLS');
SELECT ok(has_table_privilege('authenticated','public.cms_page_versions','SELECT'), 'authorized staff can read revisions subject to RLS');

SELECT ok(has_function_privilege('anon','public.resolve_published_cms_page(text)','EXECUTE'), 'anonymous storefront can resolve the published page only');
SELECT ok(has_function_privilege('authenticated','public.resolve_published_cms_page(text)','EXECUTE'), 'authenticated storefront can resolve the published page');
SELECT ok(NOT has_function_privilege('anon','public.publish_cms_page_version(uuid,uuid)','EXECUTE'), 'anonymous visitors cannot publish pages');
SELECT ok(has_function_privilege('authenticated','public.publish_cms_page_version(uuid,uuid)','EXECUTE'), 'authenticated staff can call the permission-checked publisher');
SELECT ok(has_function_privilege('authenticated','public.save_cms_page_draft(uuid,uuid,jsonb,jsonb,text)','EXECUTE'), 'content editors can save drafts through the permission-checked RPC');
SELECT ok(NOT has_table_privilege('authenticated','public.cms_page_versions','UPDATE'), 'browser clients cannot alter immutable page versions directly');
SELECT ok(has_table_privilege('anon','public.homepage_sections','SELECT'), 'anonymous storefront keeps read access to the published compatibility view');
SELECT ok(NOT has_table_privilege('anon','public.homepage_sections','UPDATE'), 'anonymous clients cannot directly change the live homepage');
SELECT ok(NOT has_table_privilege('authenticated','public.homepage_sections','UPDATE'), 'authenticated browser clients cannot bypass versioned homepage publication');
SELECT ok(has_function_privilege('authenticated','public.request_cms_page_review(uuid,text)','EXECUTE'), 'content editors can submit a page revision for review');
SELECT ok(has_function_privilege('authenticated','public.review_cms_page_version(uuid,text,text)','EXECUTE'), 'authorized publishers can review the exact submitted version');

SELECT ok(EXISTS(SELECT 1 FROM public.cms_pages WHERE page_key='home' AND slug='/'), 'canonical homepage page identity is seeded');
SELECT ok((SELECT count(*) >= 4 FROM public.marketing_placements WHERE is_enabled), 'currently rendered marketing placements are enabled');
SELECT ok((SELECT count(*) >= 3 FROM public.marketing_placements WHERE NOT is_enabled), 'placements without storefront renderers remain disabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.marketing_campaign_events'::regclass), 'campaign analytics events have RLS enabled');
SELECT ok((SELECT relrowsecurity FROM pg_class WHERE oid='public.marketing_placements'::regclass), 'marketing placement registry has RLS enabled');
SELECT ok(NOT has_table_privilege('anon','public.marketing_placements','SELECT'), 'anonymous users cannot directly inspect internal placement registry');
SELECT ok(has_function_privilege('anon','public.record_marketing_campaign_event(uuid,uuid,text,text,text,jsonb)','EXECUTE'), 'storefront can record a validated first-party campaign event');
SELECT ok(NOT has_table_privilege('anon','public.marketing_campaign_events','INSERT'), 'anonymous users cannot directly forge campaign events');
SELECT ok((SELECT convalidated FROM pg_constraint WHERE conname='cms_page_versions_status'), 'CMS version lifecycle constraint is validated');

SELECT * FROM finish();
ROLLBACK;
