function storageTarget(storage) {
  const target = storage ?? globalThis.localStorage;
  if (!target) throw new Error('Penyimpanan lokal browser tidak tersedia.');
  return target;
}

export function readLocalStorage(key, storage) {
  try {
    return storageTarget(storage).getItem(key);
  } catch {
    throw new Error('Tidak dapat membaca penyimpanan lokal browser. Periksa izin dan ruang penyimpanan perangkat.');
  }
}

export function writeLocalStorage(key, value, storage) {
  try {
    storageTarget(storage).setItem(key, value);
  } catch {
    throw new Error('Tidak dapat menyimpan data di browser. Periksa izin dan ruang penyimpanan perangkat.');
  }
}

export function removeLocalStorage(key, storage) {
  try {
    storageTarget(storage).removeItem(key);
  } catch {
    throw new Error('Data pemulihan belum dapat dihapus dari browser. POS akan mempertahankan status transaksi untuk mencegah transaksi ganda.');
  }
}
