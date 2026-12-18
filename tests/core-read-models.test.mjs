import test from 'node:test';
import assert from 'node:assert/strict';
import { jakartaToday, loadCatalog, loadOperationalSummary, loadOutletState, readSaleSnapshot } from '../src/lib/coreReadModels.mjs';
import { SummaryContractError } from '../src/lib/operationalSalesSummary.mjs';
import { createFakeClient } from './helpers/fake-postgrest.mjs';

const TODAY = '2026-12-17';
const id = (prefix, n) => `${prefix}-${String(n).padStart(6, '0')}`;

function baseTables(over = {}) {
  return {
    outlets: [{ id: 'o1', name: 'BCM', code: 'MAIN', is_active: true }, { id: 'o2', name: 'Old', code: 'OLD', is_active: false }],
    brands: [
      { id: 'bA', name: 'Brand A', brand_code: 'A', is_active: true },
      { id: 'bB', name: 'Brand B (contract ended)', brand_code: 'B', is_active: true },
      { id: 'bC', name: 'Brand C (starts tomorrow)', brand_code: 'C', is_active: true },
      { id: 'bD', name: 'Brand D (no contract)', brand_code: 'D', is_active: true },
      { id: 'bE', name: 'Brand E (inactive)', brand_code: 'E', is_active: false },
    ],
    brand_contracts: [
      { id: 'c1', brand_id: 'bA', status: 'active', starts_on: TODAY, ends_on: null },
      { id: 'c2', brand_id: 'bB', status: 'active', starts_on: '2026-01-01', ends_on: '2026-12-16' },
      { id: 'c3', brand_id: 'bC', status: 'active', starts_on: '2026-12-18', ends_on: null },
      { id: 'c4', brand_id: 'bE', status: 'active', starts_on: '2026-01-01', ends_on: null },
      { id: 'c5', brand_id: 'bA', status: 'draft', starts_on: '2026-01-01', ends_on: null },
    ],
    products: [
      { id: 'pA', product_name: 'Kaos A', category: 'Kaos', brand_id: 'bA', is_active: true },
      { id: 'pAx', product_name: 'Produk nonaktif', category: 'Kaos', brand_id: 'bA', is_active: false },
      { id: 'pB', product_name: 'Kaos B', category: 'Kaos', brand_id: 'bB', is_active: true },
      { id: 'pC', product_name: 'Kaos C', category: null, brand_id: 'bC', is_active: true },
      { id: 'pD', product_name: 'Kaos D', category: 'Kaos', brand_id: 'bD', is_active: true },
    ],
    product_variants: [
      { id: 'vA1', sku: 'A-1', barcode: '111', variant_name: 'M', product_id: 'pA', brand_id: 'bA', is_active: true },
      { id: 'vA2', sku: 'A-2', barcode: null, variant_name: 'L', product_id: 'pA', brand_id: 'bA', is_active: true },
      { id: 'vAx', sku: 'A-X', barcode: null, variant_name: 'X', product_id: 'pAx', brand_id: 'bA', is_active: true },
      { id: 'vA3', sku: 'A-3', barcode: null, variant_name: 'XL', product_id: 'pA', brand_id: 'bA', is_active: false },
      { id: 'vB1', sku: 'B-1', barcode: null, variant_name: 'M', product_id: 'pB', brand_id: 'bB', is_active: true },
      { id: 'vC1', sku: 'C-1', barcode: null, variant_name: 'M', product_id: 'pC', brand_id: 'bC', is_active: true },
      { id: 'vD1', sku: 'D-1', barcode: null, variant_name: 'M', product_id: 'pD', brand_id: 'bD', is_active: true },
    ],
    variant_active_prices: [
      { variant_id: 'vA1', selling_price: 85000, effective_from: '2026-12-01T00:00:00+00:00' },
      { variant_id: 'vA2', selling_price: '95000.00', effective_from: '2026-12-01T00:00:00+00:00' },
    ],
    ...over,
  };
}

test('jakartaToday follows Asia/Jakarta, not UTC', () => {
  assert.equal(jakartaToday(new Date('2026-12-31T16:59:00Z')), '2026-12-31');
  assert.equal(jakartaToday(new Date('2026-12-31T17:00:00Z')), '2027-01-01');
});

