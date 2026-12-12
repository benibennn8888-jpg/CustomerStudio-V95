# CustomerStudio V95 — Turso Worker API v1

Paket ini berada di branch `feature/turso-worker-api-v1`. Branch `main` / baseline V95 tidak diubah.

## Arsitektur dan keamanan
- Login tetap melalui Supabase Auth.
- Setiap request membawa Supabase access token sebagai Bearer.
- Worker memvalidasi token melalui Supabase Auth `/auth/v1/user` menggunakan Supabase publishable key.
- Worker mengambil profil aktif dari Turso `v95_user_access`.
- `owner_id` selalu diambil dari profil yang tervalidasi; nilai dari browser tidak dipercaya.
- Akses tabel mengikuti peta modul hasil ekspor fungsi `v95_can_access_table`.
- Sistem table `v95_user_access`, `v95_change_log`, dan `v95_sync_changes` tidak dibuka melalui CRUD umum.
- Cloudflare Worker memakai entry point `@libsql/client/web`.

## Setup dari terminal WSL
1. Masuk folder:
   ```bash
   cd /mnt/f/DOWNLOAD/customerstudio_v95_migration_toolkit/worker
   ```
2. Instal:
   ```bash
   npm install
   npx wrangler login
   ```
3. Buat Worker secrets (jangan tulis secret di file Git):
   ```bash
   npx wrangler secret put TURSO_URL
   npx wrangler secret put TURSO_AUTH_TOKEN
   npx wrangler secret put SUPABASE_PUBLISHABLE_KEY
   ```
   TURSO_URL adalah URL libsql database `customerstudio-v95` dari `turso db list`.
4. Ganti `CORS_ORIGINS` pada `wrangler.toml` dari `*` menjadi origin aplikasi V95 yang tepat sebelum deploy produksi.
5. Validasi dan deploy:
   ```bash
   npm run check
   npm run deploy
   ```

## Endpoint v1
- `GET /health`: koneksi database.
- `GET /v1/me`: profil login dan daftar modul.
- `GET /v1/admin/users`: daftar akun satu tenant, hanya Owner/Admin.
- `GET /v1/data/:table?limit=100&offset=0&order_by=...`: baca data.
- `POST /v1/data/:table/search`: baca dengan filter, kolom, urutan dan pagination.
- `POST /v1/data/:table`: upsert satu row atau beberapa row.
- `POST /v1/data/:table/bulk-upsert`: upsert batch maksimum 100 row.
- `POST /v1/data/:table/bulk-delete`: hapus berdasarkan maksimum 500 primary key.
- `PATCH /v1/data/:table/:primaryKey`: ubah satu row.
- `DELETE /v1/data/:table/:primaryKey`: hapus satu row.

## Batasan v1 — belum siap untuk mengalihkan trafik produksi
- Ini adalah API dasar, bukan adapter `supabase-js` yang kompatibel langsung.
- Belum ada endpoint perubahan hak akses user (RPC pengganti `v95_admin_set_user_access`).
- Belum ada mekanisme realtime, sync change queue, retry/acknowledgement offline, atau full reconciliation.
- Belum ada integrasi frontend V95. Jangan mengganti `v95-integration.js` atau `index.html` dengan paket ini.
- Peta modul harus diselaraskan lagi dengan source SQL jika policy/function berubah.
- Uji tenant isolation, auth, CRUD, schema, dan sync sebelum memakai untuk data operasional.
- Supabase tetap sumber autentikasi; jika Supabase Auth gagal dihubungi, API menolak request (fail closed).
