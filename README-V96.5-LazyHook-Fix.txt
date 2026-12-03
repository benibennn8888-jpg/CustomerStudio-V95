CUSTOMERSTUDIO V96.5 — LAZY MODULE HOOK FIX
===========================================

PERBAIKAN UTAMA
1. Memperbaiki error V96.4: v96-performance.js sebelumnya mengakses
   pwRenderDetail dan lpdRefreshFilters saat login, padahal kedua fungsi baru
   tersedia setelah pecah-wilayah.js dimuat.
2. Hook Pecah Wilayah / LPD kini dipasang setelah modul tersebut benar-benar
   dimuat, bukan pada saat login.
3. Jika file/lapisan performa gagal dimuat, aplikasi tidak lagi berhenti pada
   error tersebut; login dan database tetap mencoba jalur kompatibilitas V95.
4. Lazy loading modul dan libraries dipertahankan.

PEMASANGAN
1. Backup folder aplikasi yang sedang dipakai.
2. Ganti index.html, v95-integration.js, v96-performance.js,
   v96-login-bootstrap.js, app-core.js, app-modules.js, dan pecah-wilayah.js
   dengan file paket ini (upload semua agar tidak tercampur antar-versi).
3. Pertahankan v95-config.js produksi di folder yang sama.
4. Jangan jalankan ulang SQL migrasi V96 jika migrasi sebelumnya sudah sukses.
5. Deploy, lalu lakukan Ctrl+Shift+R. Jangan hapus IndexedDB/cache sebelum backup.

PEMERIKSAAN
- JavaScript syntax check: harus lolos untuk seluruh file .js.
- Paket: ZIP valid.
- Belum diuji login langsung ke proyek Supabase produksi.

CATATAN
Apabila V96 performance layer kembali gagal, aplikasi masih dapat memulai
jalur kompatibilitas V95; fitur delta/lazy-load V96 mungkin tidak aktif sampai
error optimasi diperbaiki.
