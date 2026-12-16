# Changelog — BCM POS v0.12.0

## Pemulihan transaksi tertunda setelah reload
- Menyimpan metadata percobaan transaksi ke localStorage sebelum RPC pembuatan draft dikirim.
- Memulihkan draft ID, nomor transaksi, snapshot keranjang/total/struk, metode pembayaran, referensi, bukti yang sudah diunggah, serta kunci idempotensi draft dan pembayaran.
- Pemulihan dibatasi ke kombinasi akun kasir dan outlet yang sama; data percobaan tidak diterapkan ke akun/outlet lain.
- Menghapus metadata lokal setelah alur transaksi selesai dan memperbarui peringatan timeout agar kasir mengulang transaksi yang sama.
- File bukti yang belum sempat diunggah tidak dapat dipulihkan setelah reload; kasir dapat melampirkannya kembali sebelum pembayaran dikirim. Bukti yang sudah diunggah mempertahankan path yang sama.

## Batasan
- localStorage hanya membantu pemulihan pada perangkat/browser yang sama. Menghapus data browser atau berpindah perangkat menghilangkan metadata lokal.
- Keamanan, idempotensi, status pembayaran, dan finalisasi tetap wajib ditegakkan BCM Core di server; penyimpanan browser bukan sumber kebenaran transaksi.

## Validasi
- `npm test`: 25/25 lulus.
- Build TypeScript/Vite dan uji Supabase live belum diverifikasi.
