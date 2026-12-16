# BCM POS Printer Bridge v0.8.0

## Direct printing
- Supported route: thermal printer on LAN/Wi-Fi that accepts ESC/POS RAW TCP port 9100.
- POS talks to the local Node service at `127.0.0.1:18181`; service sends the receipt to a private IPv4 printer address.
- Epson TM-T82X and Xprinter are profiles only. The exact printer variant must have network connectivity and RAW 9100 enabled.
- 58 mm and 80 mm receipt layouts are supported.

## Setup
See `printer-bridge/README.md`. Set a long random `BCM_PRINTER_BRIDGE_TOKEN`, start Node 20.19+, configure IP/URL/token in POS, test bridge, then send a test receipt.

## Fallbacks
USB and Bluetooth use the operating-system print service/dialog. Direct USB/Bluetooth control is not implemented in this bridge.

## Security and limits
- Service binds only to loopback.
- Bearer token required; requests without token are rejected.
- Origin allowlist, CORS preflight, request size limit, private IPv4 target restriction, and fixed TCP port 9100.
- Do not expose the bridge port to the LAN or internet. Do not reuse the bridge token on shared/public devices.
- HTTPS browser access to localhost may be blocked by browser Private Network Access policy; test on the actual deployment/browser.

## Validation status
Source tests and local HTTP endpoint tests can validate protocol/auth/routing. They do not prove compatibility with a physical printer. No physical Epson/Xprinter unit is attached in this environment.
