# Cloudflare Workers deployment

Use repository root `/`, production branch `main`, build command `npm run build`, deploy command `npx wrangler deploy`. The root build script installs the exact application lockfile before compiling into `project/dist`. Root `wrangler.jsonc` explicitly declares an assets-only Worker and SPA fallback. No Cloudflare Vite plugin or Vite major upgrade is needed for this deployment mode. For Cloudflare Pages instead, use `project` as root, `npm run build`, output `dist`, and no Workers deploy command.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build-time variables using the dedicated Cake n Gifts project (public client key only). Do not use Daily Shop production credentials or the service-role key. A successful asset deployment does not establish backend readiness. Existing security advisory warnings are separate from the Wrangler auto-configuration failure; review dependency advisories independently.

The CI workflow runs the Wrangler dry-run before Chromium tests. It does not deploy to the Cloudflare account.

## Workers redirect compatibility
The old Pages-style `/* /index.html 200` rule was removed from `project/public/_redirects` because Workers rejected it as an infinite loop (API error 100324). The Wrangler SPA fallback replaces it. Do not reintroduce the catch-all rule. Vite's normal clean build removes stale copies in `dist`; CI rejects a regenerated `_redirects` file before the Wrangler dry-run. Cloudflare Pages also offers its own default SPA fallback when no top-level 404.html is present.

## Blank storefront prevention
The app now checks public backend variables before loading the Supabase-dependent React application. Without valid configuration, the root displays a read-only printed menu, contact details and external merchant links; no backend requests, sign-in, cart or orders are simulated. Import or render errors also show this fallback. Configure `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Workers **Settings → Builds → Build variables and secrets**, not only runtime bindings, and redeploy. Do not reuse the Daily Shop project.
