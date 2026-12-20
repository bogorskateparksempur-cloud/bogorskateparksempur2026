import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { AlertTriangle, Barcode, Banknote, CheckCircle2, CircleUserRound, CreditCard, LogOut, Minus, Plus, Printer, RefreshCw, Search, ShoppingBag, Store, WifiOff, X } from 'lucide-react';
import { supabase, isSupabaseConfigured } from './lib/supabase';
import { createDraft, finalizeSale, handshake, recordPayment, rpc, type Tender } from './lib/bcmContract';
import { assertPendingAttemptScope } from './lib/pendingAttemptGuard.mjs';
import { validatePaymentEvidence, normalizeProviderReference } from './lib/paymentEvidenceValidation.mjs';
import { readLocalStorage, writeLocalStorage, removeLocalStorage } from './lib/safeLocalStorage.mjs';
import type { Balance, CartLine, Outlet, Price, ProductVariant, Session } from './types';
import { EMPTY_OPERATIONAL_SUMMARY, type OperationalSalesSummary } from './lib/operationalSalesSummary.mjs';
import { loadCatalog, loadOutletState } from './lib/coreReadModels.mjs';
import { prepareSaleForPayment, takePayment } from './lib/checkoutFlow.mjs';

const money=(n:number)=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(n);
const escapeHtml=(value:string)=>value.replace(/[&<>\"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[char]||char));
const bcmApi={createDraft,recordPayment,finalizeSale};
type SaleRow={id:string;transaction_number:string;status:string;payment_state:string;amount_due:number|string;created_at:string};
type PersistedAttempt={version:1;userId:string;outletId:string;draftKey:string;clientTransactionId:string;paymentKey:string;saleId:string;transactionNumber:string;total:number;cart:CartLine[];receiptLines:ReceiptSnapshot['lines'];tender:Tender;cashReceived:string;providerReference:string;evidencePath:string};
const PENDING_ATTEMPT_STORAGE_KEY='bcm-pos-pending-attempt-v1';
type ReceiptSnapshot={saleId:string;transactionNumber:string;outletName:string;cashier:string;createdAt:string;lines:{name:string;variant:string;brand:string;quantity:number;unitPrice:number;lineTotal:number}[];total:number;tender:string;cashReceived:number;change:number;printCount:number};
type PrinterProfile='epson_tm_t82x'|'xprinter_escpos'|'generic_escpos';
type PrinterConnection='usb'|'lan'|'bluetooth'|'system';
type PrinterSettings={profile:PrinterProfile;connection:PrinterConnection;paper:'58'|'80';name:string;ip:string;port:string;bridgeUrl:string;bridgeToken:string;};
const defaultPrinter:PrinterSettings={profile:'epson_tm_t82x',connection:'usb',paper:'80',name:'',ip:'',port:'9100',bridgeUrl:'http://127.0.0.1:18181',bridgeToken:''};
function readPrinterSettings():PrinterSettings{try{const raw=readLocalStorage('bcm-pos-printer-settings');if(raw){const value=JSON.parse(raw) as Partial<PrinterSettings>;const settings={...defaultPrinter,...value,bridgeToken:''};writeLocalStorage('bcm-pos-printer-settings',JSON.stringify(settings));return settings;}}catch{}return defaultPrinter;}
const tenders:{id:Tender;label:string}[]=[{id:'cash',label:'Tunai'},{id:'bank_transfer',label:'Transfer'},{id:'qris',label:'QRIS'},{id:'edc',label:'EDC'},{id:'e_wallet',label:'E-Wallet'},{id:'virtual_account',label:'Virtual Account'}];

export default function App(){
 const [user,setUser]=useState<{id:string;email?:string} | null>(null);
 const [email,setEmail]=useState(''); const [password,setPassword]=useState('');
 const [busy,setBusy]=useState(false); const [loading,setLoading]=useState(false);
 const [error,setError]=useState(''); const [notice,setNotice]=useState('');
 const [online,setOnline]=useState(navigator.onLine);
 const [contract,setContract]=useState<{schema_revision:number;server_release?:string}|null>(null);
 const [outlets,setOutlets]=useState<Outlet[]>([]); const [outletId,setOutletId]=useState('');
 const [variants,setVariants]=useState<ProductVariant[]>([]); const [prices,setPrices]=useState<Price[]>([]);
 const [balances,setBalances]=useState<Balance[]>([]); const [session,setSession]=useState<Session|null>(null);
 const [openingCash,setOpeningCash]=useState(''); const [closingCash,setClosingCash]=useState('');
 const [search,setSearch]=useState(''); const [category,setCategory]=useState('Semua'); const [selectedBrand,setSelectedBrand]=useState('Semua Brand');
 const [cart,setCart]=useState<CartLine[]>([]); const [tender,setTender]=useState<Tender>('cash');
 const [cashReceived,setCashReceived]=useState('');
 const [providerReference,setProviderReference]=useState('');
 const [paymentEvidence,setPaymentEvidence]=useState<File|null>(null);
 const [uploadedEvidencePath,setUploadedEvidencePath]=useState('');
 const [sales,setSales]=useState<SaleRow[]>([]);
 const [dailySummary,setDailySummary]=useState<OperationalSalesSummary>(EMPTY_OPERATIONAL_SUMMARY);
 const [lastSyncAt,setLastSyncAt]=useState<Date|null>(null);
 const [pendingSaleId,setPendingSaleId]=useState('');
 const [hasPendingAttempt,setHasPendingAttempt]=useState(false);
 const [pendingTransactionNumber,setPendingTransactionNumber]=useState('');
 const [receipt,setReceipt]=useState<ReceiptSnapshot|null>(null);
 const [printerSettings,setPrinterSettings]=useState<PrinterSettings>(readPrinterSettings);
 const [printerSettingsOpen,setPrinterSettingsOpen]=useState(false);
 const [bridgeStatus,setBridgeStatus]=useState<'unknown'|'connected'|'disconnected'>('unknown');
 const [bridgeBusy,setBridgeBusy]=useState(false);
 const [paperSize,setPaperSize]=useState<'58'|'80'>(readPrinterSettings().paper);
 const [draftKey,setDraftKey]=useState<string>(()=>crypto.randomUUID());
 const [clientTransactionId,setClientTransactionId]=useState<string>(()=>crypto.randomUUID());
 const [paymentKey,setPaymentKey]=useState<string>(()=>crypto.randomUUID());
 const [pendingTotal,setPendingTotal]=useState(0);
 const [pendingReceiptLines,setPendingReceiptLines]=useState<ReceiptSnapshot['lines']>([]);
 const restoredAttemptScope=useRef('');

 const clearTransaction=()=>{removeLocalStorage(PENDING_ATTEMPT_STORAGE_KEY);setHasPendingAttempt(false);setCart([]);setCashReceived('');setProviderReference('');setPaymentEvidence(null);setUploadedEvidencePath('');setPendingSaleId('');setPendingTransactionNumber('');setPendingTotal(0);setPendingReceiptLines([]);setTender('cash');setDraftKey(crypto.randomUUID());setClientTransactionId(crypto.randomUUID());setPaymentKey(crypto.randomUUID());};
 const persistAttempt=(overrides:Partial<PersistedAttempt>={})=>{if(!user||!outletId)return;try{const existing=readLocalStorage(PENDING_ATTEMPT_STORAGE_KEY);assertPendingAttemptScope(existing,user.id,outletId);const attempt:PersistedAttempt={version:1,userId:user.id,outletId,draftKey,clientTransactionId,paymentKey,saleId:pendingSaleId,transactionNumber:pendingTransactionNumber,total:pendingTotal||total,cart,receiptLines:pendingReceiptLines,tender,cashReceived,providerReference,evidencePath:uploadedEvidencePath,...overrides};writeLocalStorage(PENDING_ATTEMPT_STORAGE_KEY,JSON.stringify(attempt));setHasPendingAttempt(true);}catch(e){setError(e instanceof Error?e.message:'Pemulihan transaksi tidak dapat disimpan.');throw new Error('Pemulihan transaksi tidak dapat dipastikan tersimpan. Transaksi baru dibatalkan demi keamanan.');}};

 async function uploadPaymentEvidence(file:File,saleId:string){
   if(!supabase||!user)throw new Error('Sesi pengguna tidak tersedia.');
   const validated=await validatePaymentEvidence(file);
   const {data:profile,error:profileError}=await supabase.from('user_profiles').select('organization_id').eq('user_id',user.id).single();
   if(profileError||!profile?.organization_id)throw new Error('Organisasi akun tidak ditemukan.');
   const path=`${profile.organization_id}/sale-payment/${saleId}/${paymentKey}.${validated.extension}`;
   const {error:uploadError}=await supabase.storage.from('financial-evidence').upload(path,file,{upsert:false,contentType:validated.contentType});
   if(uploadError)throw uploadError;
   return path;
 }

 const loadBase=useCallback(async(quiet=false)=>{
   if(!supabase||!user)return;
   if(!quiet)setLoading(true);if(!quiet)setError('');
   try{
     const c=await handshake(supabase);setContract({schema_revision:c.schema_revision,server_release:c.server_release});
     // Every list is read page by page and verified against the server's exact row count; prices come from the
     // variant_active_prices read model (see lib/coreReadModels.mjs). A partial list throws instead of rendering.
     const catalog=await loadCatalog(supabase);
     setOutlets([catalog.store]);setVariants(catalog.variants);setPrices(catalog.prices);
     setOutletId(catalog.store.id);
   }catch(e){if(!quiet){setOutlets([]);setOutletId('');setSession(null);}setError(e instanceof Error?e.message:'Gagal memuat data BCM.');}
   finally{if(!quiet)setLoading(false);}
 },[user,outletId]);

 const loadOutlet=useCallback(async(quiet=false)=>{
   if(!supabase||!user||!outletId)return;
   if(!quiet)setLoading(true);
   try{
     // Today's summary is computed by BCM Core (get_pos_operational_sales_summary); the POS never re-derives it.
     const state=await loadOutletState(supabase,{outletId,userId:user.id});
     setBalances(state.balances as Balance[]);setSession(state.session);setSales(state.sales as SaleRow[]);
     setDailySummary(state.summary);setLastSyncAt(new Date());
   }catch(e){setError(e instanceof Error?e.message:'Gagal memuat data outlet.');}
   finally{if(!quiet)setLoading(false);}
 },[user,outletId]);

 useEffect(()=>{
   if(!supabase)return;
   supabase.auth.getSession().then(({data})=>setUser(data.session?.user?{id:data.session.user.id,email:data.session.user.email}:null));
   const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,s)=>setUser(s?.user?{id:s.user.id,email:s.user.email}:null));
   return()=>subscription.unsubscribe();
 },[]);
 useEffect(()=>{if(user)void loadBase();else{setContract(null);setOutlets([]);setVariants([]);setPrices([]);setBalances([]);setSession(null);}},[user,loadBase]);
 useEffect(()=>{setDailySummary(EMPTY_OPERATIONAL_SUMMARY);setLastSyncAt(null);setSales([]);setBalances([]);setSession(null);},[user?.id]);
 useEffect(()=>{if(user&&outletId)void loadOutlet();},[user,outletId,loadOutlet]);
 useEffect(()=>{const on=()=>setOnline(navigator.onLine);window.addEventListener('online',on);window.addEventListener('offline',on);return()=>{window.removeEventListener('online',on);window.removeEventListener('offline',on);};},[]);
 useEffect(()=>{
   if(!user||!outletId||!online)return;
   // The POS reads the same Core ledger as Management. Polling is the reliable
   // fallback even when Supabase Realtime publication is not enabled for a view.
   const stockAndSales=window.setInterval(()=>{void loadOutlet(true);},10000);
   const catalogAndPrices=window.setInterval(()=>{void loadBase(true);},60000);
   let refreshTimer:number|undefined;
   const refreshFromCore=()=>{if(refreshTimer)window.clearTimeout(refreshTimer);refreshTimer=window.setTimeout(()=>{void loadOutlet(true);void loadBase(true);},350);};
   const channel=supabase?.channel(`bcm-pos-live-${user.id}-${outletId}`);
   if(channel){
     for(const table of ['sales','sale_payments','sale_lines','stock_ledger','product_prices','products','product_variants','brand_contracts']){
       channel.on('postgres_changes',{event:'*',schema:'public',table},refreshFromCore);
     }
     channel.subscribe();
   }
   return()=>{window.clearInterval(stockAndSales);window.clearInterval(catalogAndPrices);if(refreshTimer)window.clearTimeout(refreshTimer);if(channel)void supabase?.removeChannel(channel);};
 },[user,outletId,online,loadOutlet,loadBase]);
 useEffect(()=>{
   if(!user||!outletId)return;
   const scope=`${user.id}:${outletId}`;if(restoredAttemptScope.current===scope)return;restoredAttemptScope.current=scope;
   try{
     const raw=readLocalStorage(PENDING_ATTEMPT_STORAGE_KEY);if(!raw)return;
     const saved=JSON.parse(raw) as PersistedAttempt;
     if(saved.version!==1||saved.userId!==user.id||saved.outletId!==outletId)return;
     if(!saved.draftKey||!saved.clientTransactionId||!saved.paymentKey||!Array.isArray(saved.cart)||!saved.cart.length||!Number.isFinite(saved.total)||saved.total<=0)throw new Error('Data pemulihan transaksi tidak lengkap.');
     setHasPendingAttempt(true);setCart(saved.cart);setDraftKey(saved.draftKey);setClientTransactionId(saved.clientTransactionId);setPaymentKey(saved.paymentKey);setPendingSaleId(saved.saleId||'');setPendingTransactionNumber(saved.transactionNumber||'');setPendingTotal(saved.total);setPendingReceiptLines(saved.receiptLines||[]);setTender(saved.tender||'cash');setCashReceived(saved.cashReceived||'');setProviderReference(saved.providerReference||'');setUploadedEvidencePath(saved.evidencePath||'');
     setNotice(`Transaksi tertunda ${saved.transactionNumber||'(nomor menunggu konfirmasi)'} dipulihkan. Lanjutkan transaksi yang sama; jangan membuat transaksi baru.`);
   }catch(e){setError(e instanceof Error?`Pemulihan transaksi gagal: ${e.message}`:'Pemulihan transaksi gagal.');}
 },[user,outletId]);
 useEffect(()=>{try{const {bridgeToken,...safeSettings}=printerSettings;writeLocalStorage('bcm-pos-printer-settings',JSON.stringify({...safeSettings,bridgeToken:'',paper:paperSize}));}catch{setError('Pengaturan printer tidak dapat disimpan di browser perangkat ini.');}},[printerSettings,paperSize]);
 useEffect(()=>{
   if(!hasPendingAttempt)return;
   const warnBeforeLeaving=(event:BeforeUnloadEvent)=>{event.preventDefault();event.returnValue='';};
   window.addEventListener('beforeunload',warnBeforeLeaving);
   return()=>window.removeEventListener('beforeunload',warnBeforeLeaving);
 },[hasPendingAttempt]);

 const activeOutlet=outlets.find(o=>o.id===outletId);
 const syncFresh=Boolean(online&&lastSyncAt&&Date.now()-lastSyncAt.getTime()<25000);
 const priceByVariant=useMemo(()=>new Map(prices.map(p=>[p.variant_id,p] as const)),[prices]);
 const variantById=useMemo(()=>new Map(variants.map(v=>[v.id,v] as const)),[variants]);
 const priceFor=(variantId:string)=>priceByVariant.get(variantId);
 const stockFor=(variantId:string)=>Number(balances.find(b=>b.variant_id===variantId&&b.outlet_id===outletId)?.available_qty||0);
 const categories=['Semua',...Array.from(new Set(variants.map(v=>v.category||'Lainnya')))];
 const brandOptions=['Semua Brand',...Array.from(new Set(variants.map(v=>v.brand_name))).sort((a,b)=>a.localeCompare(b,'id'))];
 const filtered=variants.filter(v=>(selectedBrand==='Semua Brand'||v.brand_name===selectedBrand)&&(category==='Semua'||(v.category||'Lainnya')===category)&&`${v.product_name} ${v.variant_name} ${v.sku} ${v.barcode||''} ${v.brand_name}`.toLowerCase().includes(search.toLowerCase()));
 const total=cart.reduce((s,l)=>s+(Number(priceFor(l.variant.id)?.selling_price)||0)*l.quantity,0);
 const payableTotal=hasPendingAttempt?(pendingTotal||total):total;
 const qty=cart.reduce((s,l)=>s+l.quantity,0);
 const changeQty=(id:string,delta:number)=>setCart(old=>old.map(l=>l.variant.id===id?{...l,quantity:Math.max(0,Math.min(l.quantity+delta,stockFor(id)))}:l).filter(l=>l.quantity>0));
 const add=(v:ProductVariant)=>{if(stockFor(v.id)<1){setError('Stok tersedia tidak mencukupi.');return;}setCart(old=>{const found=old.find(l=>l.variant.id===v.id);if(found)return old.map(l=>l.variant.id===v.id?{...l,quantity:Math.min(l.quantity+1,stockFor(v.id))}:l);return [...old,{variant:v,quantity:1}];});setError('');};

 async function signIn(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error)setError(error.message);setBusy(false);}
 async function signOut(){if(!supabase)return;if(hasPendingAttempt){setError('Ada transaksi BCM yang masih tertunda. Lanjutkan transaksi yang sama sampai hasilnya terkonfirmasi sebelum keluar, agar identitas idempotensi tidak hilang.');return;}
  // Local scope: end only THIS terminal's session. The default (global) scope would also revoke the same user's session in BCM CORE,
  // because both applications share one Supabase Auth project.
  const {error:signOutError}=await supabase.auth.signOut({scope:'local'});
  if(signOutError){setError(`Keluar gagal: ${signOutError.message||'muat ulang halaman lalu coba lagi.'}`);return;}
  setUser(null);}
 async function openShift(e:FormEvent){e.preventDefault();if(!supabase)return;setBusy(true);setError('');try{const amount=Number(openingCash);if(!Number.isFinite(amount)||amount<0)throw new Error('Kas awal harus angka nol atau lebih.');await rpc(supabase,'open_cashier_session',{p_outlet_id:outletId,p_opening_cash:amount,p_opening_note:null});setOpeningCash('');setNotice('Shift berhasil dibuka.');await loadOutlet();}catch(err){setError(err instanceof Error?err.message:'Shift gagal dibuka.');}finally{setBusy(false);}}
 async function closeShift(e:FormEvent){e.preventDefault();if(!supabase||!session)return;setBusy(true);setError('');try{const amount=Number(closingCash);if(!Number.isFinite(amount)||amount<0)throw new Error('Kas fisik akhir harus angka nol atau lebih.');const result=await rpc<{expected_cash:number;closing_cash:number;cash_variance:number}>(supabase,'close_cashier_session',{p_session_id:session.id,p_closing_cash:amount,p_closing_note:null});setNotice(`Shift ditutup. Ekspektasi ${money(Number(result.expected_cash))}; fisik ${money(Number(result.closing_cash))}; selisih ${money(Number(result.cash_variance))}.`);setClosingCash('');await loadOutlet();}catch(err){setError(err instanceof Error?err.message:'Shift gagal ditutup.');}finally{setBusy(false);}}

 async function testPrinterBridge(){
   setBridgeBusy(true);setBridgeStatus('unknown');setError('');
   try{
     const base=printerSettings.bridgeUrl.trim().replace(/\/+$/,'');
     if(!base||!printerSettings.bridgeToken.trim())throw new Error('URL dan token bridge wajib diisi.');
     const response=await fetch(`${base}/health`,{headers:{Authorization:`Bearer ${printerSettings.bridgeToken.trim()}`}});
     const data=await response.json();
     if(!response.ok||!data.ok)throw new Error(data.error||'Bridge tidak merespons.');
     setBridgeStatus('connected');setNotice('Printer bridge tersambung. Printer fisik belum diuji; lanjutkan dengan Cetak tes langsung.');
   }catch(err){
     setBridgeStatus('disconnected');
     setError(err instanceof Error?err.message:'Tidak dapat menghubungi printer bridge.');
   }finally{setBridgeBusy(false);}
 }

 async function sendReceiptToBridge(snapshot:ReceiptSnapshot){
   const base=printerSettings.bridgeUrl.trim().replace(/\/+$/,'');
   if(!base||!printerSettings.bridgeToken.trim())throw new Error('URL dan token printer bridge belum diatur.');
   if(!printerSettings.ip.trim())throw new Error('IP printer LAN belum diisi.');
   const response=await fetch(`${base}/print`,{
     method:'POST',
     headers:{'Content-Type':'application/json',Authorization:`Bearer ${printerSettings.bridgeToken.trim()}`},
     body:JSON.stringify({
       printerIp:printerSettings.ip.trim(),port:Number(printerSettings.port)||9100,paper:paperSize,
       receipt:{transactionNumber:snapshot.transactionNumber,outletName:snapshot.outletName,cashier:snapshot.cashier,
         createdAt:new Date(snapshot.createdAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'}),
         lines:snapshot.lines.map(line=>({name:line.name,brand:line.brand,variant:line.variant,quantity:line.quantity,unitPrice:line.unitPrice,lineTotal:line.lineTotal})),
         total:snapshot.total,tender:snapshot.tender,cashReceived:snapshot.cashReceived,change:snapshot.change}
     })
   });
   const data=await response.json();
   if(!response.ok||!data.ok)throw new Error(data.error||'Bridge gagal mengirim struk ke printer.');
   return data.message as string;
 }

 async function printBridgeTestReceipt(){
   setBridgeBusy(true);setError('');
   try{
     const now=new Date().toISOString();
     await sendReceiptToBridge({saleId:'TEST',transactionNumber:'BCM-TEST-PRINT',outletName:activeOutlet?.name||'BCM Outlet',cashier:user?.email||'Kasir',createdAt:now,lines:[{name:'Produk Uji Printer',variant:'Reguler',brand:'BCM',quantity:1,unitPrice:350000,lineTotal:350000}],total:350000,tender:'Tunai',cashReceived:400000,change:50000,printCount:0});
     setNotice('Struk percobaan berhasil dikirim melalui bridge. Tidak ada transaksi penjualan yang dibuat.');
   }catch(err){setError(err instanceof Error?err.message:'Cetak percobaan melalui bridge gagal.');}
   finally{setBridgeBusy(false);}
 }

 function printTestReceipt(){
   const win=window.open('','_blank','width=420,height=700');
   if(!win){setError('Popup diblokir. Izinkan popup untuk mencetak struk percobaan.');return;}
   const width=paperSize==='58'?'58mm':'80mm';
   const profile=printerSettings.profile==='epson_tm_t82x'?'Epson TM-T82X / ESC-POS':printerSettings.profile==='xprinter_escpos'?'Xprinter / ESC-POS':'Generic ESC/POS';
   win.document.write(`<!doctype html><html><head><title>BCM POS - Test Print</title><style>@page{size:${width} auto;margin:0}body{width:${width};margin:0;padding:4mm;box-sizing:border-box;font:10px/1.4 monospace;color:#111}center{margin-bottom:8px}hr{border:0;border-top:1px dashed #333;margin:8px 0}.muted{font-size:9px}</style></head><body><center><b>BOGOR COLLECTIVE MARKET</b><br>BCM POS - TEST PRINT<br><span class="muted">${profile}</span></center><hr><b>TES KONEKSI PRINTER</b><br>Profil: ${profile}<br>Lebar kertas: ${width}<br>Metode koneksi: ${printerSettings.connection.toUpperCase()}<br>Nama printer: ${escapeHtml(printerSettings.name||'Pilih di dialog cetak')}<hr>ABCDEFGHIJKLMNOPQRSTUVWXYZ<br>0123456789<br>--------------------------------<br><b>TEST TOTAL</b><br>Subtotal: Rp350.000<br>Tunai: Rp400.000<br>Kembalian: Rp50.000<hr><center>Jika teks terbaca dan posisi rapi,<br>printer siap digunakan melalui driver/layanan cetak perangkat.</center><script>window.onload=()=>{window.focus();window.print()}</script></body></html>`);
   win.document.close();
 }

 async function printReceipt(){
   if(!supabase||!receipt)return;
   let reason:string|null=null;
   if(receipt.printCount>0){
     const entered=window.prompt('Alasan cetak ulang struk (minimal 8 karakter):');
     if(entered===null)return;
     reason=entered.trim();
     if(reason.length<8){setError('Alasan cetak ulang minimal 8 karakter.');return;}
   }
   // Validate the selected output route before writing the central print-attempt audit.
   if(printerSettings.connection==='lan'&&(!printerSettings.ip.trim()||!printerSettings.bridgeToken.trim()||!printerSettings.bridgeUrl.trim())){
     setError('Mode LAN dipilih. Lengkapi IP printer, URL bridge, dan token sebelum mencatat percobaan cetak.');return;
   }
   setBusy(true);setError('');
   try{
     const audit=await rpc<{event_id:string;is_reprint:boolean;print_count:number}>(supabase,'record_sale_receipt_print',{p_sale_id:receipt.saleId,p_reprint_reason:reason});
     setReceipt(old=>old?{...old,printCount:Number(audit.print_count)||old.printCount+1}:old);
     if(printerSettings.connection==='lan'){
       if(!printerSettings.ip.trim()||!printerSettings.bridgeToken.trim())throw new Error('Mode LAN dipilih. Lengkapi IP printer dan token bridge terlebih dahulu.');
       const message=await sendReceiptToBridge(receipt);
       setNotice(message);
     }else{
       // USB/Bluetooth/system printer fallback through the installed OS print service.
       window.setTimeout(()=>window.print(),80);
     }
   }catch(err){setError(err instanceof Error?err.message:'Audit cetak struk gagal.');}
   finally{setBusy(false);}
 }

 async function checkout(){
   if(!supabase||!session||!cart.length)return;
   setBusy(true);setError('');setNotice('');
   try{
     const isCash=tender==='cash';
     // Validate cash received BEFORE creating a server-side draft, so an
     // insufficient tender never leaves an unnecessary pending sale behind.
     const amount=hasPendingAttempt?(pendingTotal||total):total;
     if(isCash){
       const received=Number(cashReceived);
       if(!cashReceived||!Number.isFinite(received)||received<amount)
         throw new Error(`Uang diterima belum mencukupi. Kekurangan ${money(Math.max(0,amount-(Number(cashReceived)||0)))}.`);
     }
     const lines=cart.map(l=>({variant_id:l.variant.id,quantity:l.quantity,discount_amount:0,discount_approval_id:null}));
     // Provisional lines from the terminal's own prices: only used to persist the attempt before the draft exists.
     // The receipt itself is always built from the server's sale_lines (see decideSalePayment below).
     const provisionalLines=cart.map(l=>({name:l.variant.product_name,variant:l.variant.variant_name,brand:l.variant.brand_name,quantity:l.quantity,unitPrice:Number(priceFor(l.variant.id)?.selling_price)||0,lineTotal:(Number(priceFor(l.variant.id)?.selling_price)||0)*l.quantity}));
     // SERVER AUTHORITY: BCM Core prices the draft from ITS current prices, so its amount_due can differ from the total
     // this terminal quoted (a price changed in BCM Management after the catalogue was loaded). Never record a payment
     // for a stale total: a smaller payment leaves a sale that can neither be finalized nor cancelled and that blocks
     // closing the shift; a larger one is refused. prepareSaleForPayment reads what the server holds and decides; the
     // payment amount can only come from its "pay" verdict (see lib/checkoutFlow.mjs).
     const {saleId,transactionNumber,verdict}=await prepareSaleForPayment({
       client:supabase,api:bcmApi,outletId,sessionId:session.id,lines,keys:{clientTransactionId,draftKey},
       pendingSale:pendingSaleId?{saleId:pendingSaleId,transactionNumber:pendingTransactionNumber}:null,
       expectedAmount:amount,cartVariantIds:cart.map(l=>l.variant.id),variantById,
       onBeforeDraft:()=>persistAttempt({cart,receiptLines:provisionalLines,total:amount,tender,cashReceived,providerReference,evidencePath:uploadedEvidencePath}),
       onDraftCreated:({saleId:newSaleId,transactionNumber:newNumber})=>{setPendingSaleId(newSaleId);setPendingTransactionNumber(newNumber);setPendingTotal(amount);setPendingReceiptLines(provisionalLines);persistAttempt({saleId:newSaleId,transactionNumber:newNumber,total:amount,receiptLines:provisionalLines,cart,tender,cashReceived,providerReference,evidencePath:uploadedEvidencePath});},
     });
     if(verdict.decision==='cancelled'){
       clearTransaction();
       setNotice(`Transaksi ${transactionNumber||''} sudah dibatalkan di BCM. Keranjang dikosongkan; buat transaksi baru bila pelanggan masih ingin membeli.`);
       await loadOutlet();return;
     }
     if(verdict.decision==='blocked')throw new Error(verdict.reason);
     if(verdict.decision==='price_changed'){
       // Record NOTHING. Keep the same draft (same idempotency keys), show the server's total and lines.
       setPendingTotal(verdict.server);setPendingReceiptLines(verdict.lines);
       persistAttempt({saleId,transactionNumber:transactionNumber??undefined,total:verdict.server,receiptLines:verdict.lines});
       setNotice(`Harga berubah di BCM Core. Total yang benar ${money(verdict.server)} (semula ${money(amount)}). Belum ada pembayaran yang dicatat. Sampaikan ke pelanggan, lalu ${isCash?'terima uang sesuai total baru dan tekan bayar lagi':'ulangi pembayaran sesuai total baru'}.`);
       void loadBase(true);return;
     }
     const receiptLines=verdict.lines;
     setPendingTotal(verdict.amount);setPendingReceiptLines(receiptLines);
     let evidencePath=uploadedEvidencePath;
     if(!isCash&&paymentEvidence&&!evidencePath){evidencePath=await uploadPaymentEvidence(paymentEvidence,saleId);setUploadedEvidencePath(evidencePath);}
     persistAttempt({saleId,transactionNumber:transactionNumber??undefined,total:verdict.amount,receiptLines,evidencePath});
     await takePayment({client:supabase,api:bcmApi,saleId,tender,verdict,paymentKey,providerReference:normalizeProviderReference(providerReference),evidencePath:evidencePath||null});
     if(isCash){
       const change=Number(cashReceived)-verdict.amount;
       setReceipt({saleId,transactionNumber:transactionNumber||'BCM-'+saleId.slice(0,8).toUpperCase(),outletName:activeOutlet?.name||'BCM Outlet',cashier:user?.email||'Kasir',createdAt:new Date().toISOString(),lines:receiptLines,total:verdict.amount,tender:'Tunai',cashReceived:Number(cashReceived),change,printCount:0});
       setNotice(`Transaksi berhasil dan dikonfirmasi PAID oleh BCM. Kembalian ${money(change)}. Struk siap dicetak.`);
     }else{
       setNotice(`Pembayaran ${tender.toUpperCase()} tercatat sebagai BELUM TERVERIFIKASI. Bukti${evidencePath?' berhasil diunggah':' belum dilampirkan'}; tim berwenang harus mencocokkan dengan mutasi bank/merchant/EDC di BCM pusat sebelum transaksi dinyatakan lunas.`);
     }
     clearTransaction();await loadOutlet();
   }catch(err){
     const msg=err instanceof Error?err.message:'Transaksi gagal diproses.';
     setError(`${msg} Jika terjadi timeout, coba ulangi dengan transaksi yang sama; identitas idempotensi dipertahankan selama halaman ini tidak dimuat ulang.`);
   }finally{setBusy(false);}
 }

 if(!isSupabaseConfigured)return <div className="centerpage"><div className="loginbox"><div className="logo">BCM <span>POS</span></div><h1>Hubungkan BCM Core</h1><p>Isi URL Supabase dan anon/publishable key pada file <code>.env</code>. Jangan pernah memasukkan service_role key ke aplikasi browser.</p><div className="alert"><AlertTriangle size={18}/> Konfigurasi backend belum tersedia.</div></div></div>;
 if(!user)return <div className="centerpage"><form className="loginbox" onSubmit={signIn}><div className="logo">BCM <span>POS</span></div><div className="eyebrow">CASHIER ACCESS</div><h1>Masuk ke kasir</h1><p>Gunakan akun BCM yang memiliki izin <b>sales.operate</b>.</p>{error&&<div className="alert"><AlertTriangle size={17}/>{error}</div>}<label>Email akun BCM</label><input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="nama@bcm.id"/><label>Password</label><input type="password" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Password akun BCM"/><button className="primary full" disabled={busy}>{busy?'Memproses…':'Masuk'}</button><small>Login memakai Supabase Auth dari proyek BCM pusat.</small></form></div>;

 return <div className="app">
  <header className="topbar"><div className="logo">BCM <span>POS</span></div><div className="topright"><div className="status"><i className={online?'green':'red'}/>{online?'Online':'Offline'}</div><button className="iconbtn printer-top-btn" title="Pengaturan printer" aria-label="Pengaturan printer" onClick={()=>setPrinterSettingsOpen(true)}><Printer size={17}/></button><div className="outletpick"><Store size={16}/><span>{activeOutlet?.name||'BCM — Satu Toko'}</span></div><div className="userpill"><CircleUserRound size={17}/>{user.email||'Kasir'}</div><button className="iconbtn" title="Keluar" onClick={signOut}><LogOut size={17}/></button></div></header>
  <main className="main">
   <div className="heading"><div><div className="eyebrow">BCM MANAGEMENT SYSTEM · POS TERMINAL</div><h1>Kasir</h1><p>{activeOutlet?`${activeOutlet.name} · ${activeOutlet.code}`:'Toko BCM belum terhubung'}</p></div><div className="corebadge"><CheckCircle2 size={16}/> Core {contract?.server_release||'—'} · Schema {contract?.schema_revision||'—'}</div></div>
   {error&&<div className="alert"><AlertTriangle size={17}/><span>{error}</span><button onClick={()=>setError('')}>Tutup</button></div>}
   {notice&&<div className="success"><CheckCircle2 size={17}/><span>{notice}</span><button onClick={()=>setNotice('')}>Tutup</button></div>}
   {!online&&<div className="alert"><WifiOff size={17}/> Koneksi terputus. Checkout, pembayaran, dan perubahan stok tidak tersedia saat offline. Data yang terlihat adalah sinkronisasi terakhir.</div>}
   {outlets.length>0&&<section className="daily-ops" aria-label="Ringkasan operasional hari ini"><div className="daily-ops-head"><div><span>RINGKASAN OPERASIONAL</span><h2>Penjualan hari ini</h2></div><div className="sync-meta"><span className={syncFresh?'sync-dot':'sync-dot stale'}/>{syncFresh?'Data terkini':lastSyncAt?`Terakhir ${lastSyncAt.toLocaleTimeString('id-ID',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'})}`:'Menunggu sinkronisasi'}</div></div><div className="daily-ops-grid"><article><small>Penjualan terbayar</small><strong>{money(dailySummary.grossSales)}</strong></article><article><small>Transaksi selesai</small><strong>{dailySummary.transactionCount.toLocaleString('id-ID')}</strong></article><article><small>Unit terjual</small><strong>{dailySummary.unitsSold.toLocaleString('id-ID')}</strong></article></div>{!dailySummary.paymentTotalsReconciled&&<div className="alert" role="alert"><AlertTriangle size={16}/> Total pembayaran terverifikasi tidak cocok dengan total transaksi selesai. Hentikan rekonsiliasi mandiri dan minta pemeriksaan BCM Management.</div>}<div className="tender-summary"><span>Pembayaran terverifikasi</span>{dailySummary.paymentBreakdown.length?dailySummary.paymentBreakdown.map(item=><b key={item.tender}>{item.label} <strong>{money(item.amount)}</strong></b>):<small>Belum ada pembayaran terverifikasi hari ini.</small>}</div><p>Angka berasal dari ledger transaksi, pembayaran, dan item BCM Core; cakupannya mengikuti izin akun. Laba, margin, settlement, dan jurnal hanya dikelola di BCM Management.</p></section>}
   {!outlets.length?<div className="emptyblock">Toko tunggal BCM belum aktif atau akun kasir belum memiliki akses. Periksa konfigurasi toko dan izin di BCM Core.</div>:!session?<section className="shiftstart"><div className="shifticon"><Banknote size={25}/></div><div><h2>Shift belum dibuka</h2><p>Buka shift kasir terlebih dahulu untuk memulai transaksi di outlet ini.</p></div><form onSubmit={openShift}><label>Kas awal (Rp)</label><input inputMode="numeric" required value={openingCash} onChange={e=>setOpeningCash(e.target.value.replace(/[^0-9]/g,''))} placeholder="0"/><button className="primary" disabled={busy||!online}>{busy?'Memproses…':'Buka shift'}</button></form></section>:<div className="layout">
    <section className="catalog">
     <div className="catalogtop"><div><h2>Pilih produk</h2><small>Harga dan stok mengikuti data BCM pusat.</small></div><button className="refresh" onClick={()=>void loadBase().then(()=>loadOutlet())} disabled={loading}><RefreshCw size={15}/> Refresh</button></div>
     <div className="search"><Search size={18}/><input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'){const found=variants.find(v=>v.barcode===search||v.sku.toLowerCase()===search.toLowerCase());if(found)add(found);}}} placeholder="Cari nama, SKU, barcode…"/><Barcode size={19}/></div>
     <div className="brand-filter"><label htmlFor="brand-filter-select">Tampilkan Brand</label><select id="brand-filter-select" value={selectedBrand} onChange={e=>setSelectedBrand(e.target.value)} disabled={hasPendingAttempt}>{brandOptions.map(b=><option key={b} value={b}>{b}</option>)}</select></div>
     <div className="filters">{categories.map(c=><button key={c} className={category===c?'filter active':'filter'} onClick={()=>setCategory(c)}>{c}</button>)}</div>
     {loading?<div className="emptyblock">Memuat katalog BCM…</div>:<div className="products">{filtered.map(v=>{const price=priceFor(v.id);const stock=stockFor(v.id);return <button className="product" key={v.id} onClick={()=>add(v)} disabled={busy||hasPendingAttempt||!price||stock<=0}><div className="productpic">{v.category?.slice(0,1)||'B'}</div><div className="productdata"><small>{v.brand_name} · {v.sku}</small><b>{v.product_name}</b><span>{v.variant_name}</span><strong>{price?money(Number(price.selling_price)):'Harga tidak aktif'}</strong><em>{stock} tersedia</em></div><Plus className="addicon" size={18}/></button>;})}</div>}
    </section>
    <aside className="checkoutpanel">
     <div className="carthead"><div><h2>Keranjang</h2><small>{qty} item</small></div><button className="textbtn" disabled={hasPendingAttempt} onClick={()=>{setCart([]);setPendingTotal(0);setDraftKey(crypto.randomUUID());setClientTransactionId(crypto.randomUUID());setPaymentKey(crypto.randomUUID());}}>Kosongkan</button></div>
     {!cart.length?<div className="emptycart"><ShoppingBag size={29}/><b>Keranjang kosong</b><span>Pilih produk dari katalog.</span></div>:<div className="cartlines">{cart.map(l=><div className="cartline" key={l.variant.id}><div className="cartdesc"><b>{l.variant.product_name}</b><small>{l.variant.brand_name} · {l.variant.variant_name}</small><strong>{money((Number(priceFor(l.variant.id)?.selling_price)||0)*l.quantity)}</strong><div className="stepper"><button disabled={hasPendingAttempt} onClick={()=>changeQty(l.variant.id,-1)}><Minus size={13}/></button><span>{l.quantity}</span><button disabled={hasPendingAttempt} onClick={()=>changeQty(l.variant.id,1)}><Plus size={13}/></button></div></div></div>)}</div>}
     <div className="paybox"><div className="sumrow"><span>Subtotal</span><b>{money(payableTotal)}</b></div><div className="sumrow grand"><span>Total</span><b>{money(payableTotal)}</b></div><label>Metode pembayaran</label><div className="tenders">{tenders.map(t=><button key={t.id} disabled={hasPendingAttempt} className={tender===t.id?'tender selected':'tender'} onClick={()=>setTender(t.id)}>{t.id==='cash'?<Banknote size={16}/>:<CreditCard size={16}/>} {t.label}</button>)}</div>{tender==='cash'&&<div className="cashcalc"><label>Uang diterima (tunai fisik)</label><input inputMode="numeric" disabled={hasPendingAttempt} value={cashReceived} onChange={e=>setCashReceived(e.target.value.replace(/[^0-9]/g,''))} placeholder="Contoh: 400000"/><div className="cashmath"><div><span>Total belanja</span><b>{money(payableTotal)}</b></div><div><span>Uang diterima</span><b>{money(Number(cashReceived)||0)}</b></div>{cashReceived&&Number(cashReceived)<payableTotal?<div className="shortage"><span>Uang masih kurang</span><b>{money(payableTotal-Number(cashReceived))}</b></div>:<div className="change"><span>Kembalian</span><b>{money(cashReceived?Number(cashReceived)-payableTotal:0)}</b></div>}</div>{!cashReceived&&<small className="hint">Masukkan nominal uang pelanggan untuk menghitung kembalian otomatis.</small>}</div>}
      {tender!=='cash'&&<><div className="pendinghint">Uang dibayarkan langsung ke rekening/QRIS/mesin EDC BCM. POS hanya mencatat informasinya; status tetap BELUM TERVERIFIKASI sampai dicocokkan dengan catatan resmi.</div><label>Nomor referensi pembayaran (opsional)</label><input disabled={hasPendingAttempt} value={providerReference} onChange={e=>setProviderReference(e.target.value)} placeholder="No. referensi bank / QRIS / EDC"/><label>Foto / file bukti pembayaran (opsional)</label><input className="evidence-input" type="file" accept="image/jpeg,image/png,image/webp,application/pdf" disabled={hasPendingAttempt} onChange={e=>{setPaymentEvidence(e.target.files?.[0]||null);setUploadedEvidencePath('');}}/><small className="hint">JPG, PNG, WebP, atau PDF · Maks. 15 MB. Bukti pelanggan hanya lampiran, bukan konfirmasi lunas.</small></>}
      <button className="primary full" disabled={!cart.length||busy||!online||!session||payableTotal<=0||(tender==='cash'&&(!cashReceived||Number(cashReceived)<payableTotal))} onClick={()=>void checkout()}>{busy?'Memproses transaksi…':hasPendingAttempt?'Lanjutkan transaksi yang sama':`Proses ${money(payableTotal)}`}</button><small className="hint">Harga, stok, pembayaran, alokasi 85:15, dan jurnal diputuskan BCM Core.</small>
     </div>
    </aside>
   </div>}
   {session&&<section className="shiftbar"><div><b>Shift aktif</b><small>Dibuka {new Date(session.opened_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})} · Kas awal {money(Number(session.opening_cash))}</small></div><form onSubmit={closeShift}><input inputMode="numeric" required value={closingCash} onChange={e=>setClosingCash(e.target.value.replace(/[^0-9]/g,''))} placeholder="Kas fisik akhir"/><button className="secondary" disabled={busy||!online}>Tutup shift</button></form></section>}
   <section className="history"><div className="historyhead"><h2>Transaksi terbaru</h2><span>Data dari BCM pusat</span></div>{sales.length? sales.slice(0,8).map(s=><div className="sale" key={s.id}><div><b>{s.transaction_number}</b><small>{new Date(s.created_at).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})}</small></div><span className={`state ${s.status==='paid'?'paid':''}`}>{s.status} · {s.payment_state}</span><strong>{money(Number(s.amount_due))}</strong></div>):<p className="emptyhistory">Belum ada transaksi pada outlet ini.</p>}</section>
   <footer>BCM POS · Data penjualan dan stok tersinkron dari BCM Core · Akuntansi dikelola BCM Management</footer>
  </main>
  {printerSettingsOpen&&<div className="receipt-overlay no-print"><section className="printer-settings-dialog"><div className="receipt-toolbar"><div><b>Pengaturan printer kasir</b><small>Pengaturan ini disimpan pada perangkat kasir yang sedang digunakan.</small></div><button className="iconbtn-light" onClick={()=>setPrinterSettingsOpen(false)} aria-label="Tutup"><X size={18}/></button></div><div className="printer-config printer-config-modal"><label>Profil printer<select value={printerSettings.profile} onChange={e=>setPrinterSettings(v=>({...v,profile:e.target.value as PrinterProfile}))}><option value="epson_tm_t82x">Epson TM-T82X (utama)</option><option value="xprinter_escpos">Xprinter ESC/POS (alternatif)</option><option value="generic_escpos">Generic ESC/POS</option></select></label><label>Jenis koneksi<select value={printerSettings.connection} onChange={e=>setPrinterSettings(v=>({...v,connection:e.target.value as PrinterConnection}))}><option value="usb">USB</option><option value="lan">LAN / Wi-Fi</option><option value="bluetooth">Bluetooth</option><option value="system">Printer sistem / lainnya</option></select></label><label>Nama printer (opsional)<input value={printerSettings.name} onChange={e=>setPrinterSettings(v=>({...v,name:e.target.value}))} placeholder="Contoh: Epson Kasir 1"/></label>{printerSettings.connection==='lan'&&<><label>IP printer LAN<input value={printerSettings.ip} onChange={e=>setPrinterSettings(v=>({...v,ip:e.target.value}))} placeholder="Contoh: 192.168.1.80"/></label><label>Port ESC/POS<input inputMode="numeric" value={printerSettings.port} onChange={e=>setPrinterSettings(v=>({...v,port:e.target.value.replace(/[^0-9]/g,'')}))} placeholder="9100"/></label><label>URL bridge lokal<input value={printerSettings.bridgeUrl} onChange={e=>setPrinterSettings(v=>({...v,bridgeUrl:e.target.value}))} placeholder="http://127.0.0.1:18181"/></label><label>Token bridge<input type="password" value={printerSettings.bridgeToken} onChange={e=>setPrinterSettings(v=>({...v,bridgeToken:e.target.value}))} placeholder="Token rahasia dari PC kasir"/></label><div className="bridge-actions"><span className={`bridge-state ${bridgeStatus}`}>{bridgeStatus==='connected'?'Bridge tersambung':bridgeStatus==='disconnected'?'Bridge belum tersambung':'Status bridge belum dites'}</span><div className="bridge-buttons"><button className="secondary" disabled={bridgeBusy} onClick={()=>void testPrinterBridge()}>{bridgeBusy?'Mengecek…':'Tes bridge'}</button><button className="secondary" disabled={bridgeBusy||!printerSettings.ip.trim()||!printerSettings.bridgeToken.trim()} onClick={()=>void printBridgeTestReceipt()}><Printer size={14}/> Cetak tes langsung</button></div></div></>}<label>Lebar kertas<select value={paperSize} onChange={e=>{setPaperSize(e.target.value as '58'|'80');setPrinterSettings(v=>({...v,paper:e.target.value as '58'|'80'}));}}><option value="58">58 mm</option><option value="80">80 mm (disarankan)</option></select></label></div><div className="printer-settings-info"><b>Profil utama BCM: Epson TM-T82X · 80 mm</b><span>Xprinter ESC/POS dan printer ESC/POS generik dapat dipilih sebagai alternatif. Pastikan driver/layanan cetak perangkat mengenali printer.</span><span>USB: driver OS · LAN/Wi-Fi: tambahkan printer berdasarkan IP melalui OS · Bluetooth: pairing dan layanan cetak Android yang kompatibel.</span><span>Token bridge hanya berlaku selama halaman POS terbuka dan tidak disimpan di browser setelah halaman ditutup.</span><span>Untuk cetak langsung LAN, jalankan BCM POS Printer Bridge pada PC kasir, lalu isi IP printer, URL, dan token bridge. Printer harus mendukung ESC/POS RAW TCP port 9100. USB/Bluetooth tetap memakai layanan cetak sistem.</span></div><div className="receipt-actions"><button className="secondary" onClick={()=>setPrinterSettingsOpen(false)}>Selesai</button><button className="primary" onClick={printTestReceipt}><Printer size={15}/> Cetak halaman percobaan</button></div></section></div>}
  {receipt&&<div className="receipt-overlay"><section className="receipt-dialog"><div className="receipt-toolbar no-print"><div><b>Struk transaksi berhasil</b><small>LAN dengan bridge aktif akan mencetak langsung. USB/Bluetooth memakai dialog cetak perangkat.</small><div className="printer-config no-print"><label>Profil printer <select value={printerSettings.profile} onChange={e=>setPrinterSettings(v=>({...v,profile:e.target.value as PrinterProfile}))}><option value="epson_tm_t82x">Epson TM-T82X (utama)</option><option value="xprinter_escpos">Xprinter ESC/POS (alternatif)</option><option value="generic_escpos">Generic ESC/POS</option></select></label><label>Koneksi <select value={printerSettings.connection} onChange={e=>setPrinterSettings(v=>({...v,connection:e.target.value as PrinterConnection}))}><option value="usb">USB</option><option value="lan">LAN / Wi-Fi</option><option value="bluetooth">Bluetooth</option><option value="system">Printer sistem / lainnya</option></select></label><label>Nama printer (opsional)<input value={printerSettings.name} onChange={e=>setPrinterSettings(v=>({...v,name:e.target.value}))} placeholder="Contoh: Epson Kasir 1"/></label><label>Ukuran kertas <select value={paperSize} onChange={e=>{setPaperSize(e.target.value as '58'|'80');setPrinterSettings(v=>({...v,paper:e.target.value as '58'|'80'}));}}><option value="58">Thermal 58 mm</option><option value="80">Thermal 80 mm</option></select></label></div></div><button className="iconbtn-light" onClick={()=>setReceipt(null)} aria-label="Tutup"><X size={18}/></button></div><div className={`receipt-paper ${paperSize==='58'?'paper-58':''}`}><div className="receipt-center"><b>BOGOR COLLECTIVE MARKET</b><span>{receipt.outletName}</span><span>BUKTI PEMBELIAN</span></div><div className="receipt-dash"/><div className="receipt-meta"><span>No: {receipt.transactionNumber}</span><span>{new Date(receipt.createdAt).toLocaleString('id-ID',{timeZone:'Asia/Jakarta'})}</span><span>Kasir: {receipt.cashier}</span></div><div className="receipt-dash"/>{receipt.lines.map((line,i)=><div className="receipt-line" key={i}><b>{line.name}</b><small>{line.brand} · {line.variant}</small><div><span>{line.quantity} x {money(line.unitPrice)}</span><strong>{money(line.lineTotal)}</strong></div></div>)}<div className="receipt-dash"/><div className="receipt-total"><span>TOTAL</span><b>{money(receipt.total)}</b></div><div className="receipt-total"><span>Pembayaran ({receipt.tender})</span><b>{money(receipt.cashReceived)}</b></div><div className="receipt-total receipt-change"><span>KEMBALIAN</span><b>{money(receipt.change)}</b></div><div className="receipt-dash"/><div className="receipt-center receipt-thanks"><b>Terima kasih telah berbelanja</b><span>Simpan struk ini sebagai bukti pembelian.</span></div></div><div className="receipt-actions no-print"><button className="secondary" onClick={()=>setReceipt(null)}>Tutup</button><button className="primary" disabled={busy} onClick={()=>void printReceipt()}><Printer size={16}/> {busy?'Menyiapkan…':receipt.printCount?'Cetak ulang struk':'Cetak struk'}</button></div><div className="printer-help no-print"><b><Printer size={14}/> Profil aktif: {printerSettings.profile==='epson_tm_t82x'?'Epson TM-T82X':printerSettings.profile==='xprinter_escpos'?'Xprinter ESC/POS':'Generic ESC/POS'} · {paperSize} mm</b><span>Pengaturan disimpan pada perangkat kasir ini. Profil hanya memilih panduan kompatibilitas; printer fisik tetap harus terpasang dan dikenali oleh Android/Windows. USB: instal driver/spooler. LAN/Wi-Fi: tambahkan printer melalui OS dan alamat jaringan. Bluetooth: pairing dan layanan cetak Android yang kompatibel. Dialog cetak akan dipakai agar aplikasi tidak mengirim data ke perangkat yang belum dikenali.</span><button className="secondary printer-test" onClick={printTestReceipt}><Printer size={14}/> Cetak halaman percobaan</button><small>Bridge langsung saat ini untuk printer LAN/Wi-Fi ESC/POS RAW TCP 9100. USB/Bluetooth tetap melalui driver/layanan cetak sistem.</small></div></section></div>}
 </div>;
}
