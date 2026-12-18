// CORE <-> POS end to end, with the REAL POS modules (catalogue loader, checkout flow, payment guard, bcmContract.ts) on
// one side and the REAL BCM Core schema on the other:
//   1. what Management changes (product, stock, price) is what the terminal reads and sells;
//   2. what the terminal sells is what Management books (sale, payment, stock, journal split 85:15, audit trail);
//   3. a crash or a lost response in the middle of a payment is recovered with NO duplicate payment, stock deduction
//      or journal (idempotent replay);
//   4. two terminals at the same time never duplicate or lose a sale.
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, contract, core } from './helpers/core-kit.mjs';
import { Terminal, cartOf } from './helpers/terminal.mjs';
import { loadOperationalSummary } from '../../src/lib/coreReadModels.mjs';

const { createProduct, createTestDatabase, formatViolations, ledgerViolations, openShift, receiveStock, seedSellableCatalog, seedStore } = core;

const stockOf = async (db, variantId) =>
  Number((await db.sql(`select coalesce(sum(available_qty), 0) as q from public.sellable_inventory_balances where variant_id = $1`, [variantId]))[0].q);

/** Everything Management holds about one sale, read straight from the database. */
async function factsOf(db, saleId) {
  const sale = await db.one(`select status, payment_state, amount_due, store_share, brand_payable from public.sales where id = $1`, [saleId]);
  const payments = await db.sql(`select tender_type, status, amount from public.sale_payments where sale_id = $1 order by created_at, id`, [saleId]);
  const stock = await db.sql(`select variant_id, sum(quantity_delta)::int as qty, count(*)::int as movements from public.stock_ledger where source_type = 'sale' and source_id = $1 group by variant_id order by variant_id`, [saleId]);
  const journals = await db.sql(`select status, total_debit, total_credit from public.journal_entries where source_type = 'sale' and source_id = $1`, [saleId]);
  const events = (await db.sql(`select event_type from public.sale_events where sale_id = $1 order by created_at, id`, [saleId])).map((row) => row.event_type);
  return { sale, payments, stock, journals, events };
}

const assertBooksConsistent = async (db) => {
  const violations = await ledgerViolations(db);
  assert.deepEqual(violations, [], formatViolations(violations));
};

