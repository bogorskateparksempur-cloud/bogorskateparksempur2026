import type { SupabaseClient } from '@supabase/supabase-js';
import type * as Contract from './bcmContract';
import type { SalePaymentDecision } from './saleTotalGuard.mjs';

export type CheckoutApi = Pick<typeof Contract, 'createDraft' | 'recordPayment' | 'finalizeSale'>;
export function prepareSaleForPayment(input: {
  client: SupabaseClient;
  api: CheckoutApi;
  outletId: string;
  sessionId: string;
  lines: Contract.SaleLineInput[];
  keys: { clientTransactionId: string; draftKey: string };
  pendingSale?: { saleId: string; transactionNumber: string | null } | null;
  expectedAmount: number;
  cartVariantIds?: string[];
  variantById?: Map<string, { variant_name: string; brand_name: string }>;
  onBeforeDraft?: (() => void | Promise<void>) | null;
  onDraftCreated?: ((draft: { saleId: string; transactionNumber: string }) => void | Promise<void>) | null;
}): Promise<{ saleId: string; transactionNumber: string | null; verdict: SalePaymentDecision }>;
export function takePayment(input: {
  client: SupabaseClient;
  api: CheckoutApi;
  saleId: string;
  tender: Contract.Tender;
  verdict: SalePaymentDecision;
  paymentKey: string;
  providerReference?: string | null;
  evidencePath?: string | null;
}): Promise<{
  payment: Awaited<ReturnType<typeof Contract.recordPayment>>;
  finalized: Awaited<ReturnType<typeof Contract.finalizeSale>> | null;
}>;
