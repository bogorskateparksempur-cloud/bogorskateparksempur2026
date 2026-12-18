import type { SupabaseClient } from '@supabase/supabase-js';

export const POS_CONTRACT_VERSION = 1;
export const MIN_SCHEMA_REVISION = 26;
export type Tender = 'cash'|'edc'|'qris'|'bank_transfer'|'e_wallet'|'virtual_account';
export type SaleLineInput = {variant_id:string;quantity:number;discount_amount:number;discount_approval_id:string|null};
export type PosContract = {
  contract_id:string;contract_version:number;schema_revision:number;minimum_schema_revision:number;server_release?:string;
  business_rules:{brand_share_percent:number;store_share_percent:number;offline_payment_allowed:boolean;offline_stock_mutation_allowed:boolean};
  capabilities:string[];required_rpcs:string[];
};
export class CoreError extends Error {
  code:string|null; retryable:boolean;
  constructor(message:string,code:string|null=null,retryable=false){super(message);this.name='CoreError';this.code=code;this.retryable=retryable;}
}
function transient(message:string,code?:string){return Boolean((code&&/^(08|40|53|57P01|57P02|57P03)/.test(code))||/network|fetch|timeout|temporar|502|503|504/i.test(message));}
export async function rpc<T=unknown>(client:SupabaseClient,name:string,args:Record<string,unknown>={}):Promise<T>{
  const {data,error}=await client.rpc(name as never,args as never);
  if(error)throw new CoreError(error.message,error.code??null,transient(error.message,error.code));
  return data as T;
}
export async function handshake(client:SupabaseClient):Promise<PosContract>{
  const c=await rpc<Record<string,unknown>>(client,'get_pos_integration_contract');
  // `!(x<=n)` (not `x>n`) so a missing or non-numeric minimum_client_contract_version also stops the terminal.
  if(c.contract_id!=='bcm.pos'||Number(c.contract_version)!==POS_CONTRACT_VERSION||
     !(Number(c.minimum_client_contract_version)<=POS_CONTRACT_VERSION)||
     Number(c.schema_revision)<MIN_SCHEMA_REVISION||Number(c.minimum_schema_revision)<MIN_SCHEMA_REVISION||
     Number(c.minimum_schema_revision)>Number(c.schema_revision))
    throw new CoreError('Kontrak POS tidak cocok. Diperlukan bcm.pos v1 dan schema revision minimal 26.','BCM_CONTRACT_MISMATCH');
  const rules=c.business_rules as Record<string,unknown>|undefined;
  if(!rules||Number(rules.brand_share_percent)!==85||Number(rules.store_share_percent)!==15||
     rules.offline_payment_allowed!==false||rules.offline_stock_mutation_allowed!==false)
    throw new CoreError('Aturan bisnis backend tidak cocok. POS dihentikan demi keamanan.','BCM_RULE_MISMATCH');
  const required=['get_pos_integration_contract','open_cashier_session','close_cashier_session','create_sale_draft_pos','record_sale_payment','finalize_paid_sale','reconcile_unknown_sale_payment','record_sale_receipt_print','get_pos_operational_sales_summary'];
  const advertised=Array.isArray(c.required_rpcs)?c.required_rpcs:[];
  const missing=required.filter(x=>!advertised.includes(x));
  const caps=['single_active_store_per_organization','cashier_session_scoping','sale_draft_idempotency_payload_binding','payment_idempotency_payload_binding','cross_table_provider_reference_guard','provider_reference_update_guard','finalization_replay_after_session_close','atomic_stock_and_journal_finalization','offline_draft_only','operational_sales_summary_rpc'];
  const advertisedCaps=Array.isArray(c.capabilities)?c.capabilities:[];
  const missingCaps=caps.filter(x=>!advertisedCaps.includes(x));
  const models=c.read_models as Record<string,unknown>|undefined;
  const requiredModels:Record<string,string[]>={outlets:['id','is_active'],brands:['id','name','brand_code','is_active'],brand_contracts:['id','brand_id','status','starts_on','ends_on'],products:['id','product_name','is_active'],product_variants:['id','sku','barcode','variant_name','is_active','product_id','brand_id'],variant_active_prices:['variant_id','selling_price','effective_from'],sellable_inventory_balances:['variant_id','outlet_id','available_qty'],cashier_sessions:['id','outlet_id','cashier_user_id','opening_cash','opened_at','status'],sales:['id','outlet_id','cashier_user_id','cashier_session_id','transaction_number','status','payment_state','amount_due','created_at','store_share','brand_payable'],unresolved_sale_payment_attempts:['id','sale_id','tender_type','amount','provider_reference','created_at'],sale_lines:['id','sale_id','variant_id','brand_id','sku_snapshot','product_snapshot','quantity','original_unit_price','discount_amount','customer_line_amount'],sale_payments:['id','sale_id','tender_type','amount','provider_reference','status','created_at'],sale_receipt_print_events:['id','sale_id']};
  const modelErrors=Object.entries(requiredModels).flatMap(([name,cols])=>!Array.isArray(models?.[name])||cols.some(col=>!(models?.[name] as unknown[]).includes(col))?[name]:[]);
  const enums=c.enums as Record<string,unknown>|undefined;
  const requiredEnums:Record<string,string[]>={payment_tenders:['cash','edc','qris','bank_transfer','e_wallet','virtual_account'],payment_statuses:['pending','authorized','paid','failed','expired','unknown','reversed','refund_pending','refunded'],sale_statuses:['pending_payment','paid','cancelled','reversal_pending','reversed'],payment_states:['pending','authorized','paid','unknown','failed','expired','reversed','refund_pending','refunded'],cashier_session_statuses:['open','closed']};
  const enumErrors=Object.entries(requiredEnums).flatMap(([name,values])=>!Array.isArray(enums?.[name])||values.some(v=>!(enums?.[name] as unknown[]).includes(v))?[name]:[]);
  const retry=c.retry_policy as Record<string,unknown>|undefined;
  const retryOk=retry?.reuse_idempotency_key_after_timeout===true&&retry?.never_generate_new_key_for_ambiguous_request===true&&retry?.payload_mismatch_is_terminal===true&&retry?.payment_must_not_be_replayed_with_modified_payload===true;
  if(missing.length||missingCaps.length||modelErrors.length||enumErrors.length||!retryOk)throw new CoreError(`Kontrak BCM belum lengkap: ${[...missing,...missingCaps,...modelErrors.map(x=>`read_model:${x}`),...enumErrors.map(x=>`enum:${x}`),...(!retryOk?['retry_policy']:[])].join(', ')}`,'BCM_CAPABILITY_MISMATCH');
  return c as unknown as PosContract;
}
export function validateLines(lines:SaleLineInput[]){
  if(!lines.length||lines.length>50)throw new CoreError('Transaksi harus berisi 1–50 SKU.');
  const ids=new Set<string>();
  for(const l of lines){
    if(!l.variant_id||ids.has(l.variant_id))throw new CoreError('SKU kosong atau duplikat. Gabungkan SKU yang sama.');
    ids.add(l.variant_id);
    if(!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>100)throw new CoreError('Jumlah harus bilangan bulat 1–100.');
    if(!Number.isFinite(l.discount_amount)||l.discount_amount<0)throw new CoreError('Diskon tidak valid.');
  }
}
export async function createDraft(client:SupabaseClient,input:{outletId:string;sessionId:string;clientTransactionId:string;idempotencyKey:string;lines:SaleLineInput[]}){
  validateLines(input.lines);
  // A NEW draft also returns amount_due/subtotal/...; a REPLAYED draft returns only status, sale_id, replayed,
  // payment_state and transaction_number. Never rely on amount_due here: read the sale back (readSaleSnapshot).
  return rpc<{sale_id:string;transaction_number:string;status:string;payment_state:string;replayed:boolean;amount_due?:number;subtotal?:number;discount_total?:number}>(client,'create_sale_draft_pos',{
    p_outlet_id:input.outletId,p_client_transaction_id:input.clientTransactionId,p_idempotency_key:input.idempotencyKey,
    p_lines:input.lines,p_cashier_session_id:input.sessionId
  });
}
export async function recordPayment(client:SupabaseClient,input:{saleId:string;tender:Tender;amount:number;status:'paid'|'pending'|'unknown';idempotencyKey:string;providerReference?:string|null;evidencePath?:string|null;verificationSource?:string|null}){
  return rpc<{sale_id:string;payment_id:string;verified_total:number;amount_due:number;payment_state:string;replayed:boolean}>(client,'record_sale_payment',{
    p_sale_id:input.saleId,p_tender_type:input.tender,p_amount:input.amount,p_status:input.status,
    p_idempotency_key:input.idempotencyKey,p_provider_name:null,p_provider_reference:input.providerReference??null,
    p_evidence_path:input.evidencePath??null,p_verification_source:input.verificationSource??null
  });
}
export async function finalizeSale(client:SupabaseClient,saleId:string){
  const result=await rpc<{sale_id:string;status:string;replayed:boolean}>(client,'finalize_paid_sale',{p_sale_id:saleId});
  if(result.status!=='paid')throw new CoreError('BCM belum mengonfirmasi status transaksi PAID.','BCM_FINALIZATION_UNCONFIRMED');
  return result;
}
