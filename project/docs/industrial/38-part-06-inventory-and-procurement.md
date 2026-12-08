# Part 06 — Inventory & Procurement Management

## Scope delivered

Part 06 builds on the existing warehouse, inventory ledger, supplier, purchase-order, goods-receipt and reservation foundations. It is additive and does not reset or rewrite prior migrations.

- **Multi-warehouse stock:** preserves active/inactive warehouse semantics and the existing `inventory_balances` source of on-hand truth.
- **Available stock:** continues to respect the Part 02/commerce reservation lifecycle; catalogue import remains prohibited from changing stock.
- **Stock movements:** adjustments, transfers, sales, returns and receipts remain ledger-backed. Physical count reconciliation writes an `adjustment` movement with a stock-count reference.
- **Stock counts:** creates a warehouse snapshot, requires every product line to be counted, then finalizes atomically. Finalization locks the count and products, prevents duplicate finalization, updates balances and writes movement/audit records in one transaction.
- **Suppliers:** adds payment terms, lead-time and minimum-order-value metadata without removing existing supplier fields.
- **Purchase orders / receiving:** retains existing atomic PO creation and partial/full goods receipt RPCs.
- **Lots / expiry:** adds lot-level quantity, cost, supplier, receipt reference, manufacture and expiry metadata with bounded checks and indexes.
- **Reorder intelligence:** adds a security-invoker view for active products at/below their low-stock threshold, with suggested quantity and estimated cost.

## Operational rules

1. Do not directly edit `inventory_balances` from the client. Use the existing adjustment/transfer/receiving RPCs or the stock-count RPC lifecycle.
2. Never finalize a count until all lines have been physically counted and reviewed.
3. A finalized or cancelled count cannot be edited or finalized again.
4. A negative balance is prohibited by the existing balance constraint and the count quantity constraint.
5. Lot records are traceability metadata; the current storefront/order allocation is still product-level. FEFO lot allocation and variant-level stock are deliberately not enabled until the order allocation contract is extended and tested.
6. The reorder view is advisory. It does not create purchase orders automatically.

## Deployment and acceptance gates

- Apply migrations in order in a disposable/staging Supabase project first.
- Run the SQL migration and pgTAP suite against the same Postgres major version as production.
- Verify staff roles: inventory readers can read; only staff with `inventory.adjust` can create/count/finalize stock counts; procurement write actions retain `procurement.manage` and supplier writes retain `suppliers.manage`.
- Test two concurrent count-finalize requests, concurrent receipt against the same PO line, partial receipt, inactive warehouse rejection, and negative-count rejection.
- Verify the audit log and movement ledger for every reconciliation.
- No live Supabase migration has been applied by this implementation task.
