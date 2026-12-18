// F2 - today's operational summary. In v0.18.1 the POS re-derived "verified tenders" from sale_payments rows with
// status = 'paid'. But BCM Core keeps a reconciled QRIS/transfer payment row at 'unknown' (the owner's verdict lives in
// a reconciliation record a cashier cannot read), so every day with a reconciled non-cash sale showed a false
// "payment totals do not match" alarm. The summary now comes from BCM Core (get_pos_operational_sales_summary).
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, core } from './helpers/core-kit.mjs';
import { Terminal, cartOf } from './helpers/terminal.mjs';
import { loadOperationalSummary } from '../../src/lib/coreReadModels.mjs';

const { createTestDatabase, openShift, seedSellableCatalog, seedStore } = core;

// POS v0.18.1 summarizeOperationalSales, verbatim in behaviour (src/lib/operationalSalesSummary.mjs of the deploy candidate).
function legacySummarize(sales = [], payments = [], lines = []) {
  const completed = sales.filter((sale) => sale.status === 'paid' && sale.payment_state === 'paid');
  const completedIds = new Set(completed.map((sale) => sale.id));
  const grossSales = completed.reduce((sum, sale) => sum + Number(sale.amount_due || 0), 0);
  const unitsSold = lines.reduce((sum, line) => (completedIds.has(line.sale_id) ? sum + Number(line.quantity || 0) : sum), 0);
  let verifiedTenderTotal = 0;
  for (const payment of payments) {
    if (!completedIds.has(payment.sale_id) || payment.status !== 'paid') continue;
    verifiedTenderTotal += Number(payment.amount || 0);
  }
  return { transactionCount: completed.length, grossSales, unitsSold, verifiedTenderTotal, paymentTotalsReconciled: Math.abs(verifiedTenderTotal - grossSales) < 0.01 };
}

