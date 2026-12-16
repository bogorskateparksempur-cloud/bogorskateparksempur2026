# Test results — BCM POS v0.9.0

Run from project root with Node.js:
```bash
npm test
```

The Node built-in test suite covers Core contract expectations, payment state rules, cash validation, printer bridge auth/origin/target restrictions, receipt audit expectations, printer settings, and malformed receipt validation.

Not covered by these tests: real Supabase staging, RLS execution against a live database, actual Epson/Xprinter hardware, browser private-network policy, production Vite build, or cashier outlet assignment enforcement.
