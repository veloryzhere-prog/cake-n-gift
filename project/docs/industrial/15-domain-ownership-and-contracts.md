# Part 01.5 — Domain Ownership and Contracts

**Purpose:** Establish stable ownership rules and interaction contracts for every Daily Shop business domain.

## 1. Domain boundary map

```mermaid
flowchart TD
  Identity[Identity & Access]
  Catalogue[Catalogue]
  Pricing[Pricing & Promotions]
  Inventory[Inventory]
  Procurement[Procurement]
  Cart[Cart & Checkout]
  Orders[Orders]
  Payments[Payments & Refunds]
  Fulfilment[Fulfilment & Delivery]
  Marketing[Marketing & CMS]
  Customer[Customer Relationship]
  Analytics[Analytics]
  Platform[Platform Operations]

  Identity --> Catalogue
  Identity --> Orders
  Identity --> Customer
  Catalogue --> Pricing
  Catalogue --> Inventory
  Procurement --> Inventory
  Catalogue --> Cart
  Pricing --> Cart
  Inventory --> Cart
  Cart --> Orders
  Orders --> Payments
  Orders --> Inventory
  Orders --> Fulfilment
  Marketing --> Pricing
  Marketing --> Catalogue
  Customer --> Orders
  Orders --> Analytics
  Inventory --> Analytics
  Payments --> Analytics
  Marketing --> Analytics
  Platform --> Identity
  Platform --> Marketing
```

Arrows represent dependency or interaction, not permission to directly mutate another domain's tables.

## 2. Data ownership matrix

| Record group | Authoritative owner | Authoritative write boundary | Read consumers |
|---|---|---|---|
| Auth identity | Supabase Auth | Auth API / admin auth function | All authenticated surfaces |
| Staff business role | Identity & Access | Admin Edge Function / database-protected operation | Admin, delivery and developer routing |
| Customer profile | Customer domain | Customer owner update and approved staff operation | Customer, support, order handling |
| Product/category | Catalogue | Admin-authorized operation under RLS; target domain service | Storefront, POS, stock, marketing |
| Price/offer/coupon | Pricing & Promotions | Server-side rule validation plus authorized admin publication | Storefront, checkout, POS, marketing |
| Warehouse/stock balance | Inventory | Transactional RPC and receiving/adjustment/transfer operations | Catalogue availability, checkout, POS, fulfilment |
| Stock movements | Inventory ledger | Transactional RPC only | Inventory, finance, audit and analytics |
| Stock reservations | Inventory/order allocation | Checkout/commit/release/expiry RPCs | Order admin, inventory and operations |
| Supplier/purchase order | Procurement | Authorized purchasing RPC/workflow | Inventory and finance |
| Goods receipt | Procurement + inventory posting | Transactional goods receipt posting | Inventory, purchase order and finance |
| Order/order item snapshots | Orders | Checkout/POS transaction and approved lifecycle RPC | Customer, admin, delivery, finance |
| Payment transaction | Payments | Server-side provider/collection event or reconciled payment operation | Customer order view, finance and admin |
| Refund request/refund | Refunds | Permissioned refund workflow and provider operation | Customer support, finance and customer |
| Fulfilment task/delivery status | Fulfilment | Internal staff operation or verified provider callback | Order view, delivery workspace and support |
| Campaign creative | Marketing | Admin draft/approve/publish workflow | Storefront and marketing analytics |
| Homepage sections/media slots | CMS | Authorized admin publication operation | Storefront, admin and developer tools as read-only/technical support |
| Support conversation/message | Customer support | Participant policy and authorized staff workflow | Customer and assigned staff |
| Audit log | Platform governance | Trigger/server-side audit function | Authorized admin/auditor |
| Analytics aggregates | Analytics read model | Derived from transactional records/events | Role-authorized reporting |

## 3. Existing schema mapping

### 3.1 Identity and customers

- `staff`: links staff identities to fixed role and active status; includes delivery-related fields in current design.
- `profiles`: customer profile information associated with Auth identity.
- `addresses`: customer-owned address records.
- `notifications`: customer/staff notification records.
- `wishlist`: customer saved product identifiers.
- `support_conversations`, `support_messages`: support threads and messages.

### 3.2 Catalogue and merchandising

- `products`: core purchasable product record with name, brand, category, image(s), unit, MRP, price, stock compatibility aggregate, SKU, barcode, cost and active flags.
- `categories`: category identity, slug, image, ordering and active flag.
- `reviews`: product feedback; migration history includes demo-content marker.

