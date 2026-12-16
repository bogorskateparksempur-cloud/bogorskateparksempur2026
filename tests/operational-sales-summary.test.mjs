import test from 'node:test';
import assert from 'node:assert/strict';
import { jakartaDayRange, summarizeOperationalSales } from '../src/lib/operationalSalesSummary.mjs';

test('Jakarta day range follows Asia/Jakarta midnight and spans 24 hours', () => {
  const range = jakartaDayRange(new Date('2026-12-16T02:00:00.000Z'));
  assert.equal(range.start, '2026-12-15T17:00:00.000Z');
  assert.equal(range.end, '2026-12-16T17:00:00.000Z');
});

test('operational summary counts only finalized paid sales and verified paid tenders', () => {
  const result = summarizeOperationalSales([
    { id: 'a', amount_due: '100000', status: 'paid', payment_state: 'paid' },
    { id: 'b', amount_due: '50000', status: 'pending_payment', payment_state: 'pending' },
    { id: 'c', amount_due: '25000', status: 'paid', payment_state: 'paid' },
  ], [
    { sale_id: 'a', tender_type: 'cash', status: 'paid', amount: '100000' },
    { sale_id: 'b', tender_type: 'qris', status: 'paid', amount: '50000' },
    { sale_id: 'c', tender_type: 'qris', status: 'unknown', amount: '25000' },
  ], [
    { sale_id: 'a', quantity: 2 }, { sale_id: 'b', quantity: 3 }, { sale_id: 'c', quantity: 1 },
  ]);
  assert.equal(result.transactionCount, 2);
  assert.equal(result.grossSales, 125000);
  assert.equal(result.unitsSold, 3);
  assert.equal(result.verifiedTenderTotal, 100000);
  assert.equal(result.paymentTotalsReconciled, false);
  assert.deepEqual(result.paymentBreakdown, [{ tender: 'cash', label: 'Tunai', amount: 100000 }]);
});

test('empty day produces a zero summary', () => {
  assert.deepEqual(summarizeOperationalSales(), { transactionCount: 0, grossSales: 0, unitsSold: 0, verifiedTenderTotal: 0, paymentTotalsReconciled: true, paymentBreakdown: [] });
});

test('payment totals reconcile exactly when all completed tenders are verified', () => {
  const result = summarizeOperationalSales([{id:'s',amount_due:125000,status:'paid',payment_state:'paid'}],[{sale_id:'s',tender_type:'cash',status:'paid',amount:50000},{sale_id:'s',tender_type:'qris',status:'paid',amount:75000}],[]);
  assert.equal(result.paymentTotalsReconciled, true);
});
