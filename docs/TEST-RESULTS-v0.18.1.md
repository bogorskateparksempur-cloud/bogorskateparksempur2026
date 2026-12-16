# BCM POS v0.18.1 — Test Results

- `npm test`: 55 passed, 0 failed.
- Offline proxy typecheck against strict project flags: 0 diagnostics using stubbed React/Supabase declarations; not a replacement for the real dependency typecheck.
- POS operational summary tests cover Jakarta day boundaries, finalized paid filtering, verified tender filtering, payment-total reconciliation, and empty-day behavior.
- Dual-app static tests confirm the POS reads canonical Core sales, payments, sale lines, and sellable inventory models; refreshes through Realtime plus polling fallback; and does not query accounting journals/profit-loss models.
- Real dependency build/typecheck: not run; dependencies are not installed in this environment.
- Supabase staging/RLS/Reatime publication and hardware printer acceptance: not run.
