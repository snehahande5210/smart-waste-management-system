# Sangamner Ward 4 — Smart Waste Management

Full-stack municipal waste management platform built with **React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + Leaflet** (frontend) and **Node.js + Express + TypeScript + SQLite (`node:sqlite`)** (backend).

## Implemented Modules

- **Module 1 — Authentication, Authorization & User Management**: `scrypt` password hashing, SHA-256 session tokens, RBAC (`admin`, `operator`, `worker`, `citizen`), rate-limited login/register, session management, and admin user CRUD.
- **Module 2 — IoT Smart Bins & Telemetry**: Smart-bin registry, `X-Sensor-Key` telemetry ingest, automated overflow/battery/temperature/offline alerts with deduplication and auto-resolution, maintenance mode, key rotation, and household QR stickers.
- **Module 3 — Complaints Triage & Citizen Reporting Portal**: Anonymous or citizen-linked complaint submission with smart-bin linkage, privacy-preserving public ticket tracking, staff triage queue, assignment, audited `complaint_events` timeline, and terminal-status protection.
- **Module 4 — Collection Dispatch, Recycling Handoff, Municipal Ops & Gemini AI**:
  - **Collection Dispatch (`/api/v1/dispatch`)**: Ward routes with smart-bin and household stops, route start/complete/cancel lifecycle, per-stop completion/skipping, and automatic route completion.
  - **Recycling Handoff (`/api/v1/recycling`)**: MRF batch logging, weigh-in verification (`Pending Weigh-in` → `Verified` → `Processed`), and material diversion summaries.
  - **Notifications Feed (`/api/v1/notifications`)**: Audience-scoped (`staff`, `citizens`, `all`) and user-targeted notifications across Modules 2–4 with unread count and mark-read actions.
  - **Municipal Ops Report (`/api/v1/ops/report`)**: Cross-module operational snapshot for `admin`/`operator` roles.
  - **Gemini AI Insights (`/api/v1/ai`)**: Capability probe (`GET /api/v1/ai/status`) and rate-limited operational briefing (`POST /api/v1/ai/insights`, fails closed with `503` when `GEMINI_API_KEY` is unset).
- **QR Home-to-Home Collection & Live GPS Tracking (`/api/v1/collections`)**: Household QR scanning, consent-scoped GPS sharing (`X-Tracking-Token`), worker assignment, and Leaflet live map.

## Prerequisites

- **Node.js** `>= 22.5.0` (verified on `v26.15.0`, required for built-in `node:sqlite`)
- **npm** (on Windows PowerShell, use `npm.cmd` if script execution policy blocks `npm.ps1`)

## Local Development

1. **Configure and start the backend** (`http://localhost:4000`):
   ```bash
   cd backend
   npm install
   cp .env.example .env
   npm run db:migrate
   npm run dev
   ```

2. **Configure and start the frontend** (`http://localhost:3000`):
   ```bash
   # from repository root
   npm install
   npm run dev
   ```
   Vite proxies `/health` and `/api` to `http://localhost:4000` by default (configurable via `VITE_BACKEND_PROXY_TARGET`).

## Verification & Production Build

### Backend
```bash
cd backend
npm run typecheck
npm run test
npm run db:status
npm run build
```

### Frontend
```bash
# from repository root
npm run lint
npm run build
```

## Production Deployment

1. **Backend (`backend/`)**:
   - Set `NODE_ENV=production`, a persistent `DATABASE_PATH` (e.g. `/var/lib/smart-waste/smart_waste.db`), strong `ADMIN_ACCESS_KEY`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `CORS_ORIGINS` (your frontend origin), and optionally `GEMINI_API_KEY`.
   - Run `npm ci && npm run build && npm run db:migrate && npm start`.
2. **Frontend (root)**:
   - Set `VITE_API_BASE_URL` if the API is hosted on a separate origin (or serve `dist/` behind a reverse proxy that forwards `/api` and `/health` to the backend).
   - Run `npm ci && npm run build` and serve `dist/` via Nginx, Caddy, or a static host.
