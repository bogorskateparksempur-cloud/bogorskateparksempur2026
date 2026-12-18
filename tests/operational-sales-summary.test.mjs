import test from 'node:test';
import assert from 'node:assert/strict';
import { EMPTY_OPERATIONAL_SUMMARY, parseOperationalSalesSummary, SummaryContractError } from '../src/lib/operationalSalesSummary.mjs';

// The payload BCM Core's get_pos_operational_sales_summary returns (docs/BCM_POS_INTEGRATION_CONTRACT_v1.md).
const payload = (over = {}) => ({
  business_date: '2026-12-17', range_start: '2026-12-16T17:00:00+00:00', range_end: '2026-12-17T17:00:00+00:00', outlet_id: 'o1',
  transaction_count: 3, gross_sales: 345000, units_sold: 5, verified_tender_total: 345000, payment_totals_reconciled: true,
  payment_breakdown: [{ tender: 'qris', amount: 125000 }, { tender: 'cash', amount: 220000 }], generated_at: '2026-12-17T10:00:00+00:00', ...over,
});

test('maps the Core payload to the shape the POS renders, with Indonesian tender labels in label order', () => {
  assert.deepEqual(parseOperationalSalesSummary(payload()), {
    businessDate: '2026-12-17',
    transactionCount: 3,
    grossSales: 345000,
    unitsSold: 5,
    verifiedTenderTotal: 345000,
    paymentTotalsReconciled: true,
    paymentBreakdown: [{ tender: 'qris', label: 'QRIS', amount: 125000 }, { tender: 'cash', label: 'Tunai', amount: 220000 }].sort((a, b) => a.label.localeCompare(b.label, 'id')),
  });
});

test('accepts numeric strings (PostgREST may serialise numeric as text) and unknown tenders keep their own name', () => {
  const parsed = parseOperationalSalesSummary(payload({ gross_sales: '345000.00', payment_breakdown: [{ tender: 'crypto', amount: '1.50' }] }));
  assert.equal(parsed.grossSales, 345000);
  assert.deepEqual(parsed.paymentBreakdown, [{ tender: 'crypto', label: 'crypto', amount: 1.5 }]);
});

test('the reconciliation flag comes from Core, not from the POS: an unreconciled day is reported as such', () => {
  const parsed = parseOperationalSalesSummary(payload({ payment_totals_reconciled: false, verified_tender_total: 100000 }));
  assert.equal(parsed.paymentTotalsReconciled, false);
  assert.equal(parsed.verifiedTenderTotal, 100000);
});

test('a malformed answer is a compatibility error and is never replaced by zeros', () => {
  const broken = {
    'null': null, 'array': [], 'string': 'x',
    'no business_date': payload({ business_date: undefined }),
    'bad business_date': payload({ business_date: '17-12-2026' }),
    'missing gross_sales': payload({ gross_sales: undefined }),
    'negative gross_sales': payload({ gross_sales: -1 }),
    'text gross_sales': payload({ gross_sales: 'lots' }),
    'blank gross_sales': payload({ gross_sales: '  ' }),
    'fractional count': payload({ transaction_count: 1.5 }),
    'missing units': payload({ units_sold: null }),
    'reconciled not boolean': payload({ payment_totals_reconciled: 'true' }),
    'breakdown not a list': payload({ payment_breakdown: {} }),
    'breakdown item without tender': payload({ payment_breakdown: [{ amount: 1 }] }),
    'breakdown item with bad amount': payload({ payment_breakdown: [{ tender: 'cash', amount: 'x' }] }),
  };
  for (const [name, value] of Object.entries(broken)) {
    assert.throws(() => parseOperationalSalesSummary(value), (error) => error instanceof SummaryContractError && error.code === 'BCM_SUMMARY_INVALID', name);
  }
});

test('the empty summary is frozen, zeroed and reconciled', () => {
  assert.equal(Object.isFrozen(EMPTY_OPERATIONAL_SUMMARY), true);
  assert.deepEqual({ ...EMPTY_OPERATIONAL_SUMMARY }, { businessDate: null, transactionCount: 0, grossSales: 0, unitsSold: 0, verifiedTenderTotal: 0, paymentTotalsReconciled: true, paymentBreakdown: [] });
});
