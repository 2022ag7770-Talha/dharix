# Dharix Architecture Guide

This is the beginner-friendly architecture guide for Dharix. Read it before adding a feature or moving code between applications and packages. It describes the working foundation and the direction for planned features.

Architecture changes should update this document in the same change. If code and this guide disagree, treat the code as the immediate truth, then correct the documentation and raise the discrepancy with the team.

## 1. What Dharix Is

Dharix is a Business Operating System for small and medium-sized businesses in Pakistan. It will help businesses manage products, customers, sales, inventory, expenses, reports, users, and subscriptions.

Dharix is a multi-tenant SaaS product. A tenant is a business using Dharix. Multiple businesses will use the same product, while each business must see only its own data.

The current repository is the foundation. It has a Next.js frontend, a NestJS backend, shared TypeScript packages, and a Prisma/PostgreSQL boundary. Most business features are intentionally future work.

## 2. System At A Glance

```mermaid
flowchart LR
    Browser[User browser]
    Web[Next.js web app]
    API[NestJS API]
    Shared[Shared TypeScript packages]
    Prisma[Prisma client]
    Postgres[(PostgreSQL)]

    Browser --> Web
    Web -->|HTTPS REST| API
    Shared -.-> Web
    Shared -.-> API
    API --> Prisma
    Prisma --> Postgres
```

The main dependency direction is:

```text
Browser -> Next.js -> NestJS -> Prisma -> PostgreSQL
```

The browser does not connect directly to PostgreSQL. The frontend does not import Prisma. The backend is the trusted boundary for business rules and data access.

## 3. Monorepo Structure

Dharix uses one repository for applications and shared packages. This is called a monorepo.

```text
Dharix Product/
├── apps/
│   ├── web/                 # Next.js frontend
│   └── api/                 # NestJS backend API
├── packages/
│   ├── config/              # Shared non-secret configuration
│   ├── database/            # Prisma schema and shared Prisma client
│   ├── eslint-config/       # Shared ESLint rules
│   ├── types/               # Small transport-safe TypeScript contracts
│   ├── ui/                  # Shared UI package boundary
│   └── utils/               # Framework-independent utility boundary
├── docs/                    # Architecture and development docs
├── .env.example             # Placeholder environment template
├── package.json             # Workspace commands
├── pnpm-workspace.yaml      # Workspace package discovery
└── turbo.json               # Task orchestration and caching
```

`pnpm` installs dependencies across the workspace. Turborepo runs tasks such as `build`, `lint`, and `typecheck` in dependency order and can cache completed work.

## 4. Frontend Architecture

The frontend lives in `apps/web`. It is a Next.js App Router application written in TypeScript.

### Main frontend areas

- `src/app/layout.tsx`: global HTML metadata, providers, and global styles.
- `src/app/(public)`: public website routes. The current `/` page confirms that the app is running.
- `src/app/(auth)`: future login, registration, and recovery routes.
- `src/app/(dashboard)`: future authenticated application routes.
- `src/app/(admin)`: future administrative routes.
- `src/components`: reusable frontend components.
- `src/components/ui`: shadcn/ui primitives.
- `src/lib`: API clients and frontend integrations.
- `src/hooks`: reusable React hooks.
- `src/stores`: browser-side state stores.
- `src/types`: frontend-only types.

Parenthesized folders are route groups. They organize layouts without appearing in URLs. For example, `(public)/page.tsx` serves `/`.

The frontend manages presentation, forms, browser state, loading states, and cached API data. It is not the final authority for permissions, prices, stock, or tenant access.

## 5. Backend Architecture

The backend lives in `apps/api`. It is a NestJS modular monolith.

```text
apps/api/src/
├── main.ts                  # Application bootstrap
├── app.module.ts            # Root module
├── config/                  # Environment validation
├── common/                  # Cross-cutting guards, decorators, services
├── database/                # Nest database module boundary
└── modules/
    └── health/              # Current database/application health endpoint
```

A future feature should normally be a module under `src/modules/<feature>` with its own controller, service, DTOs, and tests. Examples include `products`, `customers`, `sales`, `inventory`, `subscriptions`, and `sync`.

NestJS provides dependency injection, routing, validation pipes, guards, and module boundaries. Controllers should stay thin: they receive requests and return responses. Services should contain use-case logic. Database calls should go through the database service or a feature repository rather than being scattered through controllers.

