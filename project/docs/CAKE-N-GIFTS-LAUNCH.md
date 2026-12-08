# Cake n Gifts launch configuration

Use a dedicated Supabase project; never connect the Daily Shop production database. Apply all migrations, then manually run `supabase/seed-cake-n-gifts.sql` on the empty dedicated database. It adds 38 printed-menu draft products with zero stock, nine food categories and three paused campaign templates. Confirm each price, image, inventory balance and publish permissions before enabling ordering. Configure coordinates, radius, hours, support email, WhatsApp, payment provider and delivery staff in the existing admin modules. Swiggy and Zomato are external links, not synchronized orders.

## Advanced products
Use the existing catalogue variant editor for internal option records. Purchasable size and flavour groups are now supported using separate product SKUs with their own server-authoritative price and stock. In Admin Products, set a shared option group slug and each product's option label. The customer product-detail picker switches to the selected real SKU; no checkout price override is used. The existing checkout does not yet support independently priced variant IDs or toppings. Do not enable client-only surcharge calculations. Custom cake quotes use the existing authenticated help flow. Additional checkout, order-line and inventory integration is required for true modifiers.

## Security
Rotate any deployed credentials matching previously committed example values and remove genuine secrets from Git history. Do not commit .env files.

## Verification
Run npm ci, npm run typecheck, npm run build and npm run verify:all-static in project/. Run browser and staging payment tests before deployment. No production database has been modified by this commit.

## Launch safety
The guarded first-time seed replaces known legacy homepage and image defaults and keeps direct ordering and unconfigured payment flags disabled. The store owner must review menu stock, rates, policies, hours, delivery settings and payment method before explicitly opening the shop. The admin readiness panel reads actual configuration and counts; it is not a substitute for integration and transaction testing. Re-running the seed does not reset published operational switches after the first brand conversion.
