# Shared TypeScript Types

`@dharx/types` is the small, dependency-free contract package shared by `apps/web` and `apps/api`.

## Use shared types for

- API request and response shapes crossing the frontend/backend boundary.
- Stable transport values such as status literals, pagination metadata, and shared identifiers.
- Types that both applications need to understand without importing implementation code.

The package currently contains only `ApiHealthResponse` as a foundation example.

## Do not use shared types for

- Prisma models or database-layer types.
- NestJS services, frontend components, or framework-specific state.
- Internal DTOs that never cross the API boundary.
- Secrets, password hashes, or persistence-only fields.

Add a type here only when it is a deliberate cross-application contract. Keep runtime validation in the owning application or add a versioned validation contract later when the API surface grows.

Both applications resolve the workspace package through their TypeScript path aliases. The package `exports` field points consumers to the built declaration and JavaScript files for normal package resolution.
