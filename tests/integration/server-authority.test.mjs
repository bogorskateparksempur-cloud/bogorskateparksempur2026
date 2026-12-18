// F1 - the amount a terminal collects is the SERVER's amount_due. These tests run the REAL POS modules (catalogue loader,
// checkout flow, payment guard, bcmContract.ts) against the REAL BCM Core schema. In v0.18.1 the POS recorded its own
// total: a price rise left a stuck partial payment (shift could not close, owner could not cancel); a price drop was
// refused by the server. CORE's own suite pins those server behaviours; this file proves the POS no longer walks into them.
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { core } from './helpers/core-kit.mjs';
import { Terminal, cartOf } from './helpers/terminal.mjs';

const { createTestDatabase, formatViolations, ledgerViolations, openShift, seedSellableCatalog, seedStore } = core;

describe('POS server authority over the amount to collect', () => {
  let db;
  let store;
  let owner;
  let terminal;
  let openingCash;
  let cashCollected = 0;

  const changePrice = (variantId, price) =>
    owner.rpc('add_variant_price', { p_variant_id: variantId, p_selling_price: price, p_effective_from: new Date().toISOString(), p_change_reason: 'Perubahan harga uji' });
  const stockOf = async (variantId) => Number((await db.sql(`select coalesce(sum(available_qty), 0) as q from public.sellable_inventory_balances where variant_id = $1`, [variantId]))[0].q);
  const paymentsOf = (saleId) => db.sql(`select tender_type, status, amount from public.sale_payments where sale_id = $1`, [saleId]);
  const pendingKey = (result) => ({ saleId: result.saleId, transactionNumber: result.transactionNumber });

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 20 });
    owner = db.as(store.users.owner);
    openingCash = 100000;
    await openShift(db, store, store.users.cashier, openingCash);
    terminal = await new Terminal(db, store).refresh();
  });
  after(async () => {
    await db?.dispose();
  });

  test('the terminal quotes from its own catalogue: 2 x Hitam M = 170,000', async () => {
    assert.equal(terminal.quote(cartOf(store, [0, 2])), 170000);
  });

  test('price ROSE after the catalogue was loaded: nothing is recorded, the server total is adopted, and the SAME draft completes', async () => {
    const cart = cartOf(store, [0, 2]);
    await changePrice(store.variants[0].id, 95000); // the terminal still believes 85,000
    const attempt = terminal.newAttempt();
    const stockBefore = await stockOf(store.variants[0].id);

    const first = await terminal.checkout({ cart, attempt });
    assert.equal(first.outcome, 'price_changed');
    assert.deepEqual([first.verdict.expected, first.verdict.server, first.verdict.difference], [170000, 190000, 20000]);
    assert.equal(first.verdict.lines[0].unitPrice, 95000, 'the lines shown are the prices the server charged');
    assert.equal((await paymentsOf(first.saleId)).length, 0, 'NO payment was recorded for the stale total');
    const sale = (await db.sql(`select status, payment_state, amount_due from public.sales where id = $1`, [first.saleId]))[0];
    assert.deepEqual([sale.status, sale.payment_state, Number(sale.amount_due)], ['pending_payment', 'pending', 190000]);

    // The cashier confirms the new total with the customer and presses "Bayar" again: same draft, same keys, server total.
    const second = await terminal.checkout({ cart, attempt, expectedAmount: first.verdict.server, pendingSale: pendingKey(first) });
    assert.equal(second.outcome, 'paid');
    assert.equal(second.saleId, first.saleId, 'the same sale: no second draft');
    assert.equal(second.finalized.status, 'paid');
    cashCollected += 190000;

    const payments = await paymentsOf(first.saleId);
    assert.deepEqual(payments.map((p) => [p.tender_type, p.status, Number(p.amount)]), [['cash', 'paid', 190000]]);
    assert.equal(await stockOf(store.variants[0].id), stockBefore - 2, 'stock was deducted exactly once');
    assert.equal(Number(await db.scalar(`select count(*) from public.sales where id = $1`, [first.saleId])), 1);
  });

  test('price FELL after the catalogue was loaded: the cashier is told, and the customer pays the lower server total', async () => {
    const cart = cartOf(store, [1, 1]); // Hitam L, 95,000 on the terminal
    await changePrice(store.variants[1].id, 80000);
    const attempt = terminal.newAttempt();
    const first = await terminal.checkout({ cart, attempt });
    assert.equal(first.outcome, 'price_changed');
    assert.deepEqual([first.verdict.expected, first.verdict.server, first.verdict.difference], [95000, 80000, -15000]);
    assert.equal((await paymentsOf(first.saleId)).length, 0);
    const second = await terminal.checkout({ cart, attempt, expectedAmount: first.verdict.server, pendingSale: pendingKey(first) });
    assert.equal(second.outcome, 'paid');
    cashCollected += 80000;
    assert.deepEqual((await paymentsOf(first.saleId)).map((p) => Number(p.amount)), [80000]);
  });

  test('a refreshed catalogue agrees with the server again: the next sale needs no confirmation', async () => {
    await terminal.refresh();
    assert.equal(terminal.priceOf(store.variants[0].id), 95000);
    assert.equal(terminal.priceOf(store.variants[1].id), 80000);
    const result = await terminal.checkout({ cart: cartOf(store, [0, 1], [1, 1]), attempt: terminal.newAttempt() });
    assert.equal(result.outcome, 'paid');
    assert.equal(result.verdict.amount, 95000 + 80000);
    cashCollected += 175000;
  });

  test('the response to the draft request is lost: the retry replays the same sale (which reports no amount) and still collects the server total', async () => {
    const cart = cartOf(store, [2, 1]); // Putih M 125,000
    const attempt = terminal.newAttempt();
    // The request reached CORE (draft created) but the page reloaded before the answer was stored: no pending sale in memory.
    const lost = await core.posCalls.draft(db.as(store.users.cashier), store, terminal.sessionId, attempt, cart);
    assert.equal(Number(lost.amount_due), 125000);

    const retry = await terminal.checkout({ cart, attempt }); // no pendingSale: createDraft replays under the same key
    assert.equal(retry.saleId, lost.sale_id, 'replay, not a second sale');
    assert.equal(retry.outcome, 'paid');
    assert.equal(retry.verdict.amount, 125000, 'the amount comes from reading the sale: a replayed draft carries no amount_due');
    cashCollected += 125000;
    assert.equal(Number(await db.scalar(`select count(*) from public.sales where client_transaction_id = $1`, [attempt.clientTransactionId])), 1);
  });

  test('retrying a checkout that already completed replays safely: one payment, one stock deduction, one journal', async () => {
    const cart = cartOf(store, [2, 1]);
    const attempt = terminal.newAttempt();
    const done = await terminal.checkout({ cart, attempt });
    cashCollected += 125000;
    const stockAfter = await stockOf(store.variants[2].id);

    const again = await terminal.checkout({ cart, attempt, pendingSale: pendingKey(done), expectedAmount: done.verdict.amount });
    assert.equal(again.outcome, 'paid');
    assert.equal(again.payment.replayed, true);
    assert.equal(again.finalized.replayed, true);
    assert.equal((await paymentsOf(done.saleId)).length, 1);
    assert.equal(await stockOf(store.variants[2].id), stockAfter, 'no second deduction');
    assert.equal(Number(await db.scalar(`select count(*) from public.journal_entries where source_type = 'sale' and source_id = $1`, [done.saleId])), 1);
  });

  test('the owner cancelled the draft while the terminal held a pending attempt: the terminal is told to drop it', async () => {
    const cart = cartOf(store, [0, 1]);
    await changePrice(store.variants[0].id, 96000);
    const attempt = terminal.newAttempt();
    const first = await terminal.checkout({ cart, attempt });
    assert.equal(first.outcome, 'price_changed');
    await owner.rpc('cancel_unpaid_sale', { p_sale_id: first.saleId, p_reason: 'Pelanggan batal, tidak ada pembayaran' });
    const next = await terminal.checkout({ cart, attempt, expectedAmount: first.verdict.server, pendingSale: pendingKey(first) });
    assert.equal(next.outcome, 'cancelled');
    assert.equal((await paymentsOf(first.saleId)).length, 0);
  });

  test('a draft whose lines do not add up to its amount is refused before any money is taken', async () => {
    const cart = cartOf(store, [1, 1]);
    const attempt = terminal.newAttempt();
    const first = await terminal.checkout({ cart, attempt, expectedAmount: 1 }); // forces price_changed so no payment happens
    assert.equal(first.outcome, 'price_changed');
    // corrupt the data as a superuser would (the application cannot): a line that disagrees with amount_due
    await db.sql(`alter table public.sale_lines disable trigger user`);
    await db.sql(`update public.sale_lines set customer_line_amount = customer_line_amount - 1000 where sale_id = $1`, [first.saleId]);
    await db.sql(`alter table public.sale_lines enable trigger user`);
    const blocked = await terminal.checkout({ cart, attempt, expectedAmount: first.verdict.server, pendingSale: pendingKey(first) });
    assert.equal(blocked.outcome, 'blocked');
    assert.match(blocked.verdict.reason, /rincian item tidak sama dengan total transaksi/);
    assert.equal((await paymentsOf(first.saleId)).length, 0);
    // restore, then let the owner clean up so the shift can close
    await db.sql(`alter table public.sale_lines disable trigger user`);
    await db.sql(`update public.sale_lines set customer_line_amount = customer_line_amount + 1000 where sale_id = $1`, [first.saleId]);
    await db.sql(`alter table public.sale_lines enable trigger user`);
    await owner.rpc('cancel_unpaid_sale', { p_sale_id: first.saleId, p_reason: 'Pembersihan uji, tidak ada pembayaran' });
  });

  test('after all of that the shift closes cleanly: no sale was left stuck, and expected cash is opening cash plus the cash sales', async () => {
    const session = await terminal.client.rpc('close_cashier_session', { p_session_id: terminal.sessionId, p_closing_cash: openingCash + cashCollected, p_closing_note: null });
    assert.equal(session.error, null, session.error?.message);
    assert.equal(Number(session.data.expected_cash), openingCash + cashCollected);
    assert.equal(Number(session.data.cash_variance), 0);
  });

  test('the books balance: every invariant of the ledger, journal and sales still holds', async () => {
    const violations = await ledgerViolations(db);
    assert.deepEqual(violations, [], formatViolations(violations));
  });
});
