# Part 01 — Acceptance, Open Decisions and Dependency Register

## 1. Acceptance checklist

### 01.1 Business model
- [x] Inventory-owned retail is the locked model.
- [x] Hybrid fulfilment is the locked model.
- [x] Marketplace scope is excluded from the initial product.
- [x] Pickup is optional and requires explicit enablement.

### 01.2 Actors and roles
- [x] Existing fixed staff role values were inspected.
- [x] Target business responsibilities were defined.
- [x] Current-vs-target access mismatch is documented.
- [ ] Granular database-backed permissions — Part 03.

### 01.3 Domain architecture
- [x] Domain boundaries defined.
- [x] Data owners defined.
- [x] Domain dependencies documented.
- [x] Current schema entities mapped.

### 01.4 Application architecture
- [x] Current SPA surfaces and route groups mapped.
- [x] Current Supabase boundary mapped.
- [x] Edge Function inventory corrected to 12 directories in current source.
- [x] Development/staging/production separation target documented.

### 01.5 Domain contracts
- [x] Mutation boundary policy defined.
- [x] Command/request contract requirements defined.
- [x] Target event catalogue defined and marked as not yet a general event bus.
- [x] Error shape and categories defined.
- [x] Core invariants documented.

### 01.6 Architecture documentation
- [x] System context diagram.
- [x] Application container diagram.
- [x] Domain ownership map.
- [x] Workflow diagrams.
- [x] Architecture decision records.
- [x] Open decisions and risks.

## 2. Open business decisions

| ID | Decision | Options/notes | Blocks |
|---|---|---|---|
| BIZ-001 | Store/warehouse footprint | One active store initially vs multiple physical warehouses; inventory schema is location-capable | Part 06/08 |
| BIZ-002 | Serviceability | Existing store coordinates/radius vs explicit PIN-code/service-zone table | Part 08 |
| BIZ-003 | Third-party delivery vendor | Select after coverage, pricing, SLA and integration review | Part 08 |
| BIZ-004 | Pickup | Enable only if store has staffed customer pickup procedure | Part 08/11 |
| BIZ-005 | Payment provider | Current checkout COD-only; provider decision needed before online payments | Part 07 |
| BIZ-006 | GST/invoicing policy | Confirm registration, tax treatment, invoice format and applicable rules with finance/accounting adviser | Part 07 |
| BIZ-007 | Product variants | Decide whether pack sizes are variants/SKUs or separate products | Part 05 |
| BIZ-008 | Batch/expiry tracking | Decide product categories requiring lot/expiry capture and FEFO | Part 06 |
| BIZ-009 | Substitutions | Define whether customer approval is required and how price differences are handled | Part 08 |
| BIZ-010 | Delivery slot/capacity | Define store hours, cutoffs, capacity and promises from operational reality | Part 08 |
| BIZ-011 | Refund approval thresholds | Define maker/checker levels and provider refund authority | Parts 03/07 |
| BIZ-012 | Staff responsibilities | Approve the target role/permission matrix | Part 03 |
| BIZ-013 | Production environment | Confirm official domain, Supabase project ref, storage and secrets ownership | Part 15 |
| BIZ-014 | Customer notification channels | Confirm approved SMS/email/WhatsApp vendors and consent policy | Parts 12/15 |

## 3. Technical dependencies

| Dependency | Current condition | Required action |
|---|---|---|
| Node environment | Project README requires Node 24+; prior environment lacked matching version/dependencies | Validate using Node 24+ and clean npm install |
| Deno | Required by current `npm test` script | Run in Deno-enabled CI/staging environment |
| PostgreSQL | No SQL execution confirmed in current audit | Apply full ordered migrations to disposable staging Supabase project |
| Supabase live schema | Not queried in this static architecture pass | Compare migration state with the intended staging project |
| Reservation worker | Source exists; automatic schedule not verified | Configure secret and trusted scheduler, then test expiry |
| WhatsApp provider | Server-side function exists; provider not verified | Configure Edge secrets and test against approved provider |
| Payment provider | Not configured/verified; checkout COD-only | Keep online payments disabled until full adapter verification |
| Delivery provider | No provider adapter verified | Keep third-party delivery option disabled until end-to-end test |
| RBAC | Fixed roles and coarse helper functions remain | Part 03 migration-backed authorization redesign |

## 4. Known architecture risks carried forward

1. The `/admin` route currently allows only `admin`, while the database `is_store_operator()` helper recognizes `admin`, `manager` and `developer`; this is an intentional conservative access gap until granular RBAC exists.
2. `manager`, `staff` and `billing` exist as fixed staff role labels, but `getAuthLandingPath()` only sends `admin`, `delivery` and `developer` to dedicated workspaces.
3. Initial migrations contained permissive demo-era write policies; later production-hardening migrations replace some of them. The full ordered RLS chain still requires staging/live verification.
4. `StoreContext` cart data is localStorage-backed; checkout must continue to be treated as the authoritative price/stock validation boundary.
5. Payment transaction schema accepts method labels broader than the currently implemented checkout provider flow. A method label is not a payment integration.
6. `offers` includes campaign presentation fields; marketing and price rule ownership must remain distinct.
7. The configured project ID and placeholder environment template do not establish the production project/domain.
8. A source-level migration check is not a PostgreSQL execution test.

## 5. Part 02 entry requirements

Before Part 02 changes schema or backend foundations:

- Confirm Part 01 business decisions that affect schema.
- Map existing migration objects to target domain owners.
- Preserve current table/RPC names unless a compatibility wrapper is included.
- Produce an additive migration plan and rollback/forward recovery note.
- Define which privileged writes belong in SQL RPCs versus Edge Functions.
- Define error and idempotency contracts.
- Run clean migration chain in a disposable staging Supabase project.
- Do not deploy migrations to production until Part 15 release gate.

**Part 01 is complete as an architecture specification. Business approvals and live infrastructure verification remain explicit dependencies.**
