# BCM POS — Integrated cashier client (v0.18.3)

### v0.18.3 — terminal sign-out is local

- Signing out of the terminal ends only this terminal's session (`signOut({ scope: 'local' })`). The default global scope would also revoke the same user's session in BCM Core, because both applications share one Supabase Auth project. A failed sign-out is shown to the cashier instead of being ignored; sign-out is still refused while a BCM transaction is pending.
- Works with BCM Core v0.7.23 and v0.7.24 (no contract change). CI also runs the integration suite with hosted-like default privileges. See `docs/CHANGELOG-v0.18.3.md` and `docs/TEST-RESULTS-v0.18.3.md`.

### v0.18.2 — server-authoritative checkout, complete reads, Core-computed day summary

- Requires BCM Core v0.7.23 (`bcm.pos` v1, **schema revision 26**; Core migrations 026, 027 and 028 applied). Older Core: the handshake fails closed.
- The amount a terminal collects is always the server's `amount_due`. If a price changed in Core after the catalogue was loaded, no payment is recorded; the cashier sees the corrected total and confirms it with the customer.
- The day summary is computed by Core (`get_pos_operational_sales_summary`), so a QRIS/transfer sale reconciled by the owner no longer raises a false "totals do not match" alert.
- Catalogue, prices, stock and sale lines are read completely (count-verified pagination and the `variant_active_prices` view); a response capped by PostgREST can no longer silently drop products.
- 70 integration tests run the real POS modules against the real Core schema on PostgreSQL (`npm run test:integration`; CI job on PostgreSQL 17). See `tests/integration/README.md` and `docs/CHANGELOG-v0.18.2.md`.

### v0.18.1 — shared operational reports and synchronization

- Adds a cashier-friendly daily sales summary from the same Core `sales`, `sale_payments`, and `sale_lines` records used by Management.
- Reconciles completed sale totals against verified paid tender totals and warns visibly if the figures differ.
- Refreshes stock/sales from Core via Realtime when enabled, with 10-second polling fallback; catalog and prices refresh every 60 seconds.
- Uses Asia/Jakarta calendar boundaries and displays last successful synchronization time.
- Accounting, profit/loss, margin, Brand settlement, and journals remain exclusively in BCM Management.
- See `docs/DUAL-APP-DATA-CONSISTENCY.md`.

### v0.18.0 — BCM Core schema revision 25 and single-store enforcement

- Requires Core POS contract schema revision 25 and the `single_active_store_per_organization` capability before enabling cashier operations.
- Preserves the existing 85:15 server-authoritative allocation and the one-active-store client guard.
- Compatible with Core migration 026, which enforces at most one active outlet per organization; zero active outlets still fail closed in POS.
- This release does not claim live database replay, hardware printer acceptance, or a dependency-backed production build.

### v0.17.0 — safer transaction recovery storage
Browser storage failures are handled explicitly. Pending transaction recovery fails closed if saved data cannot be read or written, and POS does not clear an unresolved attempt unless removal succeeds. Printer settings storage uses the same guarded helper. See `docs/CHANGELOG-v0.17.0.md`.

A separately deployed cashier frontend that reads and writes operational facts through BCM Core; it is not a second accounting or inventory database. BCM Core remains the single source of truth for authentication, outlet permissions, product catalog, effective prices, sellable inventory, sale pricing, payments, stock ledger, 85:15 allocation and accounting journals.

## Current integration target (verified against BCM Core v0.7.23 by integration tests)
- Supabase Auth: email/password via `signInWithPassword`.
- Client env: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- Contract handshake: `get_pos_integration_contract()`.
- Required contract: `bcm.pos`, contract v1, schema revision >=26 (and the Core must not require a newer client contract).
- Server release advertised by the migration: 0.7.23.
- Reference reads: `outlets`, `brands`, `brand_contracts`, `products`, `product_variants`, `variant_active_prices` (one current price per variant), `sellable_inventory_balances`, `cashier_sessions`, `sales`, `sale_lines`, `sale_payments`. Every list is read with count-verified pagination.
- Session RPCs: `open_cashier_session`, `close_cashier_session`.
- Checkout RPCs: `create_sale_draft_pos`, `record_sale_payment`, `finalize_paid_sale`. The payment amount is the server's `amount_due` read back from the draft, never the screen total.
- Day summary RPC: `get_pos_operational_sales_summary` (computed by Core).
- Payment/reconciliation audit: non-cash payments are sent as pending. Current Core migration requires owner-controlled trusted verification before non-cash payments can be marked paid. Cash can be recorded as paid by the authenticated operator.
- `finalize_paid_sale` remains the only route to authoritative stock consumption and journal posting.

