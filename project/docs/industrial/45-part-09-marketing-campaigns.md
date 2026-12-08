# Part 09 — Marketing, Campaigns and Storefront Promotion

**Project:** THE DAILY SHOP 2.0  
**Parent:** VELORYZ Industrial Project 01  
**Baseline:** cumulative Part 08 source archive  
**Migration:** `supabase/migrations/20261117200000_part_09_10_growth_storefront_studio.sql`

## 1. Delivered in this source increment

Part 09 extends the existing `offers`-backed marketing workspace additively. It does not replace the current offer/coupon engine or change product prices.

- The campaign editor exposes a campaign goal, supported placement, on-site audience preset, creative alt text, desktop/mobile image fields, CTA, priority, schedule, popup frequency and active/draft state.
- Initial rendered campaign placements are homepage hero, homepage secondary, announcement bar and popup. The placement registry also records category, sponsored-product, collection and video placements as disabled until their storefront renderers exist.
- Audience presets include all visitors, new visitors, signed-in existing customers and signed-in first-order shoppers. First-order audience checks use the existing `orders` table and fail closed if the check is unavailable.
- Hero carousel has manual navigation, pause/resume, touch swipe, focus/hover pause and reduced-motion handling.
- Popup controls use the existing frequency policy and have close/dismiss controls; checkout routes are not targeted.
- First-party event RPC records impression, click and dismiss events with an idempotency key, a bounded session key and the campaign's actual configured placement.
- The admin workspace shows 30-day qualified impressions, clicks and CTR when the new event table is available. It explicitly shows unavailable metrics when migration/access is missing.

## 2. Discount ownership boundary

Campaign creative and campaign copy are presentation only. The campaign form labels the display copy as informational. It does not create a coupon, alter an offer rule, write product price, or authorise a checkout discount. Real eligibility and savings remain owned by the existing offers/coupons and checkout validation paths. Do not treat a banner headline or free-text “offer text” as proof that a customer qualifies for a discount.

## 3. Compatibility and persistence

- Existing `offers` rows and the current admin marketing route are retained.
- `objective`, `audience_rules`, `creative_alt_text` and `timezone` are additive offer columns.
- Campaign placement/event records are additive. Event writes use `record_marketing_campaign_event`; direct anonymous event-table inserts are revoked.
- The placement registry is RLS-enabled and not exposed for direct browser reads/writes.
- No email/SMS/push provider is claimed as configured by this workstream.

## 4. Current boundaries / remaining work

The current campaign UI is a guided editor but is not yet the full six-step campaign wizard from the blueprint. A complete immutable campaign-version/review/approval/scheduled-publish state machine is not yet implemented; legacy campaign activation still uses the existing `offers.is_active` workflow. Audience targeting is limited to the four named presets. The analytics increment covers qualified impression/click/dismiss events; add-to-cart, purchase, refund, redemption attribution, spend/ROAS, cohort reporting and experiments are not yet wired end-to-end. The secondary banner is rendered, but impression instrumentation and broader placement renderers remain follow-up work. Channel consent, sending, unsubscribe and suppression are not implemented because no provider is configured.

Do not describe this increment as full-funnel campaign attribution or as a production-deployed advertising system.
