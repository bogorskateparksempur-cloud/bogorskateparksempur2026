# Changelog — BCM POS v0.11.0

- Menambahkan peringatan `beforeunload` selama ada transaksi draft yang belum selesai.
- Menolak sign-out selama transaksi tertunda agar kasir tidak sengaja membuang kunci idempotensi dari memori halaman.
- Tetap mempertahankan semua perbaikan snapshot total dan rincian struk v0.10.0.

## Validasi
- `npm test`: 23/23 lulus.
- Build TypeScript/Vite dan uji Supabase live belum diverifikasi.
