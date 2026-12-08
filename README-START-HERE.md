# Cake n Gifts — Daily Shop Part 11 conversion

This package is the original Daily Shop Part 11 React application with a food-commerce UI upgrade. All original routes, server functions, 35 SQL migrations, staff permissions, checkout and visual CMS remain. This is not a standalone mock-up.

## Run locally
1. Extract this ZIP. Open the outer folder in VS Code.
2. In `project/`, run `npm ci` on a network-connected machine (Node 22+). Dependencies are intentionally not bundled; the original Windows dependencies cannot run a Linux production build.
3. Copy `project/.env.example` to `project/.env`, and configure a dedicated Cake n Gifts Supabase URL and browser-safe key. Do not reuse the Daily Shop production database or payment account.
4. Run `npm run dev` in the outer folder or `project/`. The Windows launch script also forwards to the original Vite application.
5. Use `/admin/login` and follow `ADMIN_SETUP_GUIDE.md` to configure existing server-side admin authentication. Never put service-role or payment secrets into VITE_ variables.
6. Run `npm run typecheck`, `npm run verify:all-static`, and `npm run build` before deployment.

## Owner configuration before publishing
- Original migrations are preserved, including original seed/default settings; use a fresh project or a separately backed-up staging instance. Confirm Cake n Gifts store settings, address, opening hours, delivery coordinates/radius, fees, inventory, legal text and merchant credentials before taking orders.
- In Admin > Food categories, create matching names from `project/docs/cake-n-gifts-menu-draft.csv`, then use the existing product CSV importer. Prices are from the supplied printed menu, NOT verified current direct-store prices. Draft products must be reviewed and stocked through existing inventory before publication.
- Use the existing media manager and homepage/visual builder to replace any old published Daily Shop theme, hero copy, logos, marketing and category photography. Managed CMS values intentionally override local defaults. Local food imagery is cropped from the provided promotional artwork and is illustrative, not a product-specific photograph.
- Public links to Swiggy, Zomato and Instagram are external only, not an order-sync API. Confirm partner links and merchant address before launch. WhatsApp and email are not verified; configure them only when confirmed.
- Custom cake brief goes through existing Help Centre: sign in, configure, open a new support conversation, review the prefilled message and press Send. It is a quote request, not a priced custom cake checkout. Pizza modifiers and priced cake options require further backend-aware variant/cart work; the original editor is retained but no new modifier pricing is claimed.

## Verification
TypeScript passed. The complete original static verification suite passed after retaining empty placeholder folders and root-level setup docs. Production build blocked in this environment by missing Linux native Rollup dependency in the supplied Windows dependency tree; live Supabase, payments, browser regression and delivery have not been tested. Source references and scope in `project/docs/CAKE-N-GIFTS-UI-UPGRADE.md`.
