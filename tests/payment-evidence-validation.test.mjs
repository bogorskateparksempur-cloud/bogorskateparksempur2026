import test from 'node:test';
import assert from 'node:assert/strict';
import { validatePaymentEvidence, normalizeProviderReference } from '../src/lib/paymentEvidenceValidation.mjs';
function file(bytes,type,size=bytes.length){const blob=new Blob([Uint8Array.from(bytes)],{type});return {type,size,slice:(...args)=>blob.slice(...args)};}
test('accepts supported evidence only when file signature matches MIME',async()=>{
 assert.equal((await validatePaymentEvidence(file([0xff,0xd8,0xff,0],'image/jpeg'))).extension,'jpg');
 assert.equal((await validatePaymentEvidence(file([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a],'image/png'))).extension,'png');
 assert.equal((await validatePaymentEvidence(file([0x52,0x49,0x46,0x46,0,0,0,0,0x57,0x45,0x42,0x50],'image/webp'))).extension,'webp');
 assert.equal((await validatePaymentEvidence(file([0x25,0x50,0x44,0x46,0x2d],'application/pdf'))).extension,'pdf');
});
test('rejects MIME spoofing and unsupported types',async()=>{
 await assert.rejects(validatePaymentEvidence(file([0,1,2],'image/png')),/tidak sesuai/);
 await assert.rejects(validatePaymentEvidence(file([0x25,0x50,0x44,0x46,0x2d],'text/plain')),/JPG/);
});
test('rejects empty and oversized evidence',async()=>{
 await assert.rejects(validatePaymentEvidence(file([0xff,0xd8,0xff],'image/jpeg',0)),/maksimal 15 MB/);
 await assert.rejects(validatePaymentEvidence(file([0xff,0xd8,0xff],'image/jpeg',15*1024*1024+1)),/maksimal 15 MB/);
});
test('normalizes provider references and rejects excessive length',()=>{
 assert.equal(normalizeProviderReference('  REF-123\n '),'REF-123');
 assert.equal(normalizeProviderReference('  '),null);
 assert.throws(()=>normalizeProviderReference('X'.repeat(121)),/maksimal 120/);
});
