# BCM POS v0.18.2 — Test Results

Run on 2026-12-19 in a Linux workspace, Node 22.23.5.

| Check | Result |
| --- | --- |
| `npm test` (unit/source tests) | 105 passed, 0 failed |
| `npx tsc -b` (real TypeScript build, dependencies installed) | 0 errors |
| `npm run build` (tsc + Vite production build) | succeeds |
| `npm run test:integration` against BCM Core v0.7.23 on **PostgreSQL 16.15** | 70 passed, 0 failed (server-authority 10, catalog-reads 12, daily-summary 7, handshake 28, end-to-end 13) |
| Same suite on **PostgreSQL 17** | runs in the CI job `integration` (service `postgres:17`); not run locally, see below |
| Mutation checks of the new guards | all detected (handshake minimum-client check removed; pending sale ignored; "resume a paid-but-unfinalized sale" refused; amount recorded ≠ server amount) |

## Not verified

- PostgreSQL 17 locally: starting an embedded PostgreSQL 17 in this workspace was stopped by an automated safety check, so
  PG17 parity is covered by the CI job only. It has not run yet because the POS repository does not exist on GitHub yet.
- Hosted Supabase: no POS run against the staging project (Core migrations 026–028 are not applied there yet), no real
  PostgREST `max_rows`, Auth or Realtime behaviour.
- Browser, cashier device, receipt printer, Netlify deployment.