test('catalogue: only active product + active brand + valid contract today; contract dates are inclusive', async () => {
  const client = createFakeClient(baseTables());
  const catalog = await loadCatalog(client, { today: TODAY });
  assert.equal(catalog.store.id, 'o1');
  assert.deepEqual(catalog.variants.map((v) => v.id), ['vA1', 'vA2'].sort(), 'starts_on == today is valid; ended, future, missing, draft and inactive are not');
  assert.deepEqual(catalog.variants[0], {
    id: 'vA1', sku: 'A-1', barcode: '111', variant_name: 'M', product_id: 'pA', brand_id: 'bA', product_name: 'Kaos A', category: 'Kaos', brand_name: 'Brand A',
  });
});

test('catalogue: a contract ending today is still valid today and not tomorrow', async () => {
  const tables = baseTables({ brand_contracts: [{ id: 'c1', brand_id: 'bA', status: 'active', starts_on: '2026-01-01', ends_on: TODAY }] });
  assert.equal((await loadCatalog(createFakeClient(tables), { today: TODAY })).variants.length, 2);
  assert.equal((await loadCatalog(createFakeClient(tables), { today: '2026-12-18' })).variants.length, 0);
});

test('prices come from variant_active_prices only (never the append-only product_prices history), as numbers', async () => {
  const client = createFakeClient(baseTables({ product_prices: [{ variant_id: 'vA1', selling_price: 1 }] }));
  const catalog = await loadCatalog(client, { today: TODAY });
  assert.deepEqual(catalog.prices, [
    { variant_id: 'vA1', selling_price: 85000, effective_from: '2026-12-01T00:00:00+00:00' },
    { variant_id: 'vA2', selling_price: 95000, effective_from: '2026-12-01T00:00:00+00:00' },
  ]);
  assert.ok(client.calls.some((c) => c.table === 'variant_active_prices'));
  assert.ok(!client.calls.some((c) => c.table === 'product_prices'));
});

test('a price that is not a positive number means "no price": that variant stays unsellable, nothing else breaks', async () => {
  const catalog = await loadCatalog(createFakeClient(baseTables({
    variant_active_prices: [
      { variant_id: 'vA1', selling_price: 0, effective_from: 'x' },
      { variant_id: 'vA2', selling_price: 'abc', effective_from: 'x' },
      { variant_id: 'vB1', selling_price: -5, effective_from: 'x' },
    ],
  })), { today: TODAY });
  assert.deepEqual(catalog.prices, []);
  assert.equal(catalog.variants.length, 2, 'the variants are listed; the POS shows them as "Harga tidak aktif"');
});

test('catalogue larger than the API max-rows is read completely (variants, prices, products)', async () => {
  const N = 2300;
  const variants = Array.from({ length: N }, (_, i) => ({ id: id('v', i), sku: `S-${i}`, barcode: null, variant_name: 'M', product_id: id('p', i), brand_id: 'bA', is_active: true }));
  const products = variants.map((v, i) => ({ id: id('p', i), product_name: `Produk ${i}`, category: 'Kaos', brand_id: 'bA', is_active: true }));
  const prices = variants.map((v) => ({ variant_id: v.id, selling_price: 100000, effective_from: '2026-12-01T00:00:00+00:00' }));
  const client = createFakeClient(baseTables({ product_variants: variants, products, variant_active_prices: prices }), { maxRows: 1000 });
  const catalog = await loadCatalog(client, { today: TODAY });
  assert.equal(catalog.variants.length, N);
  assert.equal(catalog.prices.length, N);
  assert.equal(new Set(catalog.prices.map((p) => p.variant_id)).size, N);
});

test('exactly one active store is required', async () => {
  const none = baseTables({ outlets: [{ id: 'o2', name: 'Old', code: 'OLD', is_active: false }] });
  await assert.rejects(loadCatalog(createFakeClient(none), { today: TODAY }), /belum aktif/);
  const two = baseTables({ outlets: [{ id: 'o1', name: 'A', code: 'A', is_active: true }, { id: 'o2', name: 'B', code: 'B', is_active: true }] });
  await assert.rejects(loadCatalog(createFakeClient(two), { today: TODAY }), /satu toko aktif/);
});

const summaryPayload = () => ({
  business_date: TODAY, transaction_count: 1, gross_sales: 85000, units_sold: 1, verified_tender_total: 85000, payment_totals_reconciled: true,
  payment_breakdown: [{ tender: 'cash', amount: 85000 }],
});

