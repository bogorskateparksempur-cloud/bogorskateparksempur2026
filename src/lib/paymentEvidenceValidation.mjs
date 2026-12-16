const MAX_EVIDENCE_BYTES = 15 * 1024 * 1024;
const signatures = {
  'image/jpeg': b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': b => b.length >= 8 && [0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a].every((v,i)=>b[i]===v),
  'image/webp': b => b.length >= 12 && String.fromCharCode(...b.slice(0,4)) === 'RIFF' && String.fromCharCode(...b.slice(8,12)) === 'WEBP',
  'application/pdf': b => b.length >= 5 && String.fromCharCode(...b.slice(0,5)) === '%PDF-',
};
const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','application/pdf':'pdf'};

export async function validatePaymentEvidence(file) {
  if (!file || typeof file.slice !== 'function') throw new Error('Berkas bukti pembayaran tidak valid.');
  if (!Object.hasOwn(extensions, file.type)) throw new Error('Bukti harus JPG, PNG, WebP, atau PDF.');
  if (!Number.isFinite(file.size) || file.size <= 0 || file.size > MAX_EVIDENCE_BYTES) throw new Error('Ukuran bukti harus lebih dari 0 dan maksimal 15 MB.');
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!signatures[file.type](header)) throw new Error('Isi berkas tidak sesuai dengan tipe file yang dipilih.');
  return {extension:extensions[file.type],contentType:file.type};
}

export function normalizeProviderReference(value) {
  const normalized = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (normalized.length > 120) throw new Error('Nomor referensi pembayaran maksimal 120 karakter.');
  return normalized || null;
}
