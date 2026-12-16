# Changelog — BCM POS v0.10.0

## Perbaikan stabilitas draft tertunda
- Mengunci total tampilan dan validasi pembayaran ke `pendingTotal` setelah draft BCM Core terbentuk.
- Mengunci snapshot nama/varian/brand/kuantitas/harga baris untuk struk tunai selama retry draft yang sama.
- Menggunakan total terkunci untuk indikator kekurangan/kembalian dan status tombol checkout.
- Membersihkan snapshot baris saat transaksi selesai atau direset.

## Validasi
- `npm test`: 22/22 lulus.
- Build TypeScript/Vite dan uji Supabase live belum diverifikasi pada paket ini.