## Run locally
```bash
cp .env.example .env
# Fill the BCM Supabase project URL and anon/publishable key.
npm install
npm run dev
```
Quality checks:
```bash
npm test
npm run typecheck
npm run build
# against a disposable PostgreSQL server and a BCM Core checkout (see tests/integration/README.md)
BCM_TEST_DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5432/postgres npm run test:integration
```

## Safety rules
- No service-role key in browser environment.
- No direct writes to sales, sale_lines, sale_payments, stock_ledger, journals or allocation tables.
- POS requires a successful Core contract handshake before loading operational data.
- No offline payment or stock mutation. Offline checkout is blocked.
- Sale draft and payment requests use idempotency keys. On ambiguous network outcomes, retry the same request; do not mint a new key.
- Non-cash tender is pending until verified in BCM's trusted management workflow. Never present it as paid based only on cashier input.
- Core performs 85% brand / 15% store allocation; POS does not recalculate it.
- Only outlet and brand records visible to the authenticated user's RLS policies are available.

## Important current limitations
- This is an integration implementation checkpoint, not production acceptance.
- There is no gateway integration for QRIS/EDC/bank transfer in this app. Non-cash tenders are recorded as pending and require trusted central verification.
- Returns/refunds and full hardware QA are not included yet.
- Daily operational totals are permission-scoped by Core RLS. A cashier sees only rows permitted to that cashier; an owner/authorized manager can see the broader organization scope. Compare reports using equivalent permissions.
- Realtime depends on the Supabase publication configuration (Core does not publish any table to `supabase_realtime` yet, so the subscriptions are inert); the 10-second polling fallback is what keeps stock and sales fresh while online.
- Integration tests exercise the real Core schema, RLS, RPCs and concurrency on PostgreSQL, but hosted Supabase staging, the real PostgREST `max_rows` setting, Realtime, a Netlify production build and cashier devices are not verified by this package.
- A QRIS/transfer sale is final only after the owner reconciles it in BCM Management and it is finalized; until then it is not counted and its stock is not deducted.
- Two terminals selling the last unit of a SKU can leave the second sale pending (a draft does not reserve stock). See Core `docs/RESIDUAL_RISKS_v0.7.23.md`.

## BCM Core source files inspected
- `src/lib/posIntegration.ts`
- `src/features/sales/SalesWorkspace.tsx`
- `supabase/migrations/202612140013_cashier_session_control.sql`
- `supabase/migrations/202612140014_returns_fees_notifications_multicashier.sql`
- `supabase/migrations/202612140018_phase7_cashier_checkout_access.sql`
- `supabase/migrations/202612140022_pos_integration_contract.sql`
- `supabase/migrations/202612140024_phase8_pos_draft_payload_binding.sql`
- `docs/PHASE7_POS_v0.7.0.md`
- `docs/VALIDATION_CONTINUATION_2026-12-15.md`

## Outlet authorization boundary
BCM is configured as a single physical store. Core migration 026 enforces at most one active outlet per organization and POS fails closed unless the Core contract and single-active-store invariant are satisfied. This is not a substitute for organization-level RLS or cashier ownership checks: Core remains responsible for those server-side controls. The frontend does not treat a hidden outlet or client-side filter as an authorization boundary.

## Pembayaran (v0.3.0)
BCM POS bukan payment gateway dan tidak menerima/menampung dana. Pelanggan membayar langsung secara tunai, transfer ke rekening BCM, QRIS merchant BCM, atau mesin EDC. POS hanya mencatat metode, nominal, referensi, dan bukti. Non-tunai disimpan sebagai `unknown` sampai dicocokkan oleh role berwenang dengan catatan resmi bank/merchant/terminal. Foto/screenshot pelanggan bukan bukti final.

