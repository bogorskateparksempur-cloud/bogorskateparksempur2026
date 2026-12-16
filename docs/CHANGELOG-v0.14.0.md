# Changelog — BCM POS v0.14.0

## Model operasional satu toko, banyak Brand
- Menghapus pemilih outlet dari antarmuka kasir; perangkat menampilkan satu toko BCM yang terhubung.
- POS hanya menerima tepat satu outlet/toko aktif yang dikembalikan oleh BCM Core.
- Jika tidak ada toko aktif/diizinkan atau Core mengembalikan lebih dari satu toko aktif, POS menutup akses transaksi dan meminta administrator memeriksa konfigurasi. POS tidak memilih outlet pertama secara diam-diam.
- Menambahkan filter Brand pada katalog agar kasir dapat menyaring produk dari banyak Brand di dalam toko yang sama.
- Label Brand tetap ditampilkan pada kartu produk, keranjang, dan struk. Kepemilikan Brand dan pembagian hasil tetap menjadi kewenangan BCM Core.

## Batasan
- Guard satu toko ini adalah validasi aplikasi POS. BCM Core tetap wajib menegakkan akses toko, kepemilikan Brand, harga, stok, transaksi, dan alokasi hasil di server/RLS/RPC.
- Tidak ada perubahan pada database pusat atau migration BCM Core.
