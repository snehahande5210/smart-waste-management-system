# ARCHITECTURE DECISIONS

## ADR-001: Missing Context Documentation at Foundation Start
- **Date:** 2026-12-19
- **Status:** Accepted
- **Context:** The requested context files (`/docs/CONTEXT.md`, `/docs/REQUIREMENTS.md`, `/docs/ARCHITECTURE.md`, `/docs/API_CONTRACT.md`, `/docs/DATABASE.md`, `/docs/BUSINESS_RULES.md`, `/docs/MEMORY.md`) and root `src/` directory were not present in the workspace. Only the root AI Studio Vite/React/TypeScript/Express template files existed.
- **Decision:** Align with the technology stack already declared in root `package.json` (`express`, `dotenv`, `tsx`, `typescript`, ESM) and `metadata.json` (Sangamner Ward 4 — Smart Waste Management). Defer all business specs and domain modules until explicitly requested.

## ADR-002: Standalone `backend/` Package
- **Date:** 2026-12-19
- **Status:** Accepted
- **Context:** The root directory hosts the Vite frontend template. Keeping backend dependencies, build output, and scripts isolated avoids modifying the existing frontend configuration.
- **Decision:** Place the backend foundation in `backend/` with its own `package.json`, `package-lock.json`, `tsconfig.json`, `tsconfig.build.json`, `.env.example`, and `README.md`.

## ADR-003: Database Engine (`node:sqlite`)
- **Date:** 2026-12-19
- **Status:** Accepted (swappable)
- **Context:** No database technology was specified in the repository, and no external database CLI or container runtime (`psql`, `sqlite3`, `docker`) is installed in the environment. Node.js `v26.15.0` ships with built-in `node:sqlite` (`DatabaseSync`).
- **Decision:** Use `node:sqlite` behind a centralized `src/database/` boundary (`client.ts`, `migrator.ts`, `migrate.ts`) so the foundation runs, migrates, connects, and passes real database tests offline with zero native addons. If PostgreSQL or another engine is selected later, swap the adapter inside `src/database/`.

## ADR-004: Testing & Logging Without Extra Runtime Dependencies
- **Date:** 2026-12-19
- **Status:** Accepted
- **Context:** Keep dependencies minimal and avoid adding libraries for hypothetical future requirements.
- **Decision:** Use Node's built-in `node:test` and `node:assert/strict` (executed via `tsx --test`) for testing, and a lightweight structured logger in `src/common/logger.ts` with configurable `LOG_LEVEL`.

## ADR-005: API Prefix & Response Envelope
- **Date:** 2026-12-19
- **Status:** Accepted
- **Context:** No `/docs/API_CONTRACT.md` existed to define the API prefix or response shape.
- **Decision:** Mount future business module routes under `/api/v1` (configurable via `API_PREFIX`), expose foundation probes at `GET /health` and `GET /health/ready`, propagate `X-Request-Id`, and standardize JSON responses as:
  - Success: `{ success: true, data: ... }`
  - Error: `{ success: false, error: { code, message, details? }, requestId? }`

## ADR-006: Module 3 Complaints Triage Design (Privacy, RBAC Reuse & Terminal Status Rules)
- **Date:** 2026-12-26
- **Status:** Accepted
- **Context:** Module 3 (complaints triage & citizen reporting portal) had no documented contract. It needed anonymous-friendly citizen intake, ward-staff triage, linkage to Module 2 smart bins, Module 1 accounts/roles, and an auditable lifecycle without exposing citizen contact details publicly.
- **Decision:**
  - Store tickets in `complaints` with CHECK-constrained category/severity/status/channel enums, optional FKs to Module 2 `smart_bins(id)` and Module 1 `users(id)` for reporter/assignee, plus an append-only `complaint_events` audit timeline (`CREATED`, `STATUS_CHANGED`, `ASSIGNED`, `SEVERITY_CHANGED`, `NOTE_ADDED`).
  - Reuse Module 1 `authenticate`/`authorize` middleware verbatim instead of a module-local permission layer; submission accepts an optional bearer citizen session and otherwise records an anonymous ticket.
  - Privacy model: `/summary`, `/track/:ticketNo`, and worker-facing queue/detail payloads never include `reporterContact`; only `admin`/`operator` see contact fields, mirroring Module 2 sensor-key secrecy.
  - Lifecycle: `Open -> Triaged -> Dispatched -> Resolved/Rejected`; `Resolved`/`Rejected` are terminal (`409` on further status changes), assignment auto-promotes `Open -> Triaged`, and resolution notes are captured on the terminal transition.
  - Seed a small deterministic starter ticket set on an empty table (consistent with Modules 1–2 seeding) so the ward UI and tests always exercise real SQLite rows.
