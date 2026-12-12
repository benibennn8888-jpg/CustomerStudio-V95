# CustomerStudio V95 — Turso Worker API dan adapter aplikasi

Paket ini berada di branch `feature/turso-worker-api-v1`. Branch `main` / baseline V95 tidak diubah.

## Arsitektur
- Login dan manajemen sesi tetap memakai Supabase Auth.
- Browser mengirim Supabase access token ke Cloudflare Worker.
- Worker memvalidasi token ke Supabase Auth, lalu membaca profil aktif `v95_user_access` dari Turso.
- `owner_id` selalu diambil dari profil yang diverifikasi server; nilai browser tidak menjadi sumber otorisasi.
- Operasi data cloud V95 diarahkan melalui Worker ke Turso.
- SQLite WASM + IndexedDB tetap menjadi cache lokal dan antrean perubahan offline.
- Foto tetap di Google Drive; tabel metadata foto dibaca/ditulis melalui Worker.
- Worker menulis `v95_sync_changes` dan `v95_change_log` untuk sinkronisasi perubahan. `v95_sync_changes` menyimpan perubahan terbaru per row dan ID-nya dimajukan setiap kali row yang sama berubah lagi.

## File yang diintegrasikan pada branch ini
- `v95-config.js`: menambahkan `TURSO_WORKER_URL` ke URL Worker staging.
- `v95-integration.js`: mempertahankan Supabase Auth tetapi membungkus operasi `.from()` dan RPC V95 agar membaca/menulis lewat Worker.
- `worker/src/index.js`: API Turso, auth, pemetaan izin modul, tenant scoping, CRUD, admin user, dan sync cursor.
- `worker/wrangler.toml`: konfigurasi Cloudflare Worker staging.

## Instalasi / perbarui clone WSL
Dari root repo:
```bash
git pull origin feature/turso-worker-api-v1
cd worker
npm install
npm run check
```

## Secret Worker
Secret harus disetel pada Cloudflare, tidak di Git:
```bash
npx wrangler secret put TURSO_URL
npx wrangler secret put TURSO_AUTH_TOKEN
npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
```
Gunakan URL DB Turso `customerstudio-v95` dan token khusus Worker.

Untuk mengaktifkan halaman Manajemen User (RPC `v95_admin_set_user_access`), tambahkan secret `SUPABASE_SERVICE_ROLE_KEY` melalui Wrangler:
```bash
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```
Secret service-role sangat berkuasa; jangan disimpan di file frontend, Git, atau dikirim melalui chat.

## Tambahan skema DB LL untuk Trafik / Route Planner
Setelah menarik branch terbaru, jalankan satu kali dari folder `worker` untuk membuat tabel sumber DB LL dan sample pada Turso:
```bash
turso db shell customerstudio-v95 < sql/003_traffic_dbll_tables.sql
```
Script ini idempotent (`CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`) dan hanya menambah dua tabel baru: `traffic_dbll_sample` dan `traffic_plan_dbll_source`. Tidak menghapus atau mengubah tabel customer, assignments, maupun data lain.

## Deploy staging
```bash
npx wrangler deploy --name customerstudio-v95-api-staging --secrets-file .dev.vars
```
Deployment ini memperbarui Worker staging, bukan Worker lama `customerstudio-api`.

## Endpoint Worker
- `GET /health`: cek koneksi Turso.
- `GET /v1/me`: profil login.
- `GET /v1/admin/users`: daftar akun satu tenant (Owner/Admin).
- `POST /v1/admin/users`: tambah/ubah/nonaktifkan user, memerlukan secret service-role.
- `POST /v1/data/:table/search`: query tenant-scoped, filter, sort, pagination dan exact count.
- `POST /v1/data/:table/insert`: insert.
- `POST /v1/data/:table/bulk-upsert`: upsert, termasuk composite key survey.
- `POST /v1/data/:table/bulk-update`: update berdasarkan filter.
- `POST /v1/data/:table/bulk-delete-filter`: delete berdasarkan filter.
- `GET /v1/data/:table`: baca sederhana.
- `GET/POST /v1/data/v95_sync_changes/search`: hanya pencatatan perubahan tenant aktif yang dapat dibaca; endpoint umum tidak bisa menulis tabel sistem.
- `GET/POST /v1/data/v95_user_access/search`: daftar pengguna hanya untuk Owner/Admin dan hanya dalam tenant aktif.

## Backfill tabel modul pada cache browser yang sudah ada
Browser yang sudah memakai cache Turso sebelum penambahan tabel Master Kecamatan/Trafik tidak perlu mengunduh ulang seluruh database customer. Pada sinkronisasi latar belakang, `v95-integration.js` menarik sepuluh tabel modul baru secara bertahap (200 row per halaman), menyimpan marker per tabel, dan mempertahankan perubahan lokal yang lebih baru. Baris lokal yang tidak ditemukan di cloud tetap dipertahankan lokal dan tidak otomatis diunggah, untuk mencegah menghidupkan kembali baris yang mungkin sengaja dihapus di cloud. Jika akses modul belum diberikan (HTTP 403), backfill tabel tersebut dilewati dan akan dicoba kembali pada sinkronisasi berikutnya setelah izin tersedia.

## Sinkronisasi dan batasan
- Supabase Auth tetap diperlukan untuk memvalidasi setiap request.
- Supabase Database tidak lagi dipakai sebagai target data pada bridge ini; seluruh query data V95 dikirim melalui Worker ke Turso.
- Sinkronisasi antar perangkat menggunakan change log yang dibatasi per tenant dan per modul, serta polling latar belakang (interval 120 detik) pada versi bridge ini. Push realtime belum diaktifkan; aplikasi tidak berpura-pura memiliki kanal realtime.
- Browser tanpa cache kompatibel akan melakukan baseline hydration dari Turso ke SQLite/IndexedDB. Cache lama yang sebelumnya bersumber dari Supabase menjalani satu kali migrasi: antrean perubahan lokal dikirim dahulu, lalu snapshot penuh Turso menggantikan cache lama. Setelah berhasil, marker backend membuat pembukaan berikutnya kembali cepat.
- Worker API dibatasi per modul dan per `owner_id`. Tabel sistem log tidak tersedia melalui CRUD umum.
- `v95_user_access` dapat dibaca oleh Owner/Admin. Menambah/mengubah user memerlukan service-role secret pada Worker.
- Google Drive tetap menyimpan file foto. Worker hanya menyimpan metadata foto dalam Turso.
- Jangan arahkan trafik produksi sampai staging di browser diuji untuk boot awal, baca/tulis modul utama, perpindahan offline/online, serta isolasi dua akun/tenant.
- Branch ini tidak mengubah `main`; perubahan frontend baru berlaku setelah branch diuji dan digabungkan ke baseline V95.
