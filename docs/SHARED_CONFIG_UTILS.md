# Shared Config and Utilities

## `@dharx/config`

This package contains non-secret values and public configuration shared by the Next.js frontend and NestJS API.

The current exports are:

- `API_PREFIX`, the shared public API route prefix.
- `DEFAULT_PUBLIC_API_URL`, the local development API URL.
- `createPublicConfig`, which reads only `NEXT_PUBLIC_API_URL` and validates it as a URL.

The package must never contain database URLs, JWT secrets, credentials, private keys, or any value that would be unsafe to bundle into the browser. Server-only environment parsing belongs inside the API application, not in this shared package.

## `@dharx/utils`

The package is configured as a framework-independent workspace package with strict TypeScript output and explicit exports. It is intentionally empty until a utility is genuinely reused by both applications or is clearly foundational.

Do not add one-off formatting, feature, database, NestJS, or React helpers here merely to populate the package. Feature-local helpers should remain with their owning application.
