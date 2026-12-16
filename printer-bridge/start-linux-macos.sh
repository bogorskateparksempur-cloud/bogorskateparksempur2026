#!/usr/bin/env bash
set -euo pipefail
: "${BCM_PRINTER_BRIDGE_TOKEN:?Set BCM_PRINTER_BRIDGE_TOKEN terlebih dahulu}"
exec node server.mjs
