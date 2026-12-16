# BCM POS v0.18.0

## Core compatibility
- Raised the required BCM POS schema floor from 24 to 25.
- Added the mandatory `single_active_store_per_organization` capability to the authenticated Core handshake.
- POS now refuses to enable cashier operations against a backend that does not advertise the database-enforced single-active-store invariant.
- Preserved the fixed 85:15 allocation check and server-authoritative transaction/payment/finalization boundary.
- Printer bridge bearer token is no longer restored from or persisted to browser local storage; it must be re-entered after reload.

## Validation
- `npm test`: 47 passed, 0 failed.
- `npm run build`: blocked in this environment because dependencies are not installed (`react`, `@supabase/supabase-js`, Vite and their type packages are unavailable).
- No live Supabase database or printer hardware was accessed.
