# Alur pembayaran BCM POS

## Prinsip operasional
BCM POS bukan payment gateway, dompet digital, rekening penampung, atau pemroses kartu. Uang dibayarkan langsung oleh pelanggan kepada BCM melalui kas tunai, rekening bank, QRIS merchant BCM, atau mesin EDC. POS hanya merekam transaksi dan informasi cara pembayarannya ke BCM Management System.

## Metode
- Tunai: kasir menerima uang fisik. POS mencatat nominal diterima/kembalian. Backend boleh menandai tender tunai sebagai tercatat oleh kasir.
- Transfer bank: pelanggan transfer ke rekening yang ditentukan BCM. POS menyimpan nominal, nomor referensi (jika ada), dan lampiran bukti. Status tetap `unknown` sampai rekonsiliasi berdasarkan catatan bank oleh role berwenang.
- QRIS: pelanggan membayar ke QRIS merchant BCM. Foto/screenshot pelanggan boleh dilampirkan sebagai petunjuk, bukan bukti final. Status tetap `unknown` sampai dicocokkan dengan dashboard/settlement merchant oleh role berwenang.
- E-Wallet / Virtual Account: pembayaran dilakukan melalui penyedia/kanal yang ditetapkan BCM. POS menyimpan nominal, referensi, dan bukti jika tersedia; status tetap `unknown` sampai rekonsiliasi resmi.
- EDC: pembayaran terjadi di terminal EDC. POS menyimpan nominal, approval/reference number dan slip foto (jika ada). Status tetap `unknown` sampai dicocokkan dengan batch/terminal record resmi.

## Evidence
Lampiran disimpan di bucket privat `financial-evidence`, bukan di folder publik. File yang diterima: JPG, PNG, WebP, PDF, maksimal 15 MB. Path POS: `{organization_id}/sale-payment/{sale_id}/{payment_idempotency_key}.{ext}`.

Lampiran tidak mengubah status menjadi `paid`. Rekonsiliasi non-tunai harus dilakukan dari catatan resmi bank/merchant/terminal melalui alur BCM pusat. Setelah otorisasi dan jumlah pembayaran terverifikasi penuh, BCM Core yang memfinalisasi penjualan, mengurangi stok, dan membuat jurnal.

## Persyaratan sebelum upload kasir aktif
Kebijakan ini sekarang dipromosikan ke migration Core `20261216100000_pos_cashier_payment_evidence_access.sql` (migration 027). Kasir dengan permission `sales.operate` hanya dapat upload/read bukti pada path organisasi dan sale miliknya sendiri. Policy ini tidak memberi hak untuk memverifikasi pembayaran, finalisasi penjualan, membuat jurnal, atau membaca bukti milik kasir lain. Migration wajib direplay dan diuji di staging sebelum dipakai live.

## Nominal pembayaran = total dari server (v0.18.2)
Nominal yang diterima kasir selalu `amount_due` yang dihitung BCM Core pada draft penjualan, bukan total di layar. Setelah draft dibuat (atau dilanjutkan), POS membaca ulang draft dari Core dan membandingkannya dengan total di layar. Jika sama, pembayaran dicatat untuk nominal server. Jika harga berubah di BCM Core setelah katalog dimuat, **tidak ada pembayaran yang dicatat**: kasir melihat total yang benar dan harus mengonfirmasinya kepada pelanggan, lalu menekan bayar lagi pada draft yang sama.

## Alur non-tunai sampai selesai
1. Kasir mencatat pembayaran QRIS/transfer/EDC/e-wallet/VA: status `unknown`; penjualan masih `pending_payment` dan **belum dihitung** pada ringkasan harian maupun stok.
2. Pemilik mencocokkan dengan catatan resmi di BCM Management (`reconcile_unknown_sale_payment`, dengan bukti).
3. Setelah terverifikasi penuh, penjualan difinalisasi: stok berkurang, jurnal 85:15 diposting, dan penjualan masuk ringkasan harian sebagai tender terverifikasi.
4. Shift tidak dapat ditutup selama masih ada penjualan yang menunggu pembayaran; selesaikan atau minta pemilik membatalkan draft yang belum dibayar.

## Pemulihan jika koneksi putus
Identitas idempotensi disimpan sebelum permintaan dikirim. Bila respons hilang atau aplikasi dimuat ulang, permintaan yang sama dikirim ulang dan BCM Core mengembalikan catatan semula: pembayaran tidak ganda, stok tidak berkurang dua kali, jurnal tidak ganda (dibuktikan oleh `tests/integration/end-to-end.test.mjs`).