Lampiran disimpan pada bucket privat `financial-evidence` (JPG/PNG/WebP/PDF, maks. 15 MB). Source BCM Core v0.7.22 memuat migration 027 (`20261216100000_pos_cashier_payment_evidence_access.sql`) untuk upload/read bukti pembayaran oleh kasir pada penjualan miliknya sendiri. Migration harus diterapkan dan diuji pada staging sebelum dipakai live. Lihat `docs/PAYMENT-FLOW.md`.

## Perhitungan uang tunai
POS menghitung total belanja, uang diterima, kekurangan, dan kembalian secara langsung. Validasi nominal tunai dilakukan sebelum membuat draft penjualan; tombol proses dinonaktifkan jika uang diterima kurang dari total. Contoh: total Rp350.000, diterima Rp400.000, kembalian Rp50.000.

Versi perubahan perhitungan tunai: **0.4.0**.


## Printer struk (v0.5.0)
- Struk tunai hanya ditawarkan setelah BCM Core mengonfirmasi transaksi `paid`.
- Sebelum dialog print dibuka, POS memanggil `record_sale_receipt_print` agar setiap cetak/cetak ulang tercatat di audit BCM Core.
- Cetak ulang meminta alasan minimal 8 karakter sesuai aturan RPC pusat.
- Mendukung layout kertas thermal 58 mm dan 80 mm melalui browser print CSS.
- Printer USB/LAN perlu dikenali OS (driver/spooler); Bluetooth perlu dipasangkan dan didukung layanan cetak perangkat. Browser menampilkan dialog cetak agar kasir memilih printer.
- Direct ESC/POS tanpa dialog belum diaktifkan karena memerlukan bridge/driver khusus perangkat (mis. aplikasi Android pendamping atau service lokal). Tidak ada klaim semua printer Bluetooth otomatis kompatibel.
- Browser/OS yang mendukung pencetakan dapat mengirim struk ke printer fisik. Uji cetak wajib dilakukan pada model printer yang dipakai outlet.


## Profil printer kasir (v0.6.0)
- Profil utama: Epson TM-T82X ESC/POS; alternatif: Xprinter ESC/POS dan Generic ESC/POS.
- Setiap perangkat kasir dapat menyimpan profil, jenis koneksi USB/LAN/Bluetooth/sistem, nama printer, dan lebar kertas 58/80 mm secara lokal.
- Lebar kertas default 80 mm.
- Tersedia halaman cetak percobaan terpisah untuk memeriksa driver, ukuran kertas, dan hasil cetak tanpa membuat transaksi atau audit cetak penjualan.
- Cetak struk transaksi tetap melewati audit `record_sale_receipt_print` BCM Core sebelum dialog cetak dibuka.
- Pengaturan profil bukan koneksi raw printer. Untuk cetak tanpa dialog / ESC-POS raw diperlukan local print bridge/service yang dipasang dan dikonfigurasi pada perangkat. Versi ini tidak mengklaim USB/Bluetooth/LAN direct print sudah aktif.


## Printer bridge v0.8.0
- **Cetak langsung LAN/Wi-Fi:** POS mengirim struk ESC/POS ke bridge lokal pada `127.0.0.1:18181`; bridge mengirim ke printer pada IPv4 privat dan RAW TCP port `9100`.
- Pengaturan POS mencakup profil Epson TM-T82X, Xprinter ESC/POS, Generic ESC/POS, lebar 58/80 mm, IP printer, URL bridge, dan bearer token.
- Tombol **Tes bridge** memeriksa layanan; **Cetak tes langsung** mengirim struk uji tanpa membuat transaksi.
- USB/Bluetooth tetap memakai driver/layanan cetak sistem. Profil printer bukan jaminan bahwa setiap varian memiliki LAN/RAW 9100.
- Bridge hanya bind ke loopback, mewajibkan token, memeriksa Origin, dan membatasi target ke IPv4 privat serta port 9100.
- Sebelum digunakan, pasang Node.js 20.19+, jalankan bridge sesuai `printer-bridge/README.md`, dan uji pada printer fisik. Browser HTTPS dapat membatasi akses ke localhost; bila diblokir gunakan aplikasi POS lokal/HTTPS yang sesuai atau dialog cetak OS.

