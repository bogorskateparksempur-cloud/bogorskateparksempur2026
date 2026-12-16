# Test results — BCM POS v0.10.0

Command: `npm test`

Result: **22 tests passed, 0 failed**.

New coverage: a pending sale retains its original payable total for display and cash validation, and retains its original receipt-line snapshot when the catalog changes during a retry.

Not covered: production Vite build/typecheck, live Supabase contract/RLS, authoritative server price parity, outlet assignment enforcement, private evidence bucket policies, and physical Epson/Xprinter hardware.