**Important gap:** no dedicated `product_variants` table was found in the inspected migration chain. A variant/pack-size model must be designed before treating multiple sizes as separately stocked or separately priced SKUs.

### 3.3 Inventory and procurement

- `warehouses`: active/default locations.
- `inventory_balances`: product + warehouse on-hand quantity.
- `inventory_movements`: immutable stock movement records.
- `order_stock_reservations`: order/product/warehouse held, committed, released, expired or returned quantities.
- `suppliers`, `purchase_orders`, `purchase_order_items`, `goods_receipts`, `goods_receipt_items`: procurement and receiving records.

### 3.4 Commerce and finance

- `orders`: web/POS orders and lifecycle/status/amount fields.
- `order_items`: order line snapshots.
- `payment_transactions`: payment collection records with supported method/status constraints.
- `refund_requests`: refund/cancellation-related workflow records.
- `coupons`, `coupon_redemptions`: coupon definitions and reservation/redemption history.
- `commerce_idempotency`: checkout/POS request replay protection.

### 3.5 Marketing, CMS and platform settings

- `offers`: current offer records and newer campaign presentation fields.
- `homepage_sections`: configurable homepage content blocks.
- `image_slots`: named public image placements and storage references.
- `legal_pages`: policy/help content.
- `store_settings`: store information/location and delivery settings.
- `dev_settings`: key/value configuration; avoid turning this into an untyped dumping ground.
- `feature_flags`: feature availability.
- `developer_links`: technical/about attribution content.
- `audit_log`, `admin_access_attempts`, `developer_access_attempts`: governance/security history.

## 4. API and operation contracts

The existing repository uses direct Supabase queries, Edge Functions and PostgreSQL RPCs. The following is the boundary policy for current and future operations.

| Operation | Preferred boundary | Reason |
|---|---|---|
| Read published products/categories | Supabase read under RLS | Public read; no privileged decision |
| Read own address/wishlist/order | Supabase query under owner RLS | User-scoped read |
| Edit own profile/address | Supabase under strict owner RLS and validation | Owner-controlled personal data |
| Create/update product/category | Admin-authorized write path under RLS; migrate to domain API if multi-table side effects arise | Business mutation and audit |
| Change inventory balance | Transactional RPC only | Concurrency and ledger invariants |
| Create purchase order / receive stock | Existing RPC/Edge Function transaction | Multiple records and stock ledger |
| Create web order | `place-order` Edge Function → idempotent SQL RPC | Validated checkout, reservations and transaction consistency |
| Create POS sale | Admin/POS flow → idempotent SQL RPC | Sale transaction and unreserved stock allocation |
| Cancel order | `cancel-order` Edge Function and release/restore RPC | Authorized lifecycle and stock/coupon side effects |
| Change order state | `update-order-status` Edge Function → `transition_order_status` RPC | Role/assignment and state-transition checks |
| Assign delivery | `assign-order` Edge Function | Restricted assignment action |
| Retrieve billing/delivery queue | Corresponding Edge Function | Role-scoped operational data |
| Send WhatsApp | `send-whatsapp` Edge Function | Provider token must remain server-side |
| Expire reservation | `expire-order-reservations` Edge Function invoked by trusted scheduler | Scheduled privileged operation |
| Publish campaign/homepage | Target versioned publication service/RPC | Prevent half-edited draft from becoming live |
| Refund money | Target payment/refund service | Provider idempotency, authorization and reconciliation |

## 4.1 Existing status contract observed in source

The current `transition_order_status` RPC defines the following order transitions: `Pending → Confirmed/Rejected`; `Confirmed → Preparing/Cancelled`; `Preparing → Ready for Delivery/Cancelled`; `Ready for Delivery → Out for Delivery/Cancelled`; `Out for Delivery → Delivered`. Delivery-role actors are limited to delivery-stage updates, and `Out for Delivery` requires an assigned delivery staff identity. POS sale creation writes a completed `Delivered` order. This existing state graph is part of compatibility and regression testing.

The target architecture keeps separate lifecycles for order, payment and fulfilment/delivery. The current schema has `orders.status`, `orders.payment_status` and delivery fields; a fully normalized fulfilment-task entity is a later design decision, not an existing table.

## 5. Command contracts

Every mutation request must define:

