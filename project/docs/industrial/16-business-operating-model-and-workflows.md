# Part 01 — Business Operating Model and Workflow Architecture

## 1. Operating model

The Daily Shop owns the products it offers, controls its inventory and sells directly to customers. Stock is received through purchasing, managed at one or more configured warehouses, reserved during checkout, committed when fulfilment begins, and adjusted through documented returns, damage, expiry and stock-count operations.

Fulfilment is hybrid: internal staff can process/dispatch orders, while configured third-party providers may deliver orders after store preparation. Store pickup is optional and must not appear to customers unless enabled by the owner and operationally supported.

## 2. Actors and operational hand-offs

| Stage | Responsible role (target) | Handoff record |
|---|---|---|
| Product setup | Catalogue manager | Product publication record |
| Purchase request | Procurement manager | Purchase requisition/order |
| Receive stock | Inventory/procurement staff | Goods receipt + inventory movement |
| Customer order | Customer | Checkout request/order |
| Order validation | Order manager/system | Accepted/rejected order state |
| Pick and pack | Store staff | Fulfilment task/checklist |
| Delivery | Internal staff or provider | Delivery job and status history |
| Customer issue | Support staff | Support ticket and resolution |
| Refund/reconciliation | Finance manager/authorized approver | Refund/payment transaction |

## 3. Inventory lifecycle

```mermaid
stateDiagram-v2
  [*] --> Available: Goods receipt / opening balance
  Available --> Held: Checkout reservation
  Held --> Available: Cancel / timeout / release
  Held --> Committed: Preparation begins
  Committed --> Sold: Fulfilment/sale is completed
  Committed --> Available: Approved cancellation restoration
  Sold --> Returned: Approved customer return
  Returned --> Available: Inspection says sellable
  Returned --> Damaged: Inspection says damaged
  Available --> Damaged: Damage adjustment
  Available --> Expired: Expiry adjustment
```

The diagram is a business lifecycle model. Exact status values and transition functions remain those enforced by the migration/RPC implementation. A physical return must not automatically become sellable stock.

## 4. Checkout and order lifecycle

### Web checkout

1. Customer browses published products.
2. Customer adds items to a client-side cart. Current cart state is held in `StoreContext`/localStorage; it is not currently a canonical server cart.
3. Checkout submits identifiers and quantities, not trusted client prices.
4. `place-order` validates the authenticated customer and request.
5. The function resolves an idempotent replay before rechecking mutable store/checkout conditions.
6. Server reads store/delivery settings and validates delivery distance against configured store coordinates/radius.
7. Transactional RPC validates product and coupon eligibility, allocates stock from active warehouses, creates reservation and order records, and protects duplicate requests.
8. Current online checkout is COD-only. Payment-provider flows are not enabled by Part 01.
9. Preparing/commit, cancellation and expiry follow reservation lifecycle rules.

### POS

POS is a separate order channel (`orders.channel` has `web` and `pos` values). Its operation must be actor-authorized and idempotent. POS must not consume stock that is held by a web checkout reservation.

## 5. Hybrid fulfilment decision flow

```mermaid
flowchart TD
  Accepted[Accepted order and committed/allocated stock]
  Check[Evaluate service zone, location, capacity and available methods]
  Internal{Internal fulfilment selected?}
  Provider{Configured provider eligible?}
  Pick[Store picking and verification]
  Pack[Pack and mark ready]
  InternalAssign[Assign internal delivery staff]
  ProviderCreate[Create provider job with idempotency key]
  InternalTrack[Internal status updates]
  ProviderTrack[Authenticated provider callbacks]
  Exception[Operational exception queue]
  Delivered[Verified delivery completion]

  Accepted --> Check --> Internal
  Internal -->|Yes| Pick
  Internal -->|No| Provider
  Provider -->|Yes| Pick
  Provider -->|No| Exception
  Pick --> Pack
  Pack --> InternalAssign
  Pack --> ProviderCreate
  InternalAssign --> InternalTrack
  ProviderCreate --> ProviderTrack
  InternalTrack --> Delivered
  ProviderTrack --> Delivered
  InternalTrack --> Exception
  ProviderTrack --> Exception
```

Provider choice must not be invented. It is configured by the business and checked for serviceability, request acceptance and callback authenticity.

## 6. Procurement workflow

1. Procurement manager creates a purchase order for a supplier and product quantities/costs.
2. The PO is persisted with ordered quantities and status.
3. Goods arrive physically.
4. Authorized staff select the receiving warehouse and record accepted quantities.
5. A goods receipt is posted transactionally.
6. Inventory balances and movements are updated.
7. Purchase-order item received quantities and header state are updated.
8. Discrepancies/rejected quantities are recorded rather than silently included in sellable stock.
9. Supplier invoice/cost reconciliation is performed according to the business finance policy.

## 7. Marketing workflow

1. Marketing user creates a campaign draft.
2. Creative assets and desktop/mobile previews are uploaded.
3. Campaign selects a registered placement and destination.
4. Campaign links to an active offer only if a real discount is intended.
5. Eligibility, dates, frequency and stock availability are validated.
6. Authorized approver reviews the campaign.
7. Campaign is published immediately or scheduled.
8. Storefront renders only active published creatives.
9. Impressions, clicks and later funnel events are recorded under a defined analytics/consent policy.
10. Campaign pauses/expires automatically according to schedule, and campaign history remains available.

## 8. Operational exception queues

The admin operating model must surface exceptions as first-class work items:

- Payment callback pending or inconsistent.
- Idempotency conflict.
- Reservation expiry worker delayed.
- Stock discrepancy.
- Pick failure or unavailable product.
- Delivery provider unavailable.
- Delivery assignment rejected.
- Delivery failed.
- Refund awaiting approval/provider confirmation.
- Coupon redemption requires release/reconciliation.
- Campaign asset missing or destination invalid.
- Notification delivery failed.

Every exception needs an owner, status, severity, related entity, created time, last attempted action and permitted resolution actions.
