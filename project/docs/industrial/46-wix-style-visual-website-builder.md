# Part 11 — Visual Website Builder Engine

## Delivered foundation

The new `/admin/website-builder` workspace introduces a separate visual page-document editor alongside the legacy section-based Storefront Studio. It uses the existing versioned CMS draft/review/publication workflow and stores the visual document under `content.builderDocument`, while preserving the existing `content.sections` payload required by the current publication RPC.

### Editor capabilities implemented
- Add visual headings, text, buttons, images, shapes, announcements, ad sliders and product strips.
- Select elements and edit content, layer name, X/Y position, width, height, alignment, text colour and background.
- Drag canvas elements to change their position; reorder layers through the Layers panel.
- Duplicate and delete elements, with a last-element guard.
- Desktop/tablet/mobile canvas sizing presets.
- Global theme background, surface, text, accent, font and corner-radius controls.
- Per-element animation presets, load/scroll/hover/click trigger selection, duration, delay and repeat settings.
- Multiple promotion slides per slider, editable slide headings/subheadings, and manual slide navigation in the editor.
- Draft save through `save_cms_page_draft`; request review through `request_cms_page_review`.
- Published visual documents are read from the exact published CMS revision and rendered on the storefront. Product strips use live catalogue products.
- Reduced-motion CSS support in the storefront renderer.

## Important boundaries

This is a first functional visual-builder foundation, not yet feature parity with Wix Studio. The current AI panel offers deterministic quick commands only. A real generative AI assistant requires a server-side provider integration, authenticated edge endpoint, prompt-to-document schema, validation, preview/diff and approval flow. Do not represent the quick-command panel as connected generative AI.

The current drag interaction positions elements within a fixed canvas; full responsive constraint editing, snapping guides, freeform nested groups, resize handles, z-index management, a multi-track animation timeline, ad scheduling/targeting/analytics integration, reusable symbols, multi-page routing and richer commerce widgets remain follow-on engineering.

## Data safety and publication

The editor retains the existing CMS `sections` array in each draft because the current publication RPC validates and synchronizes those sections to `homepage_sections`. The visual document is additive. The save flow reads the existing homepage sections and sends them unchanged; it does not intentionally clear the legacy homepage. Drafts remain unpublished until the existing review/approval/publish gates are completed.

No migration, customer, order, inventory, payment or product records are deleted or rewritten by this frontend change. No live Supabase deployment is performed by packaging this source.

## Verification

- Existing Part 09–10 static verifier: 47 passed.
- TypeScript/TSX syntax transpilation: 0 syntax diagnostics for changed TSX files.
- Full TypeScript typecheck and production build remain dependent on restoring the repository's missing local type packages/dependencies.
- Browser interactions, responsive device testing and live Supabase publication remain unverified.
