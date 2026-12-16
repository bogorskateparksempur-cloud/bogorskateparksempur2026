# BCM POS v0.3.0

- Menegaskan POS bukan payment gateway dan tidak menampung dana.
- Menambahkan input nomor referensi pembayaran non-tunai.
- Menambahkan lampiran bukti transfer/QRIS/EDC (JPG, PNG, WebP, PDF; maks. 15 MB).
- Upload memakai bucket privat `financial-evidence` dan path terikat ke organisasi serta sale.
- Tender non-tunai dikirim sebagai `unknown`, bukan `pending` atau `paid`, agar dapat direkonsiliasi melalui workflow resmi BCM Core.
- Lampiran tidak dianggap konfirmasi pembayaran.
- Menambahkan proposal migration untuk akses upload/read bukti oleh kasir pada penjualan miliknya. Proposal belum diterapkan ke database pusat.

## v0.4.0 — Perhitungan tunai otomatis
- Menampilkan total belanja dan nominal uang diterima secara langsung.
- Menghitung kembalian otomatis jika uang diterima mencukupi.
- Menampilkan nominal kekurangan jika uang diterima belum cukup.
- Menonaktifkan tombol proses tunai sebelum nominal mencukupi.
- Memindahkan validasi uang tunai sebelum pembuatan draft server agar tidak meninggalkan draft akibat nominal kurang.
- Menambahkan tes kontrak untuk perilaku hitung tunai dan urutan validasi.
