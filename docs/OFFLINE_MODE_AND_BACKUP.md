# CustomerStudio V95 — Offline Mode and SQLite Backup

## Local database
- The running SQLite WASM database is continuously persisted to IndexedDB using database `CustomerStudioSQLite`, object store `files`, key `main`.
- The new **Backup SQLite (.sqlite)** action exports the active local database, runs SQLite `PRAGMA integrity_check` against the exported bytes, and downloads a timestamped `CustomerStudio_V95_Backup_YYYYMMDD_HHMMSS.sqlite` file.
- **Pulihkan Backup** validates the selected file and required core tables before replacing the active local database and persisting it back to IndexedDB.
- Google Drive photos are stored separately and are not embedded in the SQLite backup.

## Offline access
- An offline entry option is shown only when the same browser profile contains a previously authenticated Supabase Auth session, a matching local cache owner, a saved access profile, and an IndexedDB database snapshot.
- The cached access profile is written only after `v95_get_my_access` succeeds online. It contains the user ID, owner ID, role, module permissions and active flag; it does not contain passwords, service-role keys or Supabase secrets.
- Offline access expires 30 days after the last successful Supabase access verification. This is a local grace period: access revocation or permission changes made while the device is offline cannot be known until the next successful online verification.
- The local database stays writable while offline. Change-queue records remain in IndexedDB; cloud push/pull and realtime work are suppressed until the network returns and the online Supabase access check succeeds.
- On reconnection, the app re-runs the normal online boot path. If that check fails, the local database remains available in offline mode.

## Browser and device requirements
- The database and Supabase session are specific to the same browser profile and application origin. A different browser, Windows user, computer, or origin has a separate IndexedDB and local storage.
- The app-shell service worker caches the V95 page, local integration scripts, and essential third-party libraries after the browser has opened the app online. First-time setup still requires an internet connection.
- Browser storage can still be cleared by the user or the browser. Use periodic SQLite downloads and keep backup files outside the browser profile.