describe('Management changes reach the terminal, and terminal sales reach Management', () => {
  let db;
  let store;
  let owner;
  let terminal;
  let jaket;

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    owner = db.as(store.users.owner);
    await openShift(db, store);
    terminal = new Terminal(db, store);
  });
  after(async () => {
    await db?.dispose();
  });

  test('CORE -> POS: a product created and received in Management appears on the terminal with its price and stock', async () => {
    await terminal.refresh();
    assert.equal(terminal.catalog.variants.length, 0, 'an empty store starts with an empty catalogue');

    jaket = await createProduct(db, store, { name: 'Jaket Baru', variants: [{ name: 'Navy M', price: 250000 }, { name: 'Navy L', price: 260000 }] });
    await receiveStock(db, store, [{ variantId: jaket.variants[0].id, qty: 5 }, { variantId: jaket.variants[1].id, qty: 3 }]);

    await terminal.refresh();
    assert.deepEqual(
      jaket.variants.map((variant) => [terminal.variantById.get(variant.id)?.sku, terminal.priceOf(variant.id)]),
      [[jaket.variants[0].sku, 250000], [jaket.variants[1].sku, 260000]]
    );
    const balanceOf = (variantId) => Number(terminal.state.balances.find((row) => row.variant_id === variantId)?.available_qty ?? 0);
    assert.deepEqual(jaket.variants.map((variant) => balanceOf(variant.id)), [5, 3]);
  });

  test('POS -> CORE: a cash sale made on the terminal is booked in Management exactly once (sale, payment, stock, journal 85:15, audit trail)', async () => {
    const sold = await terminal.checkout({ cart: cartOf(store, [0, 2]), attempt: terminal.newAttempt() });
    assert.equal(sold.outcome, 'paid');
    assert.equal(sold.verdict.amount, 500000);

    const facts = await factsOf(db, sold.saleId);
    assert.deepEqual([facts.sale.status, facts.sale.payment_state, Number(facts.sale.amount_due)], ['paid', 'paid', 500000]);
    assert.equal(Number(facts.sale.store_share) + Number(facts.sale.brand_payable), 500000, 'the split accounts for every rupiah');
    assert.equal(Number(facts.sale.brand_payable), 425000, '85% to the brand');
    assert.equal(Number(facts.sale.store_share), 75000, '15% to the store');
    assert.deepEqual(facts.payments.map((p) => [p.tender_type, p.status, Number(p.amount)]), [['cash', 'paid', 500000]]);
    assert.deepEqual(facts.stock, [{ variant_id: jaket.variants[0].id, qty: -2, movements: 1 }], 'one stock deduction for the units sold');
    assert.equal(facts.journals.length, 1);
    assert.deepEqual([facts.journals[0].status, Number(facts.journals[0].total_debit), Number(facts.journals[0].total_credit)], ['posted', 500000, 500000]);
    assert.deepEqual(facts.events, ['created', 'payment_recorded', 'paid']);
    await assertBooksConsistent(db);
  });

  test('POS <- CORE: the terminal reads back the effect of its own sale (stock, sales list, day summary)', async () => {
    await terminal.refresh();
    const balanceOf = (variantId) => Number(terminal.state.balances.find((row) => row.variant_id === variantId)?.available_qty ?? 0);
    assert.deepEqual(jaket.variants.map((variant) => balanceOf(variant.id)), [3, 3]);
    assert.deepEqual(terminal.state.sales.map((sale) => [sale.status, Number(sale.amount_due)]), [['paid', 500000]]);
    assert.deepEqual([terminal.state.summary.transactionCount, terminal.state.summary.grossSales, terminal.state.summary.unitsSold, terminal.state.summary.paymentTotalsReconciled], [1, 500000, 2, true]);
  });

  test('CORE -> POS: an approved price change is what the next sale is charged', async () => {
    await owner.rpc('add_variant_price', { p_variant_id: jaket.variants[0].id, p_selling_price: 275000, p_effective_from: new Date().toISOString(), p_change_reason: 'Penyesuaian harga' });
    await terminal.refresh();
    assert.equal(terminal.priceOf(jaket.variants[0].id), 275000);

    const sold = await terminal.checkout({ cart: cartOf(store, [0, 1]), attempt: terminal.newAttempt() });
    assert.equal(sold.outcome, 'paid');
    assert.equal(sold.verdict.amount, 275000);
    const facts = await factsOf(db, sold.saleId);
    assert.equal(Number(facts.sale.amount_due), 275000);
    assert.deepEqual(facts.stock.map((row) => row.qty), [-1]);
  });

  test('Management and the terminal agree on the day: same transactions, same revenue, same stock, consistent books', async () => {
    await terminal.refresh();
    const mine = await loadOperationalSummary(terminal.client, { outletId: store.outlet.id });
    const ownersView = await owner.rpc('get_pos_operational_sales_summary', { p_outlet_id: store.outlet.id });
    assert.deepEqual([mine.transactionCount, mine.grossSales, mine.unitsSold], [2, 775000, 3]);
    assert.deepEqual([Number(ownersView.transaction_count), Number(ownersView.gross_sales), Number(ownersView.units_sold)], [2, 775000, 3]);
    assert.equal(Number(await db.scalar(`select coalesce(sum(amount_due), 0) from public.sales where status = 'paid'`)), 775000, 'revenue in Management');
    assert.equal(await stockOf(db, jaket.variants[0].id), 2);
    assert.equal(await stockOf(db, jaket.variants[1].id), 3);
    assert.equal(Number(await db.scalar(`select count(*) from public.sales`)), 2, 'no duplicate or missing sale');
    await assertBooksConsistent(db);
  });
});

