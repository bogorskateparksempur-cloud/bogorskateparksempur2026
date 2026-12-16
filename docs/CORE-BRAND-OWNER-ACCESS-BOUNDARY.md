# BCM Core — Brand owner access boundary (intentional product scope)

Tanggal: 16 Desember 2026  
Sumber: BCM Core v0.7.22 migrations 001–027 and BCM POS v0.18.1 source.

## Keputusan produk yang dikonfirmasi

BCM adalah aplikasi internal untuk pengurus toko dan tim akuntansi/keuangan Bogor Collective Market. Pemilik setiap Brand **tidak memiliki hak akses**, tidak dibuatkan akun login, tidak diundang ke aplikasi, dan tidak dapat melihat transaksi, stok, omzet, laporan, pembukuan, settlement, atau data internal BCM.

Data `brand_owners` adalah master/kontak internal yang membantu staf BCM mengelola Brand dan konsinyasi. Data tersebut bukan identitas login. Relasi `brands.owner_id` menunjuk ke catatan master Brand owner, bukan akun `auth.users`.

## Pembedaan istilah yang wajib dijaga

- `brand_owners`: orang/kontak yang tercatat sebagai pemilik Brand konsinyasi; tidak memiliki akses aplikasi.
- `user_profiles.role = 'owner'`: role internal BCM untuk pengguna berwenang pada organisasi/toko BCM; bukan pemilik masing-masing Brand.
- `admin`, `supervisor`, `cashier`, `staff`: role internal BCM dengan hak sesuai permission dan RLS.

## Temuan source

1. Migration 001 menghubungkan `user_profiles.user_id` ke `auth.users` dan membatasi role internal ke `owner`, `admin`, `supervisor`, `cashier`, `staff`.
2. Migration 002 membuat `brand_owners` sebagai data master dengan nama/kontak dan `brands.owner_id` sebagai foreign key ke master tersebut.
3. POS membaca katalog operasional dan data transaksi/stok dari BCM Core. POS tidak perlu membaca `brand_owners` atau `brand_settlement_accounts`.
4. Kebijakan RLS organisasi dan permission/RPC membatasi data bagi pengguna internal BCM. Runtime behavior tetap harus diuji pada staging.
5. Tidak adanya mapping akun Auth untuk pemilik Brand adalah sesuai kebutuhan dan bukan kekurangan implementasi.

## Ketentuan keamanan

- Jangan menambahkan akun, undangan, portal, halaman login, atau akses eksternal untuk pemilik Brand.
- Jangan menampilkan laporan internal, transaksi kasir, stok, margin, profit, jurnal, rekening settlement, atau data operasional BCM kepada pemilik Brand.
- `brand_owners.email` dan `phone` hanya data kontak; jangan diperlakukan sebagai bukti autentikasi.
- Semua akses Management/POS harus diberikan kepada pengguna internal BCM yang memiliki profil aktif dan permission sesuai tugas.
- Role internal `owner` tidak boleh disalahartikan sebagai pemilik Brand eksternal.
- POS hanya untuk alur kasir; hak akses finance/settlement tetap pada staf BCM internal yang berwenang.

## Status

**CLOSED — no Brand-owner portal is required.** Tidak perlu migrasi akun Brand owner, Brand-scoped external RLS, atau negative cross-Brand portal test. Pengujian yang diperlukan adalah internal-role RLS/RPC matrix dan penolakan akses lintas organisasi.
