// F3 - list reads must be complete. A PostgREST response never holds more than max-rows (Supabase: 1000), silently.
// v0.18.1 read the append-only price history with no pagination and "short page = last page" elsewhere, so a catalogue
// or price history past 1000 rows quietly lost items (they showed "Harga tidak aktif" and could not be sold).
// These tests run the REAL POS loaders against the REAL schema with the real 1000-row cap (and tiny caps).
import test, { after, before, describe } from 'node:test';
import assert from 'node:assert/strict';
import { core } from './helpers/core-kit.mjs';
import { Terminal } from './helpers/terminal.mjs';
import { loadCatalog, loadOutletState, readSaleSnapshot } from '../../src/lib/coreReadModels.mjs';

const { createBrand, createProduct, createTestDatabase, openShift, receiveStock, seedSellableCatalog, seedStore } = core;

// What POS v0.18.1 did: one unpaginated read of the whole price history, newest first.
async function legacyPriceRead(client) {
  const { data, error } = await client.from('product_prices').select('variant_id,selling_price,effective_from,effective_until').order('effective_from', { ascending: false });
  assert.equal(error, null);
  return data;
}

async function bulkVariants(db, store, count, { priceAgeMinutes = 60 * 24 } = {}) {
  await db.sql(
    `with p as (
       insert into public.products(organization_id, brand_id, product_name, category)
       select $1, $2, 'Produk massal ' || g, 'Apparel' from generate_series(1, $3) g returning id, product_name
     ), v as (
       insert into public.product_variants(organization_id, product_id, brand_id, article_number, variant_number, sku, variant_name)
       select $1, p.id, $2, 5000 + substring(p.product_name from '\\d+$')::int, 1, 'BULK-' || substring(p.product_name from '\\d+$'), 'Std'
       from p returning id, sku
     )
     insert into public.product_prices(organization_id, variant_id, selling_price, effective_from, created_by)
     select $1, v.id, 50000 + substring(v.sku from '\\d+$')::int, now() - make_interval(mins => $5 + substring(v.sku from '\\d+$')::int), $4 from v`,
    [store.org, store.brand.id, count, store.users.owner.id, priceAgeMinutes]
  );
}

describe('complete reads at the real API cap (max-rows 1000)', () => {
  let db;
  let store;

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 5 });
    await openShift(db, store);
  });
  after(async () => {
    await db?.dispose();
  });

  test('a catalogue of 1,150 variants: the legacy price read loses 150 prices; the POS loader returns every variant and price', async () => {
    await bulkVariants(db, store, 1150);
    const terminal = new Terminal(db, store);
    const total = 1150 + 3;

    const legacy = await legacyPriceRead(terminal.client);
    assert.equal(legacy.length, 1000, 'the API silently capped the legacy read');
    assert.equal(new Set(legacy.map((row) => row.variant_id)).size, 1000);
    assert.ok(new Set(legacy.map((row) => row.variant_id)).size < total, 'so 153 variants would show "Harga tidak aktif" and could not be sold');

    await terminal.refresh();
    assert.equal(terminal.catalog.variants.length, total);
    assert.equal(terminal.catalog.prices.length, total);
    assert.equal(new Set(terminal.catalog.prices.map((p) => p.variant_id)).size, total, 'one current price per variant, no duplicates');
    const oldest = (await db.sql(`select variant_id from public.product_prices order by effective_from asc limit 1`))[0].variant_id;
    assert.ok(terminal.priceOf(oldest) > 0, 'the variant whose price the legacy read dropped is priced and sellable');
    assert.ok(!legacy.some((row) => row.variant_id === oldest), 'regression anchor: the legacy read really had lost it');
  });

  test('a long price history cannot hide the catalogue: 1,200 changes to one variant, the rest still priced', async () => {
    const heavy = store.variants[0].id;
    await db.sql(
      `insert into public.product_prices(organization_id, variant_id, selling_price, effective_from, created_by)
       select $1, $2, 70000 + g, now() - make_interval(secs => (1200 - g) / 1000000.0), $3 from generate_series(1, 1200) g`,
      [store.org, heavy, store.users.owner.id]
    );
    const terminal = new Terminal(db, store);
    const legacy = await legacyPriceRead(terminal.client);
    assert.equal(legacy.length, 1000);
    assert.ok(legacy.filter((row) => row.variant_id === heavy).length > 950, 'the heavily repriced variant fills the legacy window');

    await terminal.refresh();
    assert.equal(terminal.catalog.prices.length, 1153);
    assert.equal(terminal.priceOf(heavy), 71200, 'the newest of the 1,200 changes is the current price');
    assert.equal(terminal.priceOf(store.variants[1].id), 95000, 'the other variants are unaffected');
  });

  test('stock balances and the daily summary load for the whole store', async () => {
    const terminal = await new Terminal(db, store).refresh();
    assert.equal(terminal.state.balances.length, 3);
    assert.equal(terminal.state.summary.transactionCount, 0);
    assert.deepEqual(terminal.state.sales, []);
  });
});

