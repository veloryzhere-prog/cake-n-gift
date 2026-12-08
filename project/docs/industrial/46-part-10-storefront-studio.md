# Part 10 — Visual Storefront Studio and Homepage CMS

**Project:** THE DAILY SHOP 2.0  
**Parent:** VELORYZ Industrial Project 01  
**Baseline:** cumulative Part 08 source archive  
**Migration:** `supabase/migrations/20261117200000_part_09_10_growth_storefront_studio.sql`

## 1. Delivered editor experience

The canonical editor is **Storefront Studio**. Both `/admin/homepage` and `/developer/homepage` route to the same `AdminHomepageBuilder` component; there is no separate active developer save system.

The desktop workspace has a left section tree, a live storefront canvas and a right property inspector. Narrow layouts switch between Sections, Preview and Edit panels instead of squeezing the three columns together.

Included editing controls:

- Select a section from the tree or click a section/text element in the preview to select it in the inspector.
- Reorder sections with accessible move-up/move-down actions; hide/show sections and remove custom sections.
- Add allow-listed Image & Text, Text Content, Service Benefits and FAQ-highlight blocks.
- Edit section name, heading, subtitle, description, CTA label/destination, image, alt text, visibility and safe theme/layout presets.
- Choose an existing image-slot asset using the media picker and retain its alt text.
- Preview desktop, tablet and mobile widths against the real `Home` component in a same-origin preview iframe. Draft section state is transferred to that frame; it does not write to public rows.
- Undo/redo changes in the current editor session, retain recoverable local draft changes, and restore a historic revision as a new editable draft.
- Save, request review, approve and publish through permission-checked database functions. The previous published revision remains in history.

## 2. Draft and publication boundaries

The migration introduces `cms_pages`, `cms_page_versions`, `cms_page_reviews` and `cms_publication_events`. The homepage uses a versioned content snapshot. The editor's writes call `save_cms_page_draft`; review/approval/publish use the corresponding RPCs. Publication requires `homepage.publish` and an approved exact revision.

The legacy `homepage_sections` table remains the storefront compatibility read model. Anonymous/authenticated clients retain read access, but the old broad write policy and direct DML grants are removed. The publisher synchronizes the existing renderer within the same database transaction as the CMS publication pointer update. Existing rows and historical migrations are preserved; the migration contains no table drop or truncation.

The preview uses the real storefront route at `/studio-preview`. The iframe receives draft state through same-origin `postMessage`, while public visitors continue to see published compatibility rows only. Storefront Marketing popups/announcement overlays are suppressed inside this editor preview.

## 3. Safety model

- Page sections use a versioned JSON payload and a code-owned allow-list. Unknown section types and malformed content are rejected at publish time.
- Destination URLs are restricted to internal paths or HTTPS URLs; section identifiers and copy lengths are bounded.
- Draft/version/review/publication tables are RLS-enabled. Browser clients cannot directly mutate CMS versions, reviews or published pointers.
- Publish/approval checks are performed server-side. Draft saving does not change live homepage content.
- Arbitrary HTML, script, CSS, SQL or external iframe markup is not supported.

## 4. Current boundaries / remaining work

The implemented editor currently targets the homepage. It is not yet a full multi-page Wix-like site builder for About, Contact, FAQ, Delivery, legal/policy pages, navigation and footer menus. The section tree currently reorders through move controls rather than pointer drag-and-drop. The media picker selects existing image-slot assets; a visual crop/focal-point editor, new upload workflow, independent mobile image editor, SEO editor, publish scheduler and side-by-side version diff are not yet implemented. The current new FAQ block is a safe content card, not a full data-driven FAQ accordion. Additional block types still require code registration and a deployment.

The `resolve_published_cms_page` public RPC is available as a version-aware read contract, while the current homepage renderer remains compatible through the atomically synchronized `homepage_sections` view. Future content-page work should add renderers and route integrations before enabling page records for public publication.
