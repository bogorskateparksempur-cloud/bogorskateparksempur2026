/** BCM POS is deployed for one physical store. Never silently choose among multiple active outlets. */
export function resolveSingleStore(activeOutlets) {
  if (!Array.isArray(activeOutlets)) throw new Error('Data toko BCM tidak valid.');
  if (activeOutlets.length === 0) throw new Error('Toko BCM belum aktif atau akun kasir belum memiliki akses ke toko.');
  if (activeOutlets.length > 1) throw new Error('Konfigurasi BCM tidak sesuai: POS hanya boleh terhubung ke satu toko aktif. Minta administrator memeriksa data outlet sebelum transaksi.');
  const store = activeOutlets[0];
  if (!store || typeof store.id !== 'string' || !store.id) throw new Error('Identitas toko BCM tidak valid.');
  return store;
}
