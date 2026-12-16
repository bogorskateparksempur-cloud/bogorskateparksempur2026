# Test results — BCM POS v0.12.0

Command: `npm test`

Result: **25 tests passed, 0 failed**.

New coverage: pending attempt metadata and idempotency keys are persisted, restored, scoped to the same user/outlet, and cleared after completion.

Not covered: production build/typecheck, live Supabase contract/RLS, authoritative server price parity, outlet assignment enforcement, private evidence bucket policies, and physical printer hardware.
