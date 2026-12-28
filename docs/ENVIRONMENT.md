# Dharix Environment Standards

Dharix uses environment variables supplied by the local shell, `.env` files during development, and deployment-provider configuration in hosted environments. Application code reads the same variable names in every environment, so moving from local development to a provider does not require code changes.

## Environment stages

- **Development**: use `.env` locally, based on [.env.example](../.env.example). Use local services and non-production credentials.
- **Production**: configure variables in the deployment provider's secret/environment settings. Do not upload `.env` files or commit credentials.
- **Test**: reserve `NODE_ENV=test` and an isolated test database for future automated tests. Test secrets must be separate from development and production values.

The repository contains only `.env.example`, which has placeholders and no usable credentials.

## Variable ownership

### Server only

These variables may be read by the NestJS API and must never be prefixed with `NEXT_PUBLIC_`:

- `DATABASE_URL`: PostgreSQL connection string and credentials.
- `JWT_SECRET`: access-token signing secret.
- `JWT_REFRESH_SECRET`: refresh-token signing secret.
- `ARGON2_SECRET`: password hashing secret.
- `BACKEND_URL`: API server URL used for server configuration.
- `FRONTEND_URL`: CORS origin configured by the API.
- `PORT`: API listening port.
- `NODE_ENV`: runtime stage.
- `JWT_EXPIRY` and `JWT_REFRESH_EXPIRY`: token lifetime settings.

`DATABASE_URL` and all cryptographic secrets must never reach Next.js client code, HTML, browser bundles, logs, or error responses.

### Safe for client

- `NEXT_PUBLIC_API_URL`: the public API base URL. Next.js intentionally makes `NEXT_PUBLIC_*` variables available in browser bundles.

This value must contain only a URL. It must not contain usernames, passwords, tokens, or query parameters carrying secrets.

## Secret management

Use a secret manager or deployment provider environment settings for production values. Grant access only to the API runtime and operators who need it. Rotate leaked or expired secrets, and use separate values per environment. Never place secrets in source files, shared configuration packages, frontend code, screenshots, test fixtures, or committed logs.

The API validates its required server variables at startup in `apps/api/src/config/env.validation.ts`. Invalid configuration fails fast before the server accepts traffic.
