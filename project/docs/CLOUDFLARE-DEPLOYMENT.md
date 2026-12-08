# Cloudflare Workers deployment

Use repository root `/`, production branch `main`, build command `npm run build`, deploy command `npx wrangler deploy`. The root build script installs the exact application lockfile before compiling into `project/dist`. Root `wrangler.jsonc` explicitly declares an assets-only Worker and SPA fallback. No Cloudflare Vite plugin or Vite major upgrade is needed for this deployment mode. For Cloudflare Pages instead, use `project` as root, `npm run build`, output `dist`, and no Workers deploy command.

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` as build-time variables using the dedicated Cake n Gifts project (public client key only). Do not use Daily Shop production credentials or the service-role key. A successful asset deployment does not establish backend readiness. Existing security advisory warnings are separate from the Wrangler auto-configuration failure; review dependency advisories independently.

The CI workflow runs the Wrangler dry-run before Chromium tests. It does not deploy to the Cloudflare account.
