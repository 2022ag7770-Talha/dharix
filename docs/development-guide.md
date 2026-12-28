# Dharix Developer Guide

Welcome to Dharix. This guide is for developers who know basic programming but are new to the product and repository. It explains how to set up the project, run the main checks, and approach new work safely.

Dharix is a modular monolith SaaS application for businesses. The browser frontend is in Next.js, the backend API is in NestJS, and PostgreSQL is accessed through Prisma.

## 1. Required Software

Install these tools before starting:

- **Node.js 18 or newer**: runs JavaScript and TypeScript tooling.
- **pnpm 8 or newer**: installs workspace dependencies. The repository declares `pnpm@8.15.0`.
- **PostgreSQL 15 or newer**: local database for Prisma and the API.
- **Git**: source control and branch management.
- **VS Code or another TypeScript editor**: recommended for navigation and diagnostics.

Check the versions:

```bash
node --version
pnpm --version
psql --version
git --version
```

If PostgreSQL is not installed locally, use a development PostgreSQL instance provided by your team or a provider. Do not put its credentials in source control.

## 2. Install Dependencies

From the repository root, install all app and package dependencies:

```bash
pnpm install
```

The root workspace includes `apps/*` and `packages/*`. Running `pnpm install` from the root links workspace packages such as `@dharx/types` and `@dharx/database` correctly.

If dependencies look corrupted, remove `node_modules` folders only when necessary and run `pnpm install` again. Do not delete `pnpm-lock.yaml`; it keeps installations reproducible.

## 3. Configure Environment Variables

Copy the safe template to a local `.env` file:

```bash
cp .env.example .env
```

On Windows PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Open `.env` and replace placeholders with local values. At minimum, the API expects:

- `NODE_ENV=development`
- `PORT=3001`
- `BACKEND_URL=http://localhost:3001`
- `FRONTEND_URL=http://localhost:3000`
- `DATABASE_URL=<your local PostgreSQL connection string>`
- `JWT_SECRET=<local development secret>`
- `JWT_REFRESH_SECRET=<local development secret>`
- `ARGON2_SECRET=<local development secret>`

The frontend may use:

```text
NEXT_PUBLIC_API_URL=http://localhost:3001/api/v1
```

Only variables prefixed with `NEXT_PUBLIC_` are intended for browser code. Never expose `DATABASE_URL`, JWT secrets, Argon2 secrets, passwords, or credentials to the frontend. Never commit `.env`.

Read [ENVIRONMENT.md](ENVIRONMENT.md) for the complete variable ownership and secret-management policy.

## 4. Configure PostgreSQL

Create a local PostgreSQL database and user using your local PostgreSQL installation or administration tool. The database name can be `dharix` for development.

A local connection string has this shape:

```text
postgresql://USER:PASSWORD@HOST:5432/DATABASE?schema=public
```

For example, your local `.env` might contain a value using `localhost` and port `5432`. Use your own local username and password; do not copy credentials into this guide or commit them.

Confirm that PostgreSQL is running before using Prisma. On Windows, check the PostgreSQL service or connect with `psql`. On other systems, use the service manager appropriate to the operating system.

The current Prisma schema is only a foundation. It contains `PrismaFoundation`, an internal placeholder required for Prisma client generation. Business tables such as Products, Customers, Sales, Inventory, and Subscriptions are not implemented yet.

## 5. Run Prisma

Prisma is owned by `packages/database`. Run these commands from the repository root:

```bash
# Validate the shared schema without changing the database
pnpm db:validate

# Generate the typed Prisma client
pnpm db:generate

# Apply the current foundation schema to PostgreSQL
pnpm db:push
```

Use `db:push` only against the intended development database. When versioned business migrations are introduced, the repository will document the migration workflow before it is used.

Start the API after configuring the database and verify the database-backed health check:

```bash
pnpm --filter api start:dev
```

In another terminal:

```bash
curl http://localhost:3001/api/v1/health
```

A working connection returns a response containing:

```json
{
  "status": "ok",
  "database": "connected"
}
```

## 6. Start the Frontend

Start the Next.js development server from the repository root:

```bash
pnpm --filter web dev
```

