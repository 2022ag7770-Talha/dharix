# Dharix Database Foundation

Dharix uses PostgreSQL through Prisma. Prisma is owned by `packages/database` so the API and future services share one generated client and one schema boundary.

## Flow

1. `DATABASE_URL` is loaded from the environment by the NestJS `ConfigModule`.
2. `packages/database/prisma/schema.prisma` reads that value with `env("DATABASE_URL")`.
3. `@prisma/client` is generated from the shared schema.
4. The API's `AppPrismaService` extends `DharixPrismaClient` from `@dharx/database`.
5. The `/api/v1/health` endpoint runs `SELECT 1` through that service and returns `database: "connected"`.

The foundation schema intentionally has no application models yet. Prisma requires one model to generate a client, so `PrismaFoundation` is an internal placeholder only; it is not a business table. Products, customers, sales, inventory, subscriptions, and other business tables belong in later migrations.

## Setup

Copy `.env.example` to `.env` and replace the `DATABASE_URL` placeholder with a PostgreSQL connection string. Credentials are never committed.

Generate the shared client:

```bash
pnpm db:generate
```

Validate the schema:

```bash
pnpm db:validate
```

For a configured PostgreSQL instance, apply the foundation schema:

```bash
pnpm db:push
```

Start the API and request `http://localhost:3001/api/v1/health`. A successful database verification returns:

```json
{
  "status": "ok",
  "database": "connected"
}
```
