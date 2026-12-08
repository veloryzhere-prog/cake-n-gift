# Cake n Gifts operating upgrade

- Menu route now uses its category slug; search, in-stock and bestseller filters use real catalogue records.
- Order again uses the original cart and current stock and prices. No previous payment or order is repeated automatically.
- Kitchen board uses existing order permissions and lifecycle actions. Age is measured from order creation, not time in a stage. Existing realtime refresh remains in place.
- Cake brief supports shape, tiers, requested collection/delivery and requested time. A quote is not a reservation or guaranteed delivery slot.
- Paid independent modifiers, scheduling capacity, ingredient recipes, loyalty ledger and gift cards remain separate server-side work; do not represent them as live.
