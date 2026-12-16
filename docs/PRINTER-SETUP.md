# Pengaturan printer struk BCM POS v0.8.0

## Profil
1. **Epson TM-T82X (utama)** — profil acuan thermal 80 mm ESC/POS.
2. **Xprinter ESC/POS (alternatif)** — gunakan hanya varian yang mendukung ESC/POS dan koneksi yang dipilih.
3. **Generic ESC/POS** — fallback untuk printer ESC/POS lain.

Profil, koneksi, IP, URL bridge, dan lebar kertas disimpan lokal pada perangkat kasir (`localStorage`). **Bearer token bridge tidak disimpan**; token lama yang pernah tersimpan akan dikosongkan saat POS dibuka dan kasir harus memasukkannya kembali setelah halaman dimuat ulang. Default: Epson TM-T82X, USB, kertas 80 mm.

## Cetak langsung LAN/Wi-Fi
1. Pastikan printer memiliki Ethernet/Wi-Fi dan mendukung ESC/POS RAW TCP port 9100. Tidak semua varian Epson/Xprinter memiliki fitur ini.
2. Pasang Node.js 20.19+ pada PC yang sama dengan browser POS.
3. Jalankan `printer-bridge/server.mjs` dengan environment `BCM_PRINTER_BRIDGE_TOKEN` berisi token acak yang panjang. Detail perintah ada di `printer-bridge/README.md`.
4. Di POS pilih koneksi **LAN / Wi-Fi**, isi IP printer, port 9100, URL bridge `http://127.0.0.1:18181`, dan token yang sama.
5. Tekan **Tes bridge**, lalu **Cetak tes langsung**. Tes bridge hanya memeriksa service lokal; cetak tes memeriksa jalur pengiriman sampai printer.
6. Pastikan printer fisik benar-benar mencetak dan memotong kertas dengan benar.

Bridge hanya bind ke loopback, mewajibkan bearer token, dan membatasi tujuan ke IPv4 privat port 9100. Jangan membuka port bridge ke LAN/internet. Browser yang membuka POS dari HTTPS dapat membatasi akses localhost; uji kebijakan browser aktual sebelum dipakai di outlet.

## USB dan Bluetooth
USB dan Bluetooth tetap memakai driver/layanan cetak sistem. USB perlu driver/spooler OS; Bluetooth perlu pairing dan layanan cetak Android yang kompatibel. Direct raw USB/Bluetooth belum disediakan oleh bridge ini.

## Cetak struk transaksi
Struk hanya tersedia setelah BCM Core mengonfirmasi transaksi paid. Sebelum mengirim cetak, POS memanggil `record_sale_receipt_print`; cetak ulang memerlukan alasan minimal 8 karakter. Untuk mode LAN, POS memeriksa IP, URL, dan token sebelum membuat audit percobaan cetak.