## 6. Database Architecture

PostgreSQL is the system of record. It is the durable source of truth for server-side business data.

Prisma is owned by `packages/database`:

```text
packages/database/
├── prisma/schema.prisma    # Shared Prisma schema
└── src/index.ts            # Shared Prisma client wrapper
```

The current schema contains only `PrismaFoundation`, a minimal internal model required for Prisma client generation. It is not a business model. Products, customers, sales, inventory, and subscriptions have not been added yet.

## 6.1 Phase B transaction boundaries

Sales are coordinated in one Prisma transaction. The API resolves the active development tenant from `x-tenant-id`, validates products, customer ownership, payment, and available stock, then calculates totals with Prisma Decimal values. It stores immutable sale-item name, SKU, unit-price, unit-cost, quantity, and line-total snapshots. The same transaction creates payments, decrements inventory, records an inventory movement, and adds a customer ledger invoice when an outstanding balance exists. A conditional inventory update prevents a concurrent checkout from overselling the available quantity.

Receipts read persisted Sale and SaleItem records through a tenant-scoped sale detail endpoint and use browser printing; they do not render from the temporary POS cart. Expenses are tenant-owned soft-archived records. The reports endpoint calculates revenue, historical cost of goods sold, gross profit, active expenses, and net profit on the server. Refunds, cancellations, FIFO/LIFO costing, authentication, offline sync, and subscription gating remain future work.

The API imports `DharixPrismaClient` from `@dharx/database` and exposes it through its NestJS database module. This keeps schema ownership in one place and gives future services the same client boundary.

## 7. How Next.js Communicates With NestJS

The web application calls the API over HTTP using REST. The public API URL comes from `NEXT_PUBLIC_API_URL`; it is safe for the browser because it is only an address, not a credential.

```mermaid
sequenceDiagram
    participant B as Browser
    participant N as Next.js
    participant A as NestJS API

    B->>N: Render page or submit form
    N->>A: HTTPS REST request
    A-->>N: JSON response
    N-->>B: HTML, server data, or client state
```

For a browser-side request, `apps/web/src/lib/api.ts` uses the configured Axios client. The browser sends data to NestJS; it never sends a query directly to PostgreSQL.

In production, the frontend and API may run on different hosts. Their URLs are supplied by deployment environment variables, so application code does not need to change between environments.

## 8. How NestJS Communicates With Prisma

A request reaches a NestJS controller. The controller calls a service. The service uses `AppPrismaService`, which extends the shared `DharixPrismaClient`.

```mermaid
flowchart TD
    Request[HTTP request] --> Controller[NestJS controller]
    Controller --> Service[Feature service]
    Service --> DB[AppPrismaService]
    DB --> Client[DharixPrismaClient]
    Client --> SQL[Generated SQL]
```

Prisma generates a typed client from `packages/database/prisma/schema.prisma`. When a model is added later, the client gains typed delegates for that model. TypeScript then catches many query and field-name mistakes before runtime.

Do not import Prisma into frontend code. Do not duplicate Prisma model definitions in `packages/types`; database models belong to the database package and API boundary.

## 9. How Prisma Communicates With PostgreSQL

Prisma reads `DATABASE_URL` from the server environment. It uses that connection string to connect to PostgreSQL and translates typed client calls into SQL.

```text
NestJS service
    -> Prisma client method
    -> SQL sent over DATABASE_URL connection
    -> PostgreSQL
    -> rows/results returned to Prisma
    -> typed result returned to NestJS
```

`DATABASE_URL` contains database credentials and is server-only. It must never use a `NEXT_PUBLIC_` prefix and must never be bundled into the browser.

Schema changes should be made in the shared Prisma schema and captured as versioned migrations when business models are introduced. Do not manually edit generated Prisma client output.

## 10. Why TypeScript

TypeScript adds static checking to JavaScript. It helps catch misspelled fields, invalid function arguments, missing return values, and mismatched API contracts before code reaches users.

Dharix uses strict TypeScript. Shared types can describe a response used by both web and API, but types do not replace runtime validation. Incoming HTTP data is untrusted and must still be validated at the backend boundary.

## 11. Why REST

REST over HTTP is a simple and widely supported boundary between the browser and API.

We use REST because it gives us:

