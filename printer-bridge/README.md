# BCM POS Local Printer Bridge

Bridge lokal kecil untuk cetak struk ESC/POS langsung ke printer jaringan (LAN/Wi-Fi) yang menyediakan RAW TCP port 9100.

## Prasyarat
- Node.js 20.19 atau lebih baru.
- Printer thermal ESC/POS pada jaringan lokal dan mendukung RAW TCP port 9100.
- PC kasir menjalankan bridge; aplikasi POS dibuka pada perangkat/PC yang sama untuk akses `127.0.0.1`.

## Menjalankan pada Windows
Buka PowerShell di folder `printer-bridge`:
```powershell
$env:BCM_PRINTER_BRIDGE_TOKEN = "buat-token-rahasia-panjang"
node server.mjs
```
Atau gunakan `start-windows.bat` setelah mengatur environment variable.

## Mengatur POS
Pada pengaturan printer BCM POS:
- Koneksi: LAN / Wi-Fi.
- IP printer: IP lokal printer, misalnya `192.168.1.80`.
- Port: `9100`.
- URL bridge: `http://127.0.0.1:18181`.
- Token: sama dengan `BCM_PRINTER_BRIDGE_TOKEN`.
- Tekan **Tes bridge**, lalu **Cetak percobaan langsung**.

## Batasan dan keamanan
- Bridge hanya bind ke `127.0.0.1`, bukan dibuka ke seluruh jaringan.
- Token wajib; tanpa token bridge menolak permintaan.
- IP tujuan hanya IPv4 privat dan port hanya 9100 untuk mengurangi risiko SSRF.
- Hanya mendukung printer LAN/Wi-Fi yang menerima ESC/POS RAW TCP 9100.
- USB dan Bluetooth belum dikendalikan langsung oleh bridge ini; gunakan driver/layanan cetak OS sampai ada adapter perangkat khusus.
- Tidak semua printer Xprinter/Epson memiliki port RAW LAN; pastikan varian printer mendukung Ethernet/Wi-Fi dan ESC/POS TCP.
- Untuk aplikasi POS HTTPS, browser modern dapat membatasi HTTP localhost/PNA. Jika tes bridge diblokir, gunakan deployment lokal HTTPS/localhost atau jalur browser print OS. Jangan menonaktifkan keamanan browser.
- Jangan menyimpan token bridge di perangkat publik atau membagikannya.
