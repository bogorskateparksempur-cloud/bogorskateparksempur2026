# BCM POS v0.17.0

## Perbaikan penyimpanan pemulihan transaksi
- Menambahkan helper penyimpanan browser dengan penanganan error yang konsisten untuk baca, tulis, dan hapus.
- Pemulihan transaksi sekarang gagal secara tertutup jika data lokal tidak dapat dibaca; POS tidak diam-diam menganggap perangkat tidak memiliki transaksi tertunda.
- Persistensi idempotency key dan payload dilakukan dalam satu jalur error-handling. Jika penyimpanan gagal, pembuatan transaksi baru dibatalkan.
- Penghapusan data pemulihan wajib berhasil sebelum state transaksi direset. Jika gagal, POS mempertahankan status transaksi tertunda untuk mencegah transaksi ganda.
- Pengaturan printer memakai helper yang sama; kegagalan simpan ditampilkan kepada kasir.

## Batasan yang tetap berlaku
- Belum menggantikan validasi server-side dan idempotensi BCM Core.
- Belum membuktikan perilaku Storage RLS atau transaksi pada Supabase live.
- Build produksi/typecheck dan pengujian perangkat printer fisik tetap perlu dilakukan pada lingkungan dengan dependensi dan perangkat terkait.
