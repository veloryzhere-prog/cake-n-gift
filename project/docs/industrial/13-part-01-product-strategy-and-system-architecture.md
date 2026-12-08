# Part 01 — Product Strategy and System Architecture

**Project:** VELORYZ Industrial Project 01 — The Daily Shop 2.0  
**Architecture baseline:** Existing repository extracted from `the daily shopmast.11.rar` and carried forward in the latest integrated admin/operations source snapshot  
**Business model:** Inventory-owned retail  
**Fulfilment model:** Hybrid (internal operations + configured third-party provider; customer pickup only if explicitly enabled)  
**Implementation priority:** Admin-first  
**Part status:** Architecture specification completed from static source inspection; business approvals and live-environment validation remain open

---

## 1. Purpose and scope

Part 01 defines how The Daily Shop operates as a business, how its software domains are separated, which application components own each responsibility, how data moves between them, and which contracts must remain stable as the project is expanded.

It is an architecture and product-strategy part. It does **not** authorize a database rewrite, a live migration, provider activation, or production deployment. Those belong to later implementation and release gates.

The governing rule is to **strengthen and integrate the existing application**. Existing pages, tables, migrations, RPCs, Edge Functions, roles, customer journeys and earlier industrial workstreams remain in scope. Existing functionality must be inspected and preserved before it is extended.

### Part 01 work packages

| ID | Work package | Output | Status |
|---|---|---|---|
| 01.1 | Business model | Operating model, scope and non-goals | Defined; business confirmations listed in §12 |
| 01.2 | Business roles | Current roles and target responsibility model | Current state mapped; target permissions require Part 03 |
| 01.3 | Domain architecture | Domain boundaries, owners and dependencies | Defined |
| 01.4 | Application architecture | Current containers and target boundaries | Defined |
| 01.5 | Domain contracts | Data, API, transaction, event and error contracts | Defined as current/target contracts |
| 01.6 | Architecture documentation | Context, container, flow, ownership, decision and risk records | Produced in companion documents |

## 2. Product vision

The Daily Shop 2.0 is an inventory-owned retail commerce platform with an integrated operational control centre. It combines:

1. A customer shopping experience for discovery, cart, checkout, order history and support.
2. A central administration experience for catalogue, pricing, inventory, purchasing, orders, fulfilment, marketing, customers, finance and system settings.
3. Staff workspaces for store operations and delivery.
4. A transaction foundation that keeps prices, payments, orders, inventory and refunds consistent.
5. A merchandising and marketing layer that controls the public storefront through managed content and campaigns.
6. Business reporting that derives from real operational records rather than manually entered dashboard totals.

The intended customer experience takes cues from high-quality quick-commerce products: fast product discovery, simple category navigation, visible availability, low-friction cart interactions and a clear checkout. The Daily Shop must use its own brand identity and original layout.

The intended admin experience is a professional retail operating system: task-oriented workspaces, strong data tables, contextual detail panels, operational queues, approvals, change history and role-specific dashboards. VELORI's quality bar for visual hierarchy, responsiveness and motion is a reference, not a source of copied components or branding.

## 3. Locked business model

### 3.1 Inventory-owned retail

The Daily Shop is the merchant of record for its own catalogue and owned stock in the initial architecture. It controls product publication, prices, purchasing, stock, customer order acceptance, refunds and customer service.

This decision means the initial product model is not a third-party seller marketplace. Seller onboarding, seller commissions, seller settlements, seller-level permissions and marketplace dispute operations are out of initial scope unless a later business decision changes the model.

### 3.2 Hybrid fulfilment

The platform must support two fulfilment channels behind a common operational model:

- **Internal fulfilment:** Daily Shop staff pick, pack, dispatch and complete delivery using the current staff/delivery workflow.
- **Third-party fulfilment:** an approved external provider receives a delivery job after the store has prepared the order, and reports delivery lifecycle updates through a provider adapter.

Store pickup is an optional channel. It must remain disabled unless the business confirms that pickup is offered and the store has a working pickup process.

### 3.3 Inventory topology