describe('a crash or a lost response in the middle of a payment is recovered without duplicates', () => {
  let db;
  let store;
  let terminal;
  const networkError = () => new contract.CoreError('TypeError: fetch failed', null, true);
  // the server never sees the finalize call (Wi-Fi dropped right after the payment was recorded)
  const finalizeNeverArrives = { ...api, finalizeSale: async () => { throw networkError(); } };
  // the server finalizes but the response is lost
  const finalizeResponseLost = { ...api, finalizeSale: async (client, saleId) => { await api.finalizeSale(client, saleId); throw networkError(); } };
  // the server records the payment but the response is lost
  const paymentResponseLost = { ...api, recordPayment: async (client, input) => { await api.recordPayment(client, input); throw networkError(); } };

  const assertSoldOnce = async (saleId, variantId, quantity, amount) => {
    const facts = await factsOf(db, saleId);
    assert.deepEqual([facts.sale.status, facts.sale.payment_state, Number(facts.sale.amount_due)], ['paid', 'paid', amount]);
    assert.equal(facts.payments.length, 1, 'exactly one payment');
    assert.deepEqual(facts.stock.map((row) => [row.variant_id, row.qty, row.movements]), [[variantId, -quantity, 1]], 'exactly one stock deduction');
    assert.equal(facts.journals.length, 1, 'exactly one journal');
    assert.deepEqual(facts.events, ['created', 'payment_recorded', 'paid']);
  };

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 40 });
    await openShift(db, store);
    terminal = await new Terminal(db, store).refresh();
  });
  after(async () => {
    await db?.dispose();
  });

  test('the payment is recorded but finalize never reaches the server: nothing is deducted yet, and the retry completes the SAME sale', async () => {
    const variant = store.variants[0];
    const attempt = terminal.newAttempt();
    const before = await stockOf(db, variant.id);

    await assert.rejects(terminal.checkout({ cart: cartOf(store, [0, 2]), attempt, apiOverride: finalizeNeverArrives }), (error) => error.retryable === true);
    const pending = terminal.pending;
    assert.ok(pending?.saleId, 'the terminal knows which sale is pending');

    const midway = await factsOf(db, pending.saleId);
    assert.deepEqual([midway.sale.status, midway.sale.payment_state], ['pending_payment', 'paid']);
    assert.equal(midway.payments.length, 1);
    assert.deepEqual([midway.stock.length, midway.journals.length], [0, 0], 'no stock or books are touched before finalization');
    assert.equal(await stockOf(db, variant.id), before);
    await terminal.refresh();
    assert.deepEqual(terminal.state.sales.map((sale) => sale.status), ['pending_payment'], 'the cashier can see the unfinished sale');

    const retry = await terminal.checkout({ cart: cartOf(store, [0, 2]), attempt, pendingSale: pending });
    assert.equal(retry.outcome, 'paid');
    assert.equal(retry.saleId, pending.saleId, 'the same sale, not a new one');
    assert.equal(retry.payment.replayed, true, 'the payment is replayed, not repeated');
    await assertSoldOnce(pending.saleId, variant.id, 2, 170000);
    assert.equal(await stockOf(db, variant.id), before - 2);
  });

  test('finalize succeeded but its response was lost: the retry replays the finalization and stock is NOT deducted twice', async () => {
    const variant = store.variants[1];
    const attempt = terminal.newAttempt();
    const before = await stockOf(db, variant.id);

    await assert.rejects(terminal.checkout({ cart: cartOf(store, [1, 1]), attempt, apiOverride: finalizeResponseLost }), (error) => error.retryable === true);
    const pending = terminal.pending;
    assert.equal(await stockOf(db, variant.id), before - 1, 'the server already finalized');

    const retry = await terminal.checkout({ cart: cartOf(store, [1, 1]), attempt, pendingSale: pending });
    assert.equal(retry.outcome, 'paid');
    assert.equal(retry.finalized.replayed, true);
    await assertSoldOnce(pending.saleId, variant.id, 1, 95000);
    assert.equal(await stockOf(db, variant.id), before - 1);
  });

  test('the payment response was lost: the retry reuses the payment identity, so the customer is charged once', async () => {
    const variant = store.variants[2];
    const attempt = terminal.newAttempt();
    const before = await stockOf(db, variant.id);

    await assert.rejects(terminal.checkout({ cart: cartOf(store, [2, 1]), attempt, apiOverride: paymentResponseLost }), (error) => error.retryable === true);
    const pending = terminal.pending;
    assert.equal((await factsOf(db, pending.saleId)).payments.length, 1, 'the server did record the payment');

    const retry = await terminal.checkout({ cart: cartOf(store, [2, 1]), attempt, pendingSale: pending });
    assert.equal(retry.outcome, 'paid');
    assert.equal(retry.payment.replayed, true);
    await assertSoldOnce(pending.saleId, variant.id, 1, 125000);
    assert.equal(await stockOf(db, variant.id), before - 1);
  });

  test('the terminal restarts and only remembers the idempotency identities (not the sale id): the draft is replayed into the same sale', async () => {
    const variant = store.variants[0];
    const attempt = terminal.newAttempt();
    const before = await stockOf(db, variant.id);

    await assert.rejects(terminal.checkout({ cart: cartOf(store, [0, 1]), attempt, apiOverride: finalizeNeverArrives }), (error) => error.retryable === true);
    const firstSaleId = terminal.pending.saleId;

    const restarted = await new Terminal(db, store).refresh();
    const retry = await restarted.checkout({ cart: cartOf(store, [0, 1]), attempt });
    assert.equal(retry.outcome, 'paid');
    assert.equal(retry.saleId, firstSaleId, 'the replayed draft is the original sale');
    await assertSoldOnce(firstSaleId, variant.id, 1, 85000);
    assert.equal(await stockOf(db, variant.id), before - 1);
    assert.equal(Number(await db.scalar(`select count(*) from public.sales where client_transaction_id = $1`, [attempt.clientTransactionId])), 1);
  });

  test('pressing "Bayar" twice on a finished sale changes nothing', async () => {
    const variant = store.variants[1];
    const attempt = terminal.newAttempt();
    const done = await terminal.checkout({ cart: cartOf(store, [1, 1]), attempt });
    const before = await stockOf(db, variant.id);
    const again = await terminal.checkout({ cart: cartOf(store, [1, 1]), attempt });
    assert.equal(again.saleId, done.saleId);
    assert.equal(again.payment.replayed, true);
    assert.equal(again.finalized.replayed, true);
    await assertSoldOnce(done.saleId, variant.id, 1, 95000);
    assert.equal(await stockOf(db, variant.id), before);
  });

  test('after every crash scenario the books are consistent and no sale was lost or duplicated', async () => {
    assert.equal(Number(await db.scalar(`select count(*) from public.sales`)), 5, 'five checkouts were started, five sales exist');
    assert.equal(Number(await db.scalar(`select count(*) from public.sales where status = 'paid'`)), 5);
    await assertBooksConsistent(db);
  });
});

