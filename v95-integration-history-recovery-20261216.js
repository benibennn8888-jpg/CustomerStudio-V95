/* CustomerStudio V95 - controlled archive recovery helpers.
   Restores only missing legacy survey rows from the retired Supabase data API,
   and restores dated Move Route rows from a verified SQLite-export JSON archive.
   No customer/assignment tables are rewritten and no schema migration is run. */
(function () {
  'use strict';

  const MAX_PAGE = 1000;
  const WRITE_BATCH = 80;
  const HISTORY_ID_MAX = 2147483647;

  function status(id, message, isError) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = message || '';
    el.style.color = isError ? '#b42318' : '';
  }

  function getRuntime() {
    const client = window.v95GetSupabaseClient?.();
    const context = window.v95GetAccessContext?.() || {};
    const ownerId = String(context.owner_id || context.session?.user?.id || '');
    if (window.CDS_V95_TEST_MODE) throw new Error('Mode Uji Coba tidak diizinkan mengakses sumber pemulihan.');
    if (window.CDS_V95_OFFLINE_MODE) throw new Error('Pemulihan cloud memerlukan Login Normal / koneksi online.');
    if (!client || !context.session || !ownerId) throw new Error('Login Normal belum siap. Login ulang lalu coba pemulihan.');
    return { client, context, ownerId };
  }

  async function getAccessToken(client) {
    const result = await client.auth.getSession();
    if (result.error) throw new Error('Sesi login tidak dapat diperiksa: ' + result.error.message);
    const token = result.data?.session?.access_token || '';
    if (!token) throw new Error('Token login tidak tersedia. Login ulang terlebih dahulu.');
    return token;
  }

  function validDate(value) {
    const date = String(value || '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return '';
    const d = new Date(date + 'T00:00:00Z');
    return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === date ? date : '';
  }

  async function fetchLegacySupabaseRows(table, ownerId, token, apiKey) {
    const base = String(window.CDS_V95_CONFIG?.SUPABASE_URL || '').replace(/\/+$/, '');
    if (!base || !apiKey) throw new Error('Konfigurasi sumber Supabase lama tidak tersedia.');
    const all = [];
    let offset = 0;
    for (;;) {
      const url = new URL(base + '/rest/v1/' + encodeURIComponent(table));
      url.searchParams.set('select', '*');
      url.searchParams.set('owner_id', 'eq.' + ownerId);
      url.searchParams.set('order', 'survey_date.asc');
      const response = await window.fetch(url.toString(), {
        method: 'GET',
        headers: {
          apikey: apiKey,
          Authorization: 'Bearer ' + token,
          Accept: 'application/json',
          Range: offset + '-' + (offset + MAX_PAGE - 1),
          'Range-Unit': 'items'
        },
        cache: 'no-store'
      });
      let payload = [];
      try { payload = await response.json(); } catch (_) {}
      if (!response.ok) {
        const detail = payload?.message || payload?.hint || payload?.details || payload?.error || ('HTTP ' + response.status);
        const err = new Error(table + ': ' + detail);
        err.status = response.status;
        err.tableMissing = response.status === 404 || /does not exist|could not find the table|schema cache|PGRST205/i.test(String(detail));
        throw err;
      }
      if (!Array.isArray(payload)) throw new Error(table + ': format data sumber lama tidak valid.');
      all.push(...payload);
      if (payload.length < MAX_PAGE) break;
      offset += payload.length;
      if (offset >= 100000) throw new Error(table + ': pemulihan dihentikan pada 100.000 baris untuk menjaga penggunaan memori.');
    }
    return all;
  }

  function cleanLegacyRows(table, sourceRows, ownerId) {
    const fields = table === 'customer_survey_history'
      ? ['customer_code', 'survey_date', 'survey_source', 'notes', 'source_file', 'created_at', 'updated_at']
      : ['customer_code', 'survey_date', 'store_category', 'road_type', 'location_type', 'number_code', 'store_problem_reason', 'survey_lat', 'survey_lon', 'gps_accuracy_m', 'gps_captured_at', 'created_at', 'updated_at'];
    const out = [];
    for (const source of sourceRows || []) {
      const code = String(source?.customer_code || '').trim();
      const date = validDate(source?.survey_date);
      if (!code || !date) continue;
      const row = { owner_id: ownerId, customer_code: code, survey_date: date };
      for (const field of fields) {
        if (field === 'customer_code' || field === 'survey_date') continue;
        if (source[field] !== undefined) row[field] = source[field];
      }
      out.push(row);
    }
    return out;
  }

  async function restoreSurveyArchive() {
    const button = document.getElementById('v95SurveyRestoreLegacy');
    const id = 'v95SurveyRestoreStatus';
    if (button) { button.disabled = true; button.textContent = 'Memeriksa arsip lama…'; }
    try {
      const runtime = getRuntime();
      const token = await getAccessToken(runtime.client);
      const apiKey = String(window.CDS_V95_CONFIG?.SUPABASE_PUBLISHABLE_KEY || '');
      const sources = ['customer_survey_history', 'customer_survey_entries'];
      let totalFound = 0;
      let totalWritten = 0;
      let missingTables = 0;
      const errors = [];

      for (const table of sources) {
        status(id, 'Membaca sumber lama ' + table + '…');
        let rowsFromLegacy = [];
        try {
          rowsFromLegacy = await fetchLegacySupabaseRows(table, runtime.ownerId, token, apiKey);
        } catch (error) {
          if (error.tableMissing) {
            missingTables++;
            errors.push(table + ': tabel lama tidak tersedia');
            continue;
          }
          throw error;
        }
        const cleaned = cleanLegacyRows(table, rowsFromLegacy, runtime.ownerId);
        totalFound += cleaned.length;
        for (let i = 0; i < cleaned.length; i += WRITE_BATCH) {
          const batch = cleaned.slice(i, i + WRITE_BATCH);
          const result = await runtime.client.from(table).upsert(batch, {
            onConflict: 'owner_id,customer_code,survey_date'
          });
          if (result.error) {
            throw new Error('Gagal memulihkan ' + table + ' batch ' + (Math.floor(i / WRITE_BATCH) + 1) + ': ' + result.error.message);
          }
          totalWritten += batch.length;
          status(id, 'Memulihkan ' + table + ': ' + totalWritten.toLocaleString('id-ID') + ' / ' + totalFound.toLocaleString('id-ID') + ' baris ditemukan…');
        }
      }

      if (typeof window.v95SurveyRefreshDates === 'function') {
        await window.v95SurveyRefreshDates(true);
      }
      if (!totalFound) {
        status(id, 'Sumber Supabase lama tidak mengembalikan tanggal survey. Tabel yang tidak tersedia: ' + missingTables + '. Data TiDB tidak diubah.');
      } else {
        status(id, 'Selesai memeriksa sumber lama: ' + totalFound.toLocaleString('id-ID') + ' baris ditemukan; ' + totalWritten.toLocaleString('id-ID') + ' baris dikirim sebagai upsert aman. Baris yang sudah ada tidak digandakan.' + (errors.length ? ' Catatan: ' + errors.join('; ') : ''));
      }
    } catch (error) {
      status(id, 'Pemulihan Survey gagal: ' + (error.message || String(error)), true);
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Pulihkan tanggal dari Supabase lama'; }
    }
  }

  function historySignature(row) {
    return [
      String(row.process_date || ''),
      String(row.customer_code || ''),
      String(row.target_da || ''),
      String(row.target_route || ''),
      String(row.target_week || '')
    ].join('|').toUpperCase();
  }

  function makeLocalHistoryId() {
    for (let attempt = 0; attempt < 50; attempt++) {
      const bytes = new Uint32Array(1);
      crypto.getRandomValues(bytes);
      const candidate = (Number(bytes[0]) % HISTORY_ID_MAX) + 1;
      const found = rows('SELECT 1 AS yes FROM move_route_history WHERE id=? LIMIT 1', [candidate]);
      if (!found.length) return candidate;
    }
    throw new Error('Tidak dapat membuat ID lokal yang belum dipakai. Tidak ada data yang ditulis.');
  }

  function normalizeMoveArchiveRow(source) {
    const processDate = validDate(source?.process_date);
    const customerCode = String(source?.customer_code || '').trim();
    const targetDa = String(source?.target_da || '').trim();
    const targetRoute = String(source?.target_route || '').trim();
    const targetWeek = String(source?.target_week || '').trim();
    if (!processDate || !customerCode || !targetDa || !targetRoute || !targetWeek) return null;
    let resultJson = source?.result_json;
    if (typeof resultJson === 'string') {
      try { resultJson = JSON.parse(resultJson); } catch (_) { return null; }
    }
    if (!resultJson || typeof resultJson !== 'object' || Array.isArray(resultJson)) return null;
    return {
      process_date: processDate,
      created_at: String(source?.created_at || (processDate + 'T00:00:00.000Z')),
      customer_code: customerCode,
      target_da: targetDa,
      target_route: targetRoute,
      target_week: targetWeek,
      result_json: JSON.stringify(resultJson)
    };
  }

  async function fetchRemoteHistoryForDate(client, ownerId, date) {
    const all = [];
    let offset = 0;
    for (;;) {
      const result = await client.from('move_route_history')
        .select('process_date,customer_code,target_da,target_route,target_week')
        .eq('owner_id', ownerId)
        .eq('process_date', date)
        .range(offset, offset + MAX_PAGE - 1);
      if (result.error) throw new Error('Gagal memeriksa riwayat cloud tanggal ' + date + ': ' + result.error.message);
      const batch = result.data || [];
      all.push(...batch);
      if (batch.length < MAX_PAGE) break;
      offset += batch.length;
      if (offset >= 5000) throw new Error('Riwayat tanggal ' + date + ' melebihi 5.000 baris; pemulihan dihentikan agar tidak membebani TiDB.');
    }
    return all;
  }

  async function restoreMoveRouteArchive(file) {
    const button = document.getElementById('mvRestoreArchivePick');
    const input = document.getElementById('mvRestoreArchiveFile');
    const id = 'mvRestoreArchiveStatus';
    if (button) { button.disabled = true; button.textContent = 'Memeriksa arsip…'; }
    try {
      const runtime = getRuntime();
      if (typeof db === 'undefined' || !db) throw new Error('Database lokal belum siap. Buka aplikasi sampai modul Pindah Rute siap.');
      if (typeof window.mvSyncHistoryAcrossDevices !== 'function') throw new Error('Fungsi sinkronisasi riwayat Pindah Rute belum siap.');
      const parsed = JSON.parse(await file.text());
      if (parsed?.schema !== 'customerstudio.move_route_history.archive.v1' || !Array.isArray(parsed.records)) {
        throw new Error('Format arsip tidak dikenali. Gunakan file MoveRoute_Recovery_2026-12-01.json yang disediakan.');
      }
      if (!parsed.records.length) throw new Error('Arsip tidak berisi riwayat.');
      if (parsed.records.length > 5000) throw new Error('Arsip terlalu besar. Maksimum 5.000 baris per pemulihan.');
      const records = parsed.records.map(normalizeMoveArchiveRow).filter(Boolean);
      if (!records.length) throw new Error('Tidak ada baris arsip dengan tanggal, customer, DA, rute, pekan, dan result_json yang valid.');
      const dates = [...new Set(records.map(x => x.process_date))].sort();
      let inserted = 0;
      let alreadyPresent = 0;
      let ignored = parsed.records.length - records.length;

      for (const date of dates) {
        status(id, 'Memeriksa riwayat cloud dan lokal untuk ' + date + '…');
        const remote = await fetchRemoteHistoryForDate(runtime.client, runtime.ownerId, date);
        const local = rows('SELECT process_date,customer_code,target_da,target_route,target_week FROM move_route_history WHERE process_date=?', [date]);
        const known = new Set([...remote, ...local].map(historySignature));
        for (const record of records.filter(x => x.process_date === date)) {
          const signature = historySignature(record);
          if (known.has(signature)) { alreadyPresent++; continue; }
          const idValue = makeLocalHistoryId();
          db.run(
            'INSERT INTO move_route_history(id,process_date,created_at,customer_code,target_da,target_route,target_week,result_json) VALUES(?,?,?,?,?,?,?,?)',
            [idValue, record.process_date, record.created_at, record.customer_code, record.target_da, record.target_route, record.target_week, record.result_json]
          );
          known.add(signature);
          inserted++;
        }
      }

      if (inserted) {
        if (typeof persist === 'function') await persist();
        for (const date of dates) {
          status(id, 'Mengirim arsip riwayat tanggal ' + date + ' ke database utama…');
          const synced = await window.mvSyncHistoryAcrossDevices({ publishDate: date, skipAssignments: true });
          if (synced?.error) throw new Error(String(synced.error));
        }
      }
      if (typeof window.mvRefreshHistoryDateOptions === 'function') await window.mvRefreshHistoryDateOptions(true);
      if (typeof mvLoadHistory === 'function') mvLoadHistory();
      if (typeof mvShowHistory === 'function') mvShowHistory();
      status(id, 'Pemulihan riwayat selesai. Dipulihkan: ' + inserted + '; sudah ada: ' + alreadyPresent + '; baris arsip diabaikan karena tidak valid: ' + ignored + '. Data Customer / assignments tidak diubah.');
    } catch (error) {
      status(id, 'Pemulihan Pindah Rute gagal: ' + (error.message || String(error)), true);
    } finally {
      if (button) { button.disabled = false; button.textContent = 'Pulihkan arsip Pindah Rute'; }
      if (input) input.value = '';
    }
  }

  function bind() {
    const surveyButton = document.getElementById('v95SurveyRestoreLegacy');
    if (surveyButton && !surveyButton.dataset.bound) {
      surveyButton.dataset.bound = '1';
      surveyButton.addEventListener('click', restoreSurveyArchive);
    }
    const moveButton = document.getElementById('mvRestoreArchivePick');
    const moveInput = document.getElementById('mvRestoreArchiveFile');
    if (moveButton && moveInput && !moveButton.dataset.bound) {
      moveButton.dataset.bound = '1';
      moveButton.addEventListener('click', () => moveInput.click());
      moveInput.addEventListener('change', () => {
        const file = moveInput.files?.[0];
        if (file) restoreMoveRouteArchive(file);
      });
    }
  }

  bind();
  window.CDS_V95_HISTORY_RECOVERY = Object.freeze({
    restoreSurveyArchive,
    restoreMoveRouteArchive,
    historySignature
  });
})();