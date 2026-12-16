# BCM POS Printer Bridge v0.7.0

## Direct printing supported in this checkpoint
- Printer thermal LAN/Wi-Fi that accepts ESC/POS RAW TCP on port 9100.
- Epson/Xprinter models only when the exact variant has Ethernet/Wi-Fi and RAW 9100 support enabled.
- POS browser connects to a local Node bridge at `127.0.0.1:18181`; the bridge connects to the printer's private LAN IP.
- Receipt printing through LAN bridge is selected in the printer settings. Missing IP/token now produces a visible error instead of silently opening browser print.

## Fallbacks
- USB, Bluetooth, and OS-installed printers continue to use the browser/OS print dialog.
- The profile selector is not a claim that every printer in that family has a network interface or ESC/POS RAW socket.

## Security
- Loopback-only listener, bearer token required, allowed-origin check, CORS preflight support.
- Target printer restricted to private IPv4 ranges and TCP port 9100.
- No arbitrary hostname, public IP, or arbitrary port forwarding.

## Validation performed
- Node syntax check for bridge source.
- Source-contract test suite.
- Manual local health endpoint check with valid token.
- Manual invalid-token check returned HTTP 401.
- CORS preflight test.
- Physical printer print test not performed; no printer hardware was attached.