describe('complete reads when the API cap is tiny (every list needs several pages)', () => {
  let db;
  let store;

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 5 });
    await createProduct(db, store, { name: 'Celana Uji', variants: [{ name: 'Biru 30', price: 200000 }, { name: 'Biru 32', price: 210000 }] });
    await receiveStock(db, store, store.variants.slice(3).map((variant) => ({ variantId: variant.id, qty: 4 })));
    await openShift(db, store);
  });
  after(async () => {
    await db?.dispose();
  });

  for (const maxRows of [1, 2, 3]) {
    test(`with max-rows = ${maxRows}: catalogue, prices, stock and sale lines are still complete and duplicate-free`, async () => {
      const terminal = await new Terminal(db, store, store.users.cashier, { maxRows }).refresh();
      assert.equal(terminal.catalog.variants.length, 5);
      assert.equal(terminal.catalog.prices.length, 5);
      assert.equal(terminal.state.balances.length, 5);
      assert.deepEqual(
        terminal.catalog.prices.map((p) => [p.variant_id, p.selling_price]).sort(),
        store.variants.map((v) => [v.id, v.price]).sort()
      );

      // a sale with five lines is read back completely, too
      const cart = store.variants.map((v) => ({ variantId: v.id, quantity: 1 }));
      const attempt = terminal.newAttempt();
      const draft = await terminal.checkout({ cart, attempt, expectedAmount: 1 }); // price_changed: nothing is paid
      const snapshot = await readSaleSnapshot(terminal.client, draft.saleId);
      assert.equal(snapshot.lines.length, 5);
      assert.equal(snapshot.amountDue, store.variants.reduce((sum, v) => sum + v.price, 0));
      await db.as(store.users.owner).rpc('cancel_unpaid_sale', { p_sale_id: draft.saleId, p_reason: 'Pembersihan uji, tidak ada pembayaran' });
    });
  }
});