- Clear URLs and HTTP methods such as `GET`, `POST`, `PATCH`, and `DELETE`.
- Easy debugging with browser tools, curl, and API clients.
- Straightforward caching, authentication, and monitoring.
- A stable boundary that future mobile or third-party clients can also use.

The API uses the `/api/v1` prefix so future breaking changes can be introduced under another version.

## 12. Why PostgreSQL

PostgreSQL is a mature relational database with transactions, constraints, indexes, strong SQL support, and reliable production tooling. Dharix will have related records such as sales and sale items, inventory movements, users, businesses, and subscriptions. Relational integrity is important for keeping these records correct.

PostgreSQL also gives us a strong foundation for reporting and transactional workflows without forcing the frontend or offline store to become the source of truth.

## 13. Why Prisma

Prisma gives Dharix:

- A schema that is readable and versionable.
- A generated, type-safe client for TypeScript.
- A clear migration workflow.
- Good support for relations, transactions, and PostgreSQL.
- One database boundary shared by the API and future server-side services.

Prisma is a data-access tool, not a replacement for business rules. Services still decide whether an operation is allowed and which transaction should happen.

## 14. Why A Modular Monolith

A modular monolith is one deployable backend made of clear internal modules. It is the right starting point for Dharix because the team can develop and deploy one application while keeping feature boundaries explicit.

Benefits:

- Lower operational complexity than several microservices.
- Simple local development and debugging.
- Transactions can cross related modules when necessary.
- Modules can later be extracted if scale or team ownership makes that worthwhile.

A module boundary is a design boundary even when all modules run in the same process. Avoid reaching into another module's private implementation.

## 15. Future Offline Architecture

Offline support is planned for workflows such as sales in places with unreliable connectivity. The browser would keep a local working copy in IndexedDB, accessed through Dexie.js.

```mermaid
flowchart LR
    UI[Frontend UI] --> Local[IndexedDB local store]
    Local --> Queue[Offline mutation queue]
    Queue --> Sync[Sync worker]
    Sync --> API[NestJS sync API]
    API --> DB[(PostgreSQL)]
```

The cloud database remains the source of truth. Offline mode improves availability; it does not make the browser authoritative. Sensitive data should be minimized in local storage, and local data must be cleared on logout or device removal where appropriate.

## 16. Future Synchronization Architecture

When offline mutations exist, each queued operation should carry an operation ID, entity ID, tenant ID, client timestamp, and schema/version information. The server should validate the operation, apply it when valid, and return an acknowledgement or a conflict result.

A future sync flow may be:

1. The user makes a change while online or offline.
2. The UI records the intended operation locally.
3. A sync worker sends pending operations to NestJS.
4. NestJS authenticates the user and validates the tenant.
5. The server applies an operation in a PostgreSQL transaction.
6. The server returns an acknowledgement or conflict explanation.
7. The client marks the operation complete and refreshes affected data.

Conflict rules must be chosen per business operation. Last-write-wins may be acceptable for preferences but is dangerous for money, stock, and sales. Financial operations should prefer idempotency, server validation, and explicit conflict handling.

## 17. Future Multi-Tenant Architecture

Each business is a tenant. Future business-owned tables should include a tenant discriminator such as `businessId`, with foreign keys and indexes designed around it.

```mermaid
flowchart TD
    User[Authenticated user] --> Context[Tenant context]
    Context --> Guard[NestJS authorization boundary]
    Guard --> Service[Feature service]
    Service --> Query[Query filtered by businessId]
    Query --> DB[(PostgreSQL)]
```

Tenant identity must come from trusted authentication and authorization logic, not only from a user-editable browser value. Every tenant-scoped query must enforce the tenant boundary. Admin access should be explicit, audited, and separate from ordinary tenant access.

The current repository has scaffolding for tenant concepts, but complete tenant enforcement and business tables are future work. Do not assume a route is tenant-safe merely because it accepts a tenant header.

## 18. Future Subscription Architecture

Subscription data controls which plans and capabilities a business can use. It should not be mixed into frontend-only feature flags or trusted solely because the browser hides a button.

A future subscription flow may contain:

```text
Plan definitions
    -> Business subscription
    -> Entitlements and limits
    -> Backend authorization checks
    -> Frontend visibility and helpful messaging
```

The backend must enforce limits and access. The frontend may use the entitlement response to improve the experience, but browser checks are never security controls. Billing provider webhooks should be verified on the server before subscription state changes.

