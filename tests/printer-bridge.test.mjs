import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const bridge = await readFile(new URL('../printer-bridge/server.mjs', import.meta.url), 'utf8');
const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const docs = await readFile(new URL('../printer-bridge/README.md', import.meta.url), 'utf8');

test('bridge binds only to loopback and requires bearer token', () => {
  assert.match(bridge, /const HOST = '127\.0\.0\.1'/);
  assert.match(bridge, /BCM_PRINTER_BRIDGE_TOKEN/);
  assert.match(bridge, /authorization !== `Bearer \$\{TOKEN\}`/);
});
test('bridge restricts printer targets to private IPv4 and raw ESC/POS port 9100', () => {
  assert.match(bridge, /function privateIPv4/);
  assert.match(bridge, /if \(!privateIPv4\(ip\)\)/);
  assert.match(bridge, /if \(port !== 9100\)/);
});
test('bridge exposes health and print endpoints with limited request body', () => {
  assert.match(bridge, /url\.pathname === '\/health'/);
  assert.match(bridge, /url\.pathname !== '\/print'/);
  assert.match(bridge, /MAX_BODY/);
});
test('POS can test bridge and send receipt over LAN', () => {
  assert.match(app, /function testPrinterBridge/);
  assert.match(app, /function sendReceiptToBridge/);
  assert.match(app, /function printBridgeTestReceipt/);
  assert.match(app, /Cetak tes langsung/);
  assert.match(app, /\/health/);
  assert.match(app, /\/print/);
  assert.match(app, /printerSettings\.ip/);
});
test('documentation clearly states LAN-only direct printing and USB/Bluetooth fallback', () => {
  assert.match(docs, /RAW TCP port 9100/);
  assert.match(docs, /USB dan Bluetooth belum dikendalikan langsung/);
});

test('printer bridge bearer token is never restored from or persisted to browser storage', () => {
  assert.match(app, /const settings=\{\.\.\.defaultPrinter,\.\.\.value,bridgeToken:''\}/);
  assert.match(app, /writeLocalStorage\('bcm-pos-printer-settings',JSON\.stringify\(settings\)\)/);
  assert.match(app, /const \{bridgeToken,\.\.\.safeSettings\}=printerSettings/);
  assert.match(app, /bridgeToken:''/);
  assert.match(app, /tidak disimpan di browser setelah halaman ditutup/);
});
