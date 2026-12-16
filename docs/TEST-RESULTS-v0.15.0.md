# Test results — BCM POS v0.15.0

Command: `npm test`

Result: **38 tests passed, 0 failed**.

Coverage added:
- cashier POS does not query `brand_owners`;
- cashier POS does not query `brand_settlement_accounts`;
- Brand filter is explicitly treated as a catalog convenience, not authorization;
- Core owner-per-Brand authorization gap and negative test requirements are documented.

Build/typecheck, live Supabase/RLS, and physical printer tests are not claimed by this test suite.