- Request identity and authenticated actor.
- Required permission.
- Resource identifier(s).
- Validated input schema.
- Idempotency policy where retries are possible.
- Expected current state/version when concurrency matters.
- Result contract.
- Error contract.
- Audit requirement.

Examples of future typed commands:

```ts
// Illustrative domain contracts; not existing exported TypeScript APIs.
type CreatePurchaseOrderCommand = {
  supplierId: string;
  expectedAt?: string | null;
  warehouseId: string;
  items: Array<{ productId: string; quantity: number; unitCost: string; taxRate: string }>;
  idempotencyKey: string;
};

type PublishCampaignCommand = {
  campaignId: string;
  expectedVersion: number;
  publishAt?: string | null;
  approvalReference?: string;
};

type CreateDeliveryJobCommand = {
  orderId: string;
  fulfilmentMode: 'internal' | 'provider';
  providerKey?: string;
  idempotencyKey: string;
};
```

Use integer minor units or an explicitly documented decimal policy for money across service boundaries. Never accept a client-provided final order total as authoritative.

## 6. Event contracts

The project does not currently have a general event bus/outbox architecture. The following event names are a **target event catalogue**, to be introduced only where reliable asynchronous consumers require them.

| Event | Producer | Potential consumers |
|---|---|---|
| `catalog.product_published` | Catalogue | Search indexing, storefront cache, analytics |
| `inventory.stock_received` | Procurement/inventory | Reorder analytics, availability refresh |
| `inventory.stock_reserved` | Checkout/inventory | Inventory view, operational monitoring |
| `inventory.reservation_committed` | Order/fulfilment | Inventory ledger, sales reporting |
| `inventory.reservation_released` | Order/cancellation | Availability refresh |
| `order.placed` | Orders | Notifications, fulfilment, analytics |
| `order.accepted` | Orders | Picking queue and customer notification |
| `payment.succeeded` | Payment adapter | Order payment state, reconciliation, notification |
| `payment.failed` | Payment adapter | Checkout retry/exception queue |
| `fulfilment.ready` | Fulfilment | Delivery allocation |
| `delivery.status_changed` | Internal/provider adapter | Customer tracking and support |
| `refund.completed` | Refund/payment domain | Customer notification and finance report |
| `campaign.published` | Marketing | Storefront cache/preview invalidation |

### Event reliability rules

- Events represent committed facts, not intended actions.
- Use a transactional outbox for events that must not be lost between a database commit and asynchronous delivery.
- Consumers must be idempotent.
- Store event IDs and source references.
- Retry transient failures with bounded exponential backoff and dead-letter/attention handling.
- Do not send duplicate customer notifications on an idempotent request replay.

## 7. Error contract

Use a consistent error shape for Edge Functions and future domain APIs:

```json
{
  "error": {
    "code": "STOCK_UNAVAILABLE",
    "message": "One or more items are no longer available in the selected fulfilment location.",
    "requestId": "server-generated-correlation-id",
    "retryable": false,
    "details": []
  }
}
```

The shape is illustrative; do not expose SQL details, stack traces, provider secrets or internal file paths to customers.

Recommended categories:

- `VALIDATION_ERROR` — malformed or incomplete request.
- `UNAUTHENTICATED` — no valid session.
- `FORBIDDEN` — caller lacks required permission.
- `NOT_FOUND` — resource no longer exists or is not visible to caller.
- `CONFLICT` — stale version, invalid state transition, idempotency key reused for different input.
- `STOCK_UNAVAILABLE` — insufficient sellable stock.
- `PAYMENT_PENDING` / `PAYMENT_FAILED` — explicit payment state.
- `PROVIDER_UNAVAILABLE` — upstream provider problem.
- `RATE_LIMITED` — caller or provider throttle.
- `INTERNAL_ERROR` — safe generic message plus server-side correlation.

## 8. Contract compatibility rules

1. Existing RPC names used by deployed functions must not be removed without a compatibility wrapper and migration plan.
2. Additive nullable fields are preferred when introducing new order/fulfilment metadata.
3. Historical orders must remain readable even if they predate reservation rows or newer snapshots.
4. Client code must select explicit fields rather than expose whole tables when records contain sensitive data.
5. Provider-specific payloads must be normalized into internal contracts at the adapter boundary.
6. Admin and customer screens may format data, but must not create business facts locally.
7. All contracts must have tests for success, unauthorized caller, stale state, duplicate request and upstream failure where applicable.
