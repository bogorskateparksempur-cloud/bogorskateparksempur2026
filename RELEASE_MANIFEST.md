# BCM POS v0.18.2 — source package manifest

- Package: BCM POS v0.18.2.
- Core compatibility: BCM Core v0.7.23, `bcm.pos` v1, schema revision 26 (Core migrations 026, 027 and 028 must be applied).
- Shared authority: BCM Core/Supabase; POS is not an independent inventory or accounting system.
- Business allocation: Brand 85%, BCM Store 15% (computed by Core only).
- User boundary: internal BCM cashiers only; Brand owners do not log in or access the app.
- Source tests: 105 passed, 0 failed (`npm test`).
- Real TypeScript build and Vite production build: pass (dependencies installed from a committed `package-lock.json`).
- Integration tests (real POS modules against the real Core schema, `npm run test:integration`): 70 passed, 0 failed on PostgreSQL 16.15; the CI job `integration` runs them on PostgreSQL 17.
- Not verified: PostgreSQL 17 locally, hosted Supabase staging, real PostgREST `max_rows`, Auth, Realtime, Netlify deployment, cashier devices, physical printers.
- Independent deployment assets: `netlify.toml`, `.node-version`, `.github/workflows/ci.yml`, and `docs/DEPLOYMENT_GITHUB_SUPABASE_NETLIFY.md`.
- Configure only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never embed a service-role key.

This is a source delivery candidate, not a production-approved release. See `docs/CHANGELOG-v0.18.2.md` and
`docs/TEST-RESULTS-v0.18.2.md`.
