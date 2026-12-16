# Changelog v0.8.0

- Updated root documentation to accurately describe printer bridge support and remaining limits.
- Added validation of LAN printer IP, bridge URL, and token before creating a central receipt-print audit event.
- Added runtime tests for bridge authentication, Origin policy, preflight, and invalid printer targets.
- Clarified that direct ESC/POS is LAN RAW TCP 9100 only; USB/Bluetooth remain OS print paths.
