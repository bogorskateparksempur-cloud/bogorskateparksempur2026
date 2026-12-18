import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareSaleForPayment, takePayment } from '../src/lib/checkoutFlow.mjs';
import { createFakeClient } from './helpers/fake-postgrest.mjs';

const serverSale = (over = {}) => ({ id: 's1', transaction_number: 'BCM-1', status: 'pending_payment', payment_state: 'pending', amount_due: 170000, ...over });
const serverLine = { id: 'l1', sale_id: 's1', variant_id: 'v1', brand_id: 'b', sku_snapshot: 'A-1', product_snapshot: 'Kaos A', quantity: 2, original_unit_price: 85000, discount_amount: 0, customer_line_amount: 170000 };

function setup({ sale = serverSale(), lines = [serverLine] } = {}) {
  const events = [];
  const client = createFakeClient({ sales: [sale], sale_lines: lines });
  const api = {
    createDraft: async (_c, input) => { events.push(['createDraft', input.idempotencyKey]); return { sale_id: 's1', transaction_number: 'BCM-1', status: 'pending_payment', payment_state: 'pending', replayed: false }; },
    recordPayment: async (_c, input) => { events.push(['recordPayment', input]); return { payment_id: 'p1', replayed: false }; },
    finalizeSale: async (_c, id) => { events.push(['finalizeSale', id]); return { sale_id: id, status: 'paid', replayed: false }; },
  };
  const base = {
    client, api, outletId: 'o1', sessionId: 'sess', lines: [{ variant_id: 'v1', quantity: 2, discount_amount: 0, discount_approval_id: null }],
    keys: { clientTransactionId: 'c1', draftKey: 'd1' }, expectedAmount: 170000, cartVariantIds: ['v1'], variantById: new Map([['v1', { variant_name: 'M', brand_name: 'A' }]]),
  };
  return { events, base };
}

test('a new attempt persists its identities, creates the draft, then decides from what the SERVER holds', async () => {
  const { events, base } = setup();
  const prepared = await prepareSaleForPayment({ ...base, onBeforeDraft: () => events.push(['persist-before']), onDraftCreated: (d) => events.push(['persist-after', d.saleId]) });
  assert.deepEqual(events.map((e) => e[0]), ['persist-before', 'createDraft', 'persist-after']);
  assert.deepEqual([prepared.saleId, prepared.transactionNumber, prepared.verdict.decision, prepared.verdict.amount], ['s1', 'BCM-1', 'pay', 170000]);
});

test('a pending attempt reuses its sale: no second draft request, and the decision still comes from the server', async () => {
  const { events, base } = setup({ sale: serverSale({ amount_due: 190000 }), lines: [{ ...serverLine, original_unit_price: 95000, customer_line_amount: 190000 }] });
  const prepared = await prepareSaleForPayment({ ...base, pendingSale: { saleId: 's1', transactionNumber: 'BCM-1' } });
  assert.equal(events.length, 0, 'createDraft is not called again');
  assert.equal(prepared.verdict.decision, 'price_changed');
  assert.equal(prepared.verdict.server, 190000);
});

test('cash: the payment is recorded for the server amount and finalized', async () => {
  const { events, base } = setup();
  const { verdict, saleId } = await prepareSaleForPayment(base);
  const result = await takePayment({ client: base.client, api: base.api, saleId, tender: 'cash', verdict, paymentKey: 'k1' });
  const payment = events.find((e) => e[0] === 'recordPayment')[1];
  assert.deepEqual([payment.amount, payment.status, payment.verificationSource, payment.idempotencyKey], [170000, 'paid', 'cashier_recorded', 'k1']);
  assert.deepEqual(events.at(-1), ['finalizeSale', 's1']);
  assert.equal(result.finalized.status, 'paid');
});

test('non-cash: recorded as unknown, never finalized by the terminal', async () => {
  const { events, base } = setup();
  const { verdict, saleId } = await prepareSaleForPayment(base);
  const result = await takePayment({ client: base.client, api: base.api, saleId, tender: 'qris', verdict, paymentKey: 'k2', providerReference: 'REF-1' });
  const payment = events.find((e) => e[0] === 'recordPayment')[1];
  assert.deepEqual([payment.amount, payment.status, payment.verificationSource, payment.providerReference], [170000, 'unknown', null, 'REF-1']);
  assert.equal(events.some((e) => e[0] === 'finalizeSale'), false);
  assert.equal(result.finalized, null);
});

test('takePayment refuses anything but a "pay" verdict, so a stale total can never be recorded', async () => {
  const { events, base } = setup({ sale: serverSale({ amount_due: 190000 }), lines: [{ ...serverLine, original_unit_price: 95000, customer_line_amount: 190000 }] });
  const { verdict, saleId } = await prepareSaleForPayment(base);
  assert.equal(verdict.decision, 'price_changed');
  await assert.rejects(takePayment({ client: base.client, api: base.api, saleId, tender: 'cash', verdict, paymentKey: 'k' }), /requires a "pay" verdict/);
  await assert.rejects(takePayment({ client: base.client, api: base.api, saleId, tender: 'cash', verdict: undefined, paymentKey: 'k' }), /requires a "pay" verdict/);
  assert.equal(events.some((e) => e[0] === 'recordPayment'), false);
});

test('a failing draft request surfaces the error and records nothing', async () => {
  const { events, base } = setup();
  base.api.createDraft = async () => { throw Object.assign(new Error('network timeout'), { code: null }); };
  await assert.rejects(prepareSaleForPayment({ ...base, onBeforeDraft: () => events.push(['persist-before']) }), /network timeout/);
  assert.deepEqual(events, [['persist-before']], 'identities were persisted before the request, so a retry is a replay');
});
