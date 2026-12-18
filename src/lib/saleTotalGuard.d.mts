export class SaleTotalError extends Error {
  code: 'BCM_SALE_TOTAL_INVALID';
  constructor(message: string);
}
export const MONEY_EPSILON: number;
export type SaleLineRow = {
  variant_id: string;
  sku_snapshot: string;
  product_snapshot: string;
  quantity: number | string;
  original_unit_price: number | string;
  customer_line_amount: number | string;
};
export type SaleSnapshot = {
  saleId: string;
  transactionNumber: string;
  status: string;
  paymentState: string;
  amountDue: number;
  lines: SaleLineRow[];
};
export type ReceiptLine = { name: string; variant: string; brand: string; quantity: number; unitPrice: number; lineTotal: number };
export function toMoney(value: unknown): number;
export function compareWithServerTotal(
  expectedTotal: unknown,
  serverAmountDue: unknown,
): { matches: boolean; expected: number | null; server: number; difference: number | null };
export function saleSnapshotProblems(snapshot: { amountDue: unknown; lines: Array<Pick<SaleLineRow, 'customer_line_amount'>> } | null | undefined): string[];
export function buildReceiptLines(
  saleLines: SaleLineRow[],
  variantById?: Map<string, { variant_name: string; brand_name: string }>,
  orderedVariantIds?: string[],
): ReceiptLine[];
export type SalePaymentDecision =
  | { decision: 'cancelled'; snapshot: SaleSnapshot }
  | { decision: 'blocked'; snapshot: SaleSnapshot; reason: string }
  | { decision: 'price_changed'; snapshot: SaleSnapshot; lines: ReceiptLine[]; expected: number | null; server: number; difference: number | null }
  | { decision: 'pay'; snapshot: SaleSnapshot; lines: ReceiptLine[]; amount: number };
export function decideSalePayment(
  snapshot: SaleSnapshot,
  options?: { expectedAmount?: unknown; cartVariantIds?: string[]; variantById?: Map<string, { variant_name: string; brand_name: string }> },
): SalePaymentDecision;
