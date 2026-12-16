# Test results — BCM POS v0.18.0

Command: `npm test`

Result: 47 tests passed, 0 failed, 0 skipped.

New compatibility assertion: schema floor 25 and mandatory `single_active_store_per_organization` capability.

Not verified: TypeScript/Vite production build, live Supabase RLS/Storage authorization, payment reconciliation, concurrent checkout, migration replay, and physical printer hardware.
