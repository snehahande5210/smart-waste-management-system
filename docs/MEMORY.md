# PROJECT MEMORY

## Current State

- Backend foundation status: **Complete and verified**
- Implemented backend module: **QR-Based Home-to-Home Waste Collection & Live Location Tracking (`backend/src/modules/collections/`, migration `001_household_qr_collections.sql`)**
- Frontend status: **React 19 + Tailwind CSS 4 + Vite 8 + Leaflet UI with optimized images, unique Household QR Codes, Citizen GPS Consent Portal, and Admin Live Tracking Map**
- Current implementation phase: QR Home-to-Home Collection live end-to-end; remaining modules pending
- Selected backend stack: Node.js (`>=22.5.0`, verified `v26.15.0`) + TypeScript (`^7.0.2`, ESM) + Express (`^4.21.2`) + `node:sqlite` (`DatabaseSync`) + `dotenv` (`^17.2.3`) + `tsx` (`^4.21.0`) + `node:test`
- Selected frontend stack: React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + `lucide-react` + `qrcode.react` + `leaflet`

## Completed

- Standalone `backend/` package (`package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `.env.example`, `.gitignore`, `README.md`)
- Centralized typed environment configuration & validation (`src/config/env.ts`)
- SQLite database client, WAL/FK pragmas, health check, and close lifecycle (`src/database/client.ts`)
- Infrastructure SQL migration runner with `schema_migrations` tracking and CLI (`src/database/migrator.ts`, `src/database/migrate.ts`)
- Structured logger with configurable `LOG_LEVEL`, child bindings, and error serialization (`src/common/logger.ts`)
- Common error classes (`src/common/errors.ts`) and JSON response envelope helpers (`src/common/response.ts`)
- Shared types and Express `Locals` augmentation (`src/common/types.ts`)
- Middleware: `requestId`, `cors`, `requestLogger`, `notFoundHandler`, `errorHandler` (`src/middleware/`)
- Central route registration with `GET /health`, `GET /health/ready`, and `/api/v1` mount point (`src/routes/index.ts`)
- Separated app factory (`src/app.ts`) and server lifecycle with graceful `SIGINT`/`SIGTERM` shutdown (`src/server.ts`)
- Deterministic foundation test suite (16 passing tests across 4 suites in `tests/foundation/`)
- Fresh root React frontend under `src/` (`main.tsx`, `index.css`, `App.tsx`, `types/waste.ts`, `lib/api.ts`, `data/previewData.ts`, `components/`, `views/`) with:
  - Control Center dashboard, IoT Smart Bins filter/search, Complaints Triage local workflow, Collection Dispatch routes, Recycling Handoff log, Citizen Portal with QR sticker generator (`qrcode.react`) and local draft submission, and System & API live monitor/probe
  - Typed backend API client matching `{ success, data }` / `{ success, error, requestId }` and `X-Request-Id`
  - Vite dev proxy (`/health` and `/api` → `http://localhost:4000`) in `vite.config.ts` and optional env overrides in `env.example`
- Verification passed: backend `typecheck`, `build`, `test` (16/16), `db:migrate`, `db:status`; frontend `npm.cmd run lint`, `npm.cmd run build`; live end-to-end Vite proxy → backend `/health`, `/health/ready` (`200`), and `/api/v1/status` (`404`)
- Decision log (`docs/DECISIONS.md`) and pending module list (`docs/TODO.md`)

## In Progress

- None (foundation scope complete)

## Important Decisions

- No `/docs/*` context files or root `src/` directory existed at start; aligned stack with root `package.json` (`express`, `dotenv`, `tsx`, `typescript`, ESM) and domain metadata in `metadata.json` (`Sangamner Ward 4 — Smart Waste Management`).
- Used Node's built-in `node:sqlite` (`DatabaseSync`) behind `src/database/` because no DB engine was documented and no external DB server/CLI (`psql`, `sqlite3`, `docker`) is installed. Easily swappable inside `src/database/`.
- Used Node's built-in `node:test` + `node:assert/strict` via `tsx --test` and a zero-dependency logger to avoid unnecessary dependencies.
- Standardized API prefix `/api/v1`, `X-Request-Id` header, and response envelope `{ success: true, data }` / `{ success: false, error: { code, message, details? }, requestId? }`.
- Full rationale recorded in `docs/DECISIONS.md`.

## Important Constraints

- Do not implement business modules, domain schemas, auth, or feature endpoints without explicit instruction.
- Keep `backend/` standalone and avoid unrelated modifications to root frontend files.
- On Windows PowerShell where `npm.ps1` execution policy is restricted, run `npm.cmd`.
- No ESLint/Prettier config was added (not present in root project); `npm run typecheck` provides strict static checks.

## Known Issues

- `npm install` printed a non-blocking warning that `esbuild@0.28.2` has an unapproved postinstall script (`npm install-scripts ls` to review); `tsx` and all tests ran normally without it.
- No ESLint/formatter config exists yet.
- Original PRD/context documents (`CONTEXT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATABASE.md`, `BUSINESS_RULES.md`) and root `src/` are not present in this workspace.

## Next Actions

- Wait for explicit user instruction for the first business module.
- Suggested first module (once requirements/contract are confirmed): authentication/user management or smart bins & telemetry (per `docs/TODO.md`).

## Important Files

- `backend/src/config/env.ts` — Centralized env loading and validation
- `backend/src/database/client.ts` — SQLite connection lifecycle & health check
- `backend/src/database/migrator.ts` — Transaction-safe SQL migration runner (`schema_migrations`)
- `backend/src/database/migrate.ts` — Migration CLI (`up` / `status`)
- `backend/src/common/errors.ts` — Foundation `AppError` hierarchy
- `backend/src/common/response.ts` — Standard JSON response envelope helpers
- `backend/src/common/logger.ts` — Structured logger
- `backend/src/middleware/` — `requestId`, `cors`, `requestLogger`, `errorHandler`
- `backend/src/routes/index.ts` — `/health`, `/health/ready`, and `/api/v1` registration hook
- `backend/src/app.ts` — Importable Express app factory
- `backend/src/server.ts` — Process startup and graceful shutdown
- `backend/tests/foundation/` — Foundation test suite
- `backend/README.md` — Setup, configuration, commands, and module convention
- `docs/DECISIONS.md` — Architecture decision log
- `docs/TODO.md` — Foundation completion and pending business modules
