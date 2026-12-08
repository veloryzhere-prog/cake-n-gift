# Part 05 — Verification, Acceptance & Open Gates

## Source-level verification

Run from the project root:

```bash
npm run verify:part5
npm run test:product-csv
npm run verify:all-static
npm run typecheck
npm run lint
npm run build
```

`verify:part5` checks the presence of the agreed WBS modules, additive migration safeguards, RLS and permission boundaries, atomic invoker RPCs, admin/public routing, import/export constraints, and customer presentation integration. `test:product-csv` exercises CSV parsing, validation and row-level errors.

## Operational verification not completed in this source workspace

- Full dependency-backed TypeScript typecheck and ESLint require the project's pinned dependencies.
- Vite production build requires the full Node 24+ project environment described in the project README.
- PostgreSQL execution of all migrations and RPCs must occur on a disposable Supabase staging project.
- RLS policies and Storage policies require actual JWT-backed integration tests for anon, customer, catalogue manager and denied staff.
- Browser interaction tests must verify image upload/optimization, variant editor, CSV import progress, collection authoring, mobile layouts and SEO metadata.

## Release blockers

Do not deploy this migration to production until the complete migration sequence, cross-table SKU/barcode concurrency checks, category-cycle tests, RLS negative tests, collection/media RPC rollback tests and application build have passed in staging.
