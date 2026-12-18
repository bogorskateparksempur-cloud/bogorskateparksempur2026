import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReceiptLines, compareWithServerTotal, decideSalePayment, saleSnapshotProblems, SaleTotalError, toMoney } from '../src/lib/saleTotalGuard.mjs';

const line = (over = {}) => ({
  variant_id: 'v1', sku_snapshot: 'TST-001-001', product_snapshot: 'Kaos Uji', quantity: 2,
  original_unit_price: 85000, discount_amount: 0, customer_line_amount: 170000, ...over,
});
const snapshot = (over = {}) => ({
  saleId: 's1', transactionNumber: 'BCM-1', status: 'pending_payment', paymentState: 'pending', amountDue: 170000, lines: [line()], ...over,
});
const catalog = new Map([['v1', { variant_name: 'Hitam M', brand_name: 'Brand A' }], ['v2', { variant_name: 'Putih L', brand_name: 'Brand B' }]]);

test('toMoney accepts numbers and numeric strings and refuses everything else', () => {
  assert.equal(toMoney('170000.00'), 170000);
  assert.equal(toMoney(85000.004), 85000);
  for (const bad of [null, undefined, '', '  ', 'abc', NaN, Infinity, {}, []]) assert.ok(Number.isNaN(toMoney(bad)), String(bad));
});

test('a total that agrees with the server may be paid; a different one may not', () => {
  assert.deepEqual(compareWithServerTotal(170000, '170000.00'), { matches: true, expected: 170000, server: 170000, difference: 0 });
  const rose = compareWithServerTotal(170000, 190000);
  assert.deepEqual([rose.matches, rose.difference], [false, 20000], 'positive difference: the customer must pay MORE than quoted');
  const fell = compareWithServerTotal(170000, 150000);
  assert.deepEqual([fell.matches, fell.difference], [false, -20000]);
  assert.equal(compareWithServerTotal(null, 150000).matches, false, 'an unknown expected total never matches');
});

test('a nonsensical server amount is an error, never a payable total', () => {
  for (const bad of [0, -1, null, undefined, 'x', NaN]) {
    assert.throws(() => compareWithServerTotal(1000, bad), (error) => error instanceof SaleTotalError && error.code === 'BCM_SALE_TOTAL_INVALID', String(bad));
  }
});

test('snapshot problems: lines must exist, add up to the amount due, and the amount must be positive', () => {
  assert.deepEqual(saleSnapshotProblems(snapshot()), []);
  assert.deepEqual(saleSnapshotProblems(snapshot({ lines: [] })), ['transaksi tidak memiliki item']);
  assert.deepEqual(saleSnapshotProblems(snapshot({ lines: [line({ customer_line_amount: 160000 })] })), ['rincian item tidak sama dengan total transaksi']);
  assert.ok(saleSnapshotProblems(snapshot({ amountDue: 0, lines: [line({ customer_line_amount: 0 })] })).includes('total transaksi tidak valid'));
  assert.ok(saleSnapshotProblems(null).length > 0);
  assert.deepEqual(saleSnapshotProblems(snapshot({ amountDue: 255000, lines: [line(), line({ variant_id: 'v2', customer_line_amount: 85000, quantity: 1 })] })), []);
});

test('receipt lines carry the SERVER prices, in cart order, labelled from the catalogue', () => {
  const lines = buildReceiptLines(
    [line({ variant_id: 'v2', sku_snapshot: 'B', product_snapshot: 'Kaos B', quantity: 1, original_unit_price: 125000, customer_line_amount: 125000 }), line()],
    catalog,
    ['v1', 'v2'],
  );
  assert.deepEqual(lines, [
    { name: 'Kaos Uji', variant: 'Hitam M', brand: 'Brand A', quantity: 2, unitPrice: 85000, lineTotal: 170000 },
    { name: 'Kaos B', variant: 'Putih L', brand: 'Brand B', quantity: 1, unitPrice: 125000, lineTotal: 125000 },
  ]);
});

test('receipt lines fall back to the SKU snapshot when the catalogue no longer lists the variant', () => {
  const [only] = buildReceiptLines([line({ variant_id: 'gone' })], new Map(), []);
  assert.equal(only.variant, 'TST-001-001');
  assert.equal(only.brand, '');
});

test('decision: equal totals are payable and carry the server lines and amount', () => {
  const decision = decideSalePayment(snapshot(), { expectedAmount: 170000, cartVariantIds: ['v1'], variantById: catalog });
  assert.equal(decision.decision, 'pay');
  assert.equal(decision.amount, 170000);
  assert.equal(decision.lines[0].unitPrice, 85000);
});

test('decision: a price increase records nothing and reports the higher server total', () => {
  const decision = decideSalePayment(snapshot({ amountDue: 190000, lines: [line({ original_unit_price: 95000, customer_line_amount: 190000 })] }), { expectedAmount: 170000, variantById: catalog });
  assert.equal(decision.decision, 'price_changed');
  assert.deepEqual([decision.expected, decision.server, decision.difference], [170000, 190000, 20000]);
  assert.equal(decision.lines[0].unitPrice, 95000, 'the lines shown are the ones the server charged');
});

test('decision: a price decrease also requires confirmation', () => {
  const decision = decideSalePayment(snapshot({ amountDue: 150000, lines: [line({ original_unit_price: 75000, customer_line_amount: 150000 })] }), { expectedAmount: 170000 });
  assert.deepEqual([decision.decision, decision.difference], ['price_changed', -20000]);
});

test('decision: an already paid sale (retry after a lost response) is still payable-by-replay with its own amount', () => {
  const decision = decideSalePayment(snapshot({ status: 'paid', paymentState: 'paid' }), { expectedAmount: 170000 });
  assert.equal(decision.decision, 'pay');
});

test('decision: a cancelled sale lets the terminal drop its pending attempt', () => {
  assert.equal(decideSalePayment(snapshot({ status: 'cancelled' }), { expectedAmount: 170000 }).decision, 'cancelled');
});

test('decision: any other status, or inconsistent data, blocks payment with a reason', () => {
  for (const status of ['reversal_pending', 'reversed', 'weird']) {
    const decision = decideSalePayment(snapshot({ status }), { expectedAmount: 170000 });
    assert.equal(decision.decision, 'blocked');
    assert.match(decision.reason, new RegExp(status));
  }
  const inconsistent = decideSalePayment(snapshot({ lines: [line({ customer_line_amount: 1 })] }), { expectedAmount: 170000 });
  assert.equal(inconsistent.decision, 'blocked');
  assert.match(inconsistent.reason, /tidak dapat dibayar/);
});
