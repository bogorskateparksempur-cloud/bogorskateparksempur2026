# BCM POS v0.18.1

## Added
- Cashier-friendly daily operational summary from Core `sales`, `sale_payments`, and `sale_lines`.
- Asia/Jakarta day boundary handling for daily report.
- Supabase Realtime refresh hooks for Core sales, payments, sale lines, stock ledger, catalog and price changes, with polling fallback (10 seconds for stock/sales and 60 seconds for catalog/prices).
- Last successful synchronization timestamp and stale/offline messaging.
- Dual-app data consistency contract.
- Explicit internal-only Brand-owner access boundary: Brand owners are not BCM application users; no external portal or login is required.

## Safety
- POS operational summary counts only finalized `paid` sales and `paid` payment records; tender breakdown counts only verified `paid` payment records.
- No new database tables, financial calculation authority, stock mutation path, or accounting journal path was added.
- Existing Core RLS permissions continue to determine which rows the signed-in internal BCM user can read.
- Realtime is an acceleration path only; polling remains fallback when publication is not configured.
- POS does not query Brand contact master records or Brand settlement bank-account records.

## Verification
- Node automated tests: 55 passed / 0 failed after the corrected access-boundary regression tests.
- Offline proxy typecheck: 0 diagnostics using stubbed React/Supabase declarations; not a replacement for real dependency typecheck.
- Real dependency-backed build/typecheck, Supabase staging, RLS, Realtime publication, browser and printer acceptance remain unverified.

## Deployment packaging continuation (2026-12-16)
- Added a dedicated Netlify configuration and Node version pin for the independent POS site.
- Added an independent GitHub Actions workflow for POS tests and production build.
- Added a POS-specific GitHub/Supabase/Netlify deployment guide; printer bridge remains a local service and is not deployed to Netlify.
- Corrected the compatibility reference to Core v0.7.22 and documented Core migration 027 as the canonical cashier payment-evidence policy.
- Production dependency lockfile and real dependency-backed build remain blocked pending network-enabled dependency resolution.
