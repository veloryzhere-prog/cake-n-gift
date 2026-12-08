# Parts 09–10 — Verification Record and Release Gates

**Source baseline:** `THE_DAILY_SHOP_2_0_PART_08_IMPLEMENTED_SOURCE.zip`  
**Implementation migration:** `20261117200000_part_09_10_growth_storefront_studio.sql`  
**pgTAP source:** `supabase/tests/part_09_10_growth_storefront_studio.test.sql`

## 1. Source-level checks completed

- `npm run verify:part9-10`: 38 checks passed, 0 failed.
- `npm run verify:all-static`: cumulative source verification passed through Parts 01–10.
- TypeScript/TSX parser pass: 127 `.ts`/`.tsx` files checked, 0 syntax parse errors.
- The Part 09–10 verifier checks the canonical editor route, preview bridge, draft/review/publish contracts, migration safety, campaign targeting and event recording source contracts.

These are source/static checks. They are not proof of browser correctness, PostgreSQL behaviour, live RLS isolation or release acceptance.

## 2. Environment blockers observed in the working container

- `npm run build` could not start: `vite: not found`.
- `npm run lint` could not start: `eslint: not found`.
- `npm run typecheck` could not complete because the unpacked `node_modules` tree contains empty/missing type-package directories (including React/Babel/ESTree definitions).
- The container runtime is Node 22.16.0. The locked `@zxing/library@0.23.0` package declares Node `>=24.0.0`; use a Node 24+ environment for a dependency-backed install/check before release.
- PostgreSQL and Supabase CLI executables are not available in the container; the Part 09–10 pgTAP file was not executed.

## 3. Required staging acceptance before deployment

1. Back up the staging database and inspect the complete remote migration history. Do not blindly run the migration against production.
2. Apply the full migration chain in order to a disposable/staging Supabase project, including `20261117200000_part_09_10_growth_storefront_studio.sql`.
3. Run `supabase test db` (or the project's approved pgTAP runner) and inspect every result from `part_09_10_growth_storefront_studio.test.sql`.
4. Test with real staff JWTs for content editor, reviewer/publisher, analyst, ordinary customer and anonymous visitor. Verify that the old `homepage_sections` direct-write path is denied to browser roles while public reads continue to work.
5. Browser-test the editor at 360, 390, 768, 1024 and 1440 CSS px: section selection, text editing, hero image changes, section ordering, hidden sections, draft isolation, recovery, history restore, request review, rejection, approval, publish and refresh.
6. Verify public homepage output and cache behaviour before/after publication; verify that rejected/failed publish attempts leave the previous live version intact.
7. Test campaign placement, schedules, audience presets, popup frequency, reduced motion, alt text, invalid URLs, event deduplication, click-through reporting and all checkout/coupon boundaries.
8. Install dependencies in a Node 24+ environment, then run `npm ci`, `npm run typecheck`, `npm run lint`, `npm run build`, `npm run verify:all-static` and relevant browser tests.
9. Deploy the database migration only after approval; do not claim provider-based email/SMS/push, revenue attribution or additional placement renderers until separately implemented and verified.

## 4. Production status

This archive is an implemented source increment, not a production deployment. No hosted Supabase database was changed, no migration was executed, no Edge Function deployment was performed, and no external marketing provider was configured during this work.
