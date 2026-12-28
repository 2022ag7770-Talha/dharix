# Dharix

**Business Operating System** for small and medium-sized businesses in Pakistan.

## Overview

Dharix is a modular multi-tenant SaaS platform designed to help local shops and businesses manage their operations, from sales and inventory to expenses and reporting.

## Tech Stack

- **Frontend**: Next.js 14, TypeScript, Tailwind CSS, shadcn/ui, TanStack Query, Zustand
- **Backend**: NestJS, TypeScript, Prisma ORM, PostgreSQL
- **Offline**: Dexie.js, IndexedDB, PWA
- **Testing**: Vitest, Playwright

## Quick Start

### Prerequisites

- Node.js >= 18
- pnpm >= 8
- PostgreSQL >= 15

### Installation

```bash
# Install dependencies
pnpm install

# Set up local environment variables
cp .env.example .env
# Replace placeholders with local values. Never commit .env.

# Generate Prisma client
pnpm db:generate

# Validate the foundation schema
pnpm db:validate

# Push the foundation schema to a configured PostgreSQL instance
pnpm db:push
```

### Development

```bash
# Start all applications
pnpm dev

# Or start individually
pnpm --filter api start:dev
pnpm --filter web dev
```

### Code quality

```bash
pnpm lint          # Run ESLint across apps and packages
pnpm format        # Format source and documentation
pnpm format:check  # Check formatting without modifying files
pnpm typecheck     # Run strict TypeScript checks
pnpm build         # Build all packages and applications
```

### Database

```bash
pnpm db:generate   # Generate Prisma client
pnpm db:validate   # Validate the shared Prisma schema
pnpm db:push       # Apply the foundation schema to PostgreSQL
```

## Environment and secrets

Use [.env.example](.env.example) as the local template. Server secrets such as `DATABASE_URL`, JWT secrets, and Argon2 configuration must stay server-only and must never be prefixed with `NEXT_PUBLIC_`. Configure production values through the deployment provider rather than committing them. See [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md) for the full policy.

## Project Structure

```
dharx/
├── apps/
│   ├── api/               # NestJS REST API server
│   └── web/               # Next.js frontend
├── packages/
│   ├── config/            # Shared non-secret configuration
│   ├── database/          # Shared Prisma schema and client
│   ├── eslint-config/     # Shared ESLint rules
│   ├── types/             # Shared transport-safe TypeScript contracts
│   ├── ui/                # Shared UI package boundary
│   └── utils/             # Framework-independent utility package boundary
├── docs/                  # Architecture and development documentation
├── .env.example           # Placeholder environment template
├── package.json           # Root workspace config
├── pnpm-workspace.yaml    # pnpm workspace definition
└── turbo.json             # Turborepo pipeline config
```

## Git workflow

The repository ignores local environment files, credentials, dependencies, caches, and build output. Review `git status` before creating a commit and confirm no secret or generated files are included. Git hooks and other commit automation are intentionally not configured yet.

## License

Proprietary - All rights reserved
