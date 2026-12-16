# Test results — BCM POS v0.13.0

Command: `npm test`

Result: **31 tests passed, 0 failed**.

New coverage: an unresolved recovery record cannot be overwritten by another user, another outlet, malformed JSON, or an unsupported recovery schema. Same-user/same-outlet retries remain permitted.

Build/typecheck: not verified; `npm install --no-audit --no-fund` timed out in this environment before dependencies were available.

Not covered: live Supabase contract/RLS, production backend authorization, actual payment-provider reconciliation, and physical printer hardware.
