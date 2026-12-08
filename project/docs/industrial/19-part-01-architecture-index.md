# Part 01 — Architecture document index

| Document | Purpose |
|---|---|
| [13 — Product strategy and system architecture](13-part-01-product-strategy-and-system-architecture.md) | Product vision, operating model, current baseline, target domains, workflow and architecture gaps |
| [14 — System context and container architecture](14-system-context-and-container-architecture.md) | C4-style context/container diagrams, route groups, source map, deployment boundaries and trust boundaries |
| [15 — Domain ownership and contracts](15-domain-ownership-and-contracts.md) | Data ownership, existing schema mapping, operation contracts, event catalogue and error contract |
| [16 — Operating model and workflows](16-business-operating-model-and-workflows.md) | Stock, checkout, POS, procurement, hybrid fulfilment and marketing workflow design |
| [17 — Architecture decision records](17-architecture-decision-records.md) | Accepted architectural decisions, consequences and deferred choices |
| [18 — Acceptance and open decisions](18-part-01-acceptance-and-open-decisions.md) | Completion checks, business decisions, technical dependencies and Part 02 entry requirements |
| [20 — Delivery manifest](20-part-01-delivery-manifest.md) | Files delivered, source changes, current repository facts and verification limits |

## Verification

Run:

```bash
npm run verify:part1-architecture
```

This validates that the architecture documents and referenced source anchors exist, key locked decisions are present, Markdown fences are balanced, and the current migration/Edge Function inventory matches the inspected repository. It does not execute PostgreSQL, validate Mermaid rendering, or prove live deployment state.