The existing schema has `warehouses`, `inventory_balances` and `inventory_movements`, and the latest source adds `order_stock_reservations`. The target architecture is multi-location-capable, but the first operational rollout may use one active default warehouse (the existing migration seeds `Main Store`).

The existence of warehouse tables does not prove that multiple physical locations are currently operated. Additional warehouse activation must require actual business setup, stock opening balances, service zones and fulfilment routing.

### 3.4 Business scope and non-goals

**In initial scope**
- Owned products and inventory.
- Direct customer orders.
- POS orders as a separate order channel.
- Internal fulfilment.
- Provider-independent third-party delivery integration.
- Optional, explicitly configured pickup.
- Product and category management.
- Supplier purchasing and goods receipt.
- Offers, coupons and advertising campaigns.
- Customer service, reviews and support.
- Payment recording and provider integration when enabled.

**Not in initial scope**
- Multiple independent marketplace sellers.
- Seller commission and payout settlement.
- Automated dynamic pricing.
- Unverified instant-delivery promises.
- Fleet telematics or driver GPS tracking without a real provider/device integration.
- AI demand forecasting before reliable sales and stock history exists.

## 4. Business actors and responsibility model

### 4.1 External actors

| Actor | Primary need | System interaction |
|---|---|---|
| Customer | Discover and buy products; manage orders and support | Storefront, account, cart, checkout, order tracking |
| Internal delivery staff | Receive and complete assigned deliveries | Delivery portal and assigned-order functions |
| Third-party delivery provider | Accept and update delivery tasks | Provider adapter and authenticated webhook/API |
| Payment provider | Authorize/capture/refund transactions | Server-side payment adapter and signed webhook |
| Notification provider | Deliver configured customer/staff messages | Server-side notification adapter |
| Supplier | Supply stock against purchase orders | Supplier records, purchase orders and goods receipts; portal not currently established |

### 4.2 Internal business roles

The current project stores fixed staff roles in `public.staff`. The current values observed in source/migrations are `admin`, `manager`, `delivery`, `staff`, `billing` and `developer`.

The following responsibility model is the **target business model**, not a claim that all these permissions are already implemented:

| Target role | Responsibility | Target scope |
|---|---|---|
| Owner | Business governance | All business domains and privileged approvals |
| System administrator | Technical and platform administration | Environments, integrations, security configuration; no automatic finance authority unless granted |
| Catalogue manager | Product information and publication | Products, variants, categories, brands and media |
| Inventory manager | Stock integrity | Balances, counts, movements, adjustments and transfers |
| Procurement manager | Supplier purchasing | Suppliers, requisitions, purchase orders and receipts |
| Order manager | Customer order operations | Order review, status and permitted cancellation actions |
| Fulfilment manager | Picking, packing and dispatch | Fulfilment tasks and delivery allocation |
| Marketing manager | Public merchandising | Campaigns, creatives, pop-ups, offers and homepage content |
| Customer support | Customer cases | Customer lookup and constrained support/order actions |
| Finance manager | Financial control | Payments, reconciliation, refunds and reports |
| Analyst | Business reporting | Read-only, privacy-filtered analytics |
| Delivery staff | Assigned delivery work | Assigned jobs and own delivery profile only |

Part 03 must convert this responsibility model into database-enforced permissions. Until then, the application must preserve the existing fixed-role boundary and must not expose manager/specialist workspaces based only on frontend role labels.

## 5. Repository baseline: current architecture facts

This section distinguishes inspected facts from target recommendations.

### 5.1 Technology and runtime

| Layer | Current repository implementation |
|---|---|
| UI | React 18 + TypeScript |
| Build/dev server | Vite 5 |
| Routing | React Router 7 |
| Styling | Tailwind CSS 3 + `src/index.css` design tokens |
| Motion | Framer Motion 13 |
| Icons | `lucide-react` |
| Client SDK | `@supabase/supabase-js` |
| Identity | Supabase Auth |
| Database | Supabase PostgreSQL via PostgREST and SQL RPCs |
| Server-side functions | Supabase Edge Functions on Deno |
| File storage | Supabase Storage; existing `media` bucket referenced by admin media tools |
| Schema delivery | Ordered SQL files under `supabase/migrations/` |
| Test tooling | Deno test command plus Node static verification scripts |

