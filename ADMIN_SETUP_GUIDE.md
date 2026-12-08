# THE DAILY SHOP 2.0 — Admin Access Setup (Current Part 11 Flow)

This guide matches the current application code. The admin portal is at `/admin`, and the restricted code-entry screen is at `/admin/login`. The older `/auth` checkbox instructions are obsolete.

## 1. Start and open the portal

1. Open the outer `the daily shopmast.11` folder in VS Code.
2. Run `START-DAILY-SHOP.cmd` or run `npm run dev` from the outer folder.
3. Open the Vite URL printed in the terminal, then visit `/admin`.
4. A signed-out visitor is sent to `/admin/login`.

Do not open `index.html` using `file://`; the application must run through Vite or a configured static host.

## 2. Required browser configuration

The Vite app reads only these browser-safe values from `project/.env`:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_PUBLIC_ANON_OR_PUBLISHABLE_KEY
```

Never put a service-role key, database password, or private provider token in a `VITE_` variable.

## 3. Required Supabase database migrations

Admin login and route authorization depend on the staff/access schema. Before testing, inspect migration history in the Supabase Dashboard or with `supabase migration list`. Confirm the project has applied at least the migrations that create `admin_access_attempts`, staff RBAC, and the `get_my_access_context()` RPC, including:

- `20261113121000_production_access_hardening.sql`
- `20261116100000_staff_rbac_and_access_control.sql`

The complete project contains the full historical migration chain. Do not run `db reset` against a database containing real data. If migration history is out of sync, stop and reconcile the migration history with a database backup before applying anything.

## 4. Deploy the `admin-auth` Edge Function and secrets

The current page invokes `supabase.functions.invoke('admin-auth', ...)`. The function must be deployed to the same Supabase project used by `VITE_SUPABASE_URL`.

It requires these server-side environment values:

- `ADMIN_ACCESS_CODE` — the secret entered on `/admin/login`.
- `ADMIN_EMAIL` — the email identity that receives the admin session.
- `SUPABASE_URL` — supplied automatically by Supabase Edge Functions.
- `SUPABASE_SERVICE_ROLE_KEY` — supplied automatically by Supabase Edge Functions; keep it server-side only.
- `APP_ORIGIN` — recommended; set to the exact production origin, for example `https://shop.example.com`.

Set `ADMIN_ACCESS_CODE`, `ADMIN_EMAIL`, and `APP_ORIGIN` in Supabase Dashboard → Edge Functions → Secrets (or with the Supabase CLI). Do not paste these values into chat, source code, or a public repository. Then deploy:

```powershell
cd project
supabase functions deploy admin-auth
```

The function creates or repairs the configured admin staff record only after the correct access code has been verified. It uses the existing staff RBAC mapping; it does not disable route or database authorization.

## 5. Expected access behavior

- Signed out: `/admin` redirects to `/admin/login`.
- Correct admin access code: the function returns a one-time token, Supabase creates a session, then the app returns to `/admin`.
- Verified account with no active staff permission: the app displays an access-denied page; it does not silently send the user to the storefront.
- Missing/unavailable RBAC RPC: the app displays an actionable configuration error and a retry button. No permissions are granted on failure.

## 6. Troubleshooting

**The browser returns 404 on a direct `/admin` refresh**

The package now includes `project/public/_redirects` for Netlify/Cloudflare Pages-compatible SPA fallback and an outer `vercel.json` rewrite. Rebuild and redeploy the `project/dist` output. For another host, configure all application paths to serve `index.html` while keeping real static assets available.

**The admin login says access is not configured / function unavailable**

Confirm `admin-auth` is deployed to the same Supabase project and `ADMIN_ACCESS_CODE` and `ADMIN_EMAIL` exist in that project's Edge Function secrets. Check Edge Function logs. A local `.env` file does not automatically set remote Edge Function secrets.

**After login, access cannot be verified**

Confirm the staff/RBAC migrations are applied and the configured `ADMIN_EMAIL` maps to an active `staff` record with role `admin`. The migration maps legacy `admin` staff to the protected `owner` access role. Check the browser console and Supabase API logs for the RPC error.

**A route loads a blank page or chunk error after deployment**

Run a fresh production build and redeploy the complete `project/dist` directory. Do not deploy an old `dist` folder from a previous build. Clear the browser cache after a new deployment.

## Security reminder

Do not bypass `ProtectedRoute`, remove RLS, expose the service-role key, or hardcode an admin password in frontend code to make the page appear. Those changes would make the application less secure without fixing its backend configuration.
