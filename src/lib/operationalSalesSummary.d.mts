export type OperationalSalesSummary = {
  transactionCount: number;
  grossSales: number;
  unitsSold: number;
  verifiedTenderTotal: number;
  paymentTotalsReconciled: boolean;
  paymentBreakdown: Array<{ tender: string; label: string; amount: number }>;
};
export function jakartaDayRange(now?: Date): { start: string; end: string };
export function summarizeOperationalSales(
  sales?: Array<{ id: string; amount_due?: number | string; status: string; payment_state: string }>,
  payments?: Array<{ sale_id: string; tender_type: string; status: string; amount: number | string }>,
  lines?: Array<{ sale_id: string; quantity: number | string }>,
): OperationalSalesSummary;
