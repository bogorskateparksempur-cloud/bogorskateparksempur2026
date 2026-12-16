# BCM POS v0.7.0

- Added local Node.js printer bridge for LAN ESC/POS RAW TCP port 9100.
- Added bridge URL, bearer token, printer IPv4 and port settings to POS device settings.
- Added bridge health check UI.
- LAN print mode sends the receipt directly through the bridge; missing configuration is reported rather than silently falling back.
- USB/Bluetooth/system printer modes retain OS print dialog fallback.
- Added private-network IP allowlist, fixed port, loopback bind, token requirement, origin validation and CORS preflight handling.
