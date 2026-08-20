# Dharix

**Business Operating System** for small and medium-sized businesses in Pakistan.

## Overview

Dharix is a modular multi-tenant SaaS platform designed to help local shops and businesses manage their operations - from sales and inventory to expenses and reporting.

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

# Set up environment variables
cp .env.example .env
# Update .env with your database credentials

# Generate Prisma client
pnpm db:generate

# Run database migrations
pnpm db:migrate

# Seed the database
pnpm db:seed
```

### Development

```bash
# Start all applications
pnpm dev

# Or start individually
pnpm --filter backend dev
pnpm --filter web dev
```

### Database

```bash
pnpm db:generate   # Generate Prisma client
pnpm db:migrate    # Create and apply migration
pnpm db:seed       # Seed database with demo data
pnpm db:studio     # Open Prisma Studio
```

## Project Structure

```
dharx/
├── apps/
│   ├── backend/           # NestJS API server
│   └── web/               # Next.js frontend
├── packages/
│   ├── types/             # Shared TypeScript types
│   └── eslint-config/     # Shared ESLint config
├── package.json           # Root workspace config
├── pnpm-workspace.yaml    # pnpm workspace definition
└── turbo.json             # Turborepo pipeline config
```

## License

Proprietary - All rights reserved
