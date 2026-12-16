# BCM POS v0.8.0 — local validation

- `npm test`: **20/20 PASS** (Node source-contract tests and bridge runtime checks).
- `node --check printer-bridge/server.mjs`: PASS.
- Bridge runtime: authenticated health check PASS; missing token rejected (401); disallowed Origin rejected (403); CORS/private-network preflight returned 204; public IP rejected; non-9100 port rejected.
- Software end-to-end TCP test: PASS. A local fake printer receiver on a private test interface captured 646 bytes including transaction number, `Rp50.000` change, and ESC/POS cut command. This is a protocol/software test, **not a physical printer test**.
- `npm install`: NOT COMPLETED; package registry request timed out. Offline install also failed because dependencies were not cached.
- `npm run build` / `npm run typecheck`: NOT VERIFIED; React, Supabase, Vite, and type packages could not be installed.
- Supabase Auth, contract handshake, RLS, storage upload, and RPC runtime: NOT RUN; no live staging credentials/database were supplied.
- Physical Epson/Xprinter test: NOT RUN; no physical printer is attached.

This is a development checkpoint, not a production release.
