/**
 * The two server-facing halves of a checkout, extracted from the UI so the exact code the cashier screen runs is the
 * code the integration tests run against a real BCM Core database.
 *
 *   prepareSaleForPayment - obtain the server-side draft (create it, or reuse the one a pending attempt holds), read
 *                           what the server holds and decide whether money may be taken (saleTotalGuard.decideSalePayment);
 *   takePayment           - record the payment for EXACTLY the server's amount and, for cash, finalize.
 *
 * `takePayment` has no `amount` parameter on purpose: the amount of a payment can only come from a "pay" verdict, i.e.
 * from the server's amount_due. A terminal can no longer record its own (possibly stale) total.
 *
 * `api` is { createDraft, recordPayment, finalizeSale } from bcmContract.ts (injected so this module stays plain JS).
 */
import { readSaleSnapshot } from './coreReadModels.mjs';
import { decideSalePayment } from './saleTotalGuard.mjs';

export async function prepareSaleForPayment({
  client, api, outletId, sessionId, lines, keys, pendingSale = null,
  expectedAmount, cartVariantIds = [], variantById = new Map(), onBeforeDraft = null, onDraftCreated = null,
}) {
  let saleId = pendingSale?.saleId ?? null;
  let transactionNumber = pendingSale?.transactionNumber ?? null;
  if (!saleId) {
    // The idempotency identities must be durable BEFORE the request leaves: a lost response is then retried as a replay.
    if (onBeforeDraft) await onBeforeDraft();
    const draft = await api.createDraft(client, { outletId, sessionId, clientTransactionId: keys.clientTransactionId, idempotencyKey: keys.draftKey, lines });
    saleId = draft.sale_id;
    transactionNumber = draft.transaction_number;
    if (onDraftCreated) await onDraftCreated({ saleId, transactionNumber });
  }
  const verdict = decideSalePayment(await readSaleSnapshot(client, saleId), { expectedAmount, cartVariantIds, variantById });
  return { saleId, transactionNumber, verdict };
}

export async function takePayment({ client, api, saleId, tender, verdict, paymentKey, providerReference = null, evidencePath = null }) {
  if (!verdict || verdict.decision !== 'pay') throw new Error('takePayment requires a "pay" verdict from prepareSaleForPayment.');
  const isCash = tender === 'cash';
  const payment = await api.recordPayment(client, {
    saleId,
    tender,
    amount: verdict.amount,
    status: isCash ? 'paid' : 'unknown',
    idempotencyKey: paymentKey,
    providerReference,
    evidencePath,
    verificationSource: isCash ? 'cashier_recorded' : null,
  });
  // Only cash is final at the counter. Non-cash stays "unknown" until the owner reconciles it in BCM Core.
  const finalized = isCash ? await api.finalizeSale(client, saleId) : null;
  return { payment, finalized };
}
