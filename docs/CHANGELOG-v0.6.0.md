# BCM POS v0.6.0 — printer profile configuration

- Menetapkan Epson TM-T82X ESC/POS sebagai profil printer acuan utama.
- Menambahkan profil alternatif Xprinter ESC/POS dan Generic ESC/POS.
- Menambahkan pengaturan jenis koneksi USB, LAN/Wi-Fi, Bluetooth, dan printer sistem.
- Menambahkan label/nama printer opsional.
- Default lebar kertas thermal 80 mm; 58 mm tetap didukung.
- Menyimpan konfigurasi printer secara lokal per perangkat kasir.
- Menambahkan akses pengaturan printer dari header POS, sebelum kasir melakukan transaksi.
- Menambahkan halaman cetak percobaan terpisah yang tidak membuat transaksi dan tidak memanggil audit cetak penjualan.
- Mempertahankan audit BCM Core sebelum pencetakan struk penjualan dan alasan wajib untuk cetak ulang.
- Menjelaskan batasan: profil tidak sama dengan koneksi raw ESC/POS; cetak tanpa dialog memerlukan bridge/service lokal yang diuji pada perangkat nyata.
