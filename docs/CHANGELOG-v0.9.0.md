# BCM POS v0.9.0

## Hardening printer bridge
- Request body limit is measured in bytes rather than decoded string characters.
- JSON print endpoint requires `Content-Type: application/json`.
- Receipt must contain 1–100 item rows.
- Total, cash received, change, quantity, unit price, and line total are validated as finite non-negative values (quantity must be positive).
- Printer TCP socket timeout is configured explicitly.
- Added runtime tests for malformed receipt amounts and item rows.

## Operational scope
This release does not change BCM Core migrations or database policies. Cashier-to-outlet authorization and payment-evidence storage policies remain central-backend work and must be reviewed/applied by the BCM Core maintainer before production.
