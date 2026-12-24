# Smart Waste Management — Backend Foundation

Backend foundation for **Sangamner Ward 4 — Smart Waste Management**.

## Overview

This directory contains the shared backend foundation only. It provides:

- Centralized, validated runtime configuration (`src/config/env.ts`)
- SQLite database client and infrastructure migration runner (`src/database/`)
- Structured logging (`src/common/logger.ts`)
- Centralized error handling and standard JSON response envelope (`src/common/errors.ts`, `src/common/response.ts`, `src/middleware/errorHandler.ts`)
- Request correlation ID, CORS, and HTTP request lifecycle middleware (`src/middleware/`)
- Central route registration with `GET /health` and `GET /health/ready` (`src/routes/index.ts`)
- Separated application factory (`src/app.ts`) and server process lifecycle (`src/server.ts`)
- Deterministic foundation tests (`tests/foundation/`)

Business modules (authentication, users, smart bins, telemetry, complaints, dispatch, recycling, etc.) are intentionally deferred for module-by-module implementation.

## Technology Stack

- **Runtime:** Node.js `>=22.5.0` (ESM)
- **Language:** TypeScript (`^7.0.2`, strict mode)
- **HTTP Framework:** Express (`^4.21.2`)
- **Database:** SQLite via built-in `node:sqlite` (`DatabaseSync`)
- **Environment Loading:** `dotenv` (`^17.2.3`)
- **Dev Execution & Tests:** `tsx` (`^4.21.0`) + built-in `node:test` and `node:assert/strict`

## Directory Structure

```text
backend/
  src/
    config/
      env.ts                # Centralized env loader and validation
    database/
      client.ts             # SQLite connection lifecycle and health check
      migrator.ts           # Infrastructure schema_migrations runner
      migrate.ts            # CLI entry point for migrations (up / status)
    common/
      errors.ts             # AppError hierarchy (foundation errors only)
      logger.ts             # Structured JSON/pretty logger
      response.ts           # sendSuccess / sendError envelope helpers
      types.ts              # Shared types and Express Locals augmentation
    middleware/
      cors.ts               # Origin-checked CORS and preflight middleware
      errorHandler.ts       # 404 and centralized error-handling middleware
      requestId.ts          # X-Request-Id correlation middleware
      requestLogger.ts      # HTTP request lifecycle logger
    routes/
      index.ts              # /health, /health/ready, and /api/v1 mount point
    app.ts                  # Importable Express app factory (no listen())
    server.ts               # Bootstrap, DB init, server start, graceful shutdown
  tests/
    foundation/
      app.test.ts           # App bootstrap, health, readiness, errors, CORS
      config.test.ts        # Environment validation tests
      database.test.ts      # SQLite lifecycle and migration runner tests
      logger.test.ts        # Log level filtering and formatting tests
  .env.example              # Local environment template
  package.json              # Standalone backend manifest and scripts
  tsconfig.json             # Type checking configuration
  tsconfig.build.json       # Production build configuration
```

## Prerequisites

- Node.js `>=22.5.0` (verified on `v26.15.0`)
- npm (PowerShell on Windows: use `npm.cmd` if script execution policy blocks `npm.ps1`)

No external database server is required.

## Installation

```bash
cd backend
npm install
```

## Configuration

Copy `.env.example` to `.env` and adjust values as needed:

```bash
cp .env.example .env
```

Supported settings:

| Variable | Default | Description |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development`, `test`, or `production` |
| `HOST` | `0.0.0.0` | HTTP bind host |
| `PORT` | `4000` | HTTP port (`1`–`65535`) |
| `API_PREFIX` | `/api/v1` | Base prefix for future business module routers |
| `LOG_LEVEL` | `info` (`silent` in `test`) | `debug`, `info`, `warn`, `error`, or `silent` |
| `DATABASE_PATH` | `./data/smart_waste.db` (`:memory:` in `test`) | SQLite file path or `:memory:` (required in `production`) |
| `CORS_ORIGINS` | empty | Comma-separated allowed origins (use `http://localhost:3000` for local Vite dev) |
| `SHUTDOWN_TIMEOUT_MS` | `10000` | Graceful shutdown force-exit timeout in ms |

## Running Locally

```bash
# Development server (auto-restart on file change)
npm run dev

# Production build and start
npm run build
npm start
```

Endpoints available during the foundation phase:

- `GET /health` — liveness check returning application status and database status summary
- `GET /health/ready` — readiness check verifying live SQLite connectivity (`503` when unavailable)

## API Conventions

All responses use a consistent JSON envelope:

Success:
```json
{
  "success": true,
  "data": {}
}
```

Error:
```json
{
  "success": false,
  "error": {
    "code": "NOT_FOUND",
    "message": "Route not found: GET /api/v1/example"
  },
  "requestId": "..."
}
```

Every response includes an `X-Request-Id` header. Future business module routes are mounted under `API_PREFIX` (`/api/v1` by default).

## Database

The foundation uses Node's built-in `node:sqlite` (`DatabaseSync`) with WAL mode (for file-backed databases), `foreign_keys = ON`, and `busy_timeout = 5000`.

Migrations live in `src/database/migrations/` as ordered `.sql` files (no business migrations exist yet). The migrator maintains the infrastructure-only `schema_migrations` table.

```bash
# Apply pending migrations
npm run db:migrate

# Check applied and pending migrations
npm run db:status
```

To migrate to another database engine (e.g., PostgreSQL) in the future, replace or extend the adapter in `src/database/client.ts` and `src/database/migrator.ts` without changing route or middleware contracts.

## Testing & Verification

```bash
# Run foundation tests once
npm test

# Run foundation tests in watch mode
npm run test:watch

# Type check
npm run typecheck

# Compile production build
npm run build

# Remove build output
npm run clean
```

## Future Modules

Add new business modules under `src/modules/<module-name>/` with only the layers each module needs, for example:

```text
src/modules/<module-name>/
  routes.ts
  controller.ts
  service.ts
  repository.ts
  schemas.ts
```

Register each module's router in `src/routes/index.ts` inside `createApiRouter(...)` (or pass it via `moduleRoutes` to `createApp`), reusing `config`, `database`, `logger`, `AppError`, `sendSuccess`/`sendError`, and the centralized error handler. Add focused tests under `tests/<module-name>/` and domain migrations under `src/database/migrations/`.