The repository package name remains a generic Vite starter identifier. That is metadata housekeeping, not a change to the runtime architecture.

### 5.2 Application surfaces and route boundaries

The application is one React SPA, not multiple separately deployed frontend applications. `src/App.tsx` defines these route groups:

- **Storefront:** `/`, `/products`, `/products/:id`, `/category/:slug`, `/offers`, `/search`, `/checkout`, `/order-success`, `/orders`, `/orders/:id`, `/wishlist`, `/account`, `/addresses`, authentication, help, contact and policy routes.
- **Admin:** `/admin` with orders, POS, products, categories, inventory, purchasing, customers, offers, marketing, coupons, delivery, reviews, analytics, staff, settings, homepage and media routes.
- **Delivery:** `/delivery` with login, orders/dashboard and profile.
- **Developer control centre:** `/developer` with dashboard, homepage/content/media controls, feature manager, health, settings, documentation, audit, roadmap, orders and analytics.

The developer control centre is an existing technical administration surface. It must not be confused with the business owner/admin workspace. Part 03/04 must define its boundary and avoid duplicate sources of truth for public content or operational data.

### 5.3 Current backend boundary

Current architecture is a **Supabase-backed modular SPA**:

- Browser components use the Supabase client for public reads, customer-owned data and selected authenticated management operations under RLS.
- Supabase Edge Functions handle privileged flows such as authentication entry points, order placement, order assignment, cancellation, staff creation, order status transitions, delivery/billing data retrieval, metadata fetch, WhatsApp sending and reservation expiry.
- PostgreSQL functions/RPCs own transaction-sensitive operations such as order creation, POS sales, stock allocation, reservation transitions and order state changes.
- Supabase Storage hosts existing media assets.

There is no separately deployed general-purpose application API/BFF in the inspected repository. Do not create a second backend stack without a documented need. New business-critical mutations should use a clear server/RPC boundary, with RLS retained as defense in depth.

### 5.4 Current configuration and environment facts

- `.env.example` contains placeholders for the public Supabase URL and anon/publishable key, plus an optional public WhatsApp contact number.
- WhatsApp provider URL/token are documented as server-side Edge Function secrets, not `VITE_` variables.
- `supabase/config.toml` includes a `project_id` value and local Auth redirect configuration.
- A placeholder `.env.example` and local CLI configuration do not prove which live production Supabase project or website domain is authoritative.
- Production hostname, live database target, payment provider credentials and third-party delivery provider credentials remain unverified in this audit.

### 5.5 Existing backend functions

The current extracted source contains these 12 deployable Edge Function directories (each has an `index.ts`):

1. `admin-auth`
2. `assign-order`
3. `cancel-order`
4. `create-staff`
5. `developer-auth`
6. `expire-order-reservations`
7. `fetch-product-metadata`
8. `get-billing-orders`
9. `get-delivery-orders`
10. `place-order`
11. `send-whatsapp`
12. `update-order-status`

The initial RAR extraction surfaced two empty ERPNext-named directories (`erpnext-health` and `erpnext-store-api`), but empty directories are not preserved in the packaged ZIP source. Neither contains an implementation or deployable `index.ts`; do not describe them as working ERPNext integrations. The packaged source contains 12 deployable functions plus the `_shared` helper directory.

### 5.5.1 Existing order lifecycle contract

The current `transition_order_status` RPC in the latest commerce migration enforces these web-order transitions:

| Current status | Allowed next status |
|---|---|
| `Pending` | `Confirmed`, `Rejected` |
| `Confirmed` | `Preparing`, `Cancelled` |
| `Preparing` | `Ready for Delivery`, `Cancelled` |
| `Ready for Delivery` | `Out for Delivery`, `Cancelled` |
| `Out for Delivery` | `Delivered` |

The delivery role is restricted to delivery-stage transitions and an order must have a delivery assignment before entering `Out for Delivery`. POS sale creation currently writes a `Delivered` order directly. These are current contracts and must not be casually renamed during admin redesign. Any future expanded lifecycle should use a reviewed migration and compatibility tests.

