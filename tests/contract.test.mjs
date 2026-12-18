import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const contract=fs.readFileSync(new URL('../src/lib/bcmContract.ts',import.meta.url),'utf8');
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
const readModels=fs.readFileSync(new URL('../src/lib/coreReadModels.mjs',import.meta.url),'utf8');
const checkoutFlow=fs.readFileSync(new URL('../src/lib/checkoutFlow.mjs',import.meta.url),'utf8');
test('POS uses BCM Core contract v1 and schema revision floor 26',()=>{
 assert.match(contract,/contract_id!=='bcm\.pos'/);assert.match(contract,/MIN_SCHEMA_REVISION = 26/);assert.match(contract,/schema revision minimal 26/);assert.match(contract,/single_active_store_per_organization/);
});
test('revision 26 requirements fail closed at the handshake: summary RPC, its capability, and every read model the POS uses',()=>{
 assert.match(contract,/'get_pos_operational_sales_summary'\];/);
 assert.match(contract,/'operational_sales_summary_rpc'\];/);
 for(const model of ['variant_active_prices','brand_contracts','brands','sellable_inventory_balances','sale_lines','sales','cashier_sessions'])assert.ok(contract.includes(`${model}:[`),`handshake must require the ${model} read model`);
 // the POS no longer reads the append-only price history, so it must not depend on it either
 assert.ok(!contract.includes('product_prices:['));
 assert.doesNotMatch(app+readModels,/from\('product_prices'\)/,'the POS must not page through the price history');
});
test('every table the POS reads is a model the handshake requires',()=>{
 const required=new Set([...contract.matchAll(/(\w+):\[(?:'[\w]+',?)+\]/g)].map(m=>m[1]));
 const read=new Set([...(app+readModels).matchAll(/\.from\('(\w+)'\)/g)].map(m=>m[1]));
 for(const table of read){if(table==='user_profiles')continue;assert.ok(required.has(table),`POS reads ${table} but the handshake does not require it`);}
});
test('POS requires server-side idempotent draft/payment/finalization RPCs',()=>{
 for(const rpc of ['create_sale_draft_pos','record_sale_payment','finalize_paid_sale','get_pos_integration_contract'])assert.ok(contract.includes(rpc));
});
test('POS never auto-confirms non-cash payment as paid',()=>{
 assert.match(checkoutFlow,/status: isCash \? 'paid' : 'unknown'/);
 assert.match(checkoutFlow,/const finalized = isCash \? await api\.finalizeSale\(client, saleId\) : null;/,'only cash is finalized at the counter');
 assert.match(app,/takePayment\(\{client:supabase,api:bcmApi,saleId,tender,verdict,/);
 assert.match(app,/uploadPaymentEvidence/);
 assert.match(contract,/p_evidence_path/);
 assert.match(app,/Bukti pelanggan|BELUM TERVERIFIKASI/);
 assert.match(app,/tender!=='cash'/);
});
test('POS uses Core as the sole authority for stock and revenue allocation',()=>{
 assert.match(readModels,/sellable_inventory_balances/);assert.match(app,/Harga, stok, pembayaran, alokasi 85:15, dan jurnal diputuskan BCM Core/);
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
 const draft=app.indexOf('prepareSaleForPayment({');
 assert.ok(validation>=0&&draft>=0&&validation<draft,'cash validation must precede draft creation');
});


test('a pending sale keeps its original payable total and receipt line price snapshot',()=>{
 assert.match(app,/const payableTotal=hasPendingAttempt\?\(pendingTotal\|\|total\):total/);
 assert.match(app,/setPendingReceiptLines\(receiptLines\)/);
 // the receipt shows the lines and total the SERVER charged (decideSalePayment), not the terminal's own prices
 assert.match(app,/const receiptLines=verdict\.lines/);
 assert.match(app,/lines:receiptLines,total:verdict\.amount/);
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
 assert.match(app,/persistAttempt\(\{cart,receiptLines:provisionalLines,total:amount,tender,cashReceived,providerReference,evidencePath:uploadedEvidencePath\}\)/);
 assert.match(app,/removeLocalStorage\(PENDING_ATTEMPT_STORAGE_KEY\)/);
});

test('an unresolved pre-draft attempt also blocks navigation, sign-out, and payload edits',()=>{
 assert.match(app,/if\(!hasPendingAttempt\)return/);
 assert.match(app,/if\(hasPendingAttempt\)\{setError\('Ada transaksi BCM yang masih tertunda/);
 assert.match(app,/const payableTotal=hasPendingAttempt\?/);
 assert.match(app,/disabled=\{hasPendingAttempt\}/);
});

test('no payment is recorded for a total the server does not agree with (server authority)',()=>{
 const prepare=app.indexOf('await prepareSaleForPayment({');
 const take=app.indexOf('await takePayment({');
 assert.ok(prepare>=0&&take>prepare,'order must be: create/replay draft and decide from the server sale -> record payment');
 const decisions=['price_changed','blocked','cancelled'].map(d=>app.indexOf(`verdict.decision==='${d}'`));
 for(const at of decisions)assert.ok(at>prepare&&at<take,'every non-pay verdict must be handled before any payment is taken');
 // the flow module: draft (with durable keys first) -> read the sale -> decide; payment amount only from the verdict
 assert.ok(checkoutFlow.indexOf('onBeforeDraft')<checkoutFlow.indexOf('api.createDraft'),'attempt identities are persisted before the draft request leaves');
 assert.ok(checkoutFlow.indexOf('api.createDraft')<checkoutFlow.indexOf('decideSalePayment(await readSaleSnapshot('));
 assert.match(checkoutFlow,/amount: verdict\.amount,/);
 assert.match(checkoutFlow,/verdict\.decision !== 'pay'/);
 const signature=checkoutFlow.match(/export async function takePayment\(\{([^}]*)\}\)/)[1];
 assert.doesNotMatch(signature,/\bamount\b/,'takePayment has no amount parameter: the amount can only come from the verdict');
 assert.match(app,/lines:receiptLines,total:verdict\.amount/);
 assert.doesNotMatch(app,/recordPayment\(supabase/,'the screen never calls recordPayment itself');
});
