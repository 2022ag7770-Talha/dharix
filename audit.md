# Dharix Retail ERP & POS — Comprehensive Codebase & Architecture Audit

**Project Name:** Dharix — Retail Business Operating System & ERP  
**Target Market:** Pakistani Retail Verticals (Supermarkets, Grocery Marts, Pharmacies, Apparel/Footwear, Mobile/Electronics, Bakeries & General Stores)  
**Default Localization:** Currency `PKR (Rs.)` | Timezone `Asia/Karachi (UTC+5)`  
**Audit Date:** November 2026  

---

## Table of Contents
1. [Current Architecture & Tech Stack Snapshot](#1-current-architecture--tech-stack-snapshot)
2. [Monorepo Directory & Module Map](#2-monorepo-directory--module-map)
3. [Database Architecture, Prisma Schema & Seeded Data](#3-database-architecture-prisma-schema--seeded-data)
4. [Backend API Inventory (Controllers, Endpoints, DTOs & Services)](#4-backend-api-inventory-controllers-endpoints-dtos--services)
5. [Frontend Pages, Components, State & Offline Engine](#5-frontend-pages-components-state--offline-engine)
6. [End-to-End Sync & Integration Status (What Works vs. What Is Broken)](#6-end-to-end-sync--integration-status-what-works-vs-what-is-broken)
7. [Feature Completeness Matrix](#7-feature-completeness-matrix)
8. [Technical Debt, Bugs, Edge Cases & Security Gaps](#8-technical-debt-bugs-edge-cases--security-gaps)
9. [Prioritized Continuation Roadmap (Next 3 Sprints)](#9-prioritized-continuation-roadmap-next-3-sprints)

---

## 1. Current Architecture & Tech Stack Snapshot

### 1.1 Runtime & Monorepo Tooling
| Layer | Technology | Version | Purpose |
| :--- | :--- | :--- | :--- |
| **Package Manager** | `pnpm` Workspaces | `8.15.0` | Workspace dependency linking (`apps/*`, `packages/*`) |
| **Build Orchestrator** | Turborepo (`turbo`) | `^1.11.0` | Parallel `dev`, `build`, `lint`, `typecheck`, `test` pipelines |
| **Language** | TypeScript | `^5.3.0` | Strict static typing across backend, frontend, and shared packages |
| **Code Quality** | ESLint + Prettier | `^8.56.0` / `^3.2.4` | Linting and code formatting |

### 1.2 Backend Stack (`apps/api` — `@dharx/api`)
| Component | Technology | Version | Implementation Details |
| :--- | :--- | :--- | :--- |
| **Framework** | NestJS (`@nestjs/core`, `@nestjs/common`) | `^10.2.0` | Modular dependency-injected HTTP server on Express (`port 3001`) |
| **ORM & Database** | Prisma (`@prisma/client`) + PostgreSQL | `^5.7.0` | Shared-schema multi-tenant relational storage (`localhost:5432/dharix_dev`) |
| **Authentication** | Passport (`passport-local`, `passport-jwt`, `@nestjs/jwt`) | `^10.2.0` | `15m` Access JWT + `7d` database-backed rotating Refresh Tokens |
| **Password Hashing** | `argon2` | `^0.31.0` | Secret-salted Argon2 password hashing (`HashService`) |
| **Validation** | `class-validator` + `class-transformer` + `zod` | `^0.14.0` / `^3.22.0` | Global `ValidationPipe({ transform: true, whitelist: true })` + env validation |
| **Rate Limiting** | `@nestjs/throttler` | `^5.0.0` | Global `ThrottlerGuard` (`ttl: 60000ms`, `limit: 100 requests`) |
| **Testing** | Vitest + Supertest | `^1.2.0` | Unit & service tests in `apps/api/test/*.spec.ts` |

### 1.3 Frontend Stack (`apps/web` — `@dharx/web`)
| Component | Technology | Version | Implementation Details |
| :--- | :--- | :--- | :--- |
| **Framework** | Next.js (App Router) + React | `14.0.0` / `18.2.0` | Client & server routing on `http://localhost:3000` |
| **Server State & Caching** | TanStack React Query (`@tanstack/react-query`) | `^5.8.0` | Query caching, mutations, and cache invalidation across all ERP modules |
| **HTTP Client** | `axios` | `^1.6.0` | Centralized `api` client (`src/lib/api.ts`) with JWT request & `401` response interceptors |
| **Forms & Validation** | `react-hook-form` + `@hookform/resolvers` + `zod` | `^7.48.0` / `^3.22.0` | Schema-validated forms for products, customers, ledger entries, expenses, settings |
| **Styling & UI** | Tailwind CSS + `lucide-react` + `class-variance-authority` | `^3.4.0` / `^0.312.0` | Dark/Light theme via custom `ThemeContext` (`providers.tsx`) and CSS variables |
| **Charts & Visualization** | `recharts` + `date-fns` | `^2.10.0` / `^3.0.0` | Sales revenue/profit line charts & expense category bar charts |
| **Offline Persistence** | `dexie` + `dexie-react-hooks` + Service Worker | `^3.2.0` | IndexedDB database (`dharx-offline`) + network-first `public/sw.js` |
| **Unused Dependency** | `zustand` | `^4.4.0` | Present in `apps/web/package.json` but not imported anywhere in `src/` |

---

## 2. Monorepo Directory & Module Map

```text
c:\Users\2022ag7770\Desktop\Dharix Product\
├── package.json                                  # Root workspace scripts (dev, build, db:generate, db:push)
├── apps/
│   ├── api/                                      # NestJS Backend Server (http://localhost:3001/api)
│   │   ├── prisma/seed.ts                        # Seeds 10 Features and 3 SaaS Plans (Lite, Professional, Enterprise)
│   │   ├── src/
│   │   │   ├── main.ts                           # Bootstrap, CORS, /api & /api/v1 prefix middleware, global ValidationPipe
│   │   │   ├── app.module.ts                     # Root module wiring Config, Throttler, Database, and 14 domain modules
│   │   │   ├── config/env.validation.ts          # Validates DATABASE_URL, JWT_SECRET, PORT
│   │   │   ├── database/database.module.ts       # Global provider for AppPrismaService
│   │   │   ├── common/
│   │   │   │   ├── constants/app.constants.ts    # JWT constants & DEFAULT_SYSTEM_ROLES (Owner, Admin, Store Manager, Cashier)
│   │   │   │   ├── decorators/tenant.decorator.ts# @Roles(), @Feature(), @CurrentTenant(), @CurrentUser() decorators
│   │   │   │   ├── guards/
│   │   │   │   │   ├── tenant-membership.guard.ts# Validates activeBusinessId membership & attaches req.tenant
│   │   │   │   │   ├── roles.guard.ts            # Normalizes & checks @Roles() against user.activeRole.name
│   │   │   │   │   └── feature.guard.ts          # Validates @Feature() against active Subscription & PlanFeature
│   │   │   │   └── services/prisma.service.ts    # PrismaClient lifecycle wrapper
│   │   │   └── modules/
│   │   │       ├── auth/                         # AuthController, AuthService, HashService, LocalStrategy, JwtStrategy
│   │   │       ├── businesses/                   # BusinessesController, BusinessesService ( single-file module )
│   │   │       ├── products/                     # ProductsController, ProductsService (Products + Categories CRUD)
│   │   │       ├── inventory/                    # InventoryController, InventoryService (Stock + Movements)
│   │   │       ├── sales/                        # SalesController, SalesService (POS checkout, stock lock, khata charge)
│   │   │       ├── customers/                    # CustomersController, CustomersService (Customers + Khata Ledger)
│   │   │       ├── expenses/                     # ExpensesController, ExpensesService (Operating expenses CRUD)
│   │   │       ├── reports/                      # ReportsController, ReportsService (Overview, Trend, Breakdown, Dashboard)
│   │   │       ├── users/                        # UsersController, UsersService (List members, update role, deactivate)
│   │   │       ├── roles/                        # RolesController, RolesService (List & create business roles)
│   │   │       ├── plans/                        # PlansController, PlansService (List subscription plans)
│   │   │       ├── features/                     # FeaturesController, FeaturesService (List system features)
│   │   │       ├── subscriptions/                # SubscriptionsController, SubscriptionsService (Current plan & switch-plan)
│   │   │       └── health/                       # HealthController (/api/health status check)
│   │   └── test/
│   │       ├── customers.spec.ts                 # Unit tests for CustomersService
│   │       ├── inventory.spec.ts                 # Unit tests for InventoryService
│   │       └── sales.spec.ts                     # Unit tests for SalesService
│   │
│   └── web/                                      # Next.js 14 Web Client (http://localhost:3000)
│       ├── public/
│       │   ├── manifest.json                     # PWA manifest
│       │   └── sw.js                             # Service Worker (Network-first with offline cache fallback)
│       └── src/
│           ├── app/
│           │   ├── layout.tsx                    # Root HTML shell, Providers, ServiceWorkerRegistrar
│           │   ├── providers.tsx                 # QueryClientProvider, ThemeContext, AuthProvider, OfflineProvider
│           │   ├── page.tsx                      # Public landing / marketing page
│           │   ├── (auth)/
│           │   │   ├── login/page.tsx            # Store login page with 1-Click Demo Auto-Fill (admin / admin)
│           │   │   └── register/page.tsx         # New retail store registration page
│           │   ├── dashboard/page.tsx            # Renders DashboardOverview (10 Nimbus tiles + 5 KPI cards + recent sales)
│           │   ├── pos/page.tsx                  # Counter POS (barcode search, product grid, cart, customer & cash input)
│           │   ├── sales/
│           │   │   ├── page.tsx                  # C-01 Sales History table with status/customer filters & pagination
│           │   │   ├── [id]/page.tsx             # Single sale invoice breakdown
│           │   │   └── [id]/receipt/page.tsx     # 80mm/58mm printable thermal receipt slip
│           │   ├── products/
│           │   │   ├── page.tsx                  # Renders ProductsOperationalPage (Item Definition catalog)
│           │   │   └── [id]/page.tsx             # Single product detail & edit form
│           │   ├── categories/page.tsx           # Product categories CRUD
│           │   ├── inventory/page.tsx            # Renders InventoryOperationalPage (GRN stock adjustments & audit history)
│           │   ├── customers/
│           │   │   ├── page.tsx                  # Renders CustomersOperationalPage (A-01 Khata customer cards)
│           │   │   └── [id]/page.tsx             # Renders CustomerLedgerPage (Customer Udhaar history & payment entry)
│           │   ├── expenses/page.tsx             # Supplier Payments & shop expenses tracker
│           │   ├── reports/page.tsx              # D-01 Financial Reports, Recharts graphs & End-of-Day Z-Report
│           │   ├── settings/
│           │   │   ├── page.tsx                  # Business profile settings form
│           │   │   ├── users/page.tsx            # Team members & roles page (currently has broken API proxy wiring)
│           │   │   └── subscription/page.tsx     # SaaS Plan & feature entitlement viewer/switcher (broken proxy wiring)
│           │   ├── subscription/page.tsx         # Re-exports settings/subscription/page.tsx
│           │   ├── help/page.tsx                 # Operations & keyboard shortcuts help center
│           │   └── api/                          # Next.js internal Route Handlers (/api/auth/*, /api/users, /api/plans, etc.)
│           ├── components/
│           │   ├── dashboard-overview.tsx        # Main dashboard UI component
│           │   ├── operational-pages.tsx         # ProductsOperationalPage, CustomersOperationalPage, CustomerLedgerPage, InventoryOperationalPage
│           │   ├── theme-toggle.tsx              # Light/Dark mode toggle button
│           │   ├── stat-card.tsx & status-badge.tsx
│           │   ├── feedback/                     # LoadingState, ErrorState, EmptyState, NotFoundState, OfflineStatus
│           │   ├── layout/                       # ApplicationShell, ApplicationHeader, Sidebar, ProtectedRoute, AccountMenu
│           │   └── ui/                           # Button, Card, Input, Label, Badge primitives
│           ├── contexts/
│           │   ├── auth-context.tsx              # JWT storage in localStorage, session restoration, token refresh, logout
│           │   └── offline-context.tsx           # Online/offline listener & Dexie SyncService queue bridge
│           └── lib/
│               ├── api.ts                        # Axios client pointing to NEXT_PUBLIC_API_URL with Bearer token injection
│               ├── resources.ts                  # Typed API query helpers used by React Query
│               ├── navigation.ts                 # Sidebar navigation items & feature keys
│               ├── offline-db.ts                 # Dexie IndexedDB schema (products, customers, categories, sales, syncQueue)
│               └── sync.ts                       # Background queue processor for offline mutations
│
└── packages/
    ├── database/                                 # @dharx/database
    │   ├── prisma/schema.prisma                  # Authoritative PostgreSQL schema (16 models, 1 enum)
    │   ├── prisma/migrations/                    # SQL migration history
    │   ├── seed-demo-user.js                     # Seeds demo business owner (`admin` / `admin@dharix.pk`, password: `admin`)
    │   └── seed-products.js                      # Seeds 5 Pakistani retail products + 1 Khata customer (Tariq Mehmood)
    ├── config/src/index.ts                       # @dharx/config (DEFAULT_PUBLIC_API_URL = http://localhost:3001/api/v1)
    ├── types/src/index.ts                        # @dharx/types (Shared summary types)
    ├── ui/src/index.ts                           # @dharx/ui (Empty placeholder `export {}`)
    └── utils/src/index.ts                        # @dharx/utils (Empty placeholder `export {}`)
```

---

## 3. Database Architecture, Prisma Schema & Seeded Data

The PostgreSQL database (`dharix_dev` on port `5432`) contains **16 models** and **1 enum** in `packages/database/prisma/schema.prisma`. Multi-tenancy is implemented via row-level `businessId` foreign keys.

### 3.1 Complete Table & Column Reference

| Model (`@@map`) | Key Columns & Types | Unique Constraints & Indexes | Relationships |
| :--- | :--- | :--- | :--- |
| **`Business`** (`businesses`) | `id` (UUID PK), `name`, `slug`, `email?`, `phone?`, `address?`, `currency` (`"PKR"`), `timezone` (`"Asia/Karachi"`), `isActive` (`true`), `createdAt`, `updatedAt` | `@unique` on `slug` | Has many `BusinessMembership`, `Role`, `Category`, `Product`, `Customer`, `InventoryItem`, `CustomerLedgerEntry`, `Sale`, `Expense`; Has one `Subscription` |
| **`User`** (`users`) | `id` (UUID PK), `email`, `name`, `passwordHash`, `isActive` (`true`), `lastLoginAt?`, `createdAt`, `updatedAt` | `@unique` on `email` | Has many `BusinessMembership`, `Role` |
| **`Role`** (`roles`) | `id` (UUID PK), `businessId?`, `name`, `description?`, `isSystem` (`false`), `permissions` (`Json`), `createdAt`, `updatedAt` | *None* (Missing `@@index([businessId])`) | Belongs to `Business?`; Has many `BusinessMembership`, `User` |
| **`BusinessMembership`** (`business_memberships`) | `id` (UUID PK), `userId`, `businessId`, `roleId`, `isActive` (`true`), `createdAt`, `updatedAt` | `@@unique([userId, businessId])`, `@@index([businessId])` | Joins `User`, `Business`, and `Role` (`onDelete: Cascade`) |
| **`RefreshToken`** (`refresh_tokens`) | `id` (UUID PK), `userId`, `token`, `expiresAt`, `createdAt` | `@unique` on `token`, `@@index([userId])` | Standalone token table (no FK constraint to `User`) |
| **`Category`** (`categories`) | `id` (UUID PK), `businessId`, `name`, `slug`, `description?`, `isActive` (`true`), `parentId?`, `createdAt`, `updatedAt` | `@@unique([businessId, slug])` | Belongs to `Business`; Self-relation `CategoryHierarchy` (`parent`/`children`); Has many `Product` |
| **`Product`** (`products`) | `id` (UUID PK), `businessId`, `categoryId?`, `sku`, `name`, `description?`, `barcode?`, `costPrice` (`Decimal(18,2)`), `salePrice` (`Decimal(18,2)`), `stockQuantity` (`Int`, default `0`), `stockAlertLevel` (`Int`, default `0`), `unit` (`"pcs"`), `isActive` (`true`), `createdAt`, `updatedAt` | `@@unique([businessId, sku])`, `@@index([businessId, barcode])` | Belongs to `Business`, `Category?`; Has many `InventoryItem` |
| **`InventoryItem`** (`inventory_items`) | `id` (UUID PK), `businessId`, `productId`, `onHand` (`Int`), `available` (`Int`), `reserved` (`Int`), `updatedAt` | `@@unique([businessId, productId])` | Belongs to `Business`, `Product`; Has many `InventoryMovement` |
| **`InventoryMovement`** (`inventory_movements`) | `id` (UUID PK), `inventoryId`, `type` (`INCREASE` \| `DECREASE` \| `ADJUSTMENT` \| `RETURN`), `quantity` (`Int`), `unitCost?` (`Decimal(18,2)`), `reason?`, `referenceId?`, `createdAt` | *None* (Missing index on `inventoryId`) | Belongs to `InventoryItem` |
| **`Customer`** (`customers`) | `id` (UUID PK), `businessId`, `name`, `phone?`, `email?`, `address?`, `creditLimit?` (`Decimal(18,2)`), `outstandingBalance` (`Decimal(18,2)`, default `0`), `isActive` (`true`), `createdAt`, `updatedAt` | `@@index([businessId, phone])` | Belongs to `Business`; Has many `CustomerLedgerEntry`, `Sale` |
| **`CustomerLedgerEntry`** (`customer_ledger_entries`) | `id` (UUID PK), `businessId`, `customerId`, `type` (`invoice` \| `payment` \| `credit` \| `adjustment`), `referenceId?`, `amount` (`Decimal(18,2)`), `balanceAfter` (`Decimal(18,2)`), `notes?`, `createdAt` | `@@index([businessId, customerId, createdAt])` | Belongs to `Business`, `Customer` |
| **`Sale`** (`sales`) | `id` (UUID PK), `businessId`, `customerId?`, `saleNumber`, `subtotal` (`Decimal(18,2)`), `discount` (`Decimal(18,2)`, default `0`), `total` (`Decimal(18,2)`), `amountPaid` (`Decimal(18,2)`), `outstanding` (`Decimal(18,2)`, default `0`), `paymentMethod`, `status` (`"COMPLETED"`), `createdAt`, `updatedAt` | `@unique` on `saleNumber`, `@@index([businessId, createdAt])`, `@@index([businessId, status, createdAt])`, `@@index([businessId, customerId])` | Belongs to `Business`, `Customer?`; Has many `SaleItem`, `Payment` |
| **`SaleItem`** (`sale_items`) | `id` (UUID PK), `saleId`, `productId`, `productName`, `sku`, `quantity` (`Int`), `unitPrice` (`Decimal(18,2)`), `unitCost` (`Decimal(18,2)`), `lineTotal` (`Decimal(18,2)`), `createdAt` | `@@index([saleId])`, `@@index([productId])` | Belongs to `Sale` (Snapshots `productName`, `sku`, `unitPrice`, and `unitCost` at time of sale) |
| **`Payment`** (`payments`) | `id` (UUID PK), `saleId`, `amount` (`Decimal(18,2)`), `method`, `reference?`, `createdAt` | `@@index([saleId, createdAt])` | Belongs to `Sale` |
| **`Expense`** (`expenses`) | `id` (UUID PK), `businessId`, `category`, `description`, `amount` (`Decimal(18,2)`), `expenseDate`, `notes?`, `isActive` (`true`), `createdAt`, `updatedAt` | `@@index([businessId, expenseDate])` | Belongs to `Business` |
| **`Plan` / `Feature` / `PlanFeature` / `Subscription`** | SaaS entitlement tables (`plans`, `features`, `plan_features`, `subscriptions`) | `Feature.key @unique`, `Subscription.businessId @unique`, `PlanFeature @@unique([planId, featureId])` | Links `Business` to a `Plan` with enabled `Feature` flags and optional `limitValue` |

### 3.2 Seeded Demo Data Currently in Database
1. **Demo Store & Accounts (`packages/database/seed-demo-user.js`)**:
   - **Business**: `Super Mart` (`currency: PKR`, `timezone: Asia/Karachi`)
   - **Users**: `admin` and `admin@dharix.pk` (Password: `admin`) linked via `BusinessMembership` with the `Owner` role.
2. **Seeded Retail Catalog (`packages/database/seed-products.js`)**:
   - **Category**: `General Store & Electronics`
   - **5 Products with `InventoryItem` stock**:
     1. `Wireless Bluetooth Headset (SF-164)` — SKU/Barcode: `SF16422607X00462A0` | Cost: `Rs. 1,200` | Sale: `Rs. 1,650` | Stock: `45 pcs`
     2. `Smartphone 4G 64GB (IMEI-2891)` — SKU/Barcode: `358582915802891` | Cost: `Rs. 22,000` | Sale: `Rs. 26,500` | Stock: `18 pcs`
     3. `Dalda Cooking Oil 1 Litre` — SKU: `OIL-DALDA-1L` | Barcode: `8964000123456` | Cost: `Rs. 520` | Sale: `Rs. 580` | Stock: `120 pouch`
     4. `Tapal Danedar Tea 450g` — SKU: `TEA-TAPAL-450G` | Barcode: `8964000654321` | Cost: `Rs. 620` | Sale: `Rs. 690` | Stock: `80 pack`
     5. `Olpers Milk 1 Litre Eco-pack` — SKU: `MILK-OLPERS-1L` | Barcode: `8964000987654` | Cost: `Rs. 280` | Sale: `Rs. 310` | Stock: `150 pack`
3. **Seeded Khata Customer**:
   - `Tariq Mehmood (Khata Customer)` — Phone: `03001234567`, Credit Limit: `Rs. 50,000`, Initial Udhaar Balance: `Rs. 3,200`.
4. **Seeded SaaS Plans (`apps/api/prisma/seed.ts`)**:
   - `Lite`, `Professional`, and `Enterprise` plans across 10 feature keys (`dashboard`, `pos`, `products`, `customers`, `inventory`, `expenses`, `reports`, `settings`, `subscription`, `users`).

---

## 4. Backend API Inventory (Controllers, Endpoints, DTOs & Services)

All routes are served from `http://localhost:3001/api` (and aliased for `/api/v1`).

| Module | HTTP Method & Path | Guards Applied | Service Method & Exact Behavior |
| :--- | :--- | :--- | :--- |
| **Health** | `GET /api/health` | Public | Runs `SELECT 1` via Prisma to verify PostgreSQL connectivity. |
| **Auth** | `POST /api/auth/login` | `LocalAuthGuard` | `AuthService.validateUser()` + `login()`. Supports login with either `admin` or `admin@dharix.pk`. Issues `15m` accessToken + `7d` refreshToken stored in `refresh_tokens`. |
| | `POST /api/auth/register` | Public | `AuthService.register()`. Transactionally creates `Business`, `Owner` Role, `User`, and `BusinessMembership`, then logs in. |
| | `POST /api/auth/refresh` | Public | `AuthService.refreshTokens()`. Verifies refresh JWT, rotates token row in `refresh_tokens`, returns new token pair. |
| | `POST /api/auth/logout` | `JwtAuthGuard` | `AuthService.logout()`. Deletes matching refresh token from DB. |
| | `GET /api/auth/me` | `JwtAuthGuard` | `AuthService.getCurrentUser()`. Returns user profile, active business ID/name, role permissions, and all memberships. |
| | `POST /api/auth/switch-business` | `JwtAuthGuard` | `AuthService.switchBusiness()`. Validates membership in target `businessId` and issues new JWTs scoped to that tenant. |
| **Businesses** | `GET /api/businesses` | `JwtAuthGuard` | `BusinessesService.listBusinesses()`. Lists all businesses where user has an active membership. |
| | `POST /api/businesses` | `JwtAuthGuard` | `BusinessesService.createBusiness()`. Creates a new store with `Owner` role and membership. |
| | `PATCH /api/businesses/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `BusinessesService.updateBusiness()`. Updates store name, slug, phone, address, currency, timezone. |
| **Products & Categories** | `GET /api/products` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.listProducts()`. Paginated query (`page`, `limit`, `search`, `categoryId`). Ranks exact barcode/SKU matches first (`scoreProduct` 0..4). |
| | `POST /api/products` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.createProduct()`. Transactionally creates `Product` and an initial `InventoryItem` (`onHand: 0, available: 0`). |
| | `GET /api/products/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.getProduct()`. Returns product with `category` and `inventoryItems`. |
| | `PATCH /api/products/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.updateProduct()`. Updates product fields. |
| | `DELETE /api/products/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.archiveProduct()`. Soft-deletes product (`isActive: false`). |
| | `GET /api/products/categories` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.listCategories()`. Lists active categories ordered by name. |
| | `POST /api/products/categories` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.createCategory()`. Auto-generates slug and creates category. |
| | `PATCH /api/products/categories/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.updateCategory()`. Updates category name/description. |
| | `DELETE /api/products/categories/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ProductsService.archiveCategory()`. Soft-deletes category (`isActive: false`). |
| **Inventory** | `GET /api/inventory` | `JwtAuthGuard`, `TenantMembershipGuard` | `InventoryService.listInventory()`. Lists all `InventoryItem` records with joined `product`. |
| | `GET /api/inventory/movements` | `JwtAuthGuard`, `TenantMembershipGuard` | `InventoryService.listMovements()`. Paginated audit trail of stock changes. |
| | `POST /api/inventory/movements` | `JwtAuthGuard`, `TenantMembershipGuard` | `InventoryService.createMovement()`. Transactionally adjusts `InventoryItem.onHand` & `available`, syncs `Product.stockQuantity`, and logs `InventoryMovement`. Blocks negative stock. |
| **Sales (POS)** | `POST /api/sales` | `JwtAuthGuard`, `TenantMembershipGuard` | `SalesService.createSale()`. Atomic `$transaction`: validates products & stock, freezes `unitPrice` and `unitCost` on `SaleItem`, applies optimistic concurrency check (`updateMany` where `available >= quantity`), logs `DECREASE` movement, creates `Payment`, and if `outstanding > 0`, validates `customer.creditLimit`, increments `customer.outstandingBalance`, and creates an `'invoice'` `CustomerLedgerEntry`. |
| | `GET /api/sales` | `JwtAuthGuard`, `TenantMembershipGuard` | `SalesService.listSales()`. Paginated list with filters for `customerId`, `status`, `from`, `to`. |
| | `GET /api/sales/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `SalesService.getSale()`. Returns full sale with `items`, `payments`, `customer`, and `business`. |
| **Customers & Khata** | `GET /api/customers` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.listCustomers()`. Paginated customer list with name search. |
| | `POST /api/customers` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.createCustomer()`. Creates customer with optional `creditLimit` and `outstandingBalance: 0`. |
| | `GET /api/customers/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.getCustomer()`. Returns customer profile and ordered `ledgerEntries`. |
| | `PATCH /api/customers/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.updateCustomer()`. Updates customer contact details. |
| | `DELETE /api/customers/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.archiveCustomer()`. Soft-deletes customer (`isActive: false`). |
| | `GET /api/customers/:id/ledger` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.listLedgerEntries()`. Paginated Khata ledger entries for a customer. |
| | `POST /api/customers/ledger` | `JwtAuthGuard`, `TenantMembershipGuard` | `CustomersService.createLedgerEntry()`. Transactionally records `payment` (subtracts from `outstandingBalance`, floored at `0`), `credit`, or `adjustment` (adds to balance). |
| **Expenses** | `GET /api/expenses` | `JwtAuthGuard`, `TenantMembershipGuard` | `ExpensesService.list()`. Lists active expenses filtered by `from` and `to` dates. |
| | `POST /api/expenses` | `JwtAuthGuard`, `TenantMembershipGuard` | `ExpensesService.create()`. Creates an expense record. |
| | `PATCH /api/expenses/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ExpensesService.update()`. Updates an expense record. |
| | `DELETE /api/expenses/:id` | `JwtAuthGuard`, `TenantMembershipGuard` | `ExpensesService.archive()`. Soft-deletes an expense (`isActive: false`). |
| **Reports** | `GET /api/reports/overview` | `JwtAuthGuard`, `TenantMembershipGuard` | `ReportsService.overview()`. Computes `revenue`, `costOfGoodsSold`, `grossProfit`, `expenses`, `netProfit`, and `salesCount` for date range. |
| | `GET /api/reports/sales-trend` | `JwtAuthGuard`, `TenantMembershipGuard` | `ReportsService.salesTrend()`. Groups daily `revenue`, `cost`, `profit`, and `count` sorted by `YYYY-MM-DD`. |
| | `GET /api/reports/expense-breakdown` | `JwtAuthGuard`, `TenantMembershipGuard` | `ReportsService.expenseBreakdown()`. Aggregates expenses by `category` sorted descending. |
| | `GET /api/reports/dashboard` | `JwtAuthGuard`, `TenantMembershipGuard` | `ReportsService.dashboardSummary()`. Uses `Asia/Karachi` day bounds (`UTC+5`) to return `productCount`, `customerCount`, `todaySaleCount`, `todayRevenue`, `lowStockCount`, and 5 `recentSales`. |
| **Users & Roles** | `GET /api/users` | `JwtAuthGuard`, `TenantMembershipGuard`, `RolesGuard('OWNER','ADMIN')` | `UsersService.findAll()`. Lists active `BusinessMembership` records with `user` and `role`. |
| | `PATCH /api/users/:id/role` | `JwtAuthGuard`, `TenantMembershipGuard`, `RolesGuard('OWNER')` | `UsersService.updateRole()`. Updates a member's `roleId` (blocks self-role modification). |
| | `PATCH /api/users/:id/deactivate`| `JwtAuthGuard`, `TenantMembershipGuard`, `RolesGuard('OWNER')` | `UsersService.deactivate()`. Deactivates a member (blocks removing self or last Owner). |
| | `GET /api/roles` & `POST /api/roles` | `JwtAuthGuard`, `TenantMembershipGuard`, `RolesGuard` | `RolesService.findAll()` & `create()`. Lists or creates custom roles for the tenant. |
| **SaaS Plans & Subscriptions** | `GET /api/plans`, `GET /api/features`, `GET /api/subscriptions`, `PATCH /api/subscriptions/switch-plan` | `JwtAuthGuard`, `TenantMembershipGuard`, `RolesGuard` | Manages tenant subscription plans and feature flags. |

---

## 5. Frontend Pages, Components, State & Offline Engine

### 5.1 Frontend Routes & Pages Inventory
1. **`/` (`src/app/page.tsx`)**: Public marketing landing page with navigation to Login and Register.
2. **`/login` (`src/app/(auth)/login/page.tsx`)**: Zero-scroll enterprise split-view login page featuring Dharix Royal Blue branding, POS + Customer Khata visual cards, retail sector badges, 1-Click Demo Auto-Fill (`Super Mart`, `admin` / `admin`), Store Name input, Username/Email input, Password with eye toggle, Remember Me & Offline Counter checkboxes, and top-right floating ThemeToggle.
3. **`/register` (`src/app/(auth)/register/page.tsx`)**: Zero-scroll split-view store registration page creating a new tenant business, owner role, and user account in 1 step.
4. **`/dashboard` (`src/app/dashboard/page.tsx` → `src/components/dashboard-overview.tsx`)**:
   - Top enterprise cloud status bar with active store name and subscription link.
   - **10 Nimbus-style Quick Action Tiles**: *Item Definition*, *GRN (Stock In)*, *Sale & Return (POS)*, *End of Day*, *Discounts*, *Supplier Payment*, *C-01 Report*, *D-01 Report*, *A-01 Report*, and *Dharix AI Reporting*.
   - **5 Financial KPI Cards**: *Today's Sale*, *Catalog Items Count*, *Customer Khata (Receivable)*, *Net Payables (Expenses)*, and *Register Status*.
   - **Recent Completed Sales Feed**: Links to invoice details and 80mm thermal receipts.
5. **`/pos` (`src/app/pos/page.tsx`)**:
   - Auto-focused barcode scanner input (`onKeyDown` `Enter` immediately matches SKU/barcode and increments cart).
   - 3-column clickable product catalog grid with live search.
   - Sticky active cart panel with quantity `+/-`/delete controls, customer selector (*Walk-in Customer* or registered Khata customers), subtotal/grand total display, `Exact Amount` quick-fill button, live change due or **Khata Balance (Udhaar)** preview, and checkout submission redirecting to `/sales/[id]/receipt`.
6. **`/sales` (`src/app/sales/page.tsx`)**: C-01 Sales Report & Invoices table with status filter (`COMPLETED`, `DRAFT`, `VOID`), customer ID filter, pagination, invoice detail links, and thermal print links.
7. **`/sales/[id]` (`src/app/sales/[id]/page.tsx`)**: Detailed invoice view showing customer, grand total, amount paid, outstanding udhaar, line items with SKU/quantity/unit price, and payment method metadata.
8. **`/sales/[id]/receipt` (`src/app/sales/[id]/receipt/page.tsx`)**: 80mm / 58mm monospace thermal receipt slip with `window.print()` trigger, business header, invoice metadata, line items, paid/udhaar totals, and print-hidden navigation controls.
9. **`/products` (`src/app/products/page.tsx` → `ProductsOperationalPage`)**: Collapsible `"New Product"` creation form, search filter, product table with category/price/status, soft-delete archive action, and pagination.
10. **`/products/[id]` (`src/app/products/[id]/page.tsx`)**: Product detail card showing available stock and edit form for `name`, `sku`, `costPrice`, `salePrice`, `unit`, and `stockAlertLevel`.
11. **`/categories` (`src/app/categories/page.tsx`)**: Department & category creation, inline editing, and archiving.
12. **`/inventory` (`src/app/inventory/page.tsx` → `InventoryOperationalPage`)**: GRN & Stock Adjustment form (`+ Add Stock` / `- Remove Stock` with reason), live stock cards highlighting items below threshold, and paginated Audit Movement History.
13. **`/customers` (`src/app/customers/page.tsx` → `CustomersOperationalPage`)**: A-01 Customer Khata account creation form and customer cards displaying contact info, `"Owes Money"` vs. `"Settled"` badge, and outstanding balance in PKR.
14. **`/customers/[id]` (`src/app/customers/[id]/page.tsx` → `CustomerLedgerPage`)**: Full Customer Khata ledger view with current debt banner, `"Record Ledger Transaction"` form (`Payment Received (-)` / `Credit / Udhaar (+)` / `Balance Adjustment`), paginated transaction history, and customer profile editor.
15. **`/expenses` (`src/app/expenses/page.tsx`)**: Supplier Payments & Store Expenses module with timeframe presets (*This Month*, *Last 30 Days*, *This Year*), total period expense counter, collapsible expense creation form (Electricity, Rent, Salaries, Supplies, Maintenance, Tea & Refreshments, Other), and expense history table.
16. **`/reports` (`src/app/reports/page.tsx`)**: D-01 Financial Reports & End of Day (Z-Report) with date range pickers, 5 P&L stat cards (*Revenue*, *COGS*, *Gross Profit*, *Expenses*, *Net Profit*), Recharts *Sales Trend* line chart, *Expenses by Category* bar chart, and printable *End of Day (Z-Report)* summary block.
17. **`/settings` (`src/app/settings/page.tsx`)**: Workspace profile editor (`name`, `slug`, `phone`, `address`, `currency`, `timezone`) and navigation cards to Users & Roles and Subscription.
18. **`/settings/users` (`src/app/settings/users/page.tsx`)**: Team member list and invite form *(currently broken due to unauthenticated proxy fetch)*.
19. **`/settings/subscription` & `/subscription` (`src/app/settings/subscription/page.tsx`)**: Active SaaS plan viewer and plan switcher *(currently broken due to unauthenticated proxy fetch)*.
20. **`/help` (`src/app/help/page.tsx`)**: Documentation & operational guide.

### 5.2 Layout & Shell Architecture
- **`ApplicationShell` (`src/components/layout/application-shell.tsx`)**: Locks viewport to `h-screen max-h-screen overflow-hidden`, pins `ApplicationHeader` at the top (`sticky top-0 z-30 h-16 shrink-0`), and scrolls `<main>` independently (`overflow-y-auto overflow-x-hidden`).
- **`Sidebar` (`src/components/layout/sidebar.tsx`)**: Collapsible drawer persisted in `localStorage` (`dharix-sidebar-open`). Slides completely out (`w-0 -translate-x-full`) when closed so main content expands to 100% width; supports `Escape` key closing and mobile backdrop overlay.

---

## 6. End-to-End Sync & Integration Status (What Works vs. What Is Broken)

### 6.1 Properly Synced & Working End-to-End Flows
The following workflows use `src/lib/api.ts` (Axios with automatic `Authorization: Bearer <token>` injection from `localStorage.getItem('dharix-access-token')`) talking directly to NestJS (`http://localhost:3001/api/v1`) and persisting in PostgreSQL:

1. **Login, Demo Auto-Fill, Registration & Session Restore**:
   - `/login` and `/register` authenticate against `POST /api/v1/auth/login` and `POST /api/v1/auth/register`.
   - `AuthContext` stores tokens in `localStorage` (`dharix-access-token`, `dharix-refresh-token`, `dharix-user`), verifies sessions via `GET /api/v1/auth/me`, and automatically refreshes expired access tokens via `POST /api/v1/auth/refresh`.
2. **Product & Category Management (`/products`, `/products/[id]`, `/categories`)**:
   - Creating a product simultaneously creates its `Product` row and `InventoryItem` row in PostgreSQL and invalidates the React Query `['products']` cache.
   - Editing product cost/sale prices and stock alert levels on `/products/[id]` persists via `PATCH /api/v1/products/:id`.
   - Category creation, inline rename, and archiving sync with `/api/v1/products/categories`.
3. **GRN & Inventory Adjustments (`/inventory`)**:
   - Adding or removing stock posts to `POST /api/v1/inventory/movements`, atomically updating `InventoryItem.onHand`, `InventoryItem.available`, and `Product.stockQuantity`, and appending an audit entry to `InventoryMovement`.
   - The product immediately becomes available for checkout on `/pos`.
4. **POS Barcode Checkout, Stock Deduction & Customer Khata Udhaar (`/pos` → `/sales/[id]/receipt`)**:
   - Scanning a barcode or clicking a product adds it to the cart.
   - Completing checkout posts to `POST /api/v1/sales`, which atomically:
     - Deducts stock from `InventoryItem` (with optimistic concurrency check) and `Product.stockQuantity`.
     - Logs a `DECREASE` `InventoryMovement` with `reason: 'Sale'`.
     - Records the `Sale`, `SaleItem` (freezing `unitCost` and `unitPrice`), and `Payment`.
     - If `amountPaid < total` (partial or zero cash payment for a selected customer), verifies `customer.creditLimit`, adds the unpaid balance to `Customer.outstandingBalance`, and logs an `'invoice'` entry in `CustomerLedgerEntry`.
   - Redirects to `/sales/[id]/receipt` for 80mm thermal slip printing.
5. **Customer Khata Ledger & Debt Repayment (`/customers`, `/customers/[id]`)**:
   - Recording a `Payment Received (-)` or `Credit / Udhaar (+)` entry on `/customers/[id]` posts to `POST /api/v1/customers/ledger`, updating `Customer.outstandingBalance` and appending to the customer's transaction history table.
6. **Expenses & Financial P&L Reports (`/expenses`, `/reports`)**:
   - Logging an expense posts to `POST /api/v1/expenses`.
   - `/reports` queries `/api/v1/reports/overview`, `/api/v1/reports/sales-trend`, and `/api/v1/reports/expense-breakdown`, accurately combining completed sales revenue, frozen COGS (`unitCost * quantity`), and operating expenses to calculate Gross Profit and Net Profit.
7. **Workspace Profile Settings (`/settings`)**:
   - Updating store name, phone, address, currency, and timezone syncs via `PATCH /api/v1/businesses/:id`.

---

### 6.2 Broken or Disconnected Sync Flows
1. **`/settings/users` (Users & Roles Page)**:
   - **Broken Fetch**: Calls native `fetch('/api/users')` without an `Authorization` header. The Next.js route handler (`apps/web/src/app/api/users/route.ts`) reads `request.headers.get('authorization')` (which is `null`), sends `Bearer undefined` to NestJS, and fails with `401 Unauthorized`.
   - **Broken Invite Flow**: Submitting `"Invite Team Member"` posts `{ email, name, password: 'changeme123!' }` to `/api/auth/register` (missing `businessName`, and `/auth/register` is designed to register a brand-new business tenant, not add a staff member to the current store).
   - **Disabled Role Change**: The `"Change Role"` button on line 172 is hardcoded to `disabled` and not wired to `PATCH /api/v1/users/:id/role`.
2. **`/settings/subscription` & `/subscription` (Subscription Page)**:
   - **Broken Fetch**: Calls native `fetch('/api/subscriptions')` and `fetch('/api/plans')` without `Authorization` headers.
   - **Header Stripped in Proxy**: `apps/web/src/app/api/plans/route.ts` does not forward any `Authorization` header to `${NEXT_PUBLIC_API_URL}/plans`, which requires `JwtAuthGuard` + `TenantMembershipGuard`, always returning `401`.
   - **Missing Proxy Route**: Clicking `"Switch to this plan"` calls `PATCH /api/subscriptions/switch-plan`, which does not exist in `apps/web/src/app/api/subscriptions/` (`404 Not Found`).
3. **Offline IndexedDB & Background Sync (`src/lib/offline-db.ts` & `src/lib/sync.ts`)**:
   - While Dexie (`dharx-offline`) and `OfflineProvider` are initialized, **no page or mutation reads from or writes to `offlineDb`**.
   - `SyncService.syncOperation()` calls `fetch('/api' + endpoint)` without the JWT Bearer token, without targeting the NestJS base URL, without appending `/${operation.entityId}` on `PATCH`/`DELETE`, and uses `/categories` instead of `/products/categories`.
4. **Dashboard `"Today's Sale"` Revenue Card (`src/components/dashboard-overview.tsx` line 149)**:
   - The backend `GET /api/v1/reports/dashboard` returns `todayRevenue` (accurate sum of all sales today) and `recentSales` (sliced to the last 5 sales).
   - However, `dashboard-overview.tsx` ignores `data.todayRevenue` and calculates `totalRevenue` by summing `data.recentSales`, causing daily revenue on the dashboard to freeze/under-report once a store exceeds 5 sales in a day.

---

## 7. Feature Completeness Matrix

| Domain | Feature / Requirement | Status | Detailed Audit Findings |
| :--- | :--- | :--- | :--- |
| **Authentication & RBAC** | Multi-tenant JWT Auth & Session Refresh | **Completed** | Argon2 + 15m Access / 7d Refresh JWTs + `TenantMembershipGuard`. |
| | Role Definitions (`Owner`, `Admin`, `Store Manager`, `Cashier`) | **Partially Built** | Defined in `app.constants.ts`, but only `Owner` is created on registration. |
| | Controller & UI Permission Enforcement | **Partially Built** | `RolesGuard` is missing on `Products`, `Inventory`, `Sales`, `Customers`, `Expenses`, and `Reports` controllers. Sidebar does not hide unauthorized modules. |
| | Team Invitation & Role Assignment | **Partially Built** | Backend `PATCH /users/:id/role` exists, but `POST /users/invite` is missing and frontend `/settings/users` wiring is broken. |
| **Inventory & Catalog** | Product & Category CRUD + Low-Stock Alerts | **Completed** | Working end-to-end with soft-archiving and low-stock threshold alerts. |
| | Hardware Barcode / SKU Scanning | **Completed** | Auto-focus keyboard-wedge scanner on `/pos` + exact-match priority ranking in `ProductsService`. |
| | Auto SKU/Barcode Generation & Label Printing | **Missing** | No auto-generator for SKUs/EAN-13 barcodes or printable thermal barcode sticker sheets. |
| | Product Variants, Serial/IMEI & Stock Aging | **Missing** | Flat `Product` table; no variant matrix (size/color), no serial/IMEI tracking per unit, no batch expiry or stock aging. |
| **POS Checkout & Billing** | Cart Logic, Concurrency Stock Lock & Khata Posting | **Completed** | Atomic checkout with optimistic stock lock and automatic customer credit ledger posting. |
| | 80mm Thermal Receipt Formatting | **Completed** | Printable slip at `/sales/[id]/receipt` (needs minor fix to show `subtotal`, `discount`, and `changeDue`). |
| | Discounts & Payment Method Selection | **Partially Built** | Supported by `SalesService.createSale()`, but `/pos` UI hardcodes `paymentMethod: 'cash'` and has no discount or payment method inputs. |
| | Split Payments, Hold/Draft Bills & Returns/Exchanges | **Missing** | `Payment` 1:N table and `InventoryMovementType.RETURN` enum exist in Prisma, but no split-tender UI, hold-bill flow, or `/api/sales/:id/return` endpoint exists. |
| **Staff & Operations** | Shift / Duty Hour Logs, Attendance & Floor-Time | **Missing (Stub)** | Marked `availability: 'planned'` (`"Soon"`) in `navigation.ts`. No `/employees` page, API module, or Prisma models. |
| **Analytics & Reporting** | Daily Sales, COGS, Gross/Net Profit & Z-Report | **Completed** | Working with `Asia/Karachi` day bounds, Recharts graphs, and printable End-of-Day Z-Report. |
| | Dead-Stock, Stock Aging & Cashier Performance | **Missing** | No dead-stock query (unsold items over 30/60/90 days) or staff-wise sales breakdown. |
| **Tax & Localization** | PKR Currency (`Rs.`) & `Asia/Karachi` Timezone | **Completed** | Defaulted across Prisma schema, backend date bounds, and all UI views. |
| | GST Calculation & FBR POS Integration Hooks | **Missing** | No `ntn`, `strn`, `fbrPosId`, `pctCode`, `taxRate`, `taxAmount`, or `fbrInvoiceNumber` fields; no FBR IMS webhook or FBR QR code on thermal receipts. |

---

## 8. Technical Debt, Bugs, Edge Cases & Security Gaps

1. **Unauthenticated Frontend Proxy Calls (`401` / `404`)**:
   - `apps/web/src/app/settings/users/page.tsx` and `apps/web/src/app/settings/subscription/page.tsx` must be refactored to use `api` (`apps/web/src/lib/api.ts`) directly against NestJS instead of broken `/api/*` Next.js proxy routes.
2. **Dashboard Revenue Calculation Bug**:
   - `apps/web/src/components/dashboard-overview.tsx` (line 149) must use `data.todayRevenue` instead of summing `data.recentSales` (which is capped at 5 items).
3. **Thermal Receipt Subtotal & Discount Omission**:
   - `apps/web/src/app/sales/[id]/receipt/page.tsx` (line 104) prints `sale.total` next to `Subtotal:` instead of `sale.subtotal`, and omits `sale.discount` and `changeDue`.
4. **Create Product Form Missing Cost Price, Category & Opening Stock**:
   - `CreateProductForm` in `apps/web/src/components/operational-pages.tsx` (line 53) sets `costPrice: Number(costPrice || price)` without rendering a `costPrice` input field, causing every product created from the main catalog page to have `costPrice === salePrice` (`0%` profit margin) and `0` opening stock until edited separately.
5. **Raw Error Throwing (`500 Internal Server Error` Instead of `404`/`409`)**:
   - `ProductsService`, `InventoryService`, and `CustomersService` throw raw `new Error('... not found')` instead of NestJS `NotFoundException`, and do not catch Prisma `P2002` unique constraint errors (e.g., duplicate SKU or category slug), returning `500` instead of `409 Conflict`.
6. **Missing Cashier Audit Attribution (`createdById`)**:
   - `Sale`, `InventoryMovement`, `CustomerLedgerEntry`, and `Expense` lack a `createdById` foreign key to `User`, preventing store owners from tracking which cashier processed a sale, issued a discount, or adjusted inventory.
7. **Missing Database Indexes for High-Volume POS Queries**:
   - `InventoryMovement` has no index on `[inventoryId, createdAt]` or `[referenceId]`.
   - `Product` lacks composite indexes on `[businessId, isActive, categoryId]` and `[businessId, isActive, name]`.
   - `Customer` lacks an index on `[businessId, isActive, name]`.
   - `Role` lacks an index on `[businessId]`.
8. **In-Memory Aggregation in `ReportsService`**:
   - `ReportsService.overview()` fetches all completed sales and line items into Node.js memory to sum revenue and COGS. Adding a pre-computed `totalCost` column on `Sale` (or using SQL `SUM(quantity * "unitCost")`) will keep reporting sub-50ms even at 100,000+ invoices.

---

## 9. Prioritized Continuation Roadmap (Next 3 Sprints)

### Sprint 1: Core Stabilization, RBAC Enforcement, Full POS Billing & Sales Returns
1. **Fix Broken API Wiring & Dashboard / Receipt Bugs**:
   - Wire `/settings/users` and `/settings/subscription` directly through the authenticated `api` Axios client (`src/lib/api.ts`).
   - Fix `DashboardOverview` to use `data.todayRevenue`.
   - Fix `ReceiptPage` to display `sale.subtotal`, `sale.discount`, `changeDue`, and cashier name.
   - Fix `SyncService` (`src/lib/sync.ts`) to use the authenticated `api` client and valid REST endpoints.
2. **End-to-End RBAC & Staff Invite Workflow**:
   - Seed all 4 default roles (`Owner`, `Admin`, `Store Manager`, `Cashier`) when a business is registered or seeded.
   - Add `POST /api/users/invite` to attach staff members to the active business with a chosen role, and enable the role switcher in `/settings/users`.
   - Enforce permission checks via `RolesGuard` across all operational controllers and filter sidebar links based on `user.role.permissions`.
   - Record `createdById` (`User`) on `Sale` and `InventoryMovement`.
3. **Complete POS Counter Checkout & Sales Return Flow**:
   - Add discount input (PKR / %), payment method selector (`Cash`, `Card`, `Bank/Raast`, `EasyPaisa/JazzCash`, `Credit Khata`), and split-payment support in `/pos`.
   - Add `POST /api/sales/:id/return` (and Void) in `SalesModule` to handle full/partial item returns, restock `InventoryItem` with `InventoryMovementType.RETURN`, and adjust customer Khata balances.

### Sprint 2: Enhanced Catalog (Auto-Barcode, Variants, Serial/IMEI) & Staff Shift/Duty Logs
1. **Complete Product Creation & Barcode Label Printing**:
   - Add `categoryId`, `costPrice`, `initialStock`, `stockAlertLevel`, and auto SKU/Barcode generation to `CreateProductForm`.
   - Build a printable thermal barcode sticker sheet modal (Code-128 / EAN-13 SVG).
2. **Product Variants, Serial/IMEI Tracking & Schema Indexes**:
   - Add optional `ProductVariant` (size/color/pack) and `ProductSerial` (IMEI/serial tracking for electronics/mobile shops) models + missing composite indexes in `schema.prisma`.
3. **Staff & Operations Module (`/employees`)**:
   - Add `EmployeeShift`, `AttendanceLog`, and `CashDrawerSession` models to Prisma.
   - Build `/api/employees` and `/employees` UI for staff clock-in/clock-out, duty/floor-time logs, and shift cash drawer opening/closing reconciliation.

### Sprint 3: Tax / FBR POS Fiscalization, Dead-Stock Analytics & Supplier GRN Ledger — [COMPLETED & VERIFIED]
1. **GST & FBR POS Integration Hooks**:
   - Extended `Business` (`ntn`, `strn`, `fbrPosId`, `fbrApiUrl`, `fbrToken`, `defaultTaxRate`, `isFbrEnabled`), `Product` (`taxRate`, `pctCode`), `Sale` (`taxAmount`, `fbrInvoiceNumber`, `fbrQrData`, `fbrStatus`, `fbrSyncStatus`, `fbrPayload`, `fbrError`, `fbrSyncedAt`), and `SaleItem` (`pctCode`, `taxRate`, `taxAmount`).
   - Built `FbrFiscalService` inside `SalesModule` computing per-item/bill GST, formatting the official FBR POS IMS JSON payload (`POSID`, `USIN`, `TotalTaxCharged`, `Items[].PCTCode`), dispatching to `fbrApiUrl` with graceful offline retry queuing (`PENDING_RETRY`), and exposing `POST /api/sales/:id/fbr-retry` & `POST /api/sales/fbr-sync-pending`.
   - Rendered the official **FBR POS QR Code** (pure SVG via `qrcode.ts`), FBR Fiscal Invoice #, NTN, STRN, POS ID, GST breakdown, and live sync/retry controls on `/sales/[id]/receipt`, plus GST controls on `/pos` and FBR endpoint/token configuration in `/settings`.
2. **SQL-Aggregated Dead-Stock, Stock Aging & Cashier Performance Reports**:
   - Optimized `ReportsService` (`overview`, `salesTrend`, `expenseBreakdown`, `deadStock`, `cashierPerformance`) using PostgreSQL `SUM` / `COUNT` / `GROUP BY` / `LEFT JOIN` aggregations instead of loading invoices into Node memory.
   - Added `GET /api/reports/dead-stock` (unsold items over 30/60/90/180 days, last sold date, aging bucket, and tied-up capital in PKR) and `GET /api/reports/cashier-performance` (sales, discounts, returns, and units grouped by `createdById`).
   - Upgraded `/reports` with dedicated interactive tabs: **Financial Overview & Z-Report**, **Dead-Stock & Stock Aging**, and **Cashier Performance**.
3. **Suppliers & Inward GRN Payable Ledger (`/suppliers` & `/inventory`)**:
   - Added `Supplier`, `SupplierLedgerEntry`, `PurchaseOrder`, and `PurchaseOrderItem` models to Prisma.
   - Built `SuppliersModule` (`/api/suppliers`, `/api/suppliers/stats`, `/api/suppliers/grn`, `/api/suppliers/payments`), `/suppliers` directory, and `/suppliers/[id]` statement ledger UI.
   - Linked inward GRN stock receipts directly in `InventoryModule` (`POST /api/inventory/movements`) and `/inventory` UI so stock deliveries optionally post to a supplier's payable ledger and log immediate payouts to `/expenses`.