describe('operational summary comes from BCM Core, including reconciled non-cash sales', () => {
  let db;
  let store;
  let owner;
  let terminal;
  const sold = {};

  const legacyReadAsCashier = async (client) => {
    const sales = (await client.from('sales').select('id,amount_due,status,payment_state').eq('outlet_id', store.outlet.id).eq('status', 'paid').eq('payment_state', 'paid')).data;
    const ids = sales.map((sale) => sale.id);
    const payments = (await client.from('sale_payments').select('sale_id,tender_type,status,amount').in('sale_id', ids).eq('status', 'paid')).data;
    const lines = (await client.from('sale_lines').select('sale_id,quantity').in('sale_id', ids)).data;
    return legacySummarize(sales, payments, lines);
  };

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 30 });
    owner = db.as(store.users.owner);
    await openShift(db, store);
    terminal = await new Terminal(db, store).refresh();
  });
  after(async () => {
    await db?.dispose();
  });

  test('a day without sales is an honest zero, reconciled', async () => {
    const summary = await loadOperationalSummary(terminal.client, { outletId: store.outlet.id });
    assert.deepEqual(
      { ...summary, businessDate: undefined },
      { businessDate: undefined, transactionCount: 0, grossSales: 0, unitsSold: 0, verifiedTenderTotal: 0, paymentTotalsReconciled: true, paymentBreakdown: [] }
    );
    assert.match(summary.businessDate, /^\d{4}-\d{2}-\d{2}$/);
  });

  test('a cash sale is counted as soon as it is finalized', async () => {
    const result = await terminal.checkout({ cart: cartOf(store, [0, 2]), attempt: terminal.newAttempt() });
    assert.equal(result.outcome, 'paid');
    sold.cash = result.verdict.amount;
    const summary = await loadOperationalSummary(terminal.client, { outletId: store.outlet.id });
    assert.deepEqual([summary.transactionCount, summary.grossSales, summary.unitsSold, summary.verifiedTenderTotal, summary.paymentTotalsReconciled], [1, 170000, 2, 170000, true]);
    assert.deepEqual(summary.paymentBreakdown.map((p) => [p.tender, p.label, p.amount]), [['cash', 'Tunai', 170000]]);
  });

  test('a QRIS sale the terminal recorded is NOT counted while it is unverified (the terminal never marks it paid)', async () => {
    const result = await terminal.checkout({ cart: cartOf(store, [1, 1]), tender: 'qris', attempt: terminal.newAttempt(), providerReference: 'QRIS-REF-0001' });
    assert.equal(result.outcome, 'unverified');
    assert.equal(result.finalized, null, 'the terminal does not finalize non-cash');
    sold.qris = result.verdict.amount;
    sold.qrisSale = result;
    const refused = await terminal.client.rpc('finalize_paid_sale', { p_sale_id: result.saleId });
    assert.match(refused.error.message, /Verified tender total must equal sale amount exactly|payment/i, 'CORE refuses to finalize an unverified payment');
    const summary = await loadOperationalSummary(terminal.client, { outletId: store.outlet.id });
    assert.deepEqual([summary.transactionCount, summary.grossSales, summary.verifiedTenderTotal, summary.paymentTotalsReconciled], [1, 170000, 170000, true]);
  });

  test('the owner reconciles the QRIS payment in BCM Core and the sale is finalized: the summary counts it and says "reconciled"', async () => {
    const { saleId, payment } = sold.qrisSale;
    const evidence = `${store.org}/sale-payment/${saleId}/proof.jpg`;
    await db.sql(`insert into storage.objects(bucket_id, name) values ('financial-evidence', $1)`, [evidence]);
    await owner.rpc('reconcile_unknown_sale_payment', {
      p_payment_id: payment.payment_id,
      p_resolution_status: 'paid',
      p_provider_reference: 'QRIS-REF-0001',
      p_verification_source: 'merchant_dashboard',
      p_evidence_path: evidence,
      p_resolution_note: 'Cocok dengan mutasi merchant',
      p_idempotency_key: 'reconcile-key-qris-1234'
    });
    const finalized = await api.finalizeSale(terminal.client, saleId);
    assert.equal(finalized.status, 'paid');

    const summary = await loadOperationalSummary(terminal.client, { outletId: store.outlet.id });
    assert.equal(summary.transactionCount, 2);
    assert.equal(summary.grossSales, sold.cash + sold.qris);
    assert.equal(summary.verifiedTenderTotal, sold.cash + sold.qris, 'CORE counts the reconciled QRIS tender as verified');
    assert.equal(summary.paymentTotalsReconciled, true, 'no false alarm');
    assert.deepEqual(summary.paymentBreakdown.map((p) => [p.tender, p.amount]).sort(), [['cash', sold.cash], ['qris', sold.qris]].sort());
  });

  test('regression anchor: the v0.18.1 client-side derivation raises a FALSE alarm for exactly this data', async () => {
    const legacy = await legacyReadAsCashier(terminal.client);
    assert.equal(legacy.transactionCount, 2);
    assert.equal(legacy.grossSales, sold.cash + sold.qris);
    assert.equal(legacy.verifiedTenderTotal, sold.cash, 'the reconciled QRIS payment row still says "unknown", so the old code dropped it');
    assert.equal(legacy.paymentTotalsReconciled, false, 'the old POS told the cashier the totals did not match');
    // ...while the new path agrees with the owner's own view of the same day
    const ownerView = await owner.rpc('get_pos_operational_sales_summary', { p_outlet_id: store.outlet.id });
    const mine = await loadOperationalSummary(terminal.client, { outletId: store.outlet.id });
    assert.equal(mine.paymentTotalsReconciled, true);
    assert.equal(Number(ownerView.verified_tender_total), mine.verifiedTenderTotal);
    assert.equal(Number(ownerView.gross_sales), mine.grossSales);
  });

  test('the cashier terminal cannot see reconciliation records: that is why the summary must be computed by Core', async () => {
    const rows = await terminal.client.from('sale_payment_reconciliations').select('id');
    assert.equal(rows.data.length, 0);
    assert.ok((await owner.rpc('get_pos_operational_sales_summary', { p_outlet_id: store.outlet.id })).payment_totals_reconciled);
  });

  test('the terminal refreshes the same numbers through its normal poll (loadOutletState)', async () => {
    await terminal.refresh();
    assert.equal(terminal.state.summary.transactionCount, 2);
    assert.equal(terminal.state.summary.paymentTotalsReconciled, true);
    assert.equal(terminal.state.sales.filter((sale) => sale.status === 'paid').length, 2);
  });
});
