# PROJECT MEMORY

## Current State

- Backend foundation status: **Complete and verified**
- Implemented backend modules:
  - **Module 1: Authentication, Authorization & User Management (`backend/src/modules/auth/`, migration `002_auth_users.sql`)** — `scrypt` password hashing, SHA-256 session tokens, rate limiting, RBAC (`admin`, `operator`, `worker`, `citizen`), profile & password management, session management, admin user CRUD, bootstrap admin seeding.  - **Module 2: IoT Smart Bins & Telemetry (`backend/src/modules/bins/`, migration `003_smart_bins_telemetry.sql`)** — SQLite-backed smart bins, telemetry logs, automatic overflow/battery/temp/offline alerts with deduplication & auto-resolution on bin emptying, per-bin `X-Sensor-Key` IoT ingest + Module 1 RBAC staff controls, key rotation, and maintenance mode.
  - **Module 3: Complaints Triage & Citizen Reporting Portal (`backend/src/modules/complaints/`, migration `004_complaints_triage.sql`)** — SQLite-backed complaint tickets with audited `complaint_events` timeline, public summary & recent tickets, anonymous or citizen-linked submissions with Module 2 smart-bin linkage, public ticket tracker that hides reporter contact, citizen `/my` list, RBAC staff triage queue with filters and admin/operator-only contact visibility, triage updates with terminal-status (`Resolved`/`Rejected`) protection, admin/operator staff assignment with auto `Open -> Triaged`, internal notes, admin-only deletion, and submission rate limiting. Reuses Module 1 `authenticate`/`authorize` middleware and Module 2 smart-bin registry.
  - **QR-Based Home-to-Home Waste Collection & Live Location Tracking (`backend/src/modules/collections/`, migration `001_household_qr_collections.sql`)** — wired to accept Module 1 RBAC (`admin`/`operator`) tokens seamlessly alongside `ADMIN_ACCESS_KEY`.
  - **Module 4: Collection Dispatch, Recycling Handoff, Municipal Ops, Notifications & Gemini AI (`backend/src/modules/{dispatch,recycling,notifications,ops,ai}/`, migration `005_dispatch_recycling_notifications.sql`)** — Ward dispatch routes with bin/household stops & auto-complete, MRF recycling batch weigh-in/process lifecycle, audience-scoped notifications feed, aggregated `/api/v1/ops/report`, and `/api/v1/ai` status & rate-limited Gemini insights.
  - **Municipal Staff & Supervisor Management (`backend/src/modules/staff/`, migration `006_municipal_staff_management.sql`)** — Admin-only (`/api/v1/staff-management`) department details, wards, municipal admins, ward supervisors, and collection staff with relational FK hierarchy (`Department -> Wards -> Supervisors -> Staff`, `Admins -> Supervisors`) and full Add/View/Edit/Delete CRUD.
- Frontend status: **React 19 + Tailwind CSS 4 + Vite 8 + Leaflet UI with all 4 modules + Admin-only Staff & Supervisor Management live**
- Current implementation phase: Modules 1–4 + Municipal Staff & Supervisor Management complete and verified (35/35 backend tests passing, migrations `001`–`006` applied, production builds green)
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
  - Control Center dashboard with live bins and complaints KPIs, IoT Smart Bins filter/search, live Complaints Triage staff console with detail modal, Collection Dispatch routes, Recycling Handoff log, Citizen Portal with QR sticker generator (`qrcode.react`), real complaint submission & ticket tracking, and System & API live monitor/probe
  - Typed backend API client matching `{ success, data }` / `{ success, error, requestId }` and `X-Request-Id`
  - Vite dev proxy (`/health` and `/api` → `http://localhost:4000`) in `vite.config.ts` and optional env overrides in `env.example`
- Verification passed: backend `typecheck`, `build`, `test` (26/26 across foundation, collections, auth, bins, and complaints suites), `db:migrate`, `db:status` (migrations `001`–`004` applied); frontend `npm.cmd run lint`, `npm.cmd run build`; live end-to-end against the running backend: `/health` (`200`), admin login, anonymous complaint submission linked to `W4-BN-001`, invalid bin rejection (`400`), public tracking without contact exposure, staff queue contact visibility, triage to `Dispatched`, staff assignment, internal note, resolution with note, terminal reopen block (`409`), citizen staff-queue denial (`403`), citizen-owned submission visible in `/my`, and admin cleanup deletion.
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
- A long-lived backend process can keep port `4000` bound with routes compiled before new modules were registered (observed when `/api/v1/complaints` returned `404`). Restart the backend after adding or wiring modules so the freshly built route table is served.
- Original PRD/context documents (`CONTEXT.md`, `REQUIREMENTS.md`, `ARCHITECTURE.md`, `API_CONTRACT.md`, `DATABASE.md`, `BUSINESS_RULES.md`) and root `src/` are not present in this workspace.

## Next Actions

- Wait for explicit user instruction for the next business module (Module 4).
- Suggested next module (once requirements/contract are confirmed): collection dispatch & routes or recycling handoff (per `docs/TODO.md`).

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
- `backend/src/server.ts` — Process startup, module wiring (auth, bins, complaints, collections), and graceful shutdown
- `backend/src/modules/auth/` — Module 1 auth & user management layers
- `backend/src/modules/bins/` — Module 2 smart bins & telemetry layers
- `backend/src/modules/complaints/` — Module 3 complaints triage layers (`routes.ts`, `service.ts`, `repository.ts`, `validation.ts`, `types.ts`)
- `backend/src/modules/collections/` — QR household collection & live tracking layers
- `backend/tests/complaints/complaints.test.ts` — Module 3 RBAC/privacy/terminal-status integration tests
- `backend/README.md` — Setup, configuration, commands, and module convention
- `src/lib/complaintsApi.ts` — Typed Module 3 frontend API client
- `src/components/ComplaintDetailModal.tsx` — Module 3 ticket detail, triage, assign, note & delete modal
- `src/views/ComplaintsView.tsx` — Module 3 staff triage console & citizen ticket tools
- `src/views/CitizenPortalView.tsx` — QR pickup portal + live complaint submission/tracking
- `src/views/OverviewView.tsx` — Control Center with live complaints KPIs
- `docs/DECISIONS.md` — Architecture decision log
- `docs/TODO.md` — Foundation completion and pending business modules
