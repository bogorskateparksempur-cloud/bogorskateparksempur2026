export type OperationalSalesSummary = {
  businessDate: string | null;
  transactionCount: number;
  grossSales: number;
  unitsSold: number;
  verifiedTenderTotal: number;
  paymentTotalsReconciled: boolean;
  paymentBreakdown: Array<{ tender: string; label: string; amount: number }>;
};
export class SummaryContractError extends Error {
  code: 'BCM_SUMMARY_INVALID';
  constructor(message: string);
}
export function parseOperationalSalesSummary(payload: unknown): OperationalSalesSummary;
export const EMPTY_OPERATIONAL_SUMMARY: Readonly<OperationalSalesSummary>;
