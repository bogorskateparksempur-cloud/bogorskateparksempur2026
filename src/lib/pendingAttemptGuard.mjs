/** Prevent a shared browser from overwriting another account/outlet's unresolved sale. */
export function assertPendingAttemptScope(raw, userId, outletId) {
  if (raw == null || raw === '') return;
  let saved;
  try { saved = JSON.parse(raw); }
  catch { throw new Error('Data pemulihan transaksi lokal rusak. Jangan mulai transaksi baru; minta administrator memeriksa perangkat ini.'); }
  if (!saved || saved.version !== 1 || typeof saved.userId !== 'string' || typeof saved.outletId !== 'string' || !saved.userId || !saved.outletId) {
    throw new Error('Data pemulihan transaksi lokal tidak dikenali. Jangan mulai transaksi baru sebelum data ini diperiksa.');
  }
  if (saved.userId !== userId || saved.outletId !== outletId) {
    throw new Error('Perangkat ini masih menyimpan transaksi tertunda milik akun atau outlet lain. Masuk dengan akun dan pilih outlet asal transaksi tersebut untuk memulihkannya; data lama tidak akan ditimpa.');
  }
}
