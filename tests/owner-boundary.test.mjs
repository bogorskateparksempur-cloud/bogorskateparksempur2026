import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
const boundary = readFileSync(new URL('../docs/CORE-BRAND-OWNER-ACCESS-BOUNDARY.md', import.meta.url), 'utf8');
const compatibility = readFileSync(new URL('../docs/CORE-COMPATIBILITY-AUDIT.md', import.meta.url), 'utf8');

test('cashier POS does not query Brand-owner identity or settlement bank-account records', () => {
  assert.doesNotMatch(app, /from\(['"]brand_owners['"]\)/);
  assert.doesNotMatch(app, /from\(['"]brand_settlement_accounts['"]\)/);
});
test('Brand filter is only a cashier catalog convenience, not an authorization claim', () => {
  assert.match(app, /selectedBrand/);
  assert.match(compatibility, /Core draft\/finalization RPCs remain authoritative/i);
});
test('Brand owners are explicitly external non-users and no portal is required', () => {
  assert.match(boundary, /tidak memiliki hak akses/i);
  assert.match(boundary, /tidak dibuatkan akun login/i);
  assert.match(boundary, /bukan kekurangan implementasi/i);
  assert.match(boundary, /CLOSED — no Brand-owner portal is required/i);
});
test('internal BCM owner role is distinguished from individual Brand owners', () => {
  assert.match(boundary, /user_profiles\.role = 'owner'/);
  assert.match(boundary, /bukan pemilik masing-masing Brand/i);
});
