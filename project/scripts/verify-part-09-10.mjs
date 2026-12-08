import { readFile } from 'node:fs/promises';
import path from 'node:path';

const root = process.cwd();
const read = (file) => readFile(path.join(root, file), 'utf8');
const [migration, studio, home, marketing, campaigns, tests, app] = await Promise.all([
  read('supabase/migrations/20261117200000_part_09_10_growth_storefront_studio.sql'),
  read('src/pages/admin/AdminHomepageBuilder.tsx'),
  read('src/pages/Home.tsx'),
  read('src/pages/admin/AdminMarketing.tsx'),
  read('src/components/StorefrontMarketing.tsx'),
  read('supabase/tests/part_09_10_growth_storefront_studio.test.sql'),
  read('src/App.tsx'),
]);
let passed = 0;
let failed = 0;
function check(condition, label, detail = '') {
  if (condition) { passed += 1; console.log(`PASS ${label}${detail ? ` — ${detail}` : ''}`); }
  else { failed += 1; console.error(`FAIL ${label}${detail ? ` — ${detail}` : ''}`); }
}

check(/^BEGIN;/m.test(migration) && /COMMIT;\s*$/.test(migration), 'Part 09–10 migration is transactional');
check(/CREATE TABLE IF NOT EXISTS public\.cms_pages/.test(migration) && /CREATE TABLE IF NOT EXISTS public\.cms_page_versions/.test(migration), 'Versioned CMS tables exist');
check(/CREATE TABLE IF NOT EXISTS public\.cms_page_reviews/.test(migration) && /CREATE TABLE IF NOT EXISTS public\.cms_publication_events/.test(migration), 'CMS review and publication history exist');
check(/ALTER TABLE public\.cms_page_versions ENABLE ROW LEVEL SECURITY/.test(migration) && /cms_versions_read_staff/.test(migration), 'CMS revisions are protected by RLS');
check(/public\.resolve_published_cms_page/.test(migration) && /GRANT EXECUTE ON FUNCTION public\.resolve_published_cms_page\(text\) TO anon, authenticated/.test(migration), 'Public page resolution exposes only the published pointer');
check(/public\.publish_cms_page_version/.test(migration) && /public\.has_permission\('homepage\.publish'\)/.test(migration), 'Page publication is permission-checked server-side');
check(/public\.review_cms_page_version/.test(migration) && /id=p_version_id AND status='pending_review'/.test(migration) && /v_version\.status <> 'approved'/.test(migration), 'Exact-revision review is required before publishing');
check(/public\.save_cms_page_draft/.test(migration) && /GRANT EXECUTE ON FUNCTION public\.save_cms_page_draft/.test(migration), 'Draft saves use a permission-checked server function');
check(/GRANT SELECT ON TABLE public\.cms_pages, public\.cms_page_versions/.test(migration) && /DROP POLICY IF EXISTS cms_versions_update_staff/.test(migration), 'Browser clients cannot mutate immutable page revisions directly');
check(/homepage_sections SET is_enabled=false/.test(migration) && /ON CONFLICT\(id\) DO UPDATE/.test(migration), 'Publishing synchronizes the existing homepage renderer without dropping legacy rows');
check(/DROP POLICY IF EXISTS \"write_homepage_sections\"/.test(migration) && /REVOKE INSERT, UPDATE, DELETE, TRUNCATE/.test(migration), 'Legacy public homepage reads remain but direct browser writes are revoked');
check(/image_slots target/.test(migration) && /HOME_HERO/.test(migration), 'Published hero creative updates the existing managed image slot');
check(/marketing_placements/.test(migration) && /marketing_campaign_events/.test(migration), 'Marketing placements and first-party campaign events are added');
check(/ALTER TABLE public\.marketing_placements ENABLE ROW LEVEL SECURITY/.test(migration) && /REVOKE ALL ON TABLE public\.marketing_placements FROM PUBLIC, anon, authenticated/.test(migration), 'Internal placement registry is RLS-enabled and not directly exposed');
check(/COALESCE\(o\.placement,'homepage_hero'\) = p_placement/.test(migration), 'Campaign events are bound to the actual campaign placement');
check(/renderer not yet enabled/.test(migration) && /is_enabled = EXCLUDED.is_enabled/.test(migration), 'Unimplemented placements are disabled rather than advertised as live');
check(/ON CONFLICT \(event_key\) DO NOTHING/.test(migration), 'Campaign event writes are idempotent');
check(!/\bDROP\s+TABLE\b/i.test(migration) && !/^\s*TRUNCATE\b/im.test(migration), 'Part 09–10 migration contains no table drops or truncation');

check(/Storefront Studio/.test(studio) && /Page structure/.test(studio), 'Canonical visual Storefront Studio shell exists');
check(/setDevice\('desktop'\)/.test(studio) && /setDevice\('tablet'\)/.test(studio) && /setDevice\('mobile'\)/.test(studio), 'Desktop, tablet and mobile preview controls exist');
check(/iframe/.test(studio) && /src="\/studio-preview"/.test(studio) && /sendPreviewState/.test(studio), 'Canvas renders the actual storefront component tree in an isolated preview frame');
check(/tds:studio-preview:selected/.test(home) && /tds:studio-preview:update/.test(home) && /previewFrameRef/.test(studio), 'Preview and inspector stay synchronized for click-to-edit draft changes');
check(/Add a section/.test(studio) && /builtinSectionTypes/.test(studio), 'Allow-listed section library can add new blocks');
check(/Choose from media library/.test(studio) && /image_slots/.test(studio), 'Image slot media picker is wired to the existing media library records');
check(/cms_page_versions/.test(studio) && /Restore as draft/.test(studio), 'Page version history and restore-as-new-draft workflow exist');
check(/currentWork = pageVersions\.find/.test(studio) && /'pending_review','approved'/.test(studio), 'Pending and approved revisions can be resumed after leaving the editor');
check(/setMobilePanel\('inspector'\)/.test(studio) && /Editor panels/.test(studio), 'Narrow-screen editor panels switch between sections, preview and inspector');
check(studio.includes("canPublish && ['pending_review','approved'].includes(versionStatus)") && studio.includes('Restoring a version requires homepage.manage.'), 'Publisher-only roles can publish reviewed revisions without gaining edit controls');
check(/request_cms_page_review/.test(studio) && /review_cms_page_version/.test(studio) && /publish_cms_page_version/.test(studio), 'Save, review, approval and publish actions use backend contracts');
check(studio.includes('disabled={!canEdit || !undoStack.length}') && studio.includes('disabled={!canEdit || !redoStack.length}') && studio.includes('canEdit && <button onClick={() => restoreVersion(version)}'), 'Read-only users cannot change a draft through undo, redo or version restore');
check(/Your live homepage is unchanged/.test(studio) && /Draft changes never update the live site automatically/.test(studio), 'Draft isolation is communicated in the editor');
check(/style=\{\{ order: sectionOrder/.test(home) && /customSections\.map/.test(home) && /activeHeroImageUrl/.test(home), 'Storefront renders saved section order, custom sections and draft hero media');
check(/inspectorTab === 'motion'/.test(studio) && /updateMotion/.test(studio), 'Storefront Studio includes a dedicated animation inspector with saved settings');
check(/Animation timeline/.test(studio) && /Preview selected track/.test(studio), 'Animation timeline exposes per-section tracks and preview action');
check(/animationDuration/.test(home) && /animationDelay/.test(home) && /animationIterationCount/.test(home), 'Published storefront applies saved motion timing and repeat settings');
check(/IntersectionObserver/.test(home) && /data-cms-motion-trigger/.test(home), 'Scroll-triggered motion starts when a section enters view');
check(/prefers-reduced-motion:reduce/.test(home) && /tds:studio-preview:replay/.test(home), 'Motion preview supports replay and reduced-motion accessibility');
check(/homepage_secondary/.test(marketing) && /Campaign goal/.test(marketing), 'Campaign workspace includes supported placement and objective controls');
check(/record_marketing_campaign_event/.test(campaigns) && /intersectionRatio >= 0\.5/.test(campaigns), 'Qualified campaign impression and click events are recorded');
check(/observeSecondaryImpression/.test(campaigns) && /homepage_secondary/.test(campaigns), 'Secondary campaign impressions are counted only after viewability threshold');
check(/audience_rules\?\.preset/.test(campaigns) && /first_order_shoppers/.test(campaigns) && /status', 'Delivered'/.test(campaigns), 'On-site visitor, signed-in customer and first-order audience presets are enforced');
check(/marketing_campaign_events/.test(marketing) && /Click-through rate/.test(marketing), 'Marketing dashboard reports qualified impressions, clicks and CTR when event data is available');
check(/path="homepage" element=\{<PermissionGate permission="homepage.read"><AdminHomepageBuilder \/><\/PermissionGate>\}/.test(app), 'Developer and admin entry points use the same canonical Storefront Studio component');
check(/SELECT plan\(28\)/.test(tests) && /publish_cms_page_version/.test(tests) && /save_cms_page_draft/.test(tests) && /cannot directly change the live homepage/.test(tests), 'pgTAP coverage protects the versioned homepage publication boundary');
check(campaigns.indexOf("if (pathname === '/studio-preview') return null;") > campaigns.lastIndexOf('useEffect('), 'Studio preview suppression does not change React hook order');
check(/xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx/.test(campaigns), 'Campaign event IDs remain valid UUIDs in fallback browsers');
check(/trackCampaignEvent\(popup, 'dismiss'\)/.test(campaigns), 'Popup dismissal is tracked for Escape, close button and backdrop dismissal');

console.log(`\nPart 09–10 verification: ${passed} passed, ${failed} failed.`);
console.log('LIMITATION: static source checks do not execute Supabase SQL, RLS policies, browser flows or live campaign attribution.');
if (failed) process.exitCode = 1;
