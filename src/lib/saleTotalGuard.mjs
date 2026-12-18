/**
 * The amount to collect is the SERVER's `amount_due`, never the terminal's own total.
 *
 * A terminal's price list can be a minute (or a lost connection) old when the owner changes a price in BCM
 * Management. BCM Core prices a draft from its own current prices, so the draft's `amount_due` may differ from the
 * total the cashier quoted to the customer. Recording the terminal's stale total is unsafe:
 *   - price rose  -> a smaller payment is recorded, finalization refuses it ("Verified tender total must equal sale
 *                    amount exactly") and the sale is stuck: it cannot be cancelled while a payment exists and it
 *                    blocks closing the cashier's shift;
 *   - price fell  -> the payment is refused ("Tender total would exceed amount due").
 * So the terminal compares the amount it is about to record with the server's, and when they differ it records
 * NOTHING, shows the server's amount and lines, and lets the cashier confirm with the customer.
 *
 * Everything here is pure (no network); the reads live in coreReadModels.mjs.
 */
export class SaleTotalError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SaleTotalError';
    this.code = 'BCM_SALE_TOTAL_INVALID';
  }
}

/** One cent is the smallest meaningful difference; amounts are rupiah, rounded to 2 decimals like numeric(_,2). */
export const MONEY_EPSILON = 0.005;

export function toMoney(value) {
  if (typeof value !== 'number' && typeof value !== 'string') return Number.NaN;
  if (typeof value === 'string' && value.trim() === '') return Number.NaN;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number * 100) / 100 : Number.NaN;
}

/**
 * Compares the amount the cashier is about to collect with the server's amount_due.
 * `difference` is server - expected: positive means the customer must pay MORE than quoted.
 */
export function compareWithServerTotal(expectedTotal, serverAmountDue) {
  const server = toMoney(serverAmountDue);
  if (!Number.isFinite(server) || server <= 0) {
    throw new SaleTotalError('BCM Core mengirim total transaksi yang tidak valid. Transaksi dihentikan; hubungi pemilik.');
  }
  const expected = toMoney(expectedTotal);
  if (!Number.isFinite(expected)) {
    return { matches: false, expected: null, server, difference: null };
  }
  return { matches: Math.abs(server - expected) < MONEY_EPSILON, expected, server, difference: Math.round((server - expected) * 100) / 100 };
}

/**
 * Checks that the sale the server holds is something the terminal may take money for: a positive amount, at least
 * one line, and lines that add up to the amount due. Returns the list of problems (empty = fine).
 */
export function saleSnapshotProblems(snapshot) {
  const problems = [];
  const due = toMoney(snapshot?.amountDue);
  if (!Number.isFinite(due) || due <= 0) problems.push('total transaksi tidak valid');
  if (!Array.isArray(snapshot?.lines) || snapshot.lines.length === 0) {
    problems.push('transaksi tidak memiliki item');
  } else {
    const sum = snapshot.lines.reduce((total, line) => total + toMoney(line.customer_line_amount), 0);
    if (!Number.isFinite(sum) || (Number.isFinite(due) && Math.abs(sum - due) >= MONEY_EPSILON)) {
      problems.push('rincian item tidak sama dengan total transaksi');
    }
  }
  return problems;
}

/**
 * Receipt lines from the SERVER's sale_lines (the prices actually charged), labelled with the catalogue's variant and
 * brand names. `variantById` is a Map of variant id -> { variant_name, brand_name }; `orderedVariantIds` keeps the
 * cart's order on the receipt.
 */
export function buildReceiptLines(saleLines, variantById = new Map(), orderedVariantIds = []) {
  const rank = new Map(orderedVariantIds.map((id, index) => [id, index]));
  const sorted = [...saleLines].sort((a, b) => {
    const left = rank.has(a.variant_id) ? rank.get(a.variant_id) : Number.MAX_SAFE_INTEGER;
    const right = rank.has(b.variant_id) ? rank.get(b.variant_id) : Number.MAX_SAFE_INTEGER;
    return left - right || String(a.sku_snapshot).localeCompare(String(b.sku_snapshot));
  });
  return sorted.map((line) => {
    const variant = variantById.get(line.variant_id);
    return {
      name: String(line.product_snapshot ?? ''),
      variant: variant?.variant_name ?? String(line.sku_snapshot ?? ''),
      brand: variant?.brand_name ?? '',
      quantity: Number(line.quantity),
      unitPrice: toMoney(line.original_unit_price),
      lineTotal: toMoney(line.customer_line_amount),
    };
  });
}

/**
 * Decides what the terminal may do with a draft it is about to take payment for. Pure: give it what the server holds
 * (readSaleSnapshot) and the amount the cashier is about to collect.
 *
 *   cancelled     - the owner cancelled the sale in BCM Core; the pending attempt can be dropped safely;
 *   blocked       - the sale is not in a state the cashier can pay (or its data is inconsistent); `reason` says why;
 *   price_changed - the server's amount_due differs from the expected amount: record NO payment, show `server` and
 *                   `lines`, and let the cashier confirm the new total with the customer;
 *   pay           - the amounts agree: record the payment for exactly `amount`, and print `lines` on the receipt.
 */
export function decideSalePayment(snapshot, { expectedAmount, cartVariantIds = [], variantById = new Map() } = {}) {
  const label = snapshot.transactionNumber || snapshot.saleId;
  if (snapshot.status === 'cancelled') return { decision: 'cancelled', snapshot };
  if (snapshot.status !== 'pending_payment' && snapshot.status !== 'paid') {
    return {
      decision: 'blocked',
      snapshot,
      reason: `Status transaksi ${label} di BCM adalah "${snapshot.status}", sehingga pembayaran tidak dapat dilanjutkan dari kasir. Hubungi pemilik.`,
    };
  }
  const problems = saleSnapshotProblems(snapshot);
  if (problems.length) {
    return { decision: 'blocked', snapshot, reason: `Transaksi ${label} tidak dapat dibayar: ${problems.join('; ')}. Jangan menerima pembayaran; hubungi pemilik.` };
  }
  const lines = buildReceiptLines(snapshot.lines, variantById, cartVariantIds);
  const comparison = compareWithServerTotal(expectedAmount, snapshot.amountDue);
  if (!comparison.matches) {
    return { decision: 'price_changed', snapshot, lines, expected: comparison.expected, server: comparison.server, difference: comparison.difference };
  }
  return { decision: 'pay', snapshot, lines, amount: comparison.server };
}
