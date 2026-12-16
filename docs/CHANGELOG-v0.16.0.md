# Changelog — BCM POS v0.16.0

## Validasi bukti pembayaran
- Validasi bukti pembayaran dipisah ke helper yang dapat diuji.
- Selain MIME dan ukuran, aplikasi memeriksa signature awal file untuk JPEG, PNG, WebP, dan PDF agar file dengan ekstensi/MIME palsu ditolak.
- Batas ukuran ditegakkan: lebih dari 0 byte dan maksimal 15 MB.
- Nomor referensi pembayaran dinormalisasi, karakter kontrol dibuang, dan panjang dibatasi 120 karakter.
- Upload tetap menggunakan bucket `financial-evidence`, path organisasi/sale/payment-key, dan `upsert:false`.

## Batasan keamanan
- Pemeriksaan signature di browser adalah lapisan validasi tambahan, bukan pengganti validasi server/storage.
- RLS Storage, akses unduh, retensi, dan pemindaian malware harus diverifikasi/diterapkan di BCM Core/Supabase.
- Tidak ada perubahan database pusat atau policy Storage pada versi ini.