## 19. Security Boundaries

Treat every boundary as a trust boundary:

- **Browser to Next.js**: browser input is untrusted. Do not place secrets in client code.
- **Next.js to NestJS**: validate request data, authenticate users, and handle authorization on the API.
- **NestJS to Prisma**: keep database access server-side and use parameterized Prisma operations.
- **Prisma to PostgreSQL**: protect `DATABASE_URL`, use least-privilege credentials, and use encrypted connections in hosted environments.
- **Tenant boundary**: verify the authenticated user's access to the requested business on every protected use case.
- **Logs and errors**: never log passwords, tokens, connection strings, or secret environment values.
- **Shared packages**: keep shared config non-secret and shared types transport-safe. Do not put Prisma models or server credentials in packages consumed by the browser.

Environment rules are documented in `docs/ENVIRONMENT.md`. The only intended browser environment variable is `NEXT_PUBLIC_API_URL`.

## 20. Which Code Belongs Where

| Code or decision                            | Location                                     | Reason                           |
| ------------------------------------------- | -------------------------------------------- | -------------------------------- |
| Page, route group, layout                   | `apps/web/src/app`                           | Next.js routing and presentation |
| Reusable React component                    | `apps/web/src/components`                    | Frontend composition             |
| Browser API client                          | `apps/web/src/lib`                           | Frontend integration with REST   |
| Browser state or UI preference              | `apps/web/src/stores`                        | Client-only state                |
| REST controller                             | `apps/api/src/modules/<feature>/controllers` | HTTP boundary                    |
| Business use case                           | `apps/api/src/modules/<feature>/services`    | Trusted server logic             |
| Authentication or tenant guard              | `apps/api/src/common` or feature boundary    | Cross-cutting backend protection |
| Environment validation                      | `apps/api/src/config`                        | Server startup configuration     |
| Prisma schema and generated client boundary | `packages/database`                          | One database owner               |
| Cross-app request/response contract         | `packages/types`                             | Shared transport-safe TypeScript |
| Non-secret shared constants                 | `packages/config`                            | Safe, reusable configuration     |
| Framework-independent reusable helper       | `packages/utils`                             | Only when genuinely shared       |
| UI primitive                                | `packages/ui` or frontend UI boundary        | Reusable presentation            |

Keep code close to the boundary that owns it. Do not move a helper into a shared package just because it is convenient once.

## 21. Example: Health Request

The current health endpoint demonstrates the full server path:

```mermaid
sequenceDiagram
    participant B as Browser or curl
    participant C as HealthController
    participant P as AppPrismaService
    participant PG as PostgreSQL

    B->>C: GET /api/v1/health
    C->>P: SELECT 1
    P->>PG: Execute query
    PG-->>P: Connection succeeds
    P-->>C: Query result
    C-->>B: { status: "ok", database: "connected" }
```

## 22. Example: Future Product Read

A future product request could flow like this:

```text
1. The browser requests GET /api/v1/products.
2. NestJS authenticates the request.
3. A tenant guard establishes the business context.
4. ProductsController passes the request to ProductsService.
5. ProductsService asks AppPrismaService for active products for that businessId.
6. Prisma generates a parameterized SQL query.
7. PostgreSQL returns rows.
8. The service maps database results to a safe API response.
9. NestJS returns JSON.
10. Next.js stores or renders the response.
```

The browser must not decide which rows are allowed. The API must apply the tenant filter and authorization before returning data.

## 23. Example: Future Sale While Offline

```text
1. A cashier creates a sale in the frontend.
2. The UI writes an operation to the local Dexie queue.
3. The UI shows the sale as pending synchronization.
4. A sync worker sends the operation when connectivity returns.
5. NestJS authenticates the user and checks the business.
6. The server validates prices, stock, and idempotency.
7. Prisma writes the sale and stock movement in one PostgreSQL transaction.
8. The server acknowledges the operation.
9. The browser marks the queue item synchronized.
```

This flow is planned, not implemented in the current foundation.

## 24. Daily Developer Checklist

Before opening a pull request:

```bash
pnpm install
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
```

When changing the database boundary, also run:

```bash
pnpm db:validate
pnpm db:generate
```

When architecture changes, update this document and the focused documentation under `docs/`. Keep examples honest about what exists today and what is only planned.
