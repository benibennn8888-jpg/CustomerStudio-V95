CUSTOMERSTUDIO V96.6 — CACHE-BUST + FAIL-OPEN LOGIN
==================================================

PERBAIKAN UTAMA
1. Seluruh berkas JavaScript aplikasi memakai nama versi unik 96.6. Tujuannya
   mencegah browser/GitHub Pages mencampur file V96.4, V96.5, dan V96.6 dari cache.
2. index.html menampilkan label V96.6 sehingga versi yang ter-deploy mudah dikenali.
3. Lapisan performa V96 dimuat dengan timeout. Jika gagal diunduh atau gagal
   diinisialisasi, proses login/database tetap meneruskan mode kompatibilitas V95.
4. Modul Pecah Wilayah/LPD juga memakai file versi unik dan tetap lazy-load.
5. Pustaka XLSX, ExcelJS, JSZip, dan Leaflet tetap dimuat hanya saat modulnya dibuka.
6. Pemanggilan boot UI ganda pada lapisan performa dihilangkan.

FILE YANG HARUS DIUPLOAD
Upload SEMUA file berikut ke folder/root GitHub Pages yang sama:
- index.html
- app-core-96.6.js
- app-modules-96.6.js
- v95-integration-96.6.js
- v96-performance-96.6.js
- v96-login-bootstrap-96.6.js
- pecah-wilayah-96.6.js

KONFIGURASI DAN DATA
- Pertahankan v95-config.js produksi; file itu tidak termasuk ZIP.
- Jangan menghapus IndexedDB/cache browser.
- Tidak perlu menjalankan ulang migrasi SQL V96 jika sebelumnya sudah berhasil.
- File lama boleh dibiarkan; index V96.6 hanya memanggil nama file versi 96.6.

PENGECEKAN DEPLOY
1. Setelah deploy selesai, buka URL GitHub Pages.
2. Judul kartu login harus tertulis CustomerStudio V96.6 Cache-Bust.
3. Bila masih muncul judul V96.4, index.html yang baru belum ter-deploy / masih dibuka dari cache atau URL lama.
4. Bila lapisan performa gagal, aplikasi harus menunjukkan peringatan kompatibilitas,
   bukan menghentikan login dengan pesan 'Lapisan performa V96 gagal diinisialisasi'.

BATAS PENGUJIAN
Semua JavaScript diperiksa dengan node --check dan arsip ZIP diperiksa integritasnya.
Belum dilakukan login langsung ke Supabase produksi pengguna. Performa aktual perlu
konfirmasi setelah semua berkas V96.6 di-deploy.