The `orders.channel` field currently distinguishes `web` and `pos`. Order status, payment status and delivery status are separate concepts and must remain separate in the target model.

### 5.6 Existing data and business domains

Current migration-defined tables include:

- Identity/operations: `profiles`, `staff`, `addresses`, `notifications`, `audit_log`, `admin_access_attempts`, `developer_access_attempts`.
- Catalogue: `products`, `categories`, `reviews`.
- Store/content: `store_settings`, `legal_pages`, `developer_links`, `homepage_sections`, `feature_flags`, `dev_settings`, `image_slots`.
- Commerce: `orders`, `order_items`, `wishlist`, `offers`, `coupons`, `refund_requests`, `payment_transactions`.
- Inventory/procurement: `warehouses`, `inventory_balances`, `inventory_movements`, `suppliers`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`.
- Newer transaction controls: `order_stock_reservations`, `coupon_redemptions`, `commerce_idempotency`.
- Customer support: `support_conversations`, `support_messages`.

This is the repository-defined schema inventory. It is not proof that every object exists in the currently connected live Supabase project; that requires staging/live schema inspection.

## 6. Target domain architecture

The platform will be organized into business domains with explicit data ownership. The first release may keep these domains inside the existing React/Supabase modular architecture.

| Domain | Owns | Main consumers | Existing repository basis |
|---|---|---|---|
| Identity & access | Auth identity mapping, staff profile, role/permission decisions | All surfaces | Supabase Auth, `staff`, `profiles`, role helper functions |
| Catalogue | Product identity, category, brand, SKU/barcode, product content | Storefront, POS, inventory, search, marketing | `products`, `categories`, product types and catalogue services |
| Pricing & promotions | Price rules, offers, coupon eligibility and quote breakdown | Storefront, checkout, POS, campaigns | `products.price`, `products.mrp`, `offers`, `coupons`, settings/RPCs |
| Inventory | Location stock, reservations, movement ledger and sellable quantity | Checkout, POS, purchasing, fulfilment, admin | `warehouses`, `inventory_balances`, `inventory_movements`, `order_stock_reservations` |
| Procurement | Supplier records, purchase orders and receipts | Inventory and finance | `suppliers`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items` |
| Cart & checkout | Customer intent, validated quote and checkout request | Storefront, order service | Existing local browser cart and `place-order`; persistent server cart is not yet implemented |
| Orders | Customer/point-of-sale sale, line snapshots and lifecycle | Customer, admin, POS, delivery, finance | `orders`, `order_items`, lifecycle RPCs and Edge Functions |
| Payments & refunds | Payment attempts/records, provider events and refund reconciliation | Checkout, orders, finance, support | `payment_transactions`, `refund_requests`; current checkout only accepts COD |
| Fulfilment & delivery | Picking/packing/dispatch assignment and delivery lifecycle | Admin, delivery portal, external providers | Order status fields, `staff`, warehouse allocations, assignment/status Edge Functions |
| Marketing & CMS | Homepage sections, campaign creatives, placements, publication schedule | Storefront, admin, developer tools | `offers` campaign fields, `homepage_sections`, `image_slots`, `dev_settings` |
| Customer relationship | Customer profile, addresses, reviews, wishlist, support and notifications | Storefront, admin, support | `profiles`, `addresses`, `reviews`, `wishlist`, support tables, `notifications` |
| Analytics | Derived measures from authoritative operational records | Admin and developer reporting | Existing dashboard RPC/page; target metric definitions and event provenance still need formalization |
| Platform operations | System settings, integration health, audit and background jobs | Owner/system admin | `feature_flags`, `dev_settings`, `audit_log`, Edge Functions and Supabase config |

### 6.1 Domain ownership rules

- Catalogue owns product identity; inventory owns stock quantity.
- Pricing owns the calculation rules; a checkout/order stores the accepted price snapshot.
- Inventory owns physical balances and immutable movement history; an order must not mutate balances through arbitrary client updates.
- Orders own the commercial purchase record and its line/address/price snapshots.
- Payments own provider transaction outcomes; an order status is not proof of payment.
- Fulfilment owns pick/pack/dispatch and delivery progress; it must not redefine the financial total.
- Marketing owns published campaign presentation; the offer engine independently decides whether a discount is valid.
- Analytics reads authoritative domain records/events and must not become a second writable source of truth.
- Staff access decisions belong to the authorization service/database contract, not to hidden navigation items.

