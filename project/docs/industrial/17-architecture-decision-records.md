# Part 01.6 — Architecture Decision Records (ADR)

These records define current decisions for Part 01. Any later change must be made by updating an ADR with a reason, impact and migration plan.

## ADR-001 — Retain the existing Supabase-backed modular application

**Status:** Accepted for current development horizon  
**Decision:** Keep the React/Vite SPA and Supabase backend, with explicit domain boundaries.  
**Context:** Existing source already uses React 18, TypeScript, Vite, React Router, Supabase JS, PostgreSQL migrations/RPCs, Deno Edge Functions and Supabase Storage.  
**Consequences:** Avoid a rewrite and avoid premature microservices. Keep business logic in domain helpers, RPCs and Edge Functions. Separate deployable services only when measured scaling, security or team ownership requires them.

## ADR-002 — Inventory-owned retail is the initial business model

**Status:** Accepted  
**Decision:** The Daily Shop owns the catalogue/stock it sells and is the direct retail operator.  
**Consequences:** Initial architecture excludes third-party seller onboarding, commission accounting and seller settlements. Product, procurement, inventory, order, refund and customer domains are owned by The Daily Shop.

## ADR-003 — Hybrid fulfilment behind an internal provider-neutral contract

**Status:** Accepted; external provider selection pending  
**Decision:** Support internal staff fulfilment and a third-party provider adapter. Pickup is optional and disabled until confirmed.  
**Consequences:** Do not put provider-specific states/payloads directly into order tables or customer UI. Normalize external callbacks into internal delivery state. Do not claim third-party delivery is active until a real adapter is configured and tested.

## ADR-004 — Admin-first implementation, but no frontend-only permissions

**Status:** Accepted  
**Decision:** Build the administrative control system first, while keeping role enforcement in database/backend contracts.  
**Context:** Current `staff.role` has fixed values, `is_store_operator()` recognizes `admin`, `manager`, `developer`, and `/admin` is currently protected with `allowedRoles={['admin']}`. `auth.ts` routes only admin, delivery and developer to their respective workspaces.  
**Consequences:** Do not unlock manager/billing/staff admin workspaces by changing menu visibility. Part 03 must implement and test granular database-backed RBAC before roles receive expanded access.

## ADR-005 — Transaction-sensitive mutations belong behind RPC/Edge Function boundaries

**Status:** Accepted  
**Decision:** Use narrow RLS-protected direct queries for suitable reads and owner-scoped operations; use Edge Functions and transactional SQL RPCs for multi-record operations, secret-backed provider actions, stock locking, idempotency, payments, refunds and protected workflow transitions.  
**Consequences:** UI calculations are display-only; server revalidates price, stock, coupons and permissions. Service-role operations must authenticate and authorize the caller first.

## ADR-006 — Orders, payments and fulfilment are distinct state machines

**Status:** Accepted  
**Decision:** Do not model payment, order and delivery as one status field.  
**Consequences:** Delayed provider callbacks, cancelled deliveries, partial refunds and fulfilled-but-refunded edge cases can be represented without corrupting the order record.

## ADR-007 — Inventory ledger plus expiring reservations is authoritative

**Status:** Accepted in source; staging verification required  
**Decision:** `inventory_movements` records stock changes; `inventory_balances` represents physical on-hand by product/location; held reservations reduce sellable quantity; preparation commits holds to sales.  
**Consequences:** No frontend stock edits. POS cannot consume held units. Cancel/expiry releases holds; post-commit restoration is a controlled compensating movement. The current reservation migration and Edge Function must be executed/tested in staging, and the scheduler must be configured before automatic expiry is described as active.

## ADR-008 — Current customer cart is intent, not inventory authority

**Status:** Accepted  
**Context:** `StoreContext` currently persists cart contents in localStorage.  
**Decision:** Preserve this local cart for user experience, but treat it as untrusted intent. Checkout revalidates product IDs, quantities, current price, stock and coupon eligibility on the server. Server cart persistence/sync may be added later without changing this rule.

## ADR-009 — Campaign creatives and discount eligibility remain separate concerns

**Status:** Accepted; schema evolution pending  
**Context:** Existing `offers` records also have campaign presentation fields in later migrations.  
**Decision:** A campaign controls what is displayed; a promotion rule controls whether a customer receives a discount. These concerns must have distinct service contracts and explicit relations even if early schema reuse remains.  
**Consequences:** Do not use a banner's text or CTA as a discount authority. Part 09 must decide whether to split campaign/creative and offer-rule tables through additive migration.

## ADR-010 — Online payments remain disabled until provider verification

**Status:** Accepted  
**Context:** `place-order` currently accepts COD only and returns an explicit error for other methods.  
**Decision:** Do not enable UPI/card methods by changing a setting or dropdown.  
**Consequences:** Choose a provider, implement server-side initiation, signed webhooks, idempotency, refund support and reconciliation, then pass staging tests before activation.

## ADR-011 — Third-party delivery remains disabled until adapter verification

**Status:** Accepted  
**Context:** Current source has internal delivery pages, order assignment and generic courier/tracking fields, but no verified provider-specific adapter was found.  
**Decision:** Define provider-neutral contracts now; select/configure providers later.  
**Consequences:** No fake tracking, estimated delivery or provider success states.

## ADR-012 — Versioned publication for website content and campaigns

**Status:** Target requirement accepted; implementation belongs to Parts 09/10  
**Decision:** Draft changes must not alter public content until validated and published. Published versions must be traceable and rollback-capable.  
**Consequences:** Introduce version/concurrency checks and publication history without overwriting existing content unexpectedly.

## ADR-013 — Analytics is a derived read model

**Status:** Accepted  
**Decision:** Analytics reads from operational records and validated business events. It does not become a second writable source for sales, stock or campaign facts.  
**Consequences:** Each metric needs a definition, source, time zone, filters and attribution rule. Reconcile dashboard totals against order/payment records.

## ADR-014 — No production migration or release without staging evidence

**Status:** Accepted  
**Decision:** New SQL, Edge Functions and provider adapters must pass staging migration, RLS, concurrency, integration and end-to-end tests before production.  
**Consequences:** Static scripts are useful checks but are not proof of PostgreSQL execution, provider integration or live release success.