describe('CORE -> POS catalogue changes reach the terminal on its next read', () => {
  let db;
  let store;
  let terminal;
  let owner;

  before(async () => {
    db = await createTestDatabase();
    store = await seedStore(db);
    await seedSellableCatalog(db, store, { stock: 5 });
    owner = db.as(store.users.owner);
    terminal = await new Terminal(db, store).refresh();
  });
  after(async () => {
    await db?.dispose();
  });

  test('a new product with a price and received stock appears, priced and in stock', async () => {
    assert.equal(terminal.catalog.variants.length, 3);
    const created = await createProduct(db, store, { name: 'Topi Uji', variants: [{ name: 'Hitam', price: 65000 }] });
    await receiveStock(db, store, [{ variantId: created.variants[0].id, qty: 7 }]);
    await terminal.refresh();
    const variant = terminal.catalog.variants.find((v) => v.id === created.variants[0].id);
    assert.ok(variant, 'the new variant is in the catalogue');
    assert.equal(variant.product_name, 'Topi Uji');
    assert.equal(variant.brand_name, 'Brand Uji');
    assert.equal(terminal.priceOf(variant.id), 65000);
    assert.equal(terminal.state.balances.find((b) => b.variant_id === variant.id).available_qty, 7);
  });

  test('a price change takes effect when it becomes effective, not before', async () => {
    const variant = store.variants[0];
    await owner.rpc('add_variant_price', { p_variant_id: variant.id, p_selling_price: 90000, p_effective_from: new Date().toISOString(), p_change_reason: 'Naik sekarang' });
    await terminal.refresh();
    assert.equal(terminal.priceOf(variant.id), 90000, 'a price effective now is visible on the next read');

    await owner.rpc('add_variant_price', { p_variant_id: variant.id, p_selling_price: 99000, p_effective_from: new Date(Date.now() + 2000).toISOString(), p_change_reason: 'Harga terjadwal' });
    await terminal.refresh();
    assert.equal(terminal.priceOf(variant.id), 90000, 'a scheduled price is not shown early');
    await new Promise((resolve) => setTimeout(resolve, 2300));
    await terminal.refresh();
    assert.equal(terminal.priceOf(variant.id), 99000, 'and is shown once it takes effect');
  });

  test('a sale lowers the stock the terminal sees; a sold-out variant disappears from the stock list', async () => {
    const variant = store.variants[2];
    await openShift(db, store);
    await terminal.refresh();
    const before = terminal.state.balances.find((b) => b.variant_id === variant.id).available_qty;
    const sold = await terminal.checkout({ cart: [{ variantId: variant.id, quantity: before }], attempt: terminal.newAttempt() });
    assert.equal(sold.outcome, 'paid');
    await terminal.refresh();
    assert.equal(terminal.state.balances.some((b) => b.variant_id === variant.id), false, 'zero stock: no balance row (the view lists only available stock)');
    assert.equal(terminal.state.summary.transactionCount, 1);
  });

  test('a brand whose contract ended is no longer offered by the terminal', async () => {
    const brand = await createBrand(db, store, { code: 'OLD', name: 'Brand Berakhir' });
    const product = await createProduct(db, store, { name: 'Jaket Uji', brandId: brand.id, variants: [{ name: 'L', price: 300000 }] });
    await terminal.refresh();
    assert.ok(terminal.catalog.variants.some((v) => v.id === product.variants[0].id));
    await db.sql(`update public.brand_contracts set ends_on = ((now() at time zone 'Asia/Jakarta')::date - 1) where brand_id = $1`, [brand.id]);
    await terminal.refresh();
    assert.equal(terminal.catalog.variants.some((v) => v.id === product.variants[0].id), false, 'hidden by the brand-contract rule');
    assert.equal(terminal.priceOf(product.variants[0].id), undefined, 'and CORE no longer publishes a price for it');
  });

  test('exactly one active store: CORE refuses a second one, and an inactive store is ignored by the terminal', async () => {
    const second = await db
      .sql(`insert into public.outlets(organization_id, code, name) select organization_id, 'SECOND', 'Toko Kedua' from public.outlets where code = 'MAIN'`)
      .then(() => null, (error) => error);
    assert.equal(second?.code, '23505', 'outlets_one_active_per_organization: the POS can never be offered two stores');
    await db.sql(`insert into public.outlets(organization_id, code, name, is_active) select organization_id, 'CLOSED', 'Toko Lama', false from public.outlets where code = 'MAIN'`);
    const catalog = await loadCatalog(terminal.client);
    assert.equal(catalog.store.id, store.outlet.id);
  });

  test('loadOutletState is scoped to the outlet and the signed-in cashier', async () => {
    const state = await loadOutletState(terminal.client, { outletId: store.outlet.id, userId: store.users.cashier.id });
    assert.ok(state.session);
    const other = await loadOutletState(terminal.client, { outletId: store.outlet.id, userId: store.users.cashier2.id });
    assert.equal(other.session, null, 'another cashier\'s shift is never returned');
  });
});