## 7. Target application architecture

### 7.1 Architectural style

**Decision:** retain a modular monolith around the existing React SPA and Supabase platform for the next implementation stages.

Reasons:
- The existing repository is one React application with shared Supabase client code.
- PostgreSQL RPCs already provide transactional business boundaries.
- Edge Functions provide privileged server-side operations and integration adapters.
- Separate microservices would add deployment, identity, observability and data-consistency costs before there is evidence they are required.

Modules must still have separate service contracts and ownership. Modular monolith does not mean unrestricted cross-module database writes.

### 7.2 Target component boundaries

**Customer application**
- Reads published catalogue/content.
- Manages customer identity and preferences.
- Holds local cart intent initially; server-side quote/order is authoritative.
- Requests a checkout quote/order through a server-side contract.
- Reads the customer's own orders, addresses and notifications.

**Admin application**
- Presents role-authorized business workspaces.
- Calls domain services and authorized RPC/Edge Function operations.
- Does not bypass backend validation.
- Exposes only data needed for the selected role/task.

**Delivery workspace**
- Reads assigned jobs only.
- Submits allowed delivery lifecycle transitions.
- Does not access catalogue administration, payments or other customers' unrelated data.

**Developer workspace**
- Owns technical configuration, feature management, health, docs and platform audit functions.
- Must not be used as a second source of truth for business content or orders.

**Supabase services**
- Auth: user identity and sessions.
- PostgreSQL: business records, constraints, transactions, RLS and RPCs.
- Storage: product and campaign media.
- Edge Functions: privileged operations and third-party adapters.
- Trusted scheduler: expiry and other scheduled workflows after it is configured.

### 7.3 Target write boundary

Use direct authenticated Supabase access where the operation is a narrowly scoped user-owned read/write and RLS plus constraints are sufficient. Use server-side Edge Functions and/or transactional RPCs for operations that combine multiple records or require secrets, authorization decisions, idempotency, payment verification or inventory locking.

Business-critical mutation examples:
- Create an order and reserve stock.
- Commit/release/expire reservations.
- Create POS sale.
- Receive purchase order stock.
- Transfer stock.
- Change a protected order status.
- Initiate or reconcile payments/refunds.
- Publish a campaign version.
- Send provider-backed notifications.

Do not duplicate these rules in UI-only calculations.

## 8. Business workflow definitions

### 8.1 Owned-retail product lifecycle

Supplier/receipt → stock ledger → sellable inventory → product publication → storefront/POS sale → stock commitment → return/damage/expiry adjustment.

Product publication and stock availability are separate decisions. A product can be published but unavailable, or stocked but not published.

### 8.2 Web checkout target flow

1. Customer selects products and variants supported by the current schema.
2. Client submits product identifiers, quantities, address and coupon reference; client-supplied prices are not trusted.
3. Server validates customer, serviceability, store configuration, product publication and purchase limits.
4. Server calculates the quote using current prices and valid promotions.
5. Database transaction checks active warehouse stock, creates expiring stock reservations, applies coupon redemption holds, and creates an idempotent order.
6. Payment is processed using the configured method. The current implementation supports COD only; other methods remain disabled until a provider adapter is verified.
7. Order acceptance/confirmation follows the configured business policy.
8. When preparation starts, held stock is committed into sale movements.
9. Cancellation/expiry releases holds; cancellation after commitment uses controlled stock restoration rules.
10. Notifications are emitted from committed events or transactionally inserted records.

The exact current checkout implementation is described in the reservation migration and `place-order` Edge Function. This target flow must be checked against the staging migration execution and operational test matrix before release.

### 8.3 POS target flow

1. Authorized operator starts a POS sale.
2. POS sends product/variant identifiers, quantities, payment method and idempotency key.
3. Server validates operator permissions and product state.
4. Database allocates only available unreserved stock.
5. Sale/order and payment records are created transactionally.
6. Replayed requests return the prior result rather than creating a second sale.
7. A refund/return is recorded through its own controlled workflow; historical sale records are not overwritten.

