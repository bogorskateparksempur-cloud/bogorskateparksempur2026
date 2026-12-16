# Test results — BCM POS v0.14.0

Command: `npm test`

Result: **35 tests passed, 0 failed**.

New coverage:
- accepts exactly one active BCM store;
- blocks when no active store is accessible;
- blocks rather than silently selecting one when multiple active stores are returned;
- rejects malformed store identity.

Build/typecheck: not yet verified in this environment. Live Supabase/RLS and physical printer tests remain outstanding.