## Run checks
```bash
npm test
npm run typecheck
npm run build
```
`npm test` tidak membutuhkan dependensi React. Typecheck/build memerlukan `npm install` berhasil terlebih dahulu.

Lihat `docs/PRINTER-BRIDGE-v0.8.0.md` dan `docs/TEST-RESULTS.md` untuk batasan validasi. Paket ini tetap checkpoint pengembangan, bukan persetujuan produksi.


## Hardening v0.9.0
The local printer bridge now validates request byte size, JSON content type, receipt row count, and all numeric receipt values before opening a printer socket. This reduces malformed print jobs; it does not replace OS/network isolation or physical printer QA.


## Stabilitas transaksi tertunda (v0.10.0)
- Saat draft transaksi sudah dibuat di BCM Core, POS mengunci total yang ditampilkan dan nominal validasi tunai ke nilai draft yang disimpan pada sesi halaman tersebut.
- Rincian harga pada struk tunai menggunakan snapshot baris yang diambil ketika draft dibuat, sehingga refresh katalog saat retry tidak diam-diam mengubah tampilan harga transaksi yang sama.
- Tombol proses tetap menggunakan total terkunci ketika transaksi tertunda; perubahan harga katalog tidak mengubah jumlah yang sedang dicoba dibayar.
- Catatan: nilai final tetap ditentukan BCM Core. Uji integrasi harus memastikan nominal RPC dan snapshot katalog cocok; fitur ini tidak menggantikan validasi harga server.


## Perlindungan transaksi tertunda (v0.14.0)
- POS menampilkan konfirmasi browser ketika kasir mencoba menutup atau memuat ulang halaman saat transaksi sudah memiliki draft tertunda.
- Tombol keluar menolak sign-out selama draft masih tertunda dan menampilkan instruksi untuk melanjutkan transaksi yang sama.
- Perlindungan ini mengurangi risiko hilangnya kunci idempotensi selama sesi halaman; tidak menjamin pemulihan jika browser ditutup paksa, perangkat mati, atau sesi dihapus.


### Pending transaction recovery (v0.14.0)

Pending draft/payment attempt metadata is stored locally before the Core RPC and restored only for the same authenticated cashier and outlet. BCM Core remains the authoritative source for transaction state and idempotency. Browser storage is not a substitute for backend idempotency and is limited to the same browser/device.


## Model operasional BCM POS

BCM POS ditujukan untuk satu toko fisik dengan banyak Brand dan owner. POS hanya menerima satu toko aktif dari BCM Core, menolak konfigurasi outlet ganda, dan menyediakan filter Brand di katalog. Data kepemilikan Brand, stok, harga, transaksi, serta pembagian hasil tetap dikelola BCM Core.


## Validasi bukti pembayaran (v0.16.0)
- Bukti JPG, PNG, WebP, dan PDF diperiksa berdasarkan MIME, ukuran (maksimal 15 MB), serta signature awal file sebelum upload.
- Nomor referensi pembayaran dibersihkan dari karakter kontrol dan dibatasi maksimal 120 karakter.
- Pemeriksaan di browser hanya lapisan tambahan. Bucket privat, RLS Storage, izin baca/unduh, retensi, dan pemindaian malware tetap harus diverifikasi di BCM Core/Supabase.
- Tidak ada migration, perubahan RLS, atau perubahan database pusat dalam versi ini.

## Dual-application consistency

See `docs/DUAL-APP-DATA-CONSISTENCY.md`. BCM POS is a separate cashier application over the same BCM Core database as BCM Management System. It does not own accounting, authoritative inventory, or financial allocation. The daily POS operational summary is computed by Core (`get_pos_operational_sales_summary`) from the canonical sales/payment/line records and refreshed by polling (Realtime where the publication enables it).
