> Scope correction (2026-12-16): this historical audit proposed Brand-owner login mapping. The product owner has since confirmed that Brand owners must not access BCM. That proposal is superseded and must not be implemented. See `CORE-BRAND-OWNER-ACCESS-BOUNDARY.md`.

# Changelog — BCM POS v0.15.0

## Audit batas akses owner Brand
- Menambahkan audit source BCM Core terkait pemetaan akun owner ke Brand dan batas RLS.
- Menegaskan bahwa catatan `brand_owners` saat ini adalah data kontak, bukan bukti akun login yang terhubung.
- Menegaskan bahwa filter Brand di POS hanya alat bantu katalog kasir, bukan kontrol otorisasi.
- Memastikan aplikasi kasir tidak meminta data identitas owner atau rekening settlement Brand.
- Menambahkan tes statis agar POS tetap tidak membaca tabel owner dan rekening settlement.

## Batasan
- Tidak ada migration atau perubahan database BCM Core pada versi ini.
- Pemetaan akun owner per Brand dan RLS terkait harus dirancang serta diterapkan di BCM Core, lalu diuji di Supabase staging.