test('outlet state: stock is complete beyond max-rows, the shift/sales reads are scoped, the summary comes from the RPC', async () => {
  const balances = Array.from({ length: 1700 }, (_, i) => ({ variant_id: id('v', i), outlet_id: 'o1', available_qty: i + 1 }));
  balances.push({ variant_id: 'other', outlet_id: 'o2', available_qty: 9 });
  const sales = Array.from({ length: 30 }, (_, i) => ({ id: id('s', i), outlet_id: 'o1', transaction_number: `T${i}`, status: 'paid', payment_state: 'paid', amount_due: 1000, created_at: `2026-12-17T10:${String(i).padStart(2, '0')}:00Z` }));
  const client = createFakeClient({
    sellable_inventory_balances: balances,
    cashier_sessions: [
      { id: 'sess1', outlet_id: 'o1', cashier_user_id: 'u1', opening_cash: 100000, opened_at: 'x', status: 'open' },
      { id: 'sess2', outlet_id: 'o1', cashier_user_id: 'u2', opening_cash: 5, opened_at: 'x', status: 'open' },
    ],
    sales,
  }, { maxRows: 1000, rpcs: { get_pos_operational_sales_summary: async () => summaryPayload() } });
  const state = await loadOutletState(client, { outletId: 'o1', userId: 'u1' });
  assert.equal(state.balances.length, 1700, 'the other outlet is excluded and nothing is truncated');
  assert.equal(state.session.id, 'sess1');
  assert.equal(state.sales.length, 20);
  assert.equal(state.sales[0].id, id('s', 29), 'newest first');
  assert.equal(state.summary.grossSales, 85000);
  assert.deepEqual(client.calls.find((c) => c.rpc).args, { p_outlet_id: 'o1' }, 'no client-side date: Core decides the Jakarta business day');
});

test('outlet state: no open shift is null, a failing or malformed summary is an error', async () => {
  const tables = { sellable_inventory_balances: [], cashier_sessions: [], sales: [] };
  const ok = await loadOutletState(createFakeClient(tables, { rpcs: { get_pos_operational_sales_summary: async () => summaryPayload() } }), { outletId: 'o1', userId: 'u1' });
  assert.equal(ok.session, null);
  await assert.rejects(loadOutletState(createFakeClient(tables, { rpcs: { get_pos_operational_sales_summary: async () => ({ ...summaryPayload(), gross_sales: undefined }) } }), { outletId: 'o1', userId: 'u1' }), SummaryContractError);
  await assert.rejects(loadOutletState(createFakeClient(tables), { outletId: 'o1', userId: 'u1' }), /does not exist/);
  await assert.rejects(loadOutletState(createFakeClient(tables, { rpcs: { get_pos_operational_sales_summary: async () => { throw Object.assign(new Error('permission denied'), { code: '42501' }); } } }), { outletId: 'o1', userId: 'u1' }), /permission denied/);
});

test('loadOperationalSummary only sends a business date when asked to', async () => {
  const client = createFakeClient({}, { rpcs: { get_pos_operational_sales_summary: async () => summaryPayload() } });
  await loadOperationalSummary(client, { outletId: 'o1' });
  await loadOperationalSummary(client, { outletId: 'o1', businessDate: '2026-12-16' });
  assert.deepEqual(client.calls.map((c) => c.args), [{ p_outlet_id: 'o1' }, { p_outlet_id: 'o1', p_business_date: '2026-12-16' }]);
});

test('sale snapshot: the amount due and every line the server holds', async () => {
  const client = createFakeClient({
    sales: [{ id: 's1', transaction_number: 'BCM-1', status: 'pending_payment', payment_state: 'pending', amount_due: '170000.00' }],
    sale_lines: [
      { id: 'l2', sale_id: 's1', variant_id: 'v2', brand_id: 'b', sku_snapshot: 'B', product_snapshot: 'Kaos B', quantity: 1, original_unit_price: 125000, discount_amount: 0, customer_line_amount: 125000 },
      { id: 'l1', sale_id: 's1', variant_id: 'v1', brand_id: 'b', sku_snapshot: 'A', product_snapshot: 'Kaos A', quantity: 1, original_unit_price: 45000, discount_amount: 0, customer_line_amount: 45000 },
      { id: 'lx', sale_id: 'other', variant_id: 'v1', brand_id: 'b', sku_snapshot: 'A', product_snapshot: 'Kaos A', quantity: 9, original_unit_price: 1, discount_amount: 0, customer_line_amount: 9 },
    ],
  });
  const snapshot = await readSaleSnapshot(client, 's1');
  assert.deepEqual([snapshot.saleId, snapshot.transactionNumber, snapshot.status, snapshot.paymentState, snapshot.amountDue], ['s1', 'BCM-1', 'pending_payment', 'pending', 170000]);
  assert.deepEqual(snapshot.lines.map((l) => l.id), ['l1', 'l2']);
  await assert.rejects(readSaleSnapshot(client, 'missing'), (error) => error.code === 'PGRST116');
});