### 8.4 Hybrid fulfilment target flow

1. Order is accepted and stock is committed/allocated.
2. Fulfilment method is resolved using serviceability, capacity, configured store/provider and any customer-approved choice.
3. Store staff pick and verify items.
4. Staff pack the order and mark dispatch-ready.
5. For internal delivery, the job is assigned to an eligible active delivery staff account.
6. For third-party delivery, a provider adapter creates an external delivery job using an idempotency reference.
7. Provider callbacks are authenticated, deduplicated and mapped into internal delivery states.
8. Failed/cancelled jobs enter an exception queue; the order and stock state are reconciled before retry/reassignment.
9. Delivery completion is recorded with the evidence available in the configured workflow.

The current source has internal delivery screens and generic courier/tracking fields. A verified third-party provider integration was not found in the inspected source and is therefore a target capability, not a current one.

### 8.5 Marketing publication flow

Draft campaign → creative/placement validation → offer eligibility validation → review/approval → scheduled publication → active campaign → event measurement → pause/expiry/archive.

A visual campaign creative never grants a discount by itself. Discount eligibility remains in the pricing/offer domain.

## 9. Domain contracts and invariants

The detailed current/target contract table is in `15-domain-ownership-and-contracts.md`. The following invariants apply to all future implementation:

1. **Identity:** user identity comes from the verified Supabase Auth session; clients cannot choose their actor ID or role.
2. **Authorization:** every privileged mutation checks permissions on the server/database. Frontend guards are usability controls only.
3. **Catalogue:** product identity and variant identity are stable; SKU/barcode uniqueness is enforced at the database boundary.
4. **Pricing:** the server computes final prices. The order stores a snapshot of accepted prices and discounts.
5. **Inventory:** stock movements are recorded; available stock excludes active holds and unavailable warehouses.
6. **Reservations:** an idempotent checkout creates at most one logical order per actor/scope/key; a reservation is held, committed, released, expired or returned through valid transitions.
7. **Orders:** lifecycle state changes are validated against an allowed transition graph and actor permission.
8. **Payments:** an order is not paid because a client redirect says so; provider evidence or an explicitly configured COD/cash workflow is required.
9. **Fulfilment:** delivery progress cannot silently rewrite price or payment facts.
10. **Promotions:** campaign dates, audience and offer eligibility are evaluated server-side.
11. **Audit:** sensitive actions include actor, action, entity, timestamp and relevant before/after context; secrets and full payment credentials are never logged.
12. **Analytics:** reported metrics identify their source, time range and calculation definition.

## 10. Current-vs-target architecture gaps

| Area | Current repository fact | Target architecture / next owner |
|---|---|---|
| Business model | Owned retail schema, purchase orders and stock locations exist | Preserve inventory-owned model; no marketplace seller model |
| Fulfilment | Internal delivery portal and generic courier/tracking fields exist | Add provider-neutral third-party adapter in Part 08 |
| Store locations | Warehouse schema supports locations; migration seeds Main Store | Start with verified active location(s); add real location/service-zone configuration |
| Customer cart | `StoreContext` persists cart in browser localStorage | Keep cart as intent; consider server cart sync and always revalidate at checkout |
| Product variants | Current `products` table is the primary purchasable record; dedicated variant table was not found | Decide and design variants before enabling pack-size-specific stock/pricing in Part 05 |
| Payments | Checkout Edge Function explicitly accepts COD only | Add provider adapter, webhook verification and reconciliation before enabling UPI/card |
| Third-party delivery | No verified provider adapter found | Define adapter contract first; select provider only after business confirmation |
| Staff roles | `staff.role` fixed values exist | Introduce database-enforced granular RBAC in Part 03 after migration design |
| Admin access | `/admin` route currently permits only `admin`; manager is not enabled for the admin shell | Keep current safe gate until RBAC and RLS agree |
| RLS | Current policies include broad `is_store_operator()` and `is_admin_or_developer()` helpers | Replace broad business permission assumptions with granular database authorization in Part 03 |
| Campaign model | `offers` table is also extended with campaign/placement/media metadata | Decide whether campaign and discount rules remain related records or are split into distinct entities in Part 09; do not conflate creative with pricing |
| CMS | `homepage_sections` and `image_slots` exist | Add versioned draft/publish and rollback contracts in Part 10 |
| Analytics | Existing admin/developer analytics pages and `get_dashboard_snapshot()` exist | Define metric dictionary and source queries in Part 13 |
| WhatsApp | Browser calls server-side `send-whatsapp`; provider credentials documented as Edge secrets | Deploy/configure/test only when provider credentials and consent policy are approved |
| Reservation expiry | Expiry Edge Function and SQL lifecycle source exist | Configure trusted scheduler and test staging before claiming automatic expiry is active |
| Production target | `.env.example` is placeholder; `supabase/config.toml` has a project_id | Confirm authoritative staging and production projects/domains before deployment |

