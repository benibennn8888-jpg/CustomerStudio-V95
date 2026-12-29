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
- `v95-config.js`: mengarahkan web publik ke Worker produksi `customerstudio-v95-api`.
- `v95-integration.js`: mempertahankan Supabase Auth tetapi membungkus operasi `.from()` dan RPC V95 agar membaca/menulis lewat Worker.
- `worker/src/index.js`: API Turso, auth, pemetaan izin modul, tenant scoping, CRUD, admin user, dan sync cursor.
- `worker/wrangler.toml`: konfigurasi Cloudflare Worker produksi, CORS khusus GitHub Pages.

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

## Deploy Worker staging
```bash
npx wrangler deploy --name customerstudio-v95-api-staging --secrets-file .dev.vars
```
Worker staging dipakai untuk uji browser lokal dan tidak menjadi endpoint web publik.

## Deploy Worker produksi
Konfigurasi `wrangler.toml` memakai nama produksi `customerstudio-v95-api` dan CORS hanya untuk origin GitHub Pages.
Dari folder `worker`, setelah secret tersedia di file lokal `.dev.vars`:
```bash
npm run check
npx wrangler deploy --secrets-file .dev.vars
```
Tanpa `--name`, Wrangler menggunakan nama produksi dari `wrangler.toml`. File `.dev.vars` dikecualikan oleh `.gitignore` dan tidak boleh di-commit.
URL yang dikonfigurasi untuk frontend publik: `https://customerstudio-v95-api.beni-bennn8888.workers.dev`.
Deploy Worker produksi terlebih dahulu; setelah endpoint `/health` merespons sukses, merge PR web ke `main` agar GitHub Pages memakai API produksi.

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

## Penyimpanan Urutan Baku Data Customer di TiDB

Urutan baku lima tingkat (Depo → Divisi → Master Sales/Kode DA → HP/Rute → Minggu/Pekan) dihitung di browser menggunakan Worker ringan, bukan dengan `ORDER BY` global di database.

- `POST /v1/data/assignments/reorder-customer-list`: menyimpan daftar `assignment_id` sesuai hasil urutan ke satu baris `customer_sort_state` milik `owner_id` yang terverifikasi.
- `GET /v1/data/assignments/reorder-customer-list`: mengambil state urutan milik tenant yang sama.
- Satu penanda `customer_sort_order/default` dikirim melalui `v95_sync_changes` agar perangkat lain tahu bahwa state berubah.
- Daftar ID disimpan sebagai satu state JSON atomik; nilai peringkat lokal tetap dimaterialisasi ke SQLite/IndexedDB masing-masing perangkat. Perubahan peringkat tidak masuk antrean Assignment biasa.
- Worker memeriksa batas daftar, ID unik, dan jumlah Assignment cloud sebelum menyimpan. Jika jumlah data lokal dan cloud belum cocok, perangkat perlu menyelesaikan sinkronisasi data terlebih dahulu.

Deploy Worker terbaru sebelum memakai bundle web yang memanggil endpoint baru. Setelah itu, jalankan **Urutkan Ulang** satu kali dari perangkat dengan data Customer yang sudah lengkap; perangkat lain akan mengambil daftar yang sama saat sinkronisasi berikutnya.

## Optimasi Rows Read untuk paket Turso Free
Versi V95 menggunakan cursor berbasis primary key untuk baseline snapshot dan backfill tabel modul. Ini menghindari pemindaian ulang baris sebelumnya yang terjadi pada pagination OFFSET. Cache Dashboard juga dipakai kembali hingga ada perubahan terkait pada assignments, customers, sales, foto, atau riwayat survey; polling Worker menjadi setiap lima menit.

Satu kali, saat kuota database sudah aktif kembali, buat indeks tenant untuk mempercepat query bertahap dan sinkronisasi. Pastikan nama database yang dipilih sama dengan URL database pada secret `TURSO_URL` di Cloudflare Worker. Dari folder `worker` jalankan:

```bash
turso db shell default < sql/004_free_plan_read_optimization.sql
```

Jika nama database di organisasi Turso bukan `default`, ganti `default` dengan nama yang benar. Script ini idempotent: aman dijalankan ulang, hanya membuat indeks, tidak mengubah atau menghapus baris bisnis. Pembuatan indeks memakai kuota saat dijalankan, jadi jangan menjalankannya ketika dashboard Turso masih menunjukkan database diblokir karena kuota.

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
- Frontend publik diarahkan ke Worker produksi `customerstudio-v95-api`, bukan Worker staging.
- Merge PR ke `main` setelah Worker produksi berhasil di-deploy dan `/health` mengembalikan `ok: true`.
- Branch ini tidak mengubah `main` sampai PR digabungkan; baseline V95 dipertahankan sebagai basis perubahan.


## Migrasi TiDB Cloud melalui Cloudflare Hyperdrive

Status: koneksi Hyperdrive sudah berhasil diuji melalui Version URL. Worker branch ini kini memakai driver `pg` untuk operasi data utama; jalur aplikasi V95 tidak memakai driver Turso pada branch ini.

### Struktur database
- Skrip bootstrap dibuat dari schema SQLite V95 yang lolos `PRAGMA integrity_check = ok`.
- Skrip berisi 35 tabel dan 81 indeks.
- Skrip menambahkan hanya dua record `v95_user_access` (Owner dan pengguna yang terdaftar) agar login tidak kehilangan pemetaan tenant/role.
- Data pelanggan, assignment, transaksi, foto, dan antrean `v95_sync_changes` lama tidak disalin dalam bootstrap ini.
- Jalankan file hasil bootstrap pada database `customerstudio` dari psql. Setelah itu, verifikasi lewat `GET /health/tidb/schema`; hasil sukses harus menunjukkan 35 tabel dan `missing_tables: []`.

### Backend Worker
- Autentikasi tetap diverifikasi melalui Supabase Auth.
- Operasi SQL data aplikasi diteruskan melalui `HYPERDRIVE.connectionString` menggunakan driver `pg`.
- Parameter `?` dari adapter lama diterjemahkan menjadi parameter PostgreSQL `$1, $2, ...`.
- Pemeriksaan kolom `PRAGMA table_info` diganti dengan `information_schema.columns`.
- Sintaks SQLite `GLOB` dan `COLLATE NOCASE` pada aturan urutan customer sudah diganti dengan ekspresi PostgreSQL.
- Setiap request membuka dan menutup client; Hyperdrive mengelola pool koneksi di sisi Cloudflare.

### Batasan dan pengamanan
- Branch ini untuk staging dan belum boleh dipromosikan ke Production sebelum operasi baca/tulis, login, modul, serta sinkronisasi diuji.
- TiDB Cloud Starter PostgreSQL compatibility masih public preview; validasi fitur SQL aplikasi tetap wajib dilakukan sebelum penggunaan produksi.
- Jangan hapus secret Turso pada Worker produksi sampai cutover selesai dan tervalidasi.
- `customer_photos` tetap hanya menyimpan metadata/Drive ID; file foto fisik tetap berada di Google Drive.
