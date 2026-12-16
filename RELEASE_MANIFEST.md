# BCM POS v0.18.1 — source package manifest (corrected scope)

- Package: BCM POS v0.18.1.
- Core compatibility: BCM Core v0.7.22, `bcm.pos` v1, schema revision 25.
- Shared authority: BCM Core/Supabase; POS is not an independent inventory or accounting system.
- Business allocation: Brand 85%, BCM Store 15%.
- User boundary: internal BCM cashiers only; Brand owners do not log in or access the app.
- Automated source tests: 55 passed, 0 failed after corrected boundary regression suite.
- Offline proxy typecheck: 0 diagnostics with stub declarations only; not a real typecheck.
- Full dependency-backed build/typecheck: not verified; no committed package-lock.
- Live Supabase, RLS, Realtime, payment reconciliation and physical printer acceptance: not run.
- Independent deployment assets: `netlify.toml`, `.node-version`, `.github/workflows/ci.yml`, and `docs/DEPLOYMENT_GITHUB_SUPABASE_NETLIFY.md`.
- Configure only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`; never embed a service-role key.

This is a source delivery candidate, not a production-approved release.
