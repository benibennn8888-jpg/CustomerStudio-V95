# Menyiapkan sumber migrasi Turso → TiDB (Windows 11)

File database unduhan sebelumnya gagal `PRAGMA integrity_check`. Salah satu kemungkinan penyebabnya adalah file WAL pendamping tidak ikut dipindahkan.

## 1. Ekspor ulang dari database Turso asli

Buka PowerShell atau Windows Terminal, lalu jalankan:

```powershell
mkdir C:\V95-TiDB-Migration -Force
turso auth login
turso db list
turso db export customerstudio-v95 --output-file C:\V95-TiDB-Migration\customerstudio-v95.db --overwrite
```

Ganti `customerstudio-v95` hanya jika nama database yang ditampilkan `turso db list` berbeda.

**Penting:** untuk SQLite-backed Turso, perintah ekspor membuat file database dan dapat membuat file pendamping `customerstudio-v95.db-wal`. Biarkan keduanya di folder yang sama. Jangan hanya mengirim atau memindahkan file `.db` sebelum proses pemeriksaan selesai. Turso CLI menjelaskan bahwa WAL frames disimpan di file `.db-wal` yang menyertai file database. 

## 2. Periksa dan satukan database

Dari root repository CustomerStudio V95:

```powershell
py -3 migration\verify_turso_export.py C:\V95-TiDB-Migration\customerstudio-v95.db
```

Script ini:
- membuka sumber dalam mode read-only;
- memeriksa `PRAGMA integrity_check`;
- membaca daftar tabel, kolom, indeks, foreign key, view, trigger, dan jumlah baris;
- membaca WAL pendamping jika ada;
- membuat file tunggal `customerstudio-v95-verified.db` dengan `VACUUM INTO`;
- memeriksa integritas dan membandingkan jumlah baris sumber dan hasil;
- membuat manifest JSON tanpa mengekspor isi baris customer.

Jangan gunakan file hasil bila status bukan `VERIFIED`.

## 3. Kirim hasil pemeriksaan

Unggah dua file berikut ke percakapan:
- `customerstudio-v95-verified.db`
- `customerstudio-v95-manifest.json`

Jangan mengirim token Turso, password, atau connection string.

Setelah manifest dan file lolos pemeriksaan, kita gunakan struktur database cloud yang benar untuk membuat DDL PostgreSQL-compatible TiDB. DDL tidak akan dibuat dari skema cache SQLite browser, karena cache lokal bukan sumber skema cloud yang otoritatif.

## Catatan kuota TiDB PostgreSQL-compatible Starter

Saat ini PostgreSQL-compatible Starter masih public preview. Dokumentasi TiDB menyebut gratis selama public preview untuk maksimal 10 instance pertama yang memenuhi syarat di organisasi, dengan kuota per instance 50 GiB row-based storage dan 500 juta RU per bulan. Setelah kuota gratis terlampaui, penggunaan berlebih dapat dibatasi atau layanan ditangguhkan. Jadi ini bukan jaminan gratis permanen; pantau kebijakan preview sebelum aplikasi produksi dipindahkan.

## 4. Menyiapkan koneksi TiDB ke Cloudflare Hyperdrive

Setelah database TiDB PostgreSQL-compatible Starter tersedia, dari menu **Connect** salin host, port, database, user, dan password. Jangan masukkan connection string ke Git, chat, atau file Worker. Buat user/password terpisah untuk koneksi Worker bila console menyediakan pengaturan akun database.

Di folder `worker` pada repository, buat konfigurasi Hyperdrive terpisah untuk staging. Hyperdrive mendukung PostgreSQL dan database yang kompatibel PostgreSQL; Worker ini memakai driver `pg` versi minimal 8.16.3 dan `nodejs_compat`:

```powershell
npx wrangler hyperdrive create customerstudio-v95-tidb-staging --connection-string="postgres://USER:PASSWORD@HOST:PORT/DATABASE"
```

Command akan mengembalikan ID Hyperdrive. Isi ID itu hanya pada file `worker/wrangler.tidb-staging.example.toml` di working copy lokal atau buat file konfigurasi staging privat. Jangan pernah mengganti binding di `worker/wrangler.toml` produksi. Karena command berisi password, jalankan hanya di terminal pribadi dan jangan bagikan riwayat terminal atau tangkapan layar yang menampilkan connection string. Alternatifnya, buat konfigurasi lewat Cloudflare Dashboard Hyperdrive.

Pastikan password di connection string di-URL-encode bila memiliki karakter khusus. Jangan menempelkan connection string asli ke issue, PR, chat, atau file yang di-commit.

**Catatan:** konfigurasi Hyperdrive dan adapter `pg` sudah disiapkan pada PR #79, tetapi koneksi ke TiDB belum diuji secara langsung. Setelah skema staging dibuat, kita akan menguji `/health`, login/Auth, pembacaan profil, CRUD, change cursor, dan modul V95 satu per satu. TiDB PostgreSQL-compatible Starter masih berstatus public preview; batas kompatibilitas PostgreSQL harus diuji di endpoint nyata.

## 5. Jangan lakukan cutover dulu

- Jangan hapus atau mematikan Turso.
- Jangan mengubah URL Worker produksi.
- Jangan merge PR #79 hanya untuk mengaktifkan TiDB.
- Jangan deploy file `wrangler.tidb-staging.example.toml` sebelum Hyperdrive ID, secret staging, dan skema staging siap.