Open [http://localhost:3000](http://localhost:3000). The current root page confirms that the frontend is running. The web app uses `NEXT_PUBLIC_API_URL` when it needs to call the API.

## 7. Start the Backend

Start the NestJS API in a separate terminal:

```bash
pnpm --filter api start:dev
```

The API listens on port `3001` by default and uses the `/api/v1` prefix. Its health endpoint is:

```text
http://localhost:3001/api/v1/health
```

The API validates required environment variables during startup. If configuration is missing or invalid, fix `.env` before debugging application code.

## 8. Run Linting

Run ESLint across all apps and packages:

```bash
pnpm lint
```

This checks code without modifying it. The repository uses shared rules for unused variables, explicit `any`, type-only imports, duplicate imports, and import ordering.

To lint one workspace while iterating:

```bash
pnpm --filter api lint
pnpm --filter web lint
pnpm --filter @dharx/types lint
```

## 9. Run Type Checking

Run strict TypeScript checks across the monorepo:

```bash
pnpm typecheck
```

For a focused check:

```bash
pnpm --filter api typecheck
pnpm --filter web typecheck
pnpm --filter @dharx/database typecheck
```

Do not silence a type error with `any` or an unsafe assertion unless there is a documented, reviewed reason. Fix the type or improve the boundary instead.

## 10. Format and Build the Application

Check formatting without changing files:

```bash
pnpm format:check
```

Format source and documentation:

```bash
pnpm format
```

Build all packages and applications:

```bash
pnpm build
```

The build runs package builds first and then builds the API and frontend. A successful build is useful, but it does not replace linting, type checking, or tests.

The full local quality sequence is:

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm build
```

## 11. Troubleshooting Common Problems

### `pnpm` is not recognized

Install pnpm and confirm that its executable is on your PATH. Use the package manager version declared in `package.json` when possible.

### `DATABASE_URL is required`

The API cannot find a valid `DATABASE_URL`. Confirm that `.env` exists at the repository root, contains a non-empty value, and is not named `.env.txt`.

### Prisma cannot reach the database

Check that:

1. PostgreSQL is running.
2. The host and port in `DATABASE_URL` are correct.
3. The database exists.
4. The username and password are correct.
5. The database accepts connections from your machine.

Run `pnpm db:validate` to check the schema separately from connectivity. Run `pnpm db:push` to test the configured database connection.

### Prisma client or generated types are missing

Run:

```bash
pnpm db:generate
```

Then rerun `pnpm typecheck` or the affected package build.

### Port 3000 or 3001 is already in use

Stop the process using the port, or configure a different development port. If the frontend uses a different API address, update `NEXT_PUBLIC_API_URL` in `.env` accordingly.

### The frontend cannot call the API

Confirm both development servers are running, `NEXT_PUBLIC_API_URL` points to the API `/api/v1` base URL, and the API `FRONTEND_URL` matches the frontend origin. Restart Next.js after changing environment variables because public variables are read during the build/dev process.

### Lint fails on imports or unused variables

Read the file and fix the reported issue. Do not add broad ESLint disables. Use `import type` for type-only imports and remove unused values.

### TypeScript reports stale generated files

Run the affected package build or remove only its generated output, then rerun the check. Generated folders such as `dist`, `.next`, and `.turbo` are ignored and should not be committed.

### A command works in one app but not from the root

Run it from the repository root with a workspace filter, for example:

```bash
pnpm --filter api typecheck
```

Check the package name in the target `package.json` when the filter name is unclear.

## 12. Create a Git Branch

Start from the latest approved base branch, usually `main`:

```bash
git switch main
git pull
git switch -c feature/short-description
```

Use a branch name that describes the work, such as:

```text
feature/products-foundation
fix/api-health-check
docs/development-guide
```

Do not work directly on `main` unless the team explicitly asks you to.

## 13. Make a Commit

Before committing, review the worktree and run the checks relevant to your change:

```bash
git status
git diff
pnpm lint
pnpm format:check
pnpm typecheck
```

Confirm that `.env`, credentials, `node_modules`, `dist`, `.next`, and other generated files are not included. Then stage only the intended files:

```bash
git add docs/development-guide.md
git status
git diff --cached
```

Create a focused commit with an imperative message:

```bash
git commit -m "docs: add developer guide"
```

Do not commit yet when requirements or review are still unclear. Git hooks and other automatic commit tooling are intentionally not configured in this repository.

## 14. Approach a New Module

A module is a feature boundary. For example, a future `products` module should own product-related HTTP endpoints, use cases, validation, and tests.

### Before coding

1. Read [architecture.md](architecture.md) and the focused docs under `docs/`.
2. Write down the user workflow and the API boundary.
3. Identify whether the feature is public, authenticated, tenant-scoped, or admin-only.
4. Check whether the data model already exists. Do not add speculative tables.
5. Decide which response/request shapes truly need to be shared in `packages/types`.

### Backend module shape

A typical NestJS module may look like:

```text
apps/api/src/modules/products/
├── products.module.ts
├── controllers/
│   └── products.controller.ts
├── services/
│   └── products.service.ts
├── dto/
├── guards/                 # Only if this feature needs one
└── *.spec.ts
```

Keep controllers thin. Put business rules in services. Use the shared `AppPrismaService` for database access. Enforce authentication, authorization, and tenant filtering on the backend.

### Frontend feature shape

A corresponding frontend feature may live under the appropriate route group:

```text
apps/web/src/app/(dashboard)/products/
├── page.tsx
├── loading.tsx              # If the route needs a loading state
└── error.tsx                # If the route needs an error boundary
```

Put reusable visual pieces in `apps/web/src/components`. Put API integration in `apps/web/src/lib` or a feature-specific client module. Keep server data separate from local UI state.

### Shared package rules

- Add a type to `packages/types` only when it crosses the web/API boundary.
- Add a constant to `packages/config` only when it is non-secret and genuinely shared.
- Add a helper to `packages/utils` only when it is framework-independent and reused or clearly foundational.
- Keep database models in `packages/database`, not in shared frontend contracts.
- Do not expose server secrets through any package consumed by `apps/web`.

### Finish the module

1. Add focused tests for important behavior.
2. Add or update API documentation when the endpoint is public to other clients.
3. Update the Prisma schema and migration plan only when the feature needs persistence.
4. Update [architecture.md](architecture.md) if the boundary or data flow changes.
5. Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, and `pnpm build`.
6. Review `git diff` and `git status` before requesting review.

Start small. A clear vertical slice that can be tested is better than scaffolding every future layer at once.
