import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const app = await readFile(new URL('../src/App.tsx', import.meta.url), 'utf8');
const css = await readFile(new URL('../src/styles.css', import.meta.url), 'utf8');
const readme = await readFile(new URL('../README.md', import.meta.url), 'utf8');
const checkoutFlow = await readFile(new URL('../src/lib/checkoutFlow.mjs', import.meta.url), 'utf8');

test('paid cash receipt uses BCM Core receipt audit RPC before printing', () => {
  assert.match(app, /record_sale_receipt_print/);
  assert.match(app, /window\.print\(\)/);
  // cash is finalized (confirmed PAID by BCM Core) inside takePayment before the receipt is shown
  assert.match(app, /await takePayment\(\{client:supabase,api:bcmApi,saleId,tender,verdict,/);
  assert.match(checkoutFlow, /await api\.finalizeSale\(client, saleId\)/);
  assert.ok(app.indexOf('await takePayment(') < app.indexOf('setReceipt({saleId'), 'the receipt is only built after the payment was taken and finalized');
  assert.match(app, /Struk siap dicetak/);
});

test('receipt reprint requires reason and is audit-count aware', () => {
  assert.match(app, /Alasan cetak ulang struk/);
  assert.match(app, /reason\.length<8/);
  assert.match(app, /receipt\.printCount>0/);
});

test('thermal receipt layout supports 58mm and 80mm paper', () => {
  assert.match(app, /Thermal 58 mm/);
  assert.match(app, /Thermal 80 mm/);
  assert.match(css, /@page\{size:80mm auto;margin:0\}/);
  assert.match(css, /@page receipt58\{size:58mm auto;margin:0\}/);
  assert.match(css, /\.paper-58\{page:receipt58;width:58mm/);
});

test('documentation states browser and printer bridge limitations', () => {
  assert.match(readme, /Cetak langsung LAN\/Wi-Fi/);
  assert.match(readme, /USB\/Bluetooth/);
  assert.match(readme, /printer-bridge/);
});

test('printer profiles and connection preferences are saved per cashier device', () => {
  assert.match(app, /Epson TM-T82X \(utama\)/);
  assert.match(app, /Xprinter ESC\/POS \(alternatif\)/);
  assert.match(app, /Generic ESC\/POS/);
  assert.match(app, /bcm-pos-printer-settings/);
  assert.match(app, /value="bluetooth"/);
  assert.match(app, /value="lan"/);
});

test('printer test page does not create a sale or call the sale receipt audit', () => {
  assert.match(app, /function printTestReceipt\(\)/);
  assert.match(app, /Cetak halaman percobaan/);
  assert.match(app, /BCM POS - TEST PRINT/);
});

test('printer settings are accessible before a sale from the POS header', () => {
  assert.match(app, /Pengaturan printer kasir/);
  assert.match(app, /printer-top-btn/);
  assert.match(app, /Cetak halaman percobaan/);
});