## 11. Architectural quality attributes

| Attribute | Required design response |
|---|---|
| Data integrity | Foreign keys, checks, unique constraints, transactions, idempotency and movement ledgers |
| Security | RLS, server-side authorization, narrow service-role use, secret isolation and audit |
| Availability | Bounded retries, safe failure states, background jobs and recovery procedures |
| Performance | Query indexes, pagination, image optimization, lazy loading and measured Core Web Vitals |
| Maintainability | Modular domain services, shared UI components, typed contracts and ADRs |
| Accessibility | Keyboard access, focus visibility, appropriate contrast, reduced-motion support and semantic controls |
| Observability | Request identifiers, structured errors, business-event history and integration health |
| Evolvability | Additive migrations, adapter boundaries and explicit domain ownership |
| Reversibility | Draft/publish separation, archive rather than hard delete, migration recovery and deployment rollback |

## 12. Business decisions still required

These questions do not block the logical architecture, but they must be answered before their respective implementation parts are finalized.

| Decision | Current status | Needed by |
|---|---|---|
| Actual active store/warehouse count | Main Store seed exists; real operational locations unverified | Part 06 / Part 08 |
| Exact service PIN codes/radius/zones | Current store settings include location/radius; operational coverage needs confirmation | Part 08 |
| Third-party delivery provider | Not confirmed | Part 08 |
| Customer pickup | Optional; not confirmed | Part 08 |
| Online payment provider | Not confirmed; current checkout is COD-only | Part 07 |
| GST/tax configuration and invoice policy | Schema contains price/tax fields in purchasing, but retail tax configuration needs formal confirmation | Part 07 |
| Product variant/pack-size model | Dedicated variant table not found | Part 05 |
| Batch/lot and expiry tracking scope | Expiry requirement appears in target inventory model; current schema needs review before activation | Part 06 |
| Substitution policy | Not confirmed | Part 08 |
| Delivery slot/capacity policy | Not confirmed | Part 08 |
| Refund approval thresholds | Not confirmed | Parts 03/07 |
| Staff role names and duties | Existing roles known; target matrix proposed | Part 03 |
| Authoritative production domain and Supabase project | Not verified | Part 15 |

## 13. Part 01 exit gate

Part 01 is accepted when:

- [x] Inventory-owned retail model is documented.
- [x] Hybrid fulfilment model is documented with provider/pickup caveats.
- [x] Current staff roles and target responsibilities are mapped.
- [x] Existing route and application surfaces are inventoried.
- [x] Existing backend boundary and Edge Function inventory are documented.
- [x] Existing domain tables and ownership rules are mapped.
- [x] Current-vs-target capability gaps are explicit.
- [x] System context and application container diagrams exist.
- [x] Checkout, POS and fulfilment workflows are documented.
- [x] API, data, event and error contracts are documented.
- [x] Architecture decisions and unresolved business decisions are recorded.
- [ ] Business owner confirms outstanding business decisions when implementation reaches the relevant part.
- [ ] Part 02 separately validates the data/backend foundation; no Part 01 document substitutes for live schema execution.

**Part 01 result:** Architecture specification is complete for planning and detailed implementation. No database migration, provider deployment or production change is authorized by this part.
