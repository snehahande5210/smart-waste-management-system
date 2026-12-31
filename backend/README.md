# Smart Waste Management — Backend Foundation

Backend foundation for **Sangamner Ward 4 — Smart Waste Management**.

## Overview

This directory contains the backend service for Sangamner Ward 4. It provides:

- Centralized, validated runtime configuration (`src/config/env.ts`)
- SQLite database client and infrastructure migration runner (`src/database/`)
- Structured logging (`src/common/logger.ts`)
- Centralized error handling and standard JSON response envelope (`src/common/errors.ts`, `src/common/response.ts`, `src/middleware/errorHandler.ts`)
- Request correlation ID, CORS, and HTTP request lifecycle middleware (`src/middleware/`)
- Central route registration with `GET /health` and `GET /health/ready` (`src/routes/index.ts`)
- Separated application factory (`src/app.ts`) and server process lifecycle (`src/server.ts`)
- Deterministic foundation tests (`tests/foundation/`)

Implemented business modules (registered in `src/server.ts` and mounted under `/api/v1`):

- **Module 1 — Authentication, Authorization & User Management** (`src/modules/auth/`, migration `002_auth_users.sql`): scrypt password hashing, session tokens, RBAC (`admin`, `operator`, `worker`, `citizen`), profile/password/session management, admin user CRUD, bootstrap admin seeding.
- **Module 2 — IoT Smart Bins & Telemetry** (`src/modules/bins/`, migration `003_smart_bins_telemetry.sql`): smart bins registry, `X-Sensor-Key` telemetry ingest, automated overflow/battery/temperature/offline alerts with deduplication and auto-resolution, maintenance mode, key rotation.
- **Module 3 — Complaints Triage & Citizen Reporting Portal** (`src/modules/complaints/`, migration `004_complaints_triage.sql`): citizen complaint intake (anonymous or account-linked) with smart-bin linkage, public ticket tracker that hides reporter contact, staff triage queue and detail views, triage/status/severity/resolution updates with terminal-status protection, staff assignment, internal timeline notes, admin deletion, and submission rate limiting.
- **QR Household Collection & Live Location Tracking** (`src/modules/collections/`, migration `001_household_qr_collections.sql`): household QR registry, pickup requests, consent-scoped GPS tracking, worker assignment, and admin live-tracking views.

- **Module 4 — Collection Dispatch, Recycling Handoff, Municipal Ops, Notifications & Gemini AI** (`src/modules/dispatch/`, `src/modules/recycling/`, `src/modules/notifications/`, `src/modules/ops/`, `src/modules/ai/`, migration `005_dispatch_recycling_notifications.sql`): ward dispatch routes and stop tracking, MRF recycling batch weigh-in/processing lifecycle, audience-scoped notifications feed, cross-module ops report, and optional Gemini AI operational briefings.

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
      migrations/
        001_household_qr_collections.sql
        002_auth_users.sql
        003_smart_bins_telemetry.sql
        004_complaints_triage.sql
    common/
      errors.ts             # AppError hierarchy shared by all modules
      logger.ts             # Structured JSON/pretty logger
      response.ts           # sendSuccess / sendError envelope helpers
      types.ts              # Shared types and Express Locals augmentation
    middleware/
      cors.ts               # Origin-checked CORS and preflight middleware
      errorHandler.ts       # 404 and centralized error-handling middleware
      rateLimit.ts          # Reusable in-memory rate limiter
      requestId.ts          # X-Request-Id correlation middleware
      requestLogger.ts      # HTTP request lifecycle logger
    modules/
      auth/                 # Module 1: routes, service, repository, validation, password, middleware
      bins/                 # Module 2: routes, service, repository, validation, types
      complaints/           # Module 3: routes, service, repository, validation, types
      collections/          # QR household collection & live GPS tracking
    routes/
      index.ts              # /health, /health/ready, and /api/v1 mount point
    app.ts                  # Importable Express app factory (no listen())
    server.ts               # Bootstrap, DB init, module wiring, graceful shutdown
  tests/
    foundation/             # App, config, database, logger suites
    auth/                   # Module 1 RBAC and session suites
    bins/                   # Module 2 telemetry and alert suites
    complaints/             # Module 3 triage, privacy, and RBAC suites
    collections/            # QR pickup and GPS consent suites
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

Endpoints:

- `GET /health` — liveness check returning application status and database status summary
- `GET /health/ready` — readiness check verifying live SQLite connectivity (`503` when unavailable)
- `POST /api/v1/auth/register|login|logout|logout-all`, `GET/PATCH /api/v1/auth/me`, `POST /api/v1/auth/change-password`, `GET/DELETE /api/v1/auth/sessions[/:id]` — Module 1 session and profile management
- `GET|POST|PATCH|DELETE /api/v1/users[...]` — Module 1 admin user CRUD (admin only)
- `GET /api/v1/bins`, `GET /api/v1/bins/:id`, `GET /api/v1/bins/alerts`, `POST /api/v1/bins`, `PATCH/DELETE /api/v1/bins/:id`, `POST /api/v1/bins/:id/telemetry|empty|rotate-key`, `PATCH /api/v1/bins/alerts/:id/acknowledge|resolve` — Module 2 smart bins and telemetry
- `GET /api/v1/complaints/summary`, `GET /api/v1/complaints/track/:ticketNo`, `POST /api/v1/complaints`, `GET /api/v1/complaints/my` — Module 3 public/citizen intake and tracking
- `GET /api/v1/complaints`, `GET/DELETE /api/v1/complaints/:id`, `GET /api/v1/complaints/staff`, `PATCH /api/v1/complaints/:id/triage|assign`, `POST /api/v1/complaints/:id/notes` — Module 3 staff triage queue and lifecycle
- `/api/v1/collections/...` — QR household registry, pickup requests, consent-scoped GPS tracking, and admin live-tracking endpoints
- `GET|POST|PATCH|DELETE /api/v1/dispatch[/:id]`, `GET /api/v1/dispatch/summary`, `POST /api/v1/dispatch/:id/stops|start|complete|cancel`, `POST /api/v1/dispatch/:id/stops/:stopId/complete|skip` — Module 4 collection dispatch routes
- `GET|POST|PATCH|DELETE /api/v1/recycling[/:id]`, `GET /api/v1/recycling/summary`, `PATCH /api/v1/recycling/:id/verify|process` — Module 4 recycling handoff batches
- `GET /api/v1/notifications`, `GET /api/v1/notifications/unread-count`, `PATCH /api/v1/notifications/:id/read`, `POST /api/v1/notifications/read-all` — Module 4 notifications feed
- `GET /api/v1/ops/report` — Module 4 aggregated municipal operations report (admin/operator)
- `GET /api/v1/ai/status`, `POST /api/v1/ai/insights` — Module 4 Gemini AI capability status & operational briefings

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

Migrations live in `src/database/migrations/` as ordered `.sql` files (`001`–`005` are applied: QR household collection, auth users, smart bins telemetry, complaints triage, and dispatch/recycling/notifications). The migrator maintains the `schema_migrations` table.

```bash
# Apply pending migrations
npm run db:migrate

# Check applied and pending migrations
npm run db:status
```

To migrate to another database engine (e.g., PostgreSQL) in the future, replace or extend the adapter in `src/database/client.ts` and `src/database/migrator.ts` without changing route or middleware contracts.

## Testing & Verification

```bash
# Run all module and foundation tests once
npm test

# Run tests in watch mode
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
