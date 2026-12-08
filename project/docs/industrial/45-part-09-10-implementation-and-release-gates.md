# The Daily Shop 2.0 — Parts 09–10 Implementation & Release Gates

Date: 17 November 2026  
Baseline: cumulative Part 08 implemented source archive  
Status: source implementation and static verification complete; live acceptance remains pending

## Implemented

### Part 09 — Marketing and campaigns
- Campaign objective, audience preset, placement, creative alt text and timezone fields.
- Placement registry distinguishes enabled placements from future placements; unsupported placements are disabled rather than represented as operational.
- First-party campaign event recording with UUID idempotency keys.
- Qualified impression and click tracking; secondary placements use a 50% viewability threshold.
- Popup dismissal tracking, including close button, Escape and backdrop.
- Marketing dashboard reports qualified impressions, clicks and CTR when event records exist.
- Campaign creative does not create or authorize discounts; the existing offer/checkout rules remain authoritative.

### Part 10 — Homepage builder and CMS
- One canonical Storefront Studio entry point shared by admin and developer routes.
- Visual desktop/tablet/mobile preview renders the existing Home page in an isolated same-origin preview frame.
- Click-to-select sections and supported text/image fields synchronize with the inspector.
- Allow-listed custom section library, section ordering, visibility, image selection from existing media records, undo/redo and local recovery.
- Draft-first page versioning, review request, publisher approval, publication history and restore-as-new-draft.
- Draft saves, review decisions and publishing use permission-checked database functions.
- Public page resolution follows the published version pointer; draft content is not exposed as the public page.
- Publishing synchronizes the existing homepage section records so the established storefront remains compatible.
- Mobile editor panel switching is provided for section tree, preview and inspector.

## Safety and compatibility decisions
- Additive migration only; historical migrations are retained.
- No production database was modified and no Supabase migration or Edge Function was deployed.
- No real credentials are included; `.env.example` contains placeholders only.
- Checkout pricing, inventory, payment and order authority remain outside the CMS.
- Unsupported campaign placements remain disabled until their storefront renderers exist.

## Verification

- Part 09–10 static verifier: **42 passed, 0 failed**.
- Full cumulative `npm run verify:all-static`: passed.
- Part 09–10 verifier explicitly warns that static checks do not execute SQL, RLS, browser workflows or live campaign attribution.

## Release gates not completed
- Dependency installation was attempted with `npm ci --ignore-scripts --no-audit --no-fund`, but timed out in this environment. The extracted `node_modules` directory did not contain usable Vite/ESLint binaries or React type packages.
- Therefore `npm run typecheck`, `npm run lint`, `npm run build`, and browser-level editor testing are **not claimed as passed**.
- PostgreSQL migration execution, pgTAP execution, RLS role-matrix testing, realtime behavior, and live campaign attribution have not been run against a staging Supabase project.
- Before production: install dependencies in a supported Node environment, run typecheck/lint/build, apply the migration to staging, execute pgTAP, test editor roles (read/manage/publish), validate desktop/tablet/mobile interactions, and verify publish/rollback against the public storefront.

## Important operational note
The archive is a source implementation, not a deployed website. Apply the new migration only after staging backup and review, then deploy the matching frontend build. Do not apply it directly to production without staging acceptance.
