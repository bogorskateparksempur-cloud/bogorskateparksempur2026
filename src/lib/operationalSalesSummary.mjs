const labels = {
  cash: 'Tunai', edc: 'EDC', qris: 'QRIS', bank_transfer: 'Transfer',
  e_wallet: 'E-Wallet', virtual_account: 'Virtual Account',
};

/** Jakarta calendar-day boundaries expressed as ISO timestamps. */
export function jakartaDayRange(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const day = `${values.year}-${values.month}-${values.day}`;
  return {
    start: new Date(`${day}T00:00:00+07:00`).toISOString(),
    end: new Date(new Date(`${day}T00:00:00+07:00`).getTime() + 86400000).toISOString(),
  };
}

/** Operational-only view over the canonical Core sales/payment/line records. */
export function summarizeOperationalSales(sales = [], payments = [], lines = []) {
  const completed = sales.filter((sale) => sale.status === 'paid' && sale.payment_state === 'paid');
  const completedIds = new Set(completed.map((sale) => sale.id));
  const grossSales = completed.reduce((sum, sale) => sum + Number(sale.amount_due || 0), 0);
  const unitsSold = lines.reduce((sum, line) => completedIds.has(line.sale_id) ? sum + Number(line.quantity || 0) : sum, 0);
  const byTender = new Map();
  let verifiedTenderTotal = 0;
  for (const payment of payments) {
    if (!completedIds.has(payment.sale_id) || payment.status !== 'paid') continue;
    const amount = Number(payment.amount || 0);
    if (!Number.isFinite(amount) || amount < 0) continue;
    byTender.set(payment.tender_type, (byTender.get(payment.tender_type) || 0) + amount);
    verifiedTenderTotal += amount;
  }
  return {
    transactionCount: completed.length,
    grossSales,
    unitsSold,
    verifiedTenderTotal,
    paymentTotalsReconciled: Math.abs(verifiedTenderTotal - grossSales) < 0.01,
    paymentBreakdown: [...byTender.entries()]
      .map(([tender, amount]) => ({ tender, label: labels[tender] || tender, amount }))
      .sort((a, b) => a.label.localeCompare(b.label, 'id')),
  };
}
