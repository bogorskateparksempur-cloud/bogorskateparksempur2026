import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const contract=fs.readFileSync(new URL('../src/lib/bcmContract.ts',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
test('POS uses BCM Core contract v1 and schema revision floor 25',()=>{
 assert.match(contract,/contract_id!=='bcm\.pos'/);assert.match(contract,/MIN_SCHEMA_REVISION = 25/);assert.match(contract,/single_active_store_per_organization/);
});
test('POS requires server-side idempotent draft/payment/finalization RPCs',()=>{
 for(const rpc of ['create_sale_draft_pos','record_sale_payment','finalize_paid_sale','get_pos_integration_contract'])assert.ok(contract.includes(rpc));
});
test('POS never auto-confirms non-cash payment as paid',()=>{
 assert.match(app,/status:isCash\?'paid':'unknown'/);
 assert.match(app,/uploadPaymentEvidence/);
 assert.match(contract,/p_evidence_path/);
 assert.match(app,/Bukti pelanggan|BELUM TERVERIFIKASI/);
 assert.match(app,/tender!=='cash'/);
});
test('POS uses Core as the sole authority for stock and revenue allocation',()=>{
 assert.match(app,/sellable_inventory_balances/);assert.match(app,/Harga, stok, pembayaran, alokasi 85:15, dan jurnal diputuskan BCM Core/);
});
test('browser app never contains a service-role key',()=>{
 const all=fs.readFileSync(new URL('../src/lib/supabase.ts',import.meta.url),'utf8');
 assert.doesNotMatch(all,/service_role/i);
});

test('cash payment shows total, received amount, shortage and automatic change',()=>{
 assert.match(app,/Total belanja/);
 assert.match(app,/Uang diterima/);
 assert.match(app,/Uang masih kurang/);
 assert.match(app,/Number\(cashReceived\)-payableTotal/);
 assert.match(app,/tender==='cash'&&\(!cashReceived\|\|Number\(cashReceived\)</);
});
test('cash amount is validated before creating a server-side sale draft',()=>{
 const validation=app.indexOf('Uang diterima belum mencukupi');
 const draft=app.indexOf('createDraft(supabase');
 assert.ok(validation>=0&&draft>=0&&validation<draft,'cash validation must precede draft creation');
});


test('a pending sale keeps its original payable total and receipt line price snapshot',()=>{
 assert.match(app,/const payableTotal=hasPendingAttempt\?\(pendingTotal\|\|total\):total/);
 assert.match(app,/setPendingReceiptLines\(receiptLines\)/);
 assert.match(app,/lines:pendingReceiptLines\.length\?pendingReceiptLines:receiptLines,total:amount/);
 assert.match(app,/<span>Total belanja<\/span><b>\{money\(payableTotal\)\}<\/b>/);
 assert.match(app,/Number\(cashReceived\)<payableTotal/);
});


test('pending transactions warn before navigation and block sign-out until safely resolved',()=>{
 assert.match(app,/window\.addEventListener\('beforeunload',warnBeforeLeaving\)/);
 assert.match(app,/if\(hasPendingAttempt\)\{setError\('Ada transaksi BCM yang masih tertunda/);
});

test('pending sale recovery persists idempotency and payload snapshot across reloads, scoped to user and outlet',()=>{
 assert.match(app,/bcm-pos-pending-attempt-v1/);
 assert.match(app,/userId:saved\.userId|saved\.userId!==user\.id/);
 assert.match(app,/saved\.outletId!==outletId/);
 assert.match(app,/setDraftKey\(saved\.draftKey\)/);
 assert.match(app,/setClientTransactionId\(saved\.clientTransactionId\)/);
 assert.match(app,/setPaymentKey\(saved\.paymentKey\)/);
 assert.match(app,/persistAttempt\(\{cart,receiptLines,total,tender,cashReceived,providerReference,evidencePath:uploadedEvidencePath\}\)/);
 assert.match(app,/removeLocalStorage\(PENDING_ATTEMPT_STORAGE_KEY\)/);
});

test('an unresolved pre-draft attempt also blocks navigation, sign-out, and payload edits',()=>{
 assert.match(app,/if\(!hasPendingAttempt\)return/);
 assert.match(app,/if\(hasPendingAttempt\)\{setError\('Ada transaksi BCM yang masih tertunda/);
 assert.match(app,/const payableTotal=hasPendingAttempt\?/);
 assert.match(app,/disabled=\{hasPendingAttempt\}/);
});
