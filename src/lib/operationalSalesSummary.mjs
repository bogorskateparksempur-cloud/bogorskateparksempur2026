/**
 * Today's operational sales summary.
 *
 * The numbers are computed by BCM Core (`get_pos_operational_sales_summary`, schema revision 26) with the canonical
 * verified-tender rule, so a QRIS/transfer sale that the owner reconciled is counted correctly. The POS must not
 * recompute them from `sale_payments`: a cashier cannot read the reconciliation rows, and a re-derivation produced a
 * false "payment totals do not match" alarm for every reconciled non-cash sale.
 *
 * This module only validates and reshapes the server's answer. A malformed answer is a compatibility error -- it is
 * never papered over with zeros, because a blank summary that looks plausible is worse than an explicit failure.
 */
const labels = {
  cash: 'Tunai',
  edc: 'EDC',
  qris: 'QRIS',
  bank_transfer: 'Transfer',
  e_wallet: 'E-Wallet',
  virtual_account: 'Virtual Account',
};

export class SummaryContractError extends Error {
  constructor(message) {
    super(`Ringkasan penjualan dari BCM Core tidak valid: ${message}`);
    this.name = 'SummaryContractError';
    this.code = 'BCM_SUMMARY_INVALID';
  }
}

function money(value, field) {
  if (typeof value !== 'number' && typeof value !== 'string') throw new SummaryContractError(`${field} bukan angka`);
  const number = typeof value === 'string' && value.trim() === '' ? Number.NaN : Number(value);
  if (!Number.isFinite(number) || number < 0) throw new SummaryContractError(`${field} tidak valid`);
  return number;
}

function count(value, field) {
  const number = money(value, field);
  if (!Number.isInteger(number)) throw new SummaryContractError(`${field} harus bilangan bulat`);
  return number;
}

/** Converts the RPC payload into the shape the POS renders. Throws SummaryContractError on anything unexpected. */
export function parseOperationalSalesSummary(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new SummaryContractError('respons bukan objek');
  if (typeof payload.business_date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(payload.business_date)) {
    throw new SummaryContractError('business_date tidak valid');
  }
  if (typeof payload.payment_totals_reconciled !== 'boolean') throw new SummaryContractError('payment_totals_reconciled harus boolean');
  if (!Array.isArray(payload.payment_breakdown)) throw new SummaryContractError('payment_breakdown harus berupa daftar');
  const paymentBreakdown = payload.payment_breakdown
    .map((item) => {
      if (!item || typeof item !== 'object' || typeof item.tender !== 'string' || !item.tender) {
        throw new SummaryContractError('rincian pembayaran tidak valid');
      }
      return { tender: item.tender, label: labels[item.tender] || item.tender, amount: money(item.amount, `jumlah ${item.tender}`) };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'id'));
  return {
    businessDate: payload.business_date,
    transactionCount: count(payload.transaction_count, 'transaction_count'),
    grossSales: money(payload.gross_sales, 'gross_sales'),
    unitsSold: count(payload.units_sold, 'units_sold'),
    verifiedTenderTotal: money(payload.verified_tender_total, 'verified_tender_total'),
    paymentTotalsReconciled: payload.payment_totals_reconciled,
    paymentBreakdown,
  };
}

export const EMPTY_OPERATIONAL_SUMMARY = Object.freeze({
  businessDate: null,
  transactionCount: 0,
  grossSales: 0,
  unitsSold: 0,
  verifiedTenderTotal: 0,
  paymentTotalsReconciled: true,
  paymentBreakdown: [],
});
