/**
 * Everything the POS READS from BCM Core, in one place.
 *
 * Rules every list read follows (see paginate.mjs):
 *   - paginated with a stable, UNIQUE order, terminated by the server's exact row count -- never by "short page";
 *   - an incomplete or inconsistent read throws instead of returning a partial list.
 * Prices come from the `variant_active_prices` read model (one row per sellable variant: the price in force now,
 * already restricted to active variants/products/brands with a valid brand contract) instead of paging through the
 * append-only `product_prices` history. Writes never happen here; they only go through the RPCs in bcmContract.ts.
 */
import { fetchAllRows } from './paginate.mjs';
import { resolveSingleStore } from './singleStoreGuard.mjs';
import { parseOperationalSalesSummary } from './operationalSalesSummary.mjs';

const COUNT = { count: 'exact' };
const byId = (row) => row.id;

export const OPERATIONAL_SUMMARY_RPC = 'get_pos_operational_sales_summary';

/** Calendar date in Jakarta (YYYY-MM-DD). Brand contracts are dated in store-local time. */
export function jakartaToday(now = new Date()) {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
}

/** The sellable catalogue: the single active store, its sellable variants and the prices in force. */
export async function loadCatalog(client, { today = jakartaToday() } = {}) {
  const [outlets, brands, products, variants, priceRows, contracts] = await Promise.all([
    fetchAllRows(() => client.from('outlets').select('id,name,code,is_active', COUNT).eq('is_active', true).order('name').order('id'), { label: 'Daftar toko', keyOf: byId }),
    fetchAllRows(() => client.from('brands').select('id,name,brand_code,is_active', COUNT).eq('is_active', true).order('id'), { label: 'Daftar brand', keyOf: byId }),
    fetchAllRows(() => client.from('products').select('id,product_name,category,brand_id,is_active', COUNT).eq('is_active', true).order('id'), { label: 'Daftar produk', keyOf: byId }),
    fetchAllRows(() => client.from('product_variants').select('id,sku,barcode,variant_name,product_id,brand_id,is_active', COUNT).eq('is_active', true).order('id'), { label: 'Daftar varian', keyOf: byId }),
    fetchAllRows(() => client.from('variant_active_prices').select('variant_id,selling_price,effective_from', COUNT).order('variant_id'), { label: 'Daftar harga aktif', keyOf: (row) => row.variant_id }),
    fetchAllRows(() => client.from('brand_contracts').select('id,brand_id,status,starts_on,ends_on', COUNT).eq('status', 'active').order('id'), { label: 'Kontrak brand', keyOf: byId }),
  ]);

  const store = resolveSingleStore(outlets);
  const contracted = new Set(contracts.filter((c) => c.starts_on <= today && (!c.ends_on || c.ends_on >= today)).map((c) => c.brand_id));
  const brandNames = new Map(brands.map((b) => [b.id, b.name]));
  const productById = new Map(products.map((p) => [p.id, p]));
  const sellable = variants.flatMap((v) => {
    const product = productById.get(v.product_id);
    if (!product || !contracted.has(v.brand_id) || !brandNames.has(v.brand_id)) return [];
    return [{
      id: v.id, sku: v.sku, barcode: v.barcode, variant_name: v.variant_name, product_id: v.product_id, brand_id: v.brand_id,
      product_name: product.product_name, category: product.category, brand_name: brandNames.get(v.brand_id),
    }];
  });
  // A price that is not a positive number is treated as "no price": that variant cannot be sold, nothing else breaks.
  const prices = priceRows.flatMap((row) => {
    const sellingPrice = Number(row.selling_price);
    return Number.isFinite(sellingPrice) && sellingPrice > 0 ? [{ variant_id: row.variant_id, selling_price: sellingPrice, effective_from: row.effective_from }] : [];
  });
  return { store, variants: sellable, prices };
}

/** Today's operational summary, computed by BCM Core (schema revision 26). */
export async function loadOperationalSummary(client, { outletId, businessDate = null } = {}) {
  const args = { p_outlet_id: outletId };
  if (businessDate) args.p_business_date = businessDate;
  const { data, error } = await client.rpc(OPERATIONAL_SUMMARY_RPC, args);
  if (error) throw error;
  return parseOperationalSalesSummary(data);
}

/** Stock, the cashier's open shift, recent sales and today's summary for one outlet. */
export async function loadOutletState(client, { outletId, userId }) {
  const [balances, sessionRes, salesRes, summary] = await Promise.all([
    fetchAllRows(() => client.from('sellable_inventory_balances').select('variant_id,outlet_id,available_qty', COUNT).eq('outlet_id', outletId).order('variant_id'), { label: 'Stok tersedia', keyOf: (row) => row.variant_id }),
    client.from('cashier_sessions').select('id,outlet_id,cashier_user_id,opening_cash,opened_at,status').eq('outlet_id', outletId).eq('cashier_user_id', userId).eq('status', 'open').maybeSingle(),
    client.from('sales').select('id,transaction_number,status,payment_state,amount_due,created_at').eq('outlet_id', outletId).order('created_at', { ascending: false }).order('id').limit(20),
    loadOperationalSummary(client, { outletId }),
  ]);
  if (sessionRes.error) throw sessionRes.error;
  if (salesRes.error) throw salesRes.error;
  return { balances, session: sessionRes.data ?? null, sales: salesRes.data ?? [], summary };
}

/** What the server actually holds for one sale: its amount_due and the lines (with the prices charged). */
export async function readSaleSnapshot(client, saleId) {
  const [saleRes, lines] = await Promise.all([
    client.from('sales').select('id,transaction_number,status,payment_state,amount_due').eq('id', saleId).single(),
    fetchAllRows(
      () => client.from('sale_lines').select('id,sale_id,variant_id,brand_id,sku_snapshot,product_snapshot,quantity,original_unit_price,discount_amount,customer_line_amount', COUNT).eq('sale_id', saleId).order('id'),
      { label: 'Item transaksi', keyOf: byId },
    ),
  ]);
  if (saleRes.error) throw saleRes.error;
  const sale = saleRes.data;
  return {
    saleId: sale.id,
    transactionNumber: sale.transaction_number,
    status: sale.status,
    paymentState: sale.payment_state,
    amountDue: Number(sale.amount_due),
    lines,
  };
}