describe('two terminals at the same time', () => {
  let db;
  let store;
  let owner;
  let first;
  let second;

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 30 });
    owner = db.as(store.users.owner);
    await openShift(db, store, store.users.cashier);
    await openShift(db, store, store.users.cashier2);
    first = await new Terminal(db, store, store.users.cashier).refresh();
    second = await new Terminal(db, store, store.users.cashier2).refresh();
  });
  after(async () => {
    await db?.dispose();
  });

  test('simultaneous sales of the same item: both complete, distinct transaction numbers, stock reduced by both, nothing duplicated', async () => {
    const hitamM = store.variants[0];
    const before = await stockOf(db, hitamM.id);
    const [a, b] = await Promise.all([
      first.checkout({ cart: cartOf(store, [0, 2]), attempt: first.newAttempt() }),
      second.checkout({ cart: cartOf(store, [0, 3], [1, 1]), attempt: second.newAttempt() })
    ]);
    assert.deepEqual([a.outcome, b.outcome], ['paid', 'paid']);
    assert.notEqual(a.saleId, b.saleId);
    assert.notEqual(a.transactionNumber, b.transactionNumber);
    assert.equal(await stockOf(db, hitamM.id), before - 5);
    for (const [result, amount] of [[a, 170000], [b, 3 * 85000 + 95000]]) {
      const facts = await factsOf(db, result.saleId);
      assert.deepEqual([facts.sale.status, Number(facts.sale.amount_due), facts.payments.length, facts.journals.length], ['paid', amount, 1, 1]);
    }
    await assertBooksConsistent(db);
  });

  test('each terminal sees the shared stock, but only its own sales; the owner sees everything and the numbers add up', async () => {
    await first.refresh();
    await second.refresh();
    const hitamM = store.variants[0];
    const view = (terminal) => Number(terminal.state.balances.find((row) => row.variant_id === hitamM.id)?.available_qty);
    assert.equal(view(first), 25, 'the first terminal already sees the second terminal\'s sale in the stock');
    assert.equal(view(second), 25);

    assert.deepEqual([first.state.sales.length, first.state.summary.transactionCount, first.state.summary.grossSales], [1, 1, 170000]);
    assert.deepEqual([second.state.sales.length, second.state.summary.transactionCount, second.state.summary.grossSales], [1, 1, 350000]);

    const all = await owner.rpc('get_pos_operational_sales_summary', { p_outlet_id: store.outlet.id });
    assert.deepEqual([Number(all.transaction_count), Number(all.gross_sales), all.payment_totals_reconciled], [2, 520000, true]);
    assert.equal(first.state.summary.grossSales + second.state.summary.grossSales, Number(all.gross_sales));
  });
});
