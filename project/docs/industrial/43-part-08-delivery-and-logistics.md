# THE DAILY SHOP 2.0 — Part 08: Delivery & Logistics

## Objective

Add an auditable delivery lifecycle on top of the existing `orders`, delivery-staff RBAC, assignment Edge Function and order-status transition workflow. Part 08 is additive: earlier schema, checkout, payments, inventory and assignment behaviour are retained.

## Delivered engineering scope

### Delivery zones and serviceability
- `delivery_zones` stores a unique zone code, name, postal-code coverage, base fee, minimum basket value, optional free-delivery threshold and ETA range.
- Postal-code membership is GIN-indexed.
- `delivery_quote_for_postcode` resolves one matching active zone and returns the effective fee and delivery estimate. A missing row means no active zone matched the requested postal code.
- The checkout-facing quote is read-only; the order-placement Edge Function independently recomputes the basket subtotal from trusted product rows and applies configured zone serviceability, minimum basket and fee rules inside the transactional order-creation request.

### Shipment lifecycle
- One `delivery_shipments` record per order.
- Constrained lifecycle values: label created, pickup scheduled, picked up, in transit, out for delivery, delivered, delivery failed, return to sender and cancelled.
- Carrier, tracking number, HTTPS tracking URL, external carrier reference, ETA and dispatch/delivery timestamps.
- `delivery_create_shipment` locks the order, enforces fulfilment permission and eligible order state, and writes the first customer-visible tracking event atomically.

### Tracking timeline
- `delivery_tracking_events` supports manual, carrier, driver, system and order-status events.
- Events have occurrence timestamps, optional location, customer-visibility flag and bounded text fields.
- Customer reads are restricted to visible events for their own order. Fulfilment staff and the assigned delivery operator get scoped access.
- The existing order-status Edge Function appends dispatch and delivered events when the Part 08 migration is available; failure to append an event does not break the existing order-status transition.
- Customer order tracking now renders the event timeline and subscribes to new events in real time.

### Proof of delivery and exceptions
- `delivery_proofs` records confirmation method, recipient name, optional note and an optional private storage object path. It does not store raw OTP values.
- The proof RPC verifies the assigned delivery partner or fulfilment manager, locks the order, requires `Out for Delivery`, writes proof and timeline event, updates the shipment and order to delivered, and records an audit event in one transaction.
- `delivery_exceptions` supports controlled issue codes and open, investigating, resolved and waived states. Assigned drivers may report issues; fulfilment managers may resolve them.

### Operational interfaces
- Admin Delivery workspace shows loaded dispatch orders, assigned partner labels, carrier tracking details, ETA, open exceptions and service zones.
- Fulfilment managers can create shipment tracking records, create/pause service zones and resolve exceptions.
- Delivery partner dashboard provides delivery start, proof-of-delivery form and exception reporting.
- Existing order assignment remains in the Order Management workspace and is not duplicated.

## Security model

- RLS enabled on all five new operational tables.
- Active delivery zones are public-readable; zone writes require `fulfilment.manage`.
- Shipment and event reads are limited to the order owner, fulfilment staff or the assigned delivery operator.
- Proofs and exceptions are staff/assigned-operator only.
- Clients have no direct write privileges for shipments, tracking events, proofs or exceptions. Mutations use permission-checked RPCs.
- Private mutation RPC execution is revoked from `PUBLIC` and `anon`; security-definer functions use an empty `search_path`.
- HTTPS is required for carrier tracking URLs; row and text sizes are bounded.

## Integration boundaries

- Existing store-radius validation remains authoritative in the order-placement Edge Function.
- Configured active zones are enforced in the order-placement Edge Function using trusted catalogue prices. When no active zones exist (or the migration is not yet installed), the prior store-radius and global delivery-fee settings remain the compatibility fallback. This rule must be staging-tested before production rollout.
- No external courier API credentials, live carrier webhook, label-purchase account or GPS streaming service is assumed or provisioned here.
- The proof record accepts a private storage-object path, but a proof-photo upload bucket and retention policy must be configured before photo evidence is enabled.
- ETA is an operational estimate, not a carrier guarantee. Delivery capacity, cut-off times, holidays and dynamic routing remain future enhancements.

## Deployment order

1. Review `20261117190000_part_08_delivery_logistics.sql` against the current staging schema and remote migration history.
2. Apply the migration through the project's standard Supabase migration process; do not reset or replay historical migrations against populated production data.
3. Run `supabase/tests/part_08_delivery_logistics.test.sql` on staging with pgTAP installed.
4. Verify `fulfilment_manager` and `delivery_operator` assignments in the RBAC console.
5. Configure a small set of test postal-code zones and validate quote behaviour, minimum basket values, free-delivery threshold and non-serviceable postal codes.
6. Test shipment creation, duplicate protection, HTTPS tracking URLs, customer ownership, realtime timeline visibility, unauthorized access, proof-of-delivery and exception resolution.
7. Validate actual COD checkout totals and store-radius rules end-to-end before enabling zone-driven pricing or serviceability in production.

## Acceptance status

Source implementation and static source checks are deliverable. Database execution, real user/RLS tests, carrier integrations, proof-photo storage configuration and staging/production deployment are separate acceptance gates and are not claimed as completed by this source package.
