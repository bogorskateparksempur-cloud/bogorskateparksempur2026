# BCM POS v0.18.1 — deployment guide (separate application)

## Deployment boundary

BCM POS is a separately built and separately deployed cashier frontend. It must not be merged into BCM Core's source tree, build, Netlify site, or release artifact. Both applications connect to the same BCM Supabase project and use the Core contract as the authoritative backend.

Recommended release topology:
- Private GitHub repository: `BCM-POS` (repository root is the folder containing this `package.json`).
- Separate Netlify site: `BCM POS`; connect only the POS repository.
- Supabase: same project as BCM Core, but use only the public publishable/anon key in browser environment variables.
- BCM Core has its own independent GitHub repository, Netlify site, build pipeline, and release version.

## 1. GitHub

1. Create a private repository dedicated to BCM POS.
2. Push this project root (the directory containing `package.json`, `vite.config.ts`, and `netlify.toml`).
3. Keep `.env.example`; never commit `.env`, service-role keys, database passwords, or backups.
4. Generate `package-lock.json` in a network-enabled environment using the documented Node/npm versions (`.node-version`, Node 22.16.0; npm 10+). Commit the lockfile before production release. It is intentionally not fabricated in this source package.
5. GitHub Actions runs POS tests and the real TypeScript/Vite build.

## 2. Supabase connection

Set these variables in the POS local `.env` and the POS Netlify site:

- `VITE_SUPABASE_URL`: the same Supabase project URL used by BCM Core.
- `VITE_SUPABASE_ANON_KEY`: the same project's public publishable/anon key.

Never use `service_role`, a database password, or `DATABASE_URL` in any `VITE_*` variable. The POS client must complete `get_pos_integration_contract()` successfully and require `bcm.pos` v1/schema revision 25 before enabling operations.

Before cashier evidence upload is enabled in staging, apply Core migration 027 from the BCM Core repository. This policy grants upload/read only for the authenticated cashier's own sale and organization; it does not verify payment or finalize a sale.

## 3. Netlify — separate POS site

1. Import the dedicated BCM POS GitHub repository as a new Netlify site. Do not attach the POS project to the Core site.
2. Base directory: repository root.
3. Build command: `npm run build`.
4. Publish directory: `dist`.
5. Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the BCM Supabase project.
6. Deploy preview/staging first. Check the build log for a successful dependency install, TypeScript build, and Vite production build.
7. Add the POS Netlify URL to Supabase Auth Site URL/redirect allowlist as appropriate; preserve the Core URL too. Test sign-in, sign-out, session refresh, and role restrictions independently in both applications.

`netlify.toml` supplies the build command, publish directory, Node version, SPA fallback, and baseline security headers.

## 4. Printer bridge is not deployed to Netlify

The optional printer bridge is a separate local Node service installed on the cashier workstation or local network host. It is not part of the static Netlify deployment. Follow `printer-bridge/README.md`, keep its bind address on loopback, configure its token locally, and test against the actual printer model. Do not expose the bridge publicly.

## 5. Staging acceptance before live use

- `npm ci`, `npm test`, `npm run typecheck`, and `npm run build` pass from a clean checkout.
- Core migrations 001–027 are applied to a disposable staging project; all Core SQL smoke tests pass.
- POS contract handshake returns `bcm.pos` v1/schema revision 25.
- Cashier can only access the permitted organization/store records; cross-organization and cross-cashier access is denied by Core RLS/RPC/Storage policies.
- Cash evidence and non-cash pending evidence paths are tested. A screenshot or callback must never mark non-cash payment paid.
- Sale draft, payment retry/idempotency, finalization, stock deduction, 85/15 allocation, journal posting, and receipt audit are verified against staging.
- Realtime and polling fallback are tested on real authenticated sessions.
- Browser/device and physical printer acceptance is completed on the actual cashier hardware.

## 6. Current release blockers

This package has source-level POS tests, but no dependency-backed build, clean-install lockfile, live Supabase staging run, production Netlify deployment, or physical printer acceptance is evidenced here. Do not label the release production-ready until those gates are complete.
