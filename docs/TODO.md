# PROJECT TODO

## Completed
- [x] Backend foundation (`backend/`) — directory structure, package manifest, TypeScript configs, centralized env config, SQLite client & migration runner, structured logger, error handling, response helpers, request ID/CORS/request logger middleware, `/health` & `/health/ready` routes, `/api/v1` mount point, app/server split, graceful shutdown, foundation test suite, and `backend/README.md`.
- [x] Fresh React frontend (`src/`) — Control Center, Smart Bins, Complaints Triage, Collection Dispatch, Recycling Handoff, Citizen Portal (QR code + local drafts), System & API live monitor/probe, typed backend API client, and Vite proxy (`/health`, `/api` → `http://localhost:4000`). Domain views use clearly labeled local preview data until backend modules are implemented.
- [x] Waste Segregation guide & lightweight cohesive images across Control Center, Smart Bins, Waste Segregation, Collection Dispatch, and Recycling Handoff (`src/assets/images/`).
- [x] QR-Based Home-to-Home Waste Collection with Live Location Tracking — SQLite migration (`001_household_qr_collections.sql`), protected `/api/v1/collections` backend module with admin session auth + scoped `X-Tracking-Token` GPS consent enforcement, unique Household QR codes (view/download PNG & SVG/print/register) in Smart Bins, Citizen Portal QR scan & GPS Start/Stop Sharing workflow, and Admin Live Tracking view with interactive Leaflet map & worker assignment.

## Pending Business Modules (Do Not Start Until Requested)
The domain areas below are noted from `metadata.json` (`Sangamner Ward 4 — Smart Waste Management`). Specific requirements, API contracts, and schemas should be confirmed before implementing each module.

- [ ] Authentication & authorization / user management
- [ ] IoT smart bins & telemetry
- [ ] Complaints triage & citizen reporting portal
- [ ] Collection dispatch & routes
- [ ] Recycling handoff
- [ ] Municipal operations control center / reporting & notifications
- [ ] Gemini AI integration (referenced in root `metadata.json` / `env.example`)
