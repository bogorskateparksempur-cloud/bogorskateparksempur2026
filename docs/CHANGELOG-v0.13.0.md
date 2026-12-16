# Changelog — BCM POS v0.13.0

## Perlindungan transaksi tertunda lintas akun/outlet
- Sebelum metadata transaksi ditulis, POS memeriksa apakah browser masih menyimpan percobaan transaksi lain.
- Percobaan milik akun atau outlet berbeda tidak boleh ditimpa oleh checkout baru.
- Data pemulihan rusak atau memiliki versi skema yang tidak dikenal memblokir checkout baru; POS tidak menghapusnya secara otomatis.
- Percobaan dengan scope akun dan outlet yang sama tetap dapat diperbarui menggunakan kunci idempotensi yang sama.
- Pemeriksaan ini merupakan perlindungan sisi browser; BCM Core tetap menjadi sumber kebenaran dan wajib menegakkan otorisasi serta idempotensi di server.

## Validasi
- `npm test`: dijalankan pada paket ini; hasil dicatat di `TEST-RESULTS-v0.13.0.md`.
- Build, Supabase live/RLS, dan printer fisik belum diverifikasi.
