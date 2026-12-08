# Store operations deployment

## Deploy the Supabase backend

From the project directory, authenticate and link the Supabase CLI to the
intended project. Then apply every pending migration in timestamp order and
deploy the Edge Functions:

```powershell
npx supabase login
npx supabase link --project-ref vgxdfjlqstpbtezxmxtq
npx supabase db push --project-ref vgxdfjlqstpbtezxmxtq
npx supabase functions deploy --project-ref vgxdfjlqstpbtezxmxtq
```

`20261114100000_first_party_commerce_operations.sql` adds the warehouse stock
ledger, product barcodes and cost price, suppliers, purchase orders, partial
goods receipts, manual payment records, transactional order checkout, and
role-checked inventory/payment operations. Applying the migration is required
before the new admin workflows or order checkout can work. Do not mark an
unknown remote migration as applied; verify the Supabase project and migration
history first.

Copy `supabase/.env.example` to `supabase/.env`, fill in the deployment values,
and set them as Supabase secrets. `APP_ORIGIN` must contain the exact production
browser origin and any local development origin:

```powershell
npx supabase secrets set --env-file ./supabase/.env --project-ref vgxdfjlqstpbtezxmxtq
```

Hosted Edge Functions receive `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` from Supabase. Never place the service-role key in
the frontend or commit it. The access-code login functions use their own
validation and are the only functions configured with `verify_jwt = false`.
Use a unique, high-entropy `ADMIN_ACCESS_CODE`; keep it only in ignored local
env files and Supabase secrets.

## Customer authentication, email OTP, and recovery

Customer authentication uses Supabase Auth directly; it does not need a
database migration or an Edge Function. The customer pages support:

- Email and password sign-in.
- Email/password account creation followed by a 6-digit email confirmation
  code. The confirmation email link is also supported.
- Passwordless sign-in by email code for existing accounts.
- Password recovery by signed email link and a dedicated password-reset page.

Configure Supabase Dashboard → **Authentication → URL Configuration**:

1. Set **Site URL** to the canonical production storefront origin, such as
   `https://shop.example.com` (origin only, with no route).
2. Add exact callback URLs to **Redirect URLs**:
   `https://shop.example.com/auth/callback`,
   `http://localhost:5173/auth/callback`,
   `http://localhost:5174/auth/callback`,
   `http://127.0.0.1:5173/auth/callback`, and
   `http://127.0.0.1:5174/auth/callback`. Remove local URLs from the hosted
   project when they are no longer needed; do not use broad production
   wildcards.
3. Under **Authentication → Providers → Email**, allow email signups and enable
   email confirmation. Keep the one-time email code length at 6 digits so it
   matches the verification form.
4. Configure a trusted SMTP provider in the Supabase Dashboard under
   **Project Settings → Authentication → SMTP Settings** and verify its sender
   domain. Supabase's default email service is intended for development and
   cannot accept custom email templates on this free-tier project.
5. Once custom SMTP is configured, deploy the branded confirmation, magic-link,
   and recovery templates stored in `supabase/templates/` by running:

   ```powershell
   supabase config push --project-ref vgxdfjlqstpbtezxmxtq
   ```

   The templates include the OTP and signed-link variables needed by the app.
   Keep OTP expiration and auth rate-limits enabled; never log or share
   verification codes.

The app's `/auth/callback` route supports Supabase confirmation/recovery
redirects, including PKCE sessions and token-hash links. Passwordless login
uses the Supabase `email` OTP type; signup verification uses the `signup` OTP
type. Smoke-test signup, code resend, code verification, sign-in, recovery,
expired/reused links, and redirect destinations in a non-production project
after updating the Dashboard settings. If authentication returns a redirect
URL error, add the exact current storefront origin plus `/auth/callback` to
the hosted project's **Redirect URLs**.

## Current operating workflows

- **Catalog:** product/category creation, price and cost, active status, SKU,
  barcode lookup, and product images use the first-party Supabase tables.
- **Inventory:** warehouse balances are backed by a movement ledger. Adjustments
  require a reason and are audited. Customer orders decrement stock atomically;
  cancellations and rejections restore it once.
- **Purchasing:** staff can maintain suppliers, create purchase orders, receive
  all or part of an order into a warehouse, and inspect remaining quantities.
  Receipts update stock, product cost, and the movement/audit history together.
- **Orders:** checkout verifies prices, coupon eligibility, delivery radius,
  store status, stock, and COD limits on the server. Status changes are checked
  against the lifecycle and staff role.
- **Addresses:** checkout uses the selected address's saved coordinates. If a
  legacy address has no coordinates, confirm the address, capture its location,
  and update it before placing an order.
- **Payments:** staff can record cash, UPI, or card payments only after
  receiving/verifying them. These entries are a manual payment ledger; they do
  not initiate or verify an online gateway charge.
- **Marketing:** apply
  `20261113130000_storefront_marketing_campaigns.sql` for managed announcements,
  homepage ads, offer popups, scheduling, and campaign audit events.

Checkout currently accepts **Cash on Delivery only**. Razorpay/online card and
UPI checkout are not enabled because no gateway order creation, signature
verification, idempotent webhook, refund, or reconciliation integration is
configured. Do not mark an online payment paid based only on a browser response
or a screenshot; use the manual ledger only after the payment is verified.

This work provides store-specific catalog, order, purchasing, inventory, and
payment operations. It is not a full accounting/general-ledger, payroll,
manufacturing, CRM, or enterprise resource planning suite. Those capabilities
need separate scoped implementations and compliance testing.

## Production checks

- Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build`
  before releasing. `npm test` uses Deno for the checkout-coordinate and
  marketplace-metadata regression tests.
- Load the real catalog and set store coordinates, delivery radius, fees,
  minimum order, operating status, and COD limits before accepting orders.
- Configure the production frontend origin and redeploy functions after
  changing secrets.
- Confirm each staff member has the minimum required active role. Inventory,
  purchase, order, and payment mutations run through role-checked operations;
  payment provider credentials, if added later, must stay server-side.
- Test a purchase order with a partial receipt, a barcode lookup, a stock
  adjustment, an order placement, cancellation/restoration, and payment
  recording in a non-production project before launch.
- Supabase project-owner access is required to apply remote migrations and
  deploy functions. Local source changes alone do not update a hosted project.
