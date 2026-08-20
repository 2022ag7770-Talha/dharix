# Dharix Architecture Documentation

## Table of Contents

1. [System Overview](#system-overview)
2. [Multi-Tenancy Strategy](#multi-tenancy-strategy)
3. [Technology Decisions](#technology-decisions)
4. [Data Architecture](#data-architecture)
5. [Authentication & Authorization](#authentication--authorization)
6. [Offline-First Strategy](#offline-first-strategy)
7. [Module Organization](#module-organization)
8. [API Design](#api-design)
9. [Sync Architecture](#sync-architecture)

---

## System Overview

Dharix is a **modular monolith** SaaS Business Operating System. The platform uses:

- **NestJS** for the backend API (modular, testable, scalable)
- **Next.js** for the frontend (SSR, App Router, React Server Components)
- **PostgreSQL** as the single source of truth
- **Prisma** as the database ORM
- **pnpm workspaces + Turborepo** for monorepo management

### Why a Monorepo?

- Shared types between frontend and backend
- Single package manager workflow
- Atomic changes across apps
- Simplified CI/CD pipeline

### Why Turborepo?

- Intelligent caching for faster builds
- Task pipeline orchestration
- Minimal configuration overhead

---

## Multi-Tenancy Strategy

Dharix uses **shared schema, discriminator-based multi-tenancy**. Every tenant-scoped table contains a `businessId` foreign key referencing the `Business` table.

### Tenant Isolation Model

```
Business (tenant)
  ├── Users (belong to one business)
  ├── Roles (scoped to business or system-wide)
  └── Future entities (Products, Customers, Sales, etc.)
```

### Design Decisions

1. **Shared database, shared schema**: Single PostgreSQL database with all tenants. This simplifies operations, reduces costs, and allows efficient cross-tenant analytics (for admin purposes).

2. **Discriminator column (`businessId`)**: Every business-specific table includes `businessId`. Application logic and Prisma middleware enforce tenant boundaries.

3. **System roles**: Some roles (Owner, Admin, Cashier) are system-defined with predefined permission sets. Future custom roles can be created per business.

4. **No cross-tenant data access**: Every query filters by `businessId`. The TenantGuard ensures the tenant context is established before protected routes are accessed.

### Tenant Context

- Extracted from the authenticated user's `businessId` claim in JWT
- Alternatively, provided via `x-tenant-id` header for admin operations
- Stored in request object for use in services and repositories

---

## Technology Decisions

### Backend: NestJS

**Why NestJS over Express/Fastify?**

- Built-in modularity with dependency injection
- Decorators for guards, interceptors, pipes
- Excellent TypeScript support with strict typing
- Built-in validation pipes and exception filters
- Easy testing with built-testing utilities
- Strong ecosystem and community

### ORM: Prisma

**Why Prisma over TypeORM/Sequelize?**

- Type-safe database client with excellent TypeScript support
- Schema-first approach with auto-generated types
- Powerful migrations with version control
- Simple multi-tenant patterns via middleware
- Active development and strong community

### Frontend: Next.js 14 App Router

**Why Next.js over Vite/CRA?**

- Full-stack React framework with SSR/SSG
- App Router with Server Components
- Built-in routing, image optimization, and API routes
- Excellent DX with Turbopack
- PWA support via `next-pwa`

### State Management: TanStack Query + Zustand

- **TanStack Query**: Server state (API data, caching, refetching)
- **Zustand**: Client state (auth state, UI state, preferences)
- Separation of concerns - no Redux boilerplate

### Form Handling: React Hook Form + Zod

- Performance-focused forms with minimal re-renders
- Schema validation shared with backend Zod schemas
- Type-safe form data inference

### Offline: Dexie.js + IndexedDB

- Promise-based IndexedDB wrapper
- Small bundle size
- Excellent TypeScript support
- Built-in versioning and migrations

---

## Data Architecture

### Schema Design Principles

1. Every business-scoped table includes `businessId`
2. Foreign keys use `onDelete: Cascade` where appropriate
3. UUIDs as primary keys for security and scalability
4. `createdAt` and `updatedAt` timestamps on all tables
5. Soft deletes where data retention is required

### Core Schema

```prisma
Business    -- Tenant root
User        -- Application users (belong to Business)
Role        -- Permission sets (system or custom)
```

### Future Schema (not yet implemented)

```prisma
Product     -- Business products/services
Category    -- Product categories
Customer    -- Business customers
Sale        -- Sales transactions
SaleItem    -- Individual items in a sale
Expense     -- Business expenses
Inventory   -- Stock levels and movements
Subscription -- Business subscription status
Plan        -- Subscription plans
```

---

## Authentication & Authorization

### Authentication Flow

```
Client                    Backend
  |                         |
  |-- POST /api/auth/login -->| (email, password)
  |<-- accessToken + user ---| (JWT + refresh token)
  |                         |
  |-- GET /api/protected --->| (Authorization: Bearer token)
  |<-- protected data --------|
```

### JWT Claims

```typescript
{
  sub: user.id,
  email: user.email,
  businessId: user.businessId,
  role: Role,
  iat: timestamp,
  exp: timestamp
}
```

### Authorization

1. **Route Guards**: JWT validated on protected routes
2. **Tenant Guard**: Verifies business exists and user belongs to it
3. **Permission Guards**: Checks user role permissions for endpoint access

### Password Security

- Argon2id with memory-hard hashing
- Secrets stored in environment variables (never in database)

---

## Offline-First Strategy

### Architecture Goals

Dharix will eventually support offline-first operation:

1. **Cloud database** is the source of truth
2. **Local IndexedDB** mirrors cloud data for offline reads
3. **Sync queue** captures mutations made offline
4. **Background sync** reconciles local changes with cloud

### Phase 1 (Current)

- No offline support implemented
- Architecture designed to accommodate offline later
- Shared types already defined for offline entities

### Phase 2 (Future)

- Dexie.js local database for offline storage
- Background sync service using Service Workers
- Conflict resolution strategies (last-write-wins with server authority)
- Optimistic UI updates with rollback on sync failure

### Implementation Notes

- Never block main thread with sync operations
- Use Web Workers for background sync
- Queue mutations with timestamps for ordering
- Show sync status indicator in UI

---

## Module Organization

### Backend Modules

```
apps/backend/src/modules/
├── auth/           # Authentication, JWT, registration, login
├── businesses/     # Business management, onboarding
├── users/          # User CRUD, invitation management
├── roles/          # Role management, permission checks
├── products/       # Product catalog (future)
├── categories/     # Product categories (future)
├── customers/      # Customer records (future)
├── sales/          # Sales transactions (future)
├── inventory/      # Stock management (future)
├── expenses/       # Expense tracking (future)
├── reports/        # Business analytics (future)
├── subscriptions/  # Subscription management (future)
├── plans/          # Plan definitions (future)
├── feature-flags/  # Feature access control (future)
├── notifications/  # Notifications (future)
├── audit-logs/     # Audit trail (future)
├── sync/           # Offline synchronization (future)
└── admin/          # Admin operations (future)
```

### Frontend Routes

```
apps/web/src/app/
├── (auth)/         # Login, register, forgot password
├── (dashboard)/    # Protected app routes
│   ├── dashboard/
│   ├── pos/
│   ├── products/
│   ├── customers/
│   ├── inventory/
│   ├── expenses/
│   ├── reports/
│   ├── subscription/
│   └── settings/
└── admin/          # Admin interface (future)
```

---

## API Design

### REST Principles

- Versioned API prefix: `/api/v1/...`
- Resource-based URLs
- JSON request/response bodies
- Standard HTTP status codes
- Consistent error response format

### Response Format

```json
{
  "success": true,
  "data": { ... },
  "message": "Operation successful",
  "errors": []
}
```

### Error Response Format

```json
{
  "success": false,
  "message": "Validation failed",
  "errors": ["Email is required", "Password must be 8+ characters"]
}
```

### Pagination

```json
{
  "success": true,
  "data": [...],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 100,
    "totalPages": 5
  }
}
```

---

## Sync Architecture (Future)

### Data Flow

```
Cloud Database
    │
    ▼
   REST API
    │
    ▼
Local Browser (IndexedDB via Dexie.js)
    │
    ▼
Offline Transactions (Sync Queue)
    │
    ▼
Background Sync (Service Worker)
    │
    ▼
Conflict Resolution
    │
    ▼
Cloud Database (Updated)
```

### Sync Strategies

1. **Pull**: Fetch cloud changes since last sync
2. **Push**: Upload queued local mutations
3. **Conflict Resolution**: Server wins, with client notification
4. **Delta Sync**: Only changed records transferred

### Prisma + Sync

- Prisma's `updatedAt` enables change detection
- UUID-based IDs prevent conflicts during creation
- Soft deletes with `deletedAt` for retention policies

---

## Security Considerations

1. **No secrets in code**: All secrets via environment variables
2. **Argon2 password hashing**: Memory-hard, resistant to GPU attacks
3. **JWT short expiry**: 15-minute access tokens with 7-day refresh
4. **Rate limiting**: Throttler guard on all routes
5. **CORS restricted**: Only allowed origins
6. **Input validation**: Class-validator on all endpoints
7. **Tenant isolation**: Every query scoped to business

---

## Development Workflow

1. Create branch from `main`
2. Implement feature with tests
3. Run `pnpm lint` and `pnpm format`
4. Run `pnpm typecheck`
5. Run `pnpm test`
6. Create PR with description

### Commits

- Conventional commits: `feat:`, `fix:`, `docs:`, `refactor:`
- Atomic changes - one feature per commit
- Never commit secrets or credentials

---

## Scalability Path

### Current: Modular Monolith

- Single deployable unit
- Shared database
- In-process module communication

### Future: Modular Monolith with Optimizations

- Database connection pooling (PgBouncer)
- Read replicas for reporting queries
- Redis for caching hot data (if needed)
- Separate worker for background jobs (BullMQ)

### Long-Term: Microservices (if needed)

- Auth service
- Business service
- Billing service
- Event-driven with message queue

**Note**: Microservices are not planned unless the monolith becomes a genuine bottleneck. The current architecture supports millions of records on a single PostgreSQL instance.
