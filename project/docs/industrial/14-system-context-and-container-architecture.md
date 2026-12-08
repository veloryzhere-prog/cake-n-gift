# Part 01.4 — System Context and Application Architecture

**Status:** Repository-specific static architecture map  
**Scope:** Current system plus clearly marked target boundaries

## 1. System context (C4 level 1)

```mermaid
flowchart LR
  Customer[Customer]
  Admin[Owner / Admin / Business Staff]
  Delivery[Internal Delivery Staff]
  Provider[Third-party Delivery Provider\nTarget integration]
  Pay[Payment Provider\nNot configured/verified]
  Notify[Notification Provider]

  TDS[The Daily Shop 2.0\nReact commerce platform]
  Auth[Supabase Auth]
  DB[(Supabase PostgreSQL)]
  Storage[(Supabase Storage)]
  Edge[Supabase Edge Functions\nDeno]
  Scheduler[Trusted Scheduler\nReservation expiry must be configured]

  Customer -->|Browse, cart, checkout, account| TDS
  Admin -->|Manage business operations| TDS
  Delivery -->|Assigned deliveries| TDS
  TDS -->|Sessions and identity| Auth
  TDS -->|RLS-scoped data access| DB
  TDS -->|Privileged operations| Edge
  Edge -->|Transactions and RPCs| DB
  TDS -->|Product/campaign media| Storage
  Edge -.->|Future adapter contract| Provider
  Edge -.->|Future verified payment adapter| Pay
  Edge -->|Configured messages| Notify
  Scheduler -->|Invoke expiry job| Edge
```

### Context notes

- Supabase Auth, PostgreSQL and Storage are current platform dependencies in the source.
- Edge Functions are present in the repository and own several privileged operations.
- Notification capabilities exist, including a server-side WhatsApp function, but provider configuration/deployment is not verified.
- Payment-provider and external delivery-provider integrations are future/blocked capabilities in the inspected source, not active integrations.
- The scheduler is a required external operational dependency for automatic reservation expiry; a function in source does not prove it is scheduled.

## 2. Current application containers (C4 level 2)

```mermaid
flowchart TB
  subgraph Browser[Browser / PWA]
    Store[Storefront routes\nReact 18 + TS]
    AdminUI[Admin routes\nReact 18 + TS]
    DeliveryUI[Delivery routes\nReact 18 + TS]
    DeveloperUI[Developer control centre\nReact 18 + TS]
    Shared[Shared StoreContext, components,\ncommerce helpers and Supabase client]
    Store --> Shared
    AdminUI --> Shared
    DeliveryUI --> Shared
    DeveloperUI --> Shared
  end

  subgraph Supabase[Supabase project boundary]
    Auth[Auth]
    PostgREST[PostgREST / RLS]
    Postgres[(PostgreSQL schema and RPCs)]
    ObjectStorage[(Storage: media bucket)]
    Functions[Edge Functions / Deno]
    PostgREST --> Postgres
    Functions --> Postgres
  end

  Store --> Auth
  AdminUI --> Auth
  DeliveryUI --> Auth
  DeveloperUI --> Auth
  Shared --> PostgREST
  Shared --> ObjectStorage
  Shared --> Functions
```

## 3. Current route map

| Route family | Primary source | Current responsibilities |
|---|---|---|
| `/` and customer routes | `src/App.tsx`, `src/pages/*` | Shopping, accounts, checkout, orders, policy/help |
| `/admin/*` | `src/pages/admin/*` | Business administration; route currently gated to `admin` |
| `/delivery/*` | `src/pages/delivery/*` | Delivery staff login, assigned work and profile |
| `/developer/*` | `src/pages/developer/*` | Technical content/settings/health/feature and audit workspaces |

The route map must be updated as new pages are added. Do not create route-level access that is broader than the database and Edge Function authorization contract.

## 4. Source directory map

| Path | Responsibility |
|---|---|
| `src/App.tsx` | Route declarations, lazy page loading and shared layouts |
| `src/components/` | Shared navigation, product, cart, marketing, protected-route and utility UI |
| `src/pages/` | Storefront pages |
| `src/pages/admin/` | Business admin pages |
| `src/pages/delivery/` | Delivery staff workspace |
| `src/pages/developer/` | Technical/developer workspace |
| `src/store/StoreContext.tsx` | Shared customer cart, wishlist, auth hydration, toast and search state |
| `src/lib/` | Supabase client, data types, commerce helpers, campaigns, CMS and service helpers |
| `supabase/migrations/` | Ordered PostgreSQL schema and function changes |
| `supabase/functions/` | Deno server-side operations and integrations |
| `supabase/templates/` | Auth email templates |
| `scripts/` | Static architecture/contract verification scripts |
| `tests/` | Existing Deno unit tests |
| `docs/industrial/` | Industrial audit, implementation and test records |

## 5. Current and target deployment view

```mermaid
flowchart TB
  subgraph Dev[Development]
    LocalVite[Vite dev server]
    LocalEnv[Local public environment config]
  end
  subgraph Stage[Staging - REQUIRED VALIDATION ENVIRONMENT]
    StageWeb[Staging frontend deployment]
    StageSupabase[Dedicated staging Supabase project]
    StageJobs[Staging scheduler and Edge Function secrets]
  end
  subgraph Prod[Production - NOT VERIFIED IN THIS AUDIT]
    ProdWeb[Production frontend]
    ProdSupabase[Production Supabase project]
    ProdJobs[Production scheduler and provider secrets]
  end
  LocalVite --> StageWeb
  StageWeb --> StageSupabase
  StageJobs --> StageSupabase
  ProdWeb --> ProdSupabase
  ProdJobs --> ProdSupabase
```

The diagram is a target environment separation model, not a claim that staging or production is deployed. The repository contains a `project_id` in `supabase/config.toml` and a placeholder `.env.example`; the authoritative production project/domain must be confirmed separately.

## 6. Trust boundaries

1. **Browser to Supabase:** browser code is untrusted. All writes must be RLS-limited and validated.
2. **Browser to Edge Function:** the function must validate the JWT, verify role/permission, validate input and apply rate/idempotency protections.
3. **Edge Function to PostgreSQL:** service-role credentials bypass RLS; use them only after explicit caller authorization and only for the needed operation.
4. **Provider webhook to Edge Function:** verify signature/shared secret and provider event identity before any state mutation.
5. **Scheduler to expiry function:** authenticate with a dedicated secret or platform-supported scheduler identity; do not expose a public unauthenticated mutation endpoint.
6. **Storage upload:** validate authorization, MIME type, size, path ownership and allowed bucket rules.

## 7. Architecture boundary rules

- Keep storefront, admin, delivery and developer routes in the existing SPA unless a documented scale/security requirement justifies splitting deployments.
- Keep domain logic in reusable service modules and database RPC/Edge Function boundaries, not in individual page components.
- The browser may calculate display estimates, but the server recalculates every transaction amount and inventory decision.
- Keep payment and delivery provider adapters independent of order-domain models.
- Do not introduce microservices in Part 01; define modular boundaries first.
- Do not duplicate homepage content between admin and developer pages. Decide the canonical publication owner before expanding the CMS.
