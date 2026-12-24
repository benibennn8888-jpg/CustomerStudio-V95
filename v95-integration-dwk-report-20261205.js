/* CustomerStudio V95 - Laporan DWK (Daftar Waktu Kunjung)
 * Import TXT CLP/PWK, calculate LL from active local customer assignments,
 * build editable RKP Alasan, and render WhatsApp-ready PNG reports.
 */
(function () {
  'use strict';

  const MODULE_ID = 'v95-dwk-module';
  const STORAGE_KEY = 'v95_dwk_reason_overrides_v1';
  const SUGGESTION_CAPTIONS_STORAGE_KEY = 'v95_dwk_suggestion_captions_v1';
  const FAR_ROUTE_DISTRICTS_STORAGE_KEY = 'v95_dwk_far_route_districts_v1';
  const DEFAULT_SUGGESTION_CAPTIONS = {
    'Rute jauh': 'Rute jauh',
    'Menunggu aprove atasan': 'Menunggu aprove atasan',
    'Kendala sinkron ulang tablet': 'Kendala sinkron ulang tablet'
  };
  const LL_STORAGE_KEY = 'v95_dwk_ll_overrides_v1';
  const ARCHIVE_STORAGE_KEY = 'v95_dwk_nonstandard_da_archive_v1';
  const ARCHIVE_RUNS_STORAGE_KEY = 'v95_dwk_archive_runs_v1';
  const ARCHIVE_DELETED_DATES_STORAGE_KEY = 'v95_dwk_archive_deleted_dates_v1';
  const ARCHIVE_CLOUD_PREFIX = 'v95_dwk_archive_v2';
  const MONTHS = { JAN: 0, FEB: 1, MAR: 2, APR: 3, MAY: 4, JUN: 5, JUL: 6, AUG: 7, SEP: 8, OCT: 9, NOV: 10, DEC: 11 };
  const DIVISIONS_OT = ['AB2', 'AB3'];
  const DIVISION_AB4 = ['AB4'];
  const ACTIVE_DIVISIONS = ['AB2', 'AB3', 'AB23', 'AB4', 'SPC BB', 'HGT'];
  const state = {
    imported: [],
    date: '',
    route: null,
    week: '',
    dayName: '',
    sourceInfo: [],
    recordsByDepot: { '2612-CLC': [], '2613-PWK': [] },
    daByDepot: { '2612-CLC': new Map(), '2613-PWK': new Map() },
    salesByDepot: { '2612-CLC': [], '2613-PWK': [] },
    reports: {},
    canvases: {},
    reasons: {},
    suggestionCaptions: {...DEFAULT_SUGGESTION_CAPTIONS},
    farRouteDistricts: {},
    llOverrides: {},
    archive: [],
    archiveRuns: [],
    archiveDeletedDates: {},
    archiveCloudSyncPromise: null,
    archiveCloudSyncTimer: null,
    archiveCloudLastSync: '',
    ready: false,
    thresholds: { departure: '08:00', firstCall: '09:15', suggestionLate: '08:20' },
  };

  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const upper = (v) => String(v ?? '').trim().toUpperCase();
  const pad2 = (n) => String(n).padStart(2, '0');
  const daysID = ['MINGGU', 'SENIN', 'SELASA', 'RABU', 'KAMIS', 'JUMAT', 'SABTU'];
  const dayLabel = (date) => daysID[new Date(date + 'T00:00:00').getDay()];

  function notify(message, kind = 'info') {
    if (typeof window.toast === 'function') { window.toast(message); return; }
    let el = $('dwkToast');
    if (!el) {
      el = document.createElement('div'); el.id = 'dwkToast';
      Object.assign(el.style, { position: 'fixed', right: '22px', bottom: '22px', zIndex: 99999, maxWidth: '420px', padding: '12px 16px', borderRadius: '10px', color: '#fff', background: '#263342', boxShadow: '0 8px 28px #0003', fontSize: '13px' });
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.style.background = kind === 'error' ? '#b91c1c' : kind === 'success' ? '#047857' : '#263342';
    el.style.display = 'block';
    clearTimeout(el._hideTimer); el._hideTimer = setTimeout(() => { el.style.display = 'none'; }, 3500);
  }

  function styleAndMarkup() {
    if (!document.getElementById('dwkStyle')) {
      const style = document.createElement('style'); style.id = 'dwkStyle';
      style.textContent = `
        #dwkPage .dwk-card{margin-bottom:13px}
        #dwkPage .dwk-intro{display:flex;gap:16px;align-items:flex-start;justify-content:space-between;flex-wrap:wrap}
        #dwkPage .dwk-upload-grid{display:grid;grid-template-columns:minmax(260px,1.4fr) auto auto;gap:9px;align-items:end}
        #dwkPage .dwk-upload-grid label{display:block;font-size:12px;font-weight:650;color:var(--muted);}
        #dwkPage .dwk-upload-grid input[type=file]{width:100%;margin-top:6px;padding:10px;border:1px solid var(--line);border-radius:9px;background:var(--panel);color:var(--ink)}
        #dwkPage .dwk-chip-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
        #dwkPage .dwk-chip{display:inline-flex;align-items:center;gap:6px;background:var(--soft,#f2f5fb);border:1px solid var(--line);border-radius:999px;padding:6px 10px;font-size:12px;color:var(--ink)}
        #dwkPage .dwk-status{padding:10px 12px;border:1px solid var(--line);border-radius:9px;background:var(--soft,#f6f8fc);font-size:12px;color:var(--muted);margin-top:10px;line-height:1.5}
        #dwkPage .dwk-kpi-grid{display:grid;grid-template-columns:repeat(4,minmax(130px,1fr));gap:9px;margin-top:12px}
        #dwkPage .dwk-kpi{border:1px solid var(--line);border-radius:10px;padding:10px 12px;background:var(--panel)}
        #dwkPage .dwk-kpi small{display:block;color:var(--muted);font-size:11px;margin-bottom:5px}
        #dwkPage .dwk-kpi b{font-size:19px;font-weight:750;color:var(--ink)}
        #dwkPage .dwk-thresholds{display:grid;grid-template-columns:repeat(3,minmax(110px,160px));gap:10px;align-items:end}
        #dwkPage .dwk-thresholds label{font-size:11px;color:var(--muted);font-weight:650}
        #dwkPage .dwk-thresholds input{width:100%;margin-top:5px;padding:7px 9px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--ink)}
        #dwkPage .dwk-suggestion-settings{display:grid;grid-template-columns:repeat(3,minmax(180px,1fr));gap:10px;margin-top:10px}
        #dwkPage .dwk-suggestion-settings label{display:flex;flex-direction:column;gap:5px;font-size:11px;font-weight:650;color:var(--muted)}
        #dwkPage .dwk-suggestion-settings input{width:100%;padding:8px 9px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--ink);font:inherit;font-weight:400}
        #dwkPage .dwk-suggestion-settings-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:10px}
        #dwkPage .dwk-far-route-map-list{display:flex;flex-direction:column;gap:6px}
        #dwkPage .dwk-far-route-map-row{display:grid;grid-template-columns:minmax(90px,130px) 1fr auto;gap:8px;align-items:center;padding:7px 9px;border:1px solid var(--line);border-radius:7px;background:var(--panel);font-size:11px}
        #dwkPage .dwk-far-route-map-row button{padding:4px 8px;font-size:10px}

        @media(max-width:700px){#dwkPage .dwk-suggestion-settings{grid-template-columns:1fr}}
        #dwkPage .dwk-table-wrap{overflow:auto;max-width:100%;border:1px solid var(--line);border-radius:9px}
        #dwkPage table.dwk-table{border-collapse:collapse;width:100%;min-width:1120px;font-size:11px;white-space:nowrap}
        #dwkPage table.dwk-table th{background:var(--soft,#f2f5fa);font-weight:700;color:var(--muted);text-align:left;padding:8px 9px;border-bottom:1px solid var(--line);position:sticky;top:0;z-index:1}
        #dwkPage table.dwk-table td{padding:7px 9px;border-bottom:1px solid var(--line);vertical-align:middle;color:var(--ink)}
        #dwkPage table.dwk-table tr:last-child td{border-bottom:0}
        #dwkPage .dwk-reason-input{width:100%;min-width:180px;max-width:420px;padding:6px 8px;border:1px solid var(--line);border-radius:6px;background:var(--panel);color:var(--ink);font:inherit;font-size:11px}
        #dwkPage .dwk-output-grid{display:grid;grid-template-columns:1fr;gap:13px}
        #dwkPage .dwk-output-card{padding:12px}
        #dwkPage .dwk-output-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:9px}
        #dwkPage .dwk-output-head h3{margin:0;font-size:14px}
        #dwkPage .dwk-output-actions{display:flex;gap:7px;flex-wrap:wrap}
        #dwkPage .dwk-preview{width:100%;display:block;height:auto;border:1px solid var(--line);border-radius:6px;background:#fff}
        #dwkPage .dwk-preview-wrap{overflow-x:auto;max-width:100%;background:#f4f6fa;border-radius:7px;padding:7px}
        #dwkPage .dwk-muted{color:var(--muted);font-size:11px}
        #dwkPage .dwk-alert{border-left:4px solid #d97706;padding:9px 11px;background:#fffbeb;color:#854d0e;border-radius:7px;font-size:12px;margin-top:9px}
        #dwkPage .dwk-ll-check-intro{margin:0 0 10px;color:var(--muted);font-size:11px;line-height:1.5}
        #dwkPage .dwk-ll-table{min-width:980px}
        #dwkPage .dwk-ll-table td,#dwkPage .dwk-ll-table th{text-align:center;vertical-align:middle}
        #dwkPage .dwk-ll-table td:nth-child(3){text-align:left;min-width:220px}
        #dwkPage .dwk-ll-table .dwk-ll-input{width:76px;min-width:76px;padding:6px 7px;text-align:center;font-weight:750}
        #dwkPage .dwk-ll-delta{font-weight:750}
        #dwkPage .dwk-ll-match{color:#15803d}
        #dwkPage .dwk-ll-diff{color:#b45309}
        #dwkPage .dwk-ll-no-file{color:var(--muted);font-size:10px}
        #dwkPage .dwk-ll-reset{padding:5px 8px;font-size:10px}
        #dwkPage .dwk-archive-table{min-width:2050px}
        #dwkPage .dwk-archive-toolbar{display:flex;gap:9px;align-items:end;flex-wrap:wrap;margin:0 0 12px}
        #dwkPage .dwk-archive-toolbar label{display:flex;flex-direction:column;gap:4px;font-size:11px;font-weight:700;color:var(--muted)}
        #dwkPage .dwk-archive-toolbar select{min-width:210px;min-height:36px;padding:7px 9px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--ink)}
        #dwkPage .dwk-archive-completion{align-self:center;padding:8px 10px;border:1px solid var(--line);border-radius:8px;background:var(--soft,#f6f8fc);font-size:11px;font-weight:700;color:var(--ink);white-space:nowrap}
        #dwkPage .dwk-archive-note{width:100%;min-width:220px;min-height:54px;resize:vertical;padding:7px 8px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--ink);font:inherit;font-size:11px;white-space:normal}
        #dwkPage .dwk-archive-note:disabled{background:var(--soft,#f2f5f8);color:var(--muted);opacity:.75;cursor:not-allowed}
        #dwkPage .dwk-archive-table td:nth-child(n+11){min-width:230px;white-space:normal}
        @media(max-width:560px){#dwkPage .dwk-archive-toolbar{align-items:stretch;flex-direction:column}#dwkPage .dwk-archive-toolbar button,#dwkPage .dwk-archive-toolbar label,#dwkPage .dwk-archive-toolbar select{width:100%}}
        #dwkPage .dwk-archive-table th,#dwkPage .dwk-archive-table td{vertical-align:top}
        #dwkPage .dwk-archive-note{width:100%;min-width:260px;min-height:54px;resize:vertical;padding:7px 8px;border:1px solid var(--line);border-radius:7px;background:var(--panel);color:var(--ink);font:inherit;font-size:11px;white-space:normal}
        #dwkPage .dwk-archive-flags{white-space:normal;min-width:220px;line-height:1.55}
        #dwkPage .dwk-archive-flag{display:inline-block;margin:1px 3px 2px 0;padding:3px 6px;border-radius:6px;background:#fff4df;color:#92400e;font-size:10px;font-weight:700}
        #dwkPage .dwk-section-title{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}
        #dwkPage .dwk-section-title h3{margin:0;font-size:14px}
        #dwkPage .dwk-badge{display:inline-flex;padding:3px 7px;border-radius:999px;font-size:10px;font-weight:700;background:#e8f5e9;color:#166534}
        #dwkPage .dwk-badge.warn{background:#fff4df;color:#92400e}
        #dwkPage .dwk-hidden{display:none!important}
        @media(max-width:900px){#dwkPage .dwk-upload-grid{grid-template-columns:1fr 1fr}#dwkPage .dwk-upload-grid label{grid-column:1/-1}#dwkPage .dwk-kpi-grid{grid-template-columns:repeat(2,minmax(110px,1fr))}}
        @media(max-width:560px){#dwkPage .dwk-upload-grid{grid-template-columns:1fr}#dwkPage .dwk-thresholds{grid-template-columns:repeat(3,minmax(90px,1fr))}#dwkPage .dwk-kpi-grid{grid-template-columns:repeat(2,minmax(90px,1fr))}}
      `;
      document.head.appendChild(style);
    }

    const nav = document.querySelector('.nav');
    if (nav && !nav.querySelector('[data-page="dwkPage"]')) {
      const anchor = nav.querySelector('[data-page="lpdPage"]') || nav.querySelector('[data-page="myMapsPage"]');
      const btn = document.createElement('button'); btn.type = 'button'; btn.dataset.page = 'dwkPage'; btn.innerHTML = '<span class="ico">◷</span>Laporan DWK';
      if (anchor && anchor.nextSibling) nav.insertBefore(btn, anchor.nextSibling); else nav.appendChild(btn);
      btn.addEventListener('click', () => { if (typeof setPage === 'function') setPage('dwkPage'); else activatePage(); });
    }

    if (!$('dwkPage')) {
      const markup = `
        <section id="dwkPage" class="page">
          <div class="sectiontitle"><h2>Laporan DWK — Daftar Waktu Kunjung</h2><span class="hint">TXT mentah → Rekap → Screenshot WhatsApp</span></div>
          <div class="card dwk-card">
            <div class="dwk-intro">
              <div><b>1. Import data mentah DWK</b><div class="hint" style="margin-top:5px">Pilih TXT dari depo CLP dan/atau PWK untuk tanggal yang sama. LL diambil otomatis dari Data Customer aktif pada Rute/HP dan Pekan yang sesuai.</div></div>
              <span class="dwk-chip">Tanpa SQL migration · Tidak mengubah database</span>
            </div>
            <div class="dwk-upload-grid" style="margin-top:12px">
              <label>File DWK TXT (bisa pilih CLP dan PWK sekaligus)<input id="dwkFiles" type="file" accept=".txt,text/plain" multiple></label>
              <button type="button" class="primary" id="dwkProcess">Proses DWK</button>
              <button type="button" id="dwkClear">Reset</button>
            </div>
            <div id="dwkFileList" class="dwk-chip-row"></div>
            <div id="dwkStatus" class="dwk-status">Belum ada file DWK diproses. Pilih TXT lalu klik <b>Proses DWK</b>.</div>
            <div id="dwkSummary" class="dwk-kpi-grid dwk-hidden"></div>
          </div>

          <div class="card dwk-card" id="dwkLlCheckCard">
            <div class="dwk-section-title">
              <div><h3>2. Crosscheck LL Database vs File DWK</h3><div class="hint" style="margin-top:4px">LL TXT dihitung dari customer unik yang tercatat pada daftar kunjungan per DA. Selisih positif berarti LL pada TXT lebih banyak daripada database.</div></div>
              <span id="dwkLlCheckCount" class="hint">Belum ada data.</span>
            </div>
            <div class="dwk-ll-check-intro">LL Database = jumlah customer aktif pada penugasan sesuai depo, rute, pekan, dan DA. LL TXT (Normal saja) = jumlah customer unik pada baris DWK yang keterangan rutenya Normal. Baris Acak rute dan keterangan rute lainnya tidak dihitung. Kolom LL Dipakai dapat diedit; koreksi tersimpan otomatis di browser ini dan akan masuk ke perhitungan % CALL, LB, total LL, serta gambar laporan.</div>
            <div class="dwk-table-wrap"><table class="dwk-table dwk-ll-table"><thead><tr><th>Depo</th><th>Kode DA</th><th>Nama DA</th><th>Divisi</th><th>LL Database</th><th>LL pada TXT (Normal saja)</th><th>Selisih TXT - DB</th><th>LL Dipakai (edit)</th><th>Sumber</th><th>Reset</th></tr></thead><tbody id="dwkLlCheckRows"><tr><td colspan="10" class="dwk-muted">Proses file TXT untuk membandingkan LL.</td></tr></tbody></table></div>
          </div>

          <div class="card dwk-card" id="dwkReasonCard">
            <div class="dwk-section-title"><div><h3>3. RKP Alasan — cek standar SOP dan ubah alasan manual</h3><div class="hint" style="margin-top:4px">Kolom Saran Otomatis bersifat baku sesuai hasil pemeriksaan SOP. Atur teks turunannya pada Pengaturan teks Keterangan otomatis; Keterangan per DA tetap dapat ditambah manual.</div></div><span id="dwkReasonCount" class="hint">Belum ada data.</span></div>
            <details style="margin-bottom:10px"><summary class="small" style="cursor:pointer;font-weight:650">Pengaturan batas waktu standar</summary>
              <div class="dwk-thresholds" style="margin-top:10px">
                <label>Jam berangkat standar<input id="dwkThresholdDeparture" type="time" value="08:00"></label>
                <label>Call pertama standar<input id="dwkThresholdFirstCall" type="time" value="09:15"></label>
                <label>Batas alasan menunggu approve<input id="dwkThresholdLate" type="time" value="08:20"></label>
              </div>
            </details>
            <details id="dwkSuggestionSettings" style="margin-bottom:10px">
              <summary class="small" style="cursor:pointer;font-weight:650">Pengaturan teks Keterangan otomatis</summary>
              <p class="dwk-muted" style="margin:9px 0 0">Saran Otomatis di tabel tetap baku. Ubah frasa yang akan dimasukkan ke Keterangan dan gambar laporan untuk masing-masing hasil aturan.</p>
              <div class="dwk-suggestion-settings">
                <label>Jika Saran Otomatis: Rute jauh<input id="dwkCaptionRouteFar" type="text" value="${esc(state.suggestionCaptions['Rute jauh'])}"></label>
                <label>Jika Saran Otomatis: Menunggu aprove atasan<input id="dwkCaptionApproval" type="text" value="${esc(state.suggestionCaptions['Menunggu aprove atasan'])}"></label>
                <label>Jika Saran Otomatis: Kendala sinkron ulang tablet<input id="dwkCaptionSyncTablet" type="text" value="${esc(state.suggestionCaptions['Kendala sinkron ulang tablet'])}"></label>
              </div>
              <div class="dwk-suggestion-settings-actions">
                <button type="button" class="primary" id="dwkSaveSuggestionCaptions">Simpan pengaturan keterangan</button>
                <button type="button" id="dwkResetSuggestionCaptions">Kembalikan default</button>
                <span class="dwk-muted">Tersimpan pada browser/perangkat ini.</span>
              </div>
              <hr style="border:0;border-top:1px solid var(--line);margin:14px 0">
              <h4 style="font-size:12px;margin:0 0 5px">Pemetaan Kecamatan untuk Rute Jauh</h4>
              <p class="dwk-muted" style="margin:0 0 9px">Masukkan kode DA dan kecamatan yang dituju. Jika hasil aturan adalah Rute jauh, Keterangan otomatis menjadi, misalnya, <b>Rute jauh (Dayeuhluhur)</b>. Kolom Saran Otomatis tetap Rute jauh.</p>
              <div class="dwk-suggestion-settings">
                <label>Kode DA (6 digit)<input id="dwkFarRouteDaCode" type="text" inputmode="numeric" maxlength="6" placeholder="221240"></label>
                <label>Kecamatan tujuan<input id="dwkFarRouteDistrictName" type="text" placeholder="Dayeuhluhur"></label>
                <div class="dwk-suggestion-settings-actions" style="margin-top:0;align-items:end">
                  <button type="button" class="primary" id="dwkFarRouteMappingSave">Simpan pemetaan DA</button>
                </div>
              </div>
              <div id="dwkFarRouteMappingList" style="margin-top:10px"></div>
            </details>
            <div class="dwk-table-wrap"><table class="dwk-table"><thead><tr><th>Depo</th><th>Kode DA</th><th>Nama DA</th><th>Divisi</th><th>Jam Berangkat</th><th>Call Pertama</th><th>Not STD</th><th>Saran Otomatis (RKP M)</th><th>Keterangan (bisa diedit)</th></tr></thead><tbody id="dwkReasonRows"><tr><td colspan="9" class="dwk-muted">Belum ada rekap DWK.</td></tr></tbody></table></div>
          </div>

          <div class="card dwk-card" id="dwkOutputCard">
            <div class="dwk-section-title"><div><h3>4. Output laporan untuk WhatsApp</h3><div class="hint" style="margin-top:4px">Empat gambar mengikuti sheet <b>ot clp</b>, <b>ot pwk</b>, <b>ab4 clp</b>, dan <b>ab4 pwk</b>.</div></div><span id="dwkOutputDate" class="hint">Belum diproses.</span></div>
            <div class="dwk-output-grid" id="dwkOutputGrid">
              <div class="dwk-status">Output akan muncul setelah TXT diproses.</div>
            </div>
          </div>

          <div class="card dwk-card" id="dwkArchiveCard">
            <div class="dwk-section-title">
              <div><h3>5. Arsip DA Tidak Sesuai Standar</h3>
                <div class="hint" style="margin-top:4px">Hanya DA dengan minimal satu ketidaksesuaian yang masuk arsip: CALL di bawah 100%, berangkat dagang setelah 08:00, atau call pertama setelah 09:00. LL mengikuti nilai <b>LL Dipakai</b> yang sudah dikoreksi pada Crosscheck.</div>
              </div>
              <span id="dwkArchiveCount" class="hint">Belum ada arsip.</span>
            </div>
            <div class="dwk-ll-check-intro">Terdapat tiga keterangan terpisah. Kolom hanya dapat diisi apabila kategori tersebut tidak standar; kategori yang sudah standar akan terkunci. Tekan <b>Simpan ke Arsip</b> setelah hasil DWK dan koreksi LL selesai. Arsip tersimpan lokal dan disinkronkan ke cloud untuk komputer lain dengan akun yang sama.</div>
            <div class="dwk-archive-toolbar">
              <button type="button" class="primary" id="dwkArchiveSave" disabled>▣ Simpan ke Arsip</button>
              <button type="button" id="dwkArchiveSync">↻ Sinkronkan Arsip</button>
              <span id="dwkArchiveSyncStatus" class="dwk-muted">Arsip perangkat ini</span>
              <label>Filter / Export tanggal<select id="dwkArchiveExportDate"><option value="">Semua tanggal</option></select></label>
              <span id="dwkArchiveCompletion" class="dwk-archive-completion">Keterangan terisi: 0/0 · 100%</span>
              <button type="button" id="dwkArchiveDeleteDate" disabled>Hapus arsip tanggal</button>
              <button type="button" id="dwkArchiveExport" class="primary">⇩ Export Excel</button>
            </div>
            <div class="dwk-table-wrap">
              <table class="dwk-table dwk-archive-table">
                <thead><tr><th>Depo</th><th>Kode DA</th><th>Nama DA</th><th>Tanggal</th><th>LL Dipakai</th><th>CALL</th><th>% CALL</th><th>Jam Berangkat Dagang</th><th>Call Pertama</th><th>Ketidaksesuaian</th><th>Keterangan Call</th><th>Keterangan Berangkat Dagang</th><th>Keterangan Call Pertama</th></tr></thead>
                <tbody id="dwkArchiveRows"><tr><td colspan="13" class="dwk-muted">Belum ada arsip tersimpan. Proses DWK, lalu tekan Simpan ke Arsip.</td></tr></tbody>
              </table>
            </div>
          </div>
        </section>`;
      const dash = $('dashboard');
      if (dash) dash.insertAdjacentHTML('beforebegin', markup);
      else document.querySelector('.main')?.insertAdjacentHTML('beforeend', markup);
    }
  }

  function activatePage() {
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'dwkPage'));
    document.querySelectorAll('.nav button').forEach(b => b.classList.toggle('active', b.dataset.page === 'dwkPage'));
    if ($('pageTitle')) $('pageTitle').textContent = 'Laporan DWK';
  }

  function dateFromDWK(text) {
    const match = String(text).match(/Tanggal\s*:\s*(\d{1,2})\s+([A-Za-z]{3,})\s+(\d{4})/i);
    if (!match) return '';
    const month = MONTHS[match[2].slice(0, 3).toUpperCase()];
    if (month === undefined) return '';
    return `${match[3]}-${pad2(month + 1)}-${pad2(Number(match[1]))}`;
  }

  function detectDepo(text, fileName) {
    const head = (String(text).split(/\r?\n/).slice(0, 14).join(' ') + ' ' + String(fileName || '')).toUpperCase();
    if (/DP\s*PURWOKERTO|STEPWK|PWKDP|\bPWK\b/.test(head)) return '2613-PWK';
    if (/DP\s*CILACAP|STECLP|CLPDP|\bCLP\b/.test(head)) return '2612-CLC';
    return '';
  }

  function timeToSeconds(value) {
    const m = String(value || '').trim().match(/^(\d{1,2}):(\d{2}):(\d{2})$/);
    if (!m) return null;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
  }

  function parseFixedTime(line, start) {
    const value = String(line || '').slice(start, start + 8);
    return /^\d{2}:\d{2}:\d{2}$/.test(value) ? value : '';
  }

  function parseDWKText(text, fileName) {
    const clean = String(text || '').replace(/\x1B/g, '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '\n').replace(/\r/g, '');
    const lines = clean.split('\n');
    const date = dateFromDWK(clean);
    const depo = detectDepo(clean, fileName);
    if (!date) throw new Error(`${fileName}: tanggal pada header "Tanggal :" tidak ditemukan.`);
    if (!depo) throw new Error(`${fileName}: depo tidak dikenali. Header harus memuat DP CILACAP atau DP PURWOKERTO.`);

    const byDA = new Map();
    let current = null;
    const ensureDA = (fullName) => {
      const parts = String(fullName || '').trim().split('-');
      const code = String(parts[0] || '').trim();
      if (!code) return null;
      const routeToken = String(parts[1] || '').trim();
      let divCode = routeToken;
      if (/^(CLP|PWK)/i.test(routeToken)) divCode = routeToken.slice(3);
      let item = byDA.get(code);
      if (!item) {
        item = { code, fullName: String(fullName).trim(), divCode: divCode.toUpperCase(), departure: '', returnTime: '', records: [] };
        byDA.set(code, item);
      } else {
        if (!item.fullName || item.fullName.length < String(fullName).trim().length) item.fullName = String(fullName).trim();
        if (!item.divCode && divCode) item.divCode = divCode.toUpperCase();
      }
      return item;
    };

    for (const line of lines) {
      const daMatch = line.match(/^\s*DA\s*:\s*(.+)$/i);
      if (daMatch) { current = ensureDA(daMatch[1]); continue; }
      if (!current) continue;

      if (line.includes('KELUAR DARI DEPO')) {
        const matches = line.match(/\d{2}:\d{2}:\d{2}/g) || [];
        if (matches.length) {
          const candidate = matches[matches.length - 1];
          if (!current.departure || candidate < current.departure) current.departure = candidate;
        }
        continue;
      }
      if (line.includes('PULANG KE DEPO')) {
        const matches = line.match(/\d{2}:\d{2}:\d{2}/g) || [];
        if (matches.length) {
          const candidate = matches[0];
          if (!current.returnTime || candidate < current.returnTime) current.returnTime = candidate;
        }
        continue;
      }

      const visitMatch = line.match(/^\s*(\d{1,3})\s+(\d{8}-.*)$/);
      if (!visitMatch) continue;
      const seq = Number(visitMatch[1]);
      const customerLabel = String(line.slice(4, 40) || visitMatch[2]).trim();
      if (!/^\d{8}-/.test(customerLabel)) continue;
      const times = [47, 57, 67, 77].map(pos => parseFixedTime(line, pos));
      const routeText = String(line.slice(87, 100) || '').trim();
      const reasonNoOrder = String(line.slice(130, 174) || '').trim();
      const flagText = String(line.slice(188, 198) || '').trim();
      const flagGpsM = /^\d+$/.test(flagText) ? Number(flagText) : null;
      const distanceText = String(line.slice(198, 211) || '').trim();
      const distance = /^-?\d+(?:\.\d+)?$/.test(distanceText) ? Number(distanceText) : null;
      current.records.push({
        seq, customerLabel, customerCode: customerLabel.slice(0, 8),
        callStart: times[0], callEnd: times[1], shopDuration: times[2], roadDuration: times[3],
        routeText, routeShort: routeText.slice(0, 3).toLowerCase(),
        reasonNoOrder, orderYes: !reasonNoOrder, flagGpsM, distance,
      });
    }

    return { fileName, depo, date, byDA, lineCount: lines.length, daCount: byDA.size };
  }

  function parseDateParts(dateString) {
    const [year, month, day] = String(dateString).split('-').map(Number);
    return new Date(year, month - 1, day, 12, 0, 0);
  }

  function excelWeekNumSystem1(date) {
    const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1, 12, 0, 0);
    const jan1 = new Date(d.getFullYear(), 0, 1, 12, 0, 0);
    const dayIndex = Math.floor((d - jan1) / 86400000);
    return Math.floor((dayIndex + jan1.getDay()) / 7) + 1;
  }

  function deriveRouteWeek(dateString) {
    const date = parseDateParts(dateString);
    const weekday = date.getDay(); // Excel WEEKDAY(date-1) maps Mon=1 ... Sun=7.
    const route = weekday === 0 ? 7 : weekday;
    const weekNumber = excelWeekNumSystem1(date);
    // Matches REKAP!J2 in (BENI) CEK DWK.xlsx: odd week -> 2-4, even week -> 1-3.
    const week = weekNumber % 2 === 1 ? '2-4' : '1-3';
    return { route, week, dayName: daysID[weekday], weekNumber };
  }

  function mergeParsedFiles(parsedFiles) {
    const dates = [...new Set(parsedFiles.map(x => x.date))];
    if (dates.length !== 1) throw new Error('Semua TXT yang diproses harus memiliki tanggal DWK yang sama. Tanggal terdeteksi: ' + dates.join(', '));
    const combined = { date: dates[0], depots: { '2612-CLC': new Map(), '2613-PWK': new Map() }, sourceInfo: [], unknown: [] };
    for (const file of parsedFiles) {
      combined.sourceInfo.push({ name: file.fileName, depo: file.depo, date: file.date, daCount: file.daCount });
      const target = combined.depots[file.depo];
      for (const [code, parsedDA] of file.byDA.entries()) {
        if (!target.has(code)) target.set(code, { ...parsedDA, records: [...parsedDA.records] });
        else {
          const current = target.get(code);
          if (parsedDA.departure && (!current.departure || parsedDA.departure < current.departure)) current.departure = parsedDA.departure;
          if (parsedDA.returnTime && (!current.returnTime || parsedDA.returnTime < current.returnTime)) current.returnTime = parsedDA.returnTime;
          current.records.push(...parsedDA.records);
        }
      }
    }

    // The Excel sheet's DIVCUST duplicate key is DIV + Column1.2.
    // Mark the first appearance globally within each depot (not per DA).
    for (const depo of Object.keys(combined.depots)) {
      const seen = new Set();
      const seenNormal = new Set();
      for (const da of combined.depots[depo].values()) {
        for (const record of da.records) {
          const key = `${upper(da.divCode)}|${upper(record.customerLabel)}`;
          record.isFirst = !seen.has(key);
          if (!seen.has(key)) seen.add(key);

          // DWK LL crosscheck counts unique customer rows only when route detail is
          // "Normal". "Acak rute" and other route labels are deliberately excluded.
          record.isFirstNormal = false;
          if (record.routeShort === 'nor' && !seenNormal.has(key)) {
            record.isFirstNormal = true;
            seenNormal.add(key);
          }
        }
      }
    }
    return combined;
  }

  function activeSalesForDepo(depo) {
    if (typeof db === 'undefined' || !db) throw new Error('Database CustomerStudio belum terbuka. Buka database utama terlebih dahulu.');
    try { if (typeof ensureSalesStatusColumn === 'function') ensureSalesStatusColumn(); } catch (_) {}
    return rows(`SELECT s.da_code,s.nama_da,s.depo,s.area,s.team,s.divisi,s.display_order,s.rowid,
      CASE WHEN upper(trim(COALESCE(NULLIF(s.status_da,''),'')))<>'' THEN upper(trim(s.status_da))
       WHEN upper(trim(COALESCE(s.divisi,''))) IN ('AB2','AB3','AB23','AB4','SPC BB','HGT') THEN 'AKTIF'
       ELSE 'TIDAK AKTIF' END AS status_label
      FROM sales s
      WHERE upper(trim(COALESCE(s.depo,'')))=upper(trim(?))
       AND upper(trim(COALESCE(s.divisi,''))) IN ('AB2','AB3','AB4')
       AND (upper(trim(COALESCE(NULLIF(s.status_da,''),'')))='AKTIF'
        OR (trim(COALESCE(s.status_da,''))='' AND upper(trim(COALESCE(s.divisi,''))) IN ('AB2','AB3','AB4')))
      ORDER BY COALESCE(s.display_order,s.rowid),s.rowid`, [depo]);
  }

  function activeLLCounts(depo, route, week) {
    if (typeof db === 'undefined' || !db) throw new Error('Database CustomerStudio belum terbuka.');
    const data = rows(`SELECT a.da_code,COUNT(*) AS ll
      FROM assignments a
      JOIN customers c ON c.customer_code=a.customer_code
      JOIN sales s ON s.da_code=a.da_code COLLATE NOCASE
      WHERE upper(trim(COALESCE(a.depo,'')))=upper(trim(?))
       AND CAST(trim(COALESCE(a.hp,'')) AS INTEGER)=?
       AND trim(COALESCE(a.minggu,''))=?
       AND upper(trim(COALESCE(NULLIF(a.status_customer,''),c.status_customer,''))) IN ('AKTIF','ACTIVE')
       AND (upper(trim(COALESCE(NULLIF(s.status_da,''),'')))='AKTIF'
        OR (trim(COALESCE(s.status_da,''))='' AND upper(trim(COALESCE(s.divisi,''))) IN ('AB2','AB3','AB4','AB23','SPC BB','HGT')))
       AND upper(trim(COALESCE(s.divisi,''))) IN ('AB2','AB3','AB4')
      GROUP BY a.da_code COLLATE NOCASE`, [depo, route, week]);
    const map = new Map(); data.forEach(x => map.set(upper(x.da_code), Number(x.ll || 0)));
    return map;
  }

  function minTime(a, b) { if (!a) return b || ''; if (!b) return a; return a < b ? a : b; }
  function maxTime(a, b) { if (!a) return b || ''; if (!b) return a; return a > b ? a : b; }
  function computeDAMetrics(da, ll, seenExtra = null) {
    const m = { calls: 0, flag3: 0, ec: 0, shopSeconds: 0, roadSeconds: 0, departure: da.departure || '', firstCall: '', lastCall: '', returnTime: da.returnTime || '' };
    for (const record of da.records || []) {
      if (record.isFirst && record.callStart) m.firstCall = minTime(m.firstCall, record.callStart);
      if (!record.isFirst || !(record.seq > 0) || record.routeShort !== 'nor' || !record.callStart || !record.callEnd) continue;
      m.calls++;
      if (record.flagGpsM === 3) m.flag3++;
      if (record.orderYes) m.ec++;
      m.shopSeconds += timeToSeconds(record.shopDuration) || 0;
      m.roadSeconds += timeToSeconds(record.roadDuration) || 0;
      m.lastCall = maxTime(m.lastCall, record.callEnd);
    }
    m.totalSeconds = m.shopSeconds + m.roadSeconds;
    m.ll = Number(ll || 0);
    m.callRatio = m.ll > 0 ? m.calls / m.ll : null;
    m.flagRatio = m.calls > 0 ? m.flag3 / m.calls : null;
    m.shopRatio = m.totalSeconds > 0 ? m.shopSeconds / m.totalSeconds : null;
    m.averageShopSeconds = m.calls > 0 ? m.shopSeconds / m.calls : 0;
    m.lb = Math.max(0, m.calls - m.ll);
    return m;
  }

  function hhmmToSeconds(value) {
    const m = String(value || '').match(/^(\d{1,2}):(\d{2})$/);
    return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 : null;
  }
  function formatClock(value, zeroFallback = '—') { return value || zeroFallback; }
  function formatDuration(seconds, blankIfZero = false) {
    const n = Math.max(0, Math.round(Number(seconds) || 0));
    if (!n && blankIfZero) return '—';
    const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = n % 60;
    return `${h}:${pad2(m)}:${pad2(s)}`;
  }
  function formatPercent(value) { return value === null || value === undefined || !Number.isFinite(value) ? '—' : `${Math.round(value * 100)}%`; }
  function dateDisplay(date) {
    const d = parseDateParts(date);
    return `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  }
  function thresholdSeconds(id, fallback) { return hhmmToSeconds($(id)?.value || fallback) ?? hhmmToSeconds(fallback); }

  function suggestionFor(metric) {
    const depStd = thresholdSeconds('dwkThresholdDeparture', '08:00');
    const firstStd = thresholdSeconds('dwkThresholdFirstCall', '09:15');
    const late = thresholdSeconds('dwkThresholdLate', '08:20');
    const dep = timeToSeconds(metric.departure), first = timeToSeconds(metric.firstCall);
    if (dep === null) return '';
    if (dep <= depStd && first !== null && first > firstStd) return 'Rute jauh';
    if (dep <= depStd) return '';
    if (dep > late) return 'Menunggu aprove atasan';
    return 'Kendala sinkron ulang tablet';
  }

  function storageLoad() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') || {}; } catch (_) { return {}; }
  }
  function storageSave() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.reasons)); } catch (e) { console.warn('DWK reason storage:', e); }
  }
  function storageLoadLL() {
    try {
      const raw = JSON.parse(localStorage.getItem(LL_STORAGE_KEY) || '{}') || {};
      const out = {};
      Object.entries(raw).forEach(([key, item]) => {
        const value = Number(item?.value);
        if (item?.manual === true && Number.isInteger(value) && value >= 0) out[key] = { value, manual: true };
      });
      return out;
    } catch (_) { return {}; }
  }
  function storageSaveLL() {
    try { localStorage.setItem(LL_STORAGE_KEY, JSON.stringify(state.llOverrides)); }
    catch (e) { console.warn('DWK LL override storage:', e); }
  }
  function archiveStorageLoad() {
    try {
      const value = JSON.parse(localStorage.getItem(ARCHIVE_STORAGE_KEY) || '[]');
      return Array.isArray(value) ? value.filter(item => item && item.key && item.date && item.code) : [];
    } catch (_) { return []; }
  }
  function archiveStorageSave() {
    try { localStorage.setItem(ARCHIVE_STORAGE_KEY, JSON.stringify(state.archive || [])); }
    catch (error) {
      console.warn('DWK archive storage:', error);
      notify('Arsip DWK tidak dapat disimpan. Periksa ruang penyimpanan browser.', 'error');
    }
  }
  function archiveRunsStorageLoad() {
    try {
      const value=JSON.parse(localStorage.getItem(ARCHIVE_RUNS_STORAGE_KEY)||'[]');
      return Array.isArray(value)?value.filter(x=>x&&x.date&&x.depo):[];
    } catch (_) { return []; }
  }
  function archiveRunsStorageSave() {
    try { localStorage.setItem(ARCHIVE_RUNS_STORAGE_KEY,JSON.stringify(state.archiveRuns||[])); }
    catch(error){console.warn('DWK archive run storage:',error);notify('Status arsip DWK gagal disimpan.','error');}
  }

  function archiveDeletedDatesStorageLoad() {
    try {
      const value=JSON.parse(localStorage.getItem(ARCHIVE_DELETED_DATES_STORAGE_KEY)||'{}');
      return value&&typeof value==='object'&&!Array.isArray(value)?value:{};
    } catch (_) { return {}; }
  }
  function archiveDeletedDatesStorageSave() {
    try { localStorage.setItem(ARCHIVE_DELETED_DATES_STORAGE_KEY,JSON.stringify(state.archiveDeletedDates||{})); }
    catch(error){ console.warn('DWK archive delete markers:',error); }
  }
  function archiveTimestamp(value) {
    const time=Date.parse(value||'');
    return Number.isFinite(time)?time:0;
  }
  function archiveItemAfterTombstone(item,deletedAt) {
    return archiveTimestamp(item&&item.updatedAt)>archiveTimestamp(deletedAt);
  }
  function applyArchiveDeletedDates() {
    const deleted=state.archiveDeletedDates||{};
    state.archive=(state.archive||[]).filter(item=>{
      const marker=deleted[String(item.date||'')];
      return !marker||archiveItemAfterTombstone(item,marker);
    });
    state.archiveRuns=(state.archiveRuns||[]).filter(run=>{
      const marker=deleted[String(run.date||'')];
      return !marker||archiveTimestamp(run.processedAt)>archiveTimestamp(marker);
    });
  }
  function archiveCloudContext() {
    try {
      if(typeof v95Client==='undefined'||!v95Client||typeof v95Session==='undefined'||!v95Session?.user)return null;
      if(typeof v95CloudReady!=='undefined'&&!v95CloudReady)return null;
      const owner=String((typeof v95AccessProfile!=='undefined'&&v95AccessProfile?.owner_id)||v95Session.user.id||'');
      return owner?{client:v95Client,owner}:null;
    } catch (_) { return null; }
  }
  function archiveCloudPrefix(owner) { return ARCHIVE_CLOUD_PREFIX+'|'+String(owner)+'|'; }
  function archiveCloudDataKey(owner,date,depo) { return archiveCloudPrefix(owner)+'data|'+String(date)+'|'+String(depo); }
  function archiveCloudDeletedKey(owner,date) { return archiveCloudPrefix(owner)+'deleted|'+String(date); }
  function mergeArchiveItems(localItems,remoteItems) {
    const byKey=new Map();
    for(const item of [...(localItems||[]),...(remoteItems||[])]) {
      if(!item||!item.key)continue;
      const previous=byKey.get(String(item.key));
      if(!previous||archiveTimestamp(item.updatedAt)>=archiveTimestamp(previous.updatedAt))byKey.set(String(item.key),{...item});
    }
    return [...byKey.values()].sort((a,b)=>
      (Number(a.displayOrder)||999999)-(Number(b.displayOrder)||999999)||String(a.code||'').localeCompare(String(b.code||'')));
  }
  function mergeArchiveRun(localRun,remoteRun) {
    if(!localRun)return remoteRun?{...remoteRun}:null;
    if(!remoteRun)return {...localRun};
    return archiveTimestamp(localRun.processedAt)>=archiveTimestamp(remoteRun.processedAt)?{...localRun}:{...remoteRun};
  }
  function archiveCloudLocalSnapshots() {
    const map=new Map();
    for(const item of state.archive||[]) {
      const groupKey=String(item.date)+'|'+String(item.depo);
      if(!map.has(groupKey))map.set(groupKey,{date:String(item.date),depo:String(item.depo),rows:[],run:null});
      map.get(groupKey).rows.push({...item,key:archiveEntryKey(item.date,item.depo,item.code)});
    }
    for(const run of state.archiveRuns||[]) {
      const groupKey=String(run.date)+'|'+String(run.depo);
      if(!map.has(groupKey))map.set(groupKey,{date:String(run.date),depo:String(run.depo),rows:[],run:null});
      map.get(groupKey).run=mergeArchiveRun(map.get(groupKey).run,run);
    }
    return map;
  }
  function archiveCloudPayload(date,depo,rowsList,run) {
    const rowsSorted=[...(rowsList||[])].sort((a,b)=>
      (Number(a.displayOrder)||999999)-(Number(b.displayOrder)||999999)||String(a.code||'').localeCompare(String(b.code||'')));
    let latest=archiveTimestamp(run?.processedAt);
    for(const item of rowsSorted)latest=Math.max(latest,archiveTimestamp(item.updatedAt));
    return {version:2,date:String(date),depo:String(depo),rows:rowsSorted,run:run?{...run}:null,
      updatedAt:latest?new Date(latest).toISOString():new Date().toISOString()};
  }
  function applyArchiveCloudGroup(date,depo,rowsList,run) {
    state.archive=(state.archive||[]).filter(item=>!(String(item.date)===String(date)&&String(item.depo)===String(depo)));
    state.archive.push(...(rowsList||[]));
    state.archiveRuns=(state.archiveRuns||[]).filter(item=>!(String(item.date)===String(date)&&String(item.depo)===String(depo)));
    if(run)state.archiveRuns.push(run);
  }
  function renderArchiveCloudStatus(message,isError=false) {
    const host=$('dwkArchiveSyncStatus');
    if(host) {
      host.textContent=message;
      host.style.color=isError?'#b91c1c':'';
      host.title=state.archiveCloudLastSync?'Sinkron terakhir '+new Date(state.archiveCloudLastSync).toLocaleString('id-ID'):'';
    }
    const button=$('dwkArchiveSync');
    if(button)button.disabled=!!state.archiveCloudSyncPromise;
  }
  function scheduleDWKArchiveCloudSync(delay=900) {
    clearTimeout(state.archiveCloudSyncTimer);
    state.archiveCloudSyncTimer=setTimeout(()=>{
      syncDWKArchiveCloud({manual:false}).catch(error=>{
        console.warn('DWK archive cloud sync:',error);
        renderArchiveCloudStatus('Gagal sinkron · '+(error.message||error),true);
      });
    },delay);
  }
  async function syncDWKArchiveCloud(options={}) {
    if(state.archiveCloudSyncPromise)return state.archiveCloudSyncPromise;
    const context=archiveCloudContext();
    if(!context) {
      renderArchiveCloudStatus('Lokal saja · cloud belum siap');
      if(options.manual)notify('Database cloud belum siap. Arsip tetap tersimpan di perangkat ini.','error');
      return {available:false,uploaded:0,downloaded:0};
    }
    state.archiveCloudSyncPromise=(async()=>{
      renderArchiveCloudStatus('Mengambil arsip dari cloud…');
      const {client,owner}=context,prefix=archiveCloudPrefix(owner);
      const {data,error}=await client.from('app_settings').select('setting_key,setting_value,updated_at')
        .like('setting_key',prefix+'%').order('setting_key',{ascending:true});
      if(error)throw new Error('Membaca Arsip DWK cloud: '+error.message);
      const remoteData=new Map(),remoteDeleted=new Map();
      for(const row of data||[]) {
        const parts=String(row.setting_key||'').split('|');
        if(parts[0]!==ARCHIVE_CLOUD_PREFIX||parts[1]!==owner)continue;
        let payload={};
        try { payload=typeof row.setting_value==='string'?JSON.parse(row.setting_value||'{}'):(row.setting_value||{}); }
        catch(_) { console.warn('Lewati arsip DWK cloud dengan JSON tidak valid:',row.setting_key);continue; }
        if(parts[2]==='deleted'&&parts[3])remoteDeleted.set(parts[3],String(payload.deletedAt||row.updated_at||''));
        else if(parts[2]==='data'&&parts[3]&&parts[4])remoteData.set(parts[3]+'|'+parts[4],payload);
      }

      // Tombstones prevent a stale offline device from resurrecting deleted dates.
      for(const [date,stamp] of remoteDeleted) {
        if(archiveTimestamp(stamp)>archiveTimestamp(state.archiveDeletedDates[date]))state.archiveDeletedDates[date]=stamp;
      }
      applyArchiveDeletedDates();

      const localSnapshots=archiveCloudLocalSnapshots();
      const allGroupKeys=new Set([...localSnapshots.keys(),...remoteData.keys()]);
      let downloaded=0,uploaded=0;
      const payloadsToUpload=[];
      for(const groupKey of allGroupKeys) {
        const split=groupKey.indexOf('|'),date=groupKey.slice(0,split),depo=groupKey.slice(split+1);
        const deletedAt=state.archiveDeletedDates[date]||'';
        const local=localSnapshots.get(groupKey)||{date,depo,rows:[],run:null};
        const remote=remoteData.get(groupKey)||null;
        let mergedRows=mergeArchiveItems(local.rows,remote?.rows||[]);
        mergedRows=mergedRows.filter(item=>!deletedAt||archiveItemAfterTombstone(item,deletedAt));
        let mergedRun=mergeArchiveRun(local.run,remote?.run||null);
        if(mergedRun&&deletedAt&&archiveTimestamp(mergedRun.processedAt)<=archiveTimestamp(deletedAt))mergedRun=null;
        applyArchiveCloudGroup(date,depo,mergedRows,mergedRun);
        if(mergedRows.length||mergedRun) {
          const payload=archiveCloudPayload(date,depo,mergedRows,mergedRun);
          if(!remote||JSON.stringify(payload)!==JSON.stringify(remote))payloadsToUpload.push({
            setting_key:archiveCloudDataKey(owner,date,depo),owner_id:owner,
            setting_value:JSON.stringify(payload),updated_at:payload.updatedAt
          });
        }
        if(remote&&(!local.rows.length&&!local.run)&&(mergedRows.length||mergedRun))downloaded+=mergedRows.length;
        else if(remote&&local.rows.length)downloaded+=Math.max(0,mergedRows.length-local.rows.length);
      }

      archiveStorageSave();
      archiveRunsStorageSave();
      archiveDeletedDatesStorageSave();

      const tombstonesToUpload=[];
      for(const [date,stamp] of Object.entries(state.archiveDeletedDates||{})) {
        const remoteStamp=remoteDeleted.get(date)||'';
        if(archiveTimestamp(stamp)>archiveTimestamp(remoteStamp))tombstonesToUpload.push({
          setting_key:archiveCloudDeletedKey(owner,date),owner_id:owner,
          setting_value:JSON.stringify({version:2,date,deletedAt:stamp}),updated_at:stamp
        });
      }
      const writes=[...payloadsToUpload,...tombstonesToUpload];
      for(let i=0;i<writes.length;i+=80) {
        const result=await client.from('app_settings').upsert(writes.slice(i,i+80),{onConflict:'setting_key'});
        if(result.error)throw new Error('Menyimpan Arsip DWK cloud: '+result.error.message);
        uploaded+=Math.min(80,writes.length-i);
      }
      state.archiveCloudLastSync=new Date().toISOString();
      applyPoint2AutoNotesToExistingArchive();
      renderDWKArchive();
      updateArchiveSaveButton();
      renderArchiveCloudStatus('Tersinkron · '+(state.archive||[]).length.toLocaleString('id-ID')+' DA');
      if(options.manual)notify('Arsip DWK berhasil disinkronkan. '+(state.archive||[]).length.toLocaleString('id-ID')+' DA tersedia di cloud.','success');
      return {available:true,uploaded,downloaded,total:(state.archive||[]).length};
    })();
    try{return await state.archiveCloudSyncPromise;}
    catch(error) {
      renderArchiveCloudStatus('Gagal sinkron · '+(error.message||error),true);
      if(options.manual)notify('Sinkronisasi Arsip DWK gagal: '+(error.message||error),'error');
      throw error;
    } finally {
      state.archiveCloudSyncPromise=null;
      const button=$('dwkArchiveSync');if(button)button.disabled=false;
    }
  }
  function syncArchivedDAFromCrosscheck(row) {
    if(!row||!state.date)return;
    const key=archiveEntryKey(state.date,row.depo,row.code);
    const index=(state.archive||[]).findIndex(item=>item.key===key);
    if(index<0&&!isArchiveRunSaved(state.date,row.depo))return;
    const metric=row.metric||{},flags=archiveViolationReasons(metric),stamp=new Date().toISOString();
    if(!flags.call&&!flags.departure&&!flags.firstCall) {
      if(index>=0)state.archive.splice(index,1);
    } else {
      const previous=index>=0?state.archive[index]:null,automatic=autoArchiveNotesFromPoint2(metric,flags);
      const notes=normalizeArchiveNotes(previous||{});
      for(const category of ['call','departure','firstCall'])
        if(flags[category]&&!String(notes[category]||'').trim()&&automatic[category])notes[category]=automatic[category];
      const item={...(previous||{}),key,date:state.date,depo:row.depo,code:row.code,name:row.name,
        displayOrder:Number(row.displayOrder)||999999,ll:Number(metric.ll)||0,calls:Number(metric.calls)||0,
        departure:String(metric.departure||''),firstCall:String(metric.firstCall||''),lastCall:String(metric.lastCall||''),
        flags,violations:archiveReasonLabels(flags),notes,autoNotesVersion:1,updatedAt:stamp};
      if(index>=0)state.archive[index]=item;else state.archive.push(item);
    }
    archiveStorageSave();
    renderDWKArchive();
    scheduleDWKArchiveCloudSync();
  }

  function archiveRunKey(date,depo){return String(date)+'|'+String(depo);}
  function isArchiveRunSaved(date,depo) {
    const key=archiveRunKey(date,depo);
    return (state.archiveRuns||[]).some(run=>archiveRunKey(run.date,run.depo)===key) ||
      (state.archive||[]).some(item=>item.date===date&&item.depo===depo);
  }
  function updateArchiveSaveButton() {
    const button=$('dwkArchiveSave');if(!button)return;
    if(!state.ready||!state.date){
      button.disabled=true;
      button.textContent='▣ Simpan ke Arsip';
      return;
    }
    const depots=[...new Set((state.sourceInfo||[]).map(source=>source.depo))];
    const pending=state.ready&&state.date?depots.filter(depo=>!isArchiveRunSaved(state.date,depo)):[];
    button.disabled=pending.length===0;
    button.textContent=pending.length?'▣ Simpan ke Arsip':'Sudah diarsipkan';
  }
  function archiveEntryKey(date, depo, code) { return String(date)+'|'+String(depo)+'|'+String(code); }
  function archiveViolationReasons(metric) {
    const ll=Math.max(0,Number(metric&&metric.ll)||0), calls=Math.max(0,Number(metric&&metric.calls)||0);
    const dep=timeToSeconds(metric&&metric.departure), first=timeToSeconds(metric&&metric.firstCall);
    // CALL at or above 100% is compliant; only a shortfall is a violation.
    return {call:ll<=0||calls<ll,departure:dep!==null&&dep>8*3600,firstCall:first!==null&&first>9*3600};
  }
  function archiveReasonLabels(flags) {
    const out=[];
    if(flags.call)out.push('Call tidak 100%');
    if(flags.departure)out.push('Berangkat dagang > 08:00');
    if(flags.firstCall)out.push('Call pertama > 09:00');
    return out;
  }
  function archivePercentText(item) {
    const ll=Number(item&&item.ll)||0,calls=Number(item&&item.calls)||0;
    return ll<=0?'—':((calls/ll)*100).toFixed(2).replace('.',',')+'%';
  }
  function normalizeArchiveNotes(item) {
    const notes={call:String(item&&item.notes&&item.notes.call||''),departure:String(item&&item.notes&&item.notes.departure||''),firstCall:String(item&&item.notes&&item.notes.firstCall||'')};
    if(item&&item.note&&!notes.call&&!notes.departure&&!notes.firstCall){
      const flags=Array.isArray(item.violations)?item.violations.join(' '):'';
      if(/Call tidak 100%/.test(flags))notes.call=String(item.note);
      else if(/Berangkat dagang/.test(flags))notes.departure=String(item.note);
      else if(/Call pertama/.test(flags))notes.firstCall=String(item.note);
      else notes.call=String(item.note);
    }
    return notes;
  }
  function autoArchiveNotesFromPoint2(metric, flags) {
    // Reuse the exact automatic wording from Point 2:
    // suggestionFor() and finalKeterangan() are the source of truth.
    const text = finalKeterangan(metric, '');
    const suggestion = suggestionFor(metric);
    const callMatch = text.match(/Call [0-9]+% Jam Terakhir [^ ]+/);
    const departureMatch = text.match(/Jam Berangkat [^ ]+/);
    const firstCallMatch = text.match(/Call Pertama [^ ]+/);
    return {
      call: flags.call ? (metric.calls === 0 ? 'DA Tidak Masuk' : (callMatch ? callMatch[0] : '')) : '',
      departure: flags.departure
        ? (suggestion === 'Menunggu aprove atasan' || suggestion === 'Kendala sinkron ulang tablet'
            ? suggestion : (departureMatch ? departureMatch[0] : ''))
        : '',
      firstCall: flags.firstCall
        ? (suggestion === 'Rute jauh' ? suggestion : (firstCallMatch ? firstCallMatch[0] : ''))
        : ''
    };
  }
  function applyPoint2AutoNotesToExistingArchive() {
    let changed = false;
    for (const item of (state.archive || [])) {
      if (Number(item.autoNotesVersion) >= 1) continue;
      const flags = getArchiveFlags(item);
      const metric = {
        ll: Number(item.ll) || 0,
        calls: Number(item.calls) || 0,
        departure: String(item.departure || ''),
        firstCall: String(item.firstCall || ''),
        lastCall: String(item.lastCall || '')
      };
      const automatic = autoArchiveNotesFromPoint2(metric, flags);
      const notes = normalizeArchiveNotes(item);
      for (const category of ['call','departure','firstCall']) {
        if (flags[category] && !String(notes[category] || '').trim() && automatic[category]) {
          notes[category] = automatic[category];
        }
      }
      item.notes = notes;
      item.autoNotesVersion = 1;
      changed = true;
    }
    if (changed) archiveStorageSave();
  }

  async function saveCurrentReportToArchive() {
    if(!state.ready||!state.date){notify('Proses file DWK terlebih dahulu sebelum menyimpan arsip.','error');return;}
    const processedDepots=[...new Set((state.sourceInfo||[]).map(source=>source.depo))];
    if(!processedDepots.length){notify('Tidak ada depo DWK yang sedang diproses.','error');return;}
    const pendingDepots=processedDepots.filter(depo=>!isArchiveRunSaved(state.date,depo));
    if(!pendingDepots.length){
      updateArchiveSaveButton();
      notify('DWK tanggal '+dateDisplay(state.date)+' sudah pernah disimpan. Tidak ada arsip duplikat yang ditambahkan.','info');
      return;
    }
    const added=[];
    for(const report of Object.values(state.reports||{}))for(const row of report.rows||[]){
      if(!pendingDepots.includes(row.depo))continue;
      const flags=archiveViolationReasons(row.metric);
      if(!flags.call&&!flags.departure&&!flags.firstCall)continue;
      const key=archiveEntryKey(state.date,row.depo,row.code);
      const autoNotes=autoArchiveNotesFromPoint2(row.metric,flags);
      added.push({
        key,date:state.date,depo:row.depo,code:row.code,name:row.name,
        displayOrder:Number(row.displayOrder)||999999,ll:Number(row.metric.ll)||0,calls:Number(row.metric.calls)||0,
        departure:String(row.metric.departure||''),firstCall:String(row.metric.firstCall||''),
        lastCall:String(row.metric.lastCall||''),
        flags,violations:archiveReasonLabels(flags),notes:autoNotes,autoNotesVersion:1,updatedAt:new Date().toISOString()
      });
    }
    // Mark each date/depot as processed even when no DA violates the criteria.
    // This prevents the same DWK import from being saved repeatedly.
    const now=new Date().toISOString();
    for(const depo of pendingDepots){
      state.archiveRuns.push({date:state.date,depo,processedAt:now,rows:added.filter(item=>item.depo===depo).length});
    }
    state.archive.push(...added);
    archiveStorageSave();
    archiveRunsStorageSave();
    archiveDeletedDatesStorageSave();
    updateArchiveSaveButton();
    // After saving, show the date just archived rather than leaving the
    // operator on a different historical date filter.
    const archiveDateSelect=$('dwkArchiveExportDate');
    if(archiveDateSelect)archiveDateSelect.value='';
    renderDWKArchive();
    notify('Arsip DWK '+dateDisplay(state.date)+' tersimpan: '+added.length.toLocaleString('id-ID')+' DA tidak standar.','success');
    try { await syncDWKArchiveCloud({manual:false}); }
    catch(error) { console.warn('Arsip DWK tersimpan lokal; cloud sync tertunda:',error.message||error); }
  }
  function getArchiveFlags(item) {
    return item.flags || {
      call:(item.violations||[]).some(v=>/Call tidak 100%/.test(v)),
      departure:(item.violations||[]).some(v=>/Berangkat dagang/.test(v)),
      firstCall:(item.violations||[]).some(v=>/Call pertama/.test(v))
    };
  }
  function archiveCompletion(entries) {
    let required=0,filled=0;
    for(const item of entries){
      const flags=getArchiveFlags(item),notes=normalizeArchiveNotes(item);
      for(const category of ['call','departure','firstCall']){
        if(!flags[category])continue;
        required++;
        if(String(notes[category]||'').trim())filled++;
      }
    }
    return {required,filled,percent:required?Math.round(filled/required*100):100};
  }
  function updateArchiveCompletionUI(allEntries,dates,selectedDate) {
    const label=$('dwkArchiveCompletion'),select=$('dwkArchiveExportDate');
    const chosen=selectedDate||'';
    const current=chosen?allEntries.filter(item=>item.date===chosen):allEntries;
    const progress=archiveCompletion(current);
    if(label){
      label.textContent='Keterangan terisi: '+progress.filled+'/'+progress.required+' · '+progress.percent+'%';
      label.title=chosen?'Progres tanggal '+dateDisplay(chosen):'Progres seluruh tanggal arsip';
    }
    if(select){
      for(const option of select.options){
        if(!option.value){option.textContent='Semua tanggal · '+archiveCompletion(allEntries).percent+'%';continue;}
        const list=allEntries.filter(item=>item.date===option.value);
        const p=archiveCompletion(list);
        option.textContent=dateDisplay(option.value)+' · '+p.percent+'% ('+p.filled+'/'+p.required+')';
      }
    }
    const del=$('dwkArchiveDeleteDate');
    if(del)del.disabled=!chosen||!dates.includes(chosen);
  }
  function renderDWKArchive() {
    const host=$('dwkArchiveRows');if(!host)return;
    const allEntries=[...(state.archive||[])].sort((a,b)=>String(b.date).localeCompare(String(a.date))||
      ({'2612-CLC':1,'2613-PWK':2}[a.depo]||9)-({'2612-CLC':1,'2613-PWK':2}[b.depo]||9)||
      (Number(a.displayOrder)||999999)-(Number(b.displayOrder)||999999)||String(a.code).localeCompare(String(b.code)));
    const runDates=(state.archiveRuns||[]).map(run=>run.date);
    const dates=[...new Set(allEntries.map(item=>item.date).concat(runDates))].sort((a,b)=>b.localeCompare(a));
    const dateSelect=$('dwkArchiveExportDate');
    let selectedDate=dateSelect?dateSelect.value:'';
    if(dateSelect){
      const options='<option value="">Semua tanggal</option>'+dates.map(date=>'<option value="'+esc(date)+'">'+esc(dateDisplay(date))+'</option>').join('');
      dateSelect.innerHTML=options;
      if(!dates.includes(selectedDate))selectedDate=state.date&&dates.includes(state.date)?state.date:(dates[0]||'');
      dateSelect.value=selectedDate;
    }
    const visibleEntries=selectedDate?allEntries.filter(item=>item.date===selectedDate):allEntries;
    $('dwkArchiveCount').textContent=selectedDate
      ? visibleEntries.length.toLocaleString('id-ID')+' DA · '+dateDisplay(selectedDate)
      : allEntries.length.toLocaleString('id-ID')+' DA · '+dates.length.toLocaleString('id-ID')+' tanggal';
    updateArchiveCompletionUI(allEntries,dates,selectedDate);
    if(!visibleEntries.length){
      const text=selectedDate?'Tidak ada DA tidak standar pada tanggal '+dateDisplay(selectedDate)+'.':'Belum ada arsip tersimpan. Proses DWK, lalu tekan Simpan ke Arsip.';
      host.innerHTML='<tr><td colspan="13" class="dwk-muted">'+esc(text)+'</td></tr>';
      return;
    }
    host.innerHTML=visibleEntries.map(item=>{
      const notes=normalizeArchiveNotes(item),flags=getArchiveFlags(item),key=esc(item.key);
      const noteField=(category,value,enabled,placeholder)=>
        '<textarea class="dwk-archive-note" rows="2" data-dwk-archive-note="'+key+'" data-dwk-archive-category="'+category+'" '+
        (enabled?'':'disabled')+' placeholder="'+(enabled?placeholder:'Sesuai standar — tidak perlu keterangan')+'">'+esc(value)+'</textarea>';
      const flagText=archiveReasonLabels(flags).map(flag=>'<span class="dwk-archive-flag">'+esc(flag)+'</span>').join('');
      return '<tr><td>'+esc(item.depo)+'</td><td><b>'+esc(item.code)+'</b></td><td>'+esc(item.name)+'</td>'+
        '<td>'+esc(dateDisplay(item.date))+'</td><td>'+Number(item.ll||0).toLocaleString('id-ID')+'</td>'+
        '<td>'+Number(item.calls||0).toLocaleString('id-ID')+'</td><td><b>'+archivePercentText(item)+'</b></td>'+
        '<td>'+esc(formatClock(item.departure))+'</td><td>'+esc(formatClock(item.firstCall))+'</td>'+
        '<td class="dwk-archive-flags">'+flagText+'</td>'+
        '<td>'+noteField('call',notes.call,!!flags.call,'Keterangan Call…')+'</td>'+
        '<td>'+noteField('departure',notes.departure,!!flags.departure,'Keterangan Berangkat Dagang…')+'</td>'+
        '<td>'+noteField('firstCall',notes.firstCall,!!flags.firstCall,'Keterangan Call Pertama…')+'</td></tr>';
    }).join('');
  }
  function deleteSelectedArchiveDate() {
    const selectedDate=$('dwkArchiveExportDate')&&$('dwkArchiveExportDate').value||'';
    if(!selectedDate){notify('Pilih satu tanggal tertentu terlebih dahulu untuk menghapus arsip.','error');return;}
    const count=(state.archive||[]).filter(item=>item.date===selectedDate).length;
    if(!confirm('Hapus arsip DWK tanggal '+dateDisplay(selectedDate)+'? '+count+' baris arsip dan status proses tanggal tersebut akan dihapus. Data DWK mentah dan database customer tidak berubah.'))return;
    state.archiveDeletedDates=state.archiveDeletedDates||{};
    state.archiveDeletedDates[selectedDate]=new Date().toISOString();
    state.archive=(state.archive||[]).filter(item=>item.date!==selectedDate);
    state.archiveRuns=(state.archiveRuns||[]).filter(run=>run.date!==selectedDate);
    archiveStorageSave();
    archiveRunsStorageSave();
    archiveDeletedDatesStorageSave();
    renderDWKArchive();
    updateArchiveSaveButton();
    notify('Arsip DWK tanggal '+dateDisplay(selectedDate)+' berhasil dihapus. Penghapusan akan disinkronkan ke komputer lain.','success');
    syncDWKArchiveCloud({manual:false}).catch(error=>console.warn('Sinkron penghapusan arsip DWK tertunda:',error.message||error));
  }
  function onDWKArchiveNoteInput(event) {
    const input=event.target.closest('[data-dwk-archive-note]');
    if(!input||input.disabled)return;
    const item=(state.archive||[]).find(entry=>entry.key===input.dataset.dwkArchiveNote);if(!item)return;
    item.notes=normalizeArchiveNotes(item);
    const category=input.dataset.dwkArchiveCategory;if(!['call','departure','firstCall'].includes(category))return;
    item.notes[category]=input.value;
    item.updatedAt=new Date().toISOString();
    // Update the completion percentage immediately without rerendering the
    // table, so the active textarea keeps focus while the user is typing.
    const allEntries=state.archive||[];
    const dates=[...new Set(allEntries.map(entry=>entry.date).concat((state.archiveRuns||[]).map(run=>run.date)))];
    updateArchiveCompletionUI(allEntries,dates,$('dwkArchiveExportDate')&&$('dwkArchiveExportDate').value||'');
    clearTimeout(state._archiveSaveTimer);
    if(event.type==='change')archiveStorageSave();
    else state._archiveSaveTimer=setTimeout(archiveStorageSave,220);
    scheduleDWKArchiveCloudSync(1000);
  }
  function exportDWKArchiveExcel() {
    if(!window.XLSX){notify('Library Excel belum siap. Periksa koneksi internet lalu muat ulang aplikasi.','error');return;}
    const selectedDate=$('dwkArchiveExportDate')&&$('dwkArchiveExportDate').value||'';
    const entries=(state.archive||[]).filter(item=>!selectedDate||item.date===selectedDate).sort((a,b)=>
      String(a.date).localeCompare(String(b.date))||({'2612-CLC':1,'2613-PWK':2}[a.depo]||9)-({'2612-CLC':1,'2613-PWK':2}[b.depo]||9)||
      (Number(a.displayOrder)||999999)-(Number(b.displayOrder)||999999)||String(a.code).localeCompare(String(b.code)));
    if(!entries.length){notify(selectedDate?'Tidak ada arsip untuk tanggal yang dipilih.':'Belum ada data arsip untuk diekspor.','error');return;}
    const headers=['Depo','Kode DA','Nama DA','Tanggal','LL Dipakai','CALL','% CALL','Jam Berangkat Dagang','Call Pertama','Ketidaksesuaian','Keterangan Call','Keterangan Berangkat Dagang','Keterangan Call Pertama'];
    const rows=[headers].concat(entries.map(item=>{
      const notes=normalizeArchiveNotes(item);
      const flags=item.flags||{
        call:(item.violations||[]).some(v=>/Call tidak 100%/.test(v)),
        departure:(item.violations||[]).some(v=>/Berangkat dagang/.test(v)),
        firstCall:(item.violations||[]).some(v=>/Call pertama/.test(v))
      };
      return [item.depo,item.code,item.name,dateDisplay(item.date),Number(item.ll)||0,Number(item.calls)||0,
        Number(item.ll)>0?Number(item.calls)/Number(item.ll):'',item.departure||'',item.firstCall||'',
        archiveReasonLabels(flags).join('; '),notes.call,notes.departure,notes.firstCall];
    }));
    const ws=XLSX.utils.aoa_to_sheet(rows);
    // Store % CALL as a numeric Excel percentage, not a decimal-looking fraction.
    for(let rowIndex=2;rowIndex<=rows.length;rowIndex++){
      const percentCell=ws['G'+rowIndex];
      if(percentCell&&typeof percentCell.v==='number')percentCell.z='0.00%';
    }
    ws['!cols']=[{wch:14},{wch:14},{wch:34},{wch:14},{wch:12},{wch:10},{wch:12},{wch:22},{wch:18},{wch:36},{wch:36},{wch:38},{wch:36}];
    ws['!autofilter']={ref:XLSX.utils.encode_range({s:{r:0,c:0},e:{r:rows.length-1,c:headers.length-1}})};
    ws['!freeze']={xSplit:0,ySplit:1};
    const wb=XLSX.utils.book_new();XLSX.utils.book_append_sheet(wb,ws,'Arsip DWK');
    const stamp=selectedDate?selectedDate.replace(/-/g,''):'SemuaTanggal';
    XLSX.writeFile(wb,'Arsip_DWK_Tidak_Standar_'+stamp+'.xlsx',{compression:true});
    notify('Export Excel berhasil: '+entries.length.toLocaleString('id-ID')+' DA.','success');
  }

  function llOverrideKey(date, depo, daCode) { return `${date}|${depo}|${daCode}`; }
  function setMetricLL(metric, value, manual = false) {
    const n = Number(value);
    metric.ll = Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
    metric.llManual = !!manual;
    metric.callRatio = metric.ll > 0 ? metric.calls / metric.ll : null;
    metric.lb = Math.max(0, metric.calls - metric.ll);
  }
  function reasonKey(date, depo, daCode) { return `${date}|${depo}|${daCode}`; }
  function ensureReasonValue(date, depo, daCode, suggestion) {
    const key = reasonKey(date, depo, daCode);
    const automaticCaption = suggestionCaption(suggestion, daCode);
    const existing = state.reasons[key];
    if (!existing) state.reasons[key] = { value: automaticCaption, manual: false };
    else {
      const oldAutoText = [
        String(suggestion || '').trim(),
        String(state.suggestionCaptions?.[String(suggestion || '').trim()] || '').trim(),
        String(DEFAULT_SUGGESTION_CAPTIONS[String(suggestion || '').trim()] || '').trim()
      ].filter(Boolean);
      // Migrate values that were saved as editable suggestions in the previous
      // DWK UI; they are generated labels, not a per-DA manual note.
      if (existing.manual && oldAutoText.includes(String(existing.value || '').trim())) existing.manual = false;
      if (!existing.manual) existing.value = automaticCaption;
    }
    return state.reasons[key];
  }
  function suggestionCaption(suggestion, daCode = '') {
    const key = String(suggestion || '').trim();
    if (!key) return '';
    const configured = String(state.suggestionCaptions?.[key] ?? key).trim() || key;
    if (key !== 'Rute jauh') return configured;
    const district = String(state.farRouteDistricts?.[String(daCode || '').trim()] || '').trim();
    return district ? `${configured} (${district})` : configured;
  }

  function loadSuggestionCaptions() {
    try {
      const saved = JSON.parse(localStorage.getItem(SUGGESTION_CAPTIONS_STORAGE_KEY) || '{}') || {};
      state.suggestionCaptions = {...DEFAULT_SUGGESTION_CAPTIONS};
      for (const key of Object.keys(DEFAULT_SUGGESTION_CAPTIONS)) {
        if (typeof saved[key] === 'string') state.suggestionCaptions[key] = saved[key];
      }
    } catch (_) {
      state.suggestionCaptions = {...DEFAULT_SUGGESTION_CAPTIONS};
    }
  }
  function loadFarRouteDistricts() {
    try {
      const saved = JSON.parse(localStorage.getItem(FAR_ROUTE_DISTRICTS_STORAGE_KEY) || '{}') || {};
      state.farRouteDistricts = {};
      for (const [code,value] of Object.entries(saved)) {
        const da = String(code || '').trim();
        const district = String(value || '').trim();
        if (/^\d{6}$/.test(da) && district) state.farRouteDistricts[da] = district;
      }
    } catch (_) { state.farRouteDistricts = {}; }
  }
  function persistFarRouteDistricts() {
    try {
      localStorage.setItem(FAR_ROUTE_DISTRICTS_STORAGE_KEY, JSON.stringify(state.farRouteDistricts));
      return true;
    } catch (error) {
      notify('Pemetaan kecamatan gagal disimpan pada browser ini.', 'error');
      return false;
    }
  }
  function refreshCurrentFarRouteNotes() {
    for (const report of Object.values(state.reports)) {
      for (const row of report.rows) {
        if (row.suggestion !== 'Rute jauh') continue;
        const key = reasonKey(state.date,row.depo,row.code);
        const saved = state.reasons[key];
        if (!saved || !saved.manual) {
          const caption = suggestionCaption(row.suggestion,row.code);
          state.reasons[key] = {value:caption,manual:false};
          row.manualReason = caption;
        } else row.manualReason = String(saved.value || '');
        row.keterangan = finalKeterangan(row.metric,row.manualReason);
      }
    }
    storageSave();
    renderReasonTable();
    renderOutputs();
  }
  function renderFarRouteMappings() {
    const host = $('dwkFarRouteMappingList');
    if (!host) return;
    const entries = Object.entries(state.farRouteDistricts || {}).sort((a,b)=>a[0].localeCompare(b[0]));
    if (!entries.length) {
      host.innerHTML = '<div class="dwk-muted">Belum ada pemetaan kode DA ke kecamatan.</div>';
      return;
    }
    host.innerHTML = '<div class="dwk-far-route-map-list">' + entries.map(([code,district]) =>
      `<div class="dwk-far-route-map-row"><b>${esc(code)}</b><span>${esc(district)}</span><button type="button" data-dwk-far-route-delete="${esc(code)}">Hapus</button></div>`
    ).join('') + '</div>';
  }
  function saveFarRouteDistrictMapping() {
    const code = String($('dwkFarRouteDaCode')?.value || '').trim();
    const district = String($('dwkFarRouteDistrictName')?.value || '').trim();
    if (!/^\d{6}$/.test(code)) { notify('Kode DA harus tepat 6 digit.', 'error'); $('dwkFarRouteDaCode')?.focus(); return; }
    if (!district) { notify('Isi nama kecamatan tujuan untuk kode DA tersebut.', 'error'); $('dwkFarRouteDistrictName')?.focus(); return; }
    state.farRouteDistricts[code] = district;
    if (!persistFarRouteDistricts()) return;
    if ($('dwkFarRouteDaCode')) $('dwkFarRouteDaCode').value = '';
    if ($('dwkFarRouteDistrictName')) $('dwkFarRouteDistrictName').value = '';
    renderFarRouteMappings();
    refreshCurrentFarRouteNotes();
    notify(`Pemetaan DA ${code} → ${district} berhasil disimpan.`, 'success');
  }
  function deleteFarRouteDistrictMapping(code) {
    const da = String(code || '').trim();
    if (!Object.prototype.hasOwnProperty.call(state.farRouteDistricts,da)) return;
    delete state.farRouteDistricts[da];
    if (!persistFarRouteDistricts()) return;
    renderFarRouteMappings();
    refreshCurrentFarRouteNotes();
    notify(`Pemetaan kecamatan DA ${da} dihapus.`, 'success');
  }
  function saveSuggestionCaptions() {
    const inputs = {
      'Rute jauh': $('dwkCaptionRouteFar')?.value ?? DEFAULT_SUGGESTION_CAPTIONS['Rute jauh'],
      'Menunggu aprove atasan': $('dwkCaptionApproval')?.value ?? DEFAULT_SUGGESTION_CAPTIONS['Menunggu aprove atasan'],
      'Kendala sinkron ulang tablet': $('dwkCaptionSyncTablet')?.value ?? DEFAULT_SUGGESTION_CAPTIONS['Kendala sinkron ulang tablet']
    };
    state.suggestionCaptions = {...DEFAULT_SUGGESTION_CAPTIONS,...Object.fromEntries(Object.entries(inputs).map(([key,value])=>[key,String(value).trim()||DEFAULT_SUGGESTION_CAPTIONS[key]]))};
    try { localStorage.setItem(SUGGESTION_CAPTIONS_STORAGE_KEY, JSON.stringify(state.suggestionCaptions)); }
    catch (error) { notify('Pengaturan teks keterangan gagal disimpan di browser.', 'error'); return; }
    for (const report of Object.values(state.reports)) {
      for (const row of report.rows) {
        const key=reasonKey(state.date,row.depo,row.code);
        const saved=state.reasons[key];
        if(!saved||!saved.manual){
          const caption=suggestionCaption(row.suggestion,row.code);
          state.reasons[key]={value:caption,manual:false};
          row.manualReason=caption;
        }else row.manualReason=String(saved.value||'');
        row.keterangan=finalKeterangan(row.metric,row.manualReason);
      }
    }
    storageSave();
    renderReasonTable();
    renderOutputs();
    notify('Pengaturan teks Keterangan otomatis berhasil disimpan.', 'success');
  }
  function resetSuggestionCaptions() {
    state.suggestionCaptions = {...DEFAULT_SUGGESTION_CAPTIONS};
    if ($('dwkCaptionRouteFar')) $('dwkCaptionRouteFar').value = state.suggestionCaptions['Rute jauh'];
    if ($('dwkCaptionApproval')) $('dwkCaptionApproval').value = state.suggestionCaptions['Menunggu aprove atasan'];
    if ($('dwkCaptionSyncTablet')) $('dwkCaptionSyncTablet').value = state.suggestionCaptions['Kendala sinkron ulang tablet'];
    saveSuggestionCaptions();
  }

  function finalKeterangan(metric, manualReason) {
    if (metric.calls === 0) return ['DA Tidak Masuk',String(manualReason || '').trim()].filter(Boolean).join(', ');
    const parts = [];
    const ratio = metric.ll > 0 ? metric.calls / metric.ll : null;
    if (ratio !== null && ratio < 1) parts.push(`Call ${formatPercent(ratio)} Jam Terakhir ${formatClock(metric.lastCall, '—')}`);
    const depStd = thresholdSeconds('dwkThresholdDeparture', '08:00');
    const firstStd = thresholdSeconds('dwkThresholdFirstCall', '09:15');
    const dep = timeToSeconds(metric.departure), first = timeToSeconds(metric.firstCall);
    if (dep !== null && dep > depStd) parts.push(`Jam Berangkat ${metric.departure.slice(0, 5)}`);
    if (first !== null && first > firstStd) parts.push(`Call Pertama ${metric.firstCall.slice(0, 5)}`);
    const prefix = parts.join(' ');
    return [prefix,String(manualReason || '').trim()].filter(Boolean).join(prefix && manualReason ? ', ' : '');
  }

  function buildState(combined) {
    const derived = deriveRouteWeek(combined.date);
    const reports = {};
    const salesByDepot = { '2612-CLC': [], '2613-PWK': [] };
    const llMaps = { '2612-CLC': new Map(), '2613-PWK': new Map() };
    for (const depo of Object.keys(salesByDepot)) {
      const hasRaw = combined.sourceInfo.some(x => x.depo === depo);
      if (!hasRaw) continue;
      const sales = activeSalesForDepo(depo);
      salesByDepot[depo] = sales;
      llMaps[depo] = activeLLCounts(depo, derived.route, derived.week);
      const reportMap = combined.depots[depo];
      for (const sale of sales) {
        const code = String(sale.da_code || '').trim();
        const parsed = reportMap.get(code) || { code, fullName: '', divCode: '', departure: '', returnTime: '', records: [] };
        const databaseLL = Number(llMaps[depo].get(upper(code)) || 0);
        const metric = computeDAMetrics(parsed, databaseLL);
        metric.llDatabase = databaseLL;
        metric.llDwk = reportMap.has(code) ? parsed.records.filter(record => record.isFirstNormal).length : null;
        const llKey = llOverrideKey(combined.date, depo, code);
        const llSaved = state.llOverrides[llKey];
        if (llSaved?.manual === true && Number.isInteger(Number(llSaved.value)) && Number(llSaved.value) >= 0) {
          setMetricLL(metric, Number(llSaved.value), true);
        } else {
          setMetricLL(metric, databaseLL, false);
        }
        const suggestion = suggestionFor(metric);
        const saved = ensureReasonValue(combined.date, depo, code, suggestion);
        const manualReason = String(saved.value || '');
        const div = upper(sale.divisi);
        const name = parsed.fullName || [code, sale.nama_da].filter(Boolean).join('-');
        const row = { depo, code, name, team: sale.team || '', divisi: div, displayOrder: Number(sale.display_order || sale.rowid || 999999), metric, suggestion, manualReason, keterangan: '' };
        row.keterangan = finalKeterangan(metric,row.manualReason);
        const group = div === 'AB4' ? 'ab4' : 'ot';
        const key = `${group}_${depo === '2612-CLC' ? 'clp' : 'pwk'}`;
        if (!reports[key]) reports[key] = { key, group, depo, rows: [], label: group === 'ab4' ? 'AB4' : 'AB2 AB3' };
        reports[key].rows.push(row);
      }
    }
    Object.values(reports).forEach(r => r.rows.sort((a, b) => a.displayOrder - b.displayOrder || a.code.localeCompare(b.code)));
    state.date = combined.date;
    state.route = derived.route;
    state.week = derived.week;
    state.dayName = derived.dayName;
    state.sourceInfo = combined.sourceInfo;
    state.recordsByDepot = combined.depots;
    state.salesByDepot = salesByDepot;
    state.reports = reports;
    state.ready = true;
    updateArchiveSaveButton();
    renderLLCrosscheck();
    renderSummary(combined, derived);
    renderReasonTable();
    renderOutputs();
  }

  function renderSummary(combined, derived) {
    const depots = combined.sourceInfo.map(x => x.depo).filter((v, i, a) => a.indexOf(v) === i);
    const filesText = combined.sourceInfo.map(x => `${x.name} (${x.depo})`).join(' · ');
    $('dwkStatus').innerHTML = `<b>Berhasil membaca ${combined.sourceInfo.length} file TXT.</b><br>${esc(filesText)}<br>Tanggal DWK: <b>${dateDisplay(combined.date)}</b> · Rute: <b>${derived.route}</b> · Pekan: <b>${derived.week}</b> · Hari: <b>${derived.dayName}</b>.<br>LL dihitung dari customer berstatus Aktif, DA Aktif, Depo, Rute/HP, dan Minggu yang sama dengan tanggal DWK.`;
    const totalDAs = Object.values(state.salesByDepot).flat().length;
    const totalCalls = Object.values(state.reports).flatMap(x => x.rows).reduce((n, r) => n + r.metric.calls, 0);
    const totalLL = Object.values(state.reports).flatMap(x => x.rows).reduce((n, r) => n + r.metric.ll, 0);
    const totalUnique = depots.reduce((n, depo) => n + [...state.recordsByDepot[depo].values()].reduce((s, da) => s + da.records.filter(x => x.isFirst).length, 0), 0);
    $('dwkSummary').classList.remove('dwk-hidden');
    $('dwkSummary').innerHTML = [
      ['Tanggal DWK', dateDisplay(combined.date)], ['Rute / Pekan', `${derived.route} / ${derived.week}`], ['DA Aktif ditampilkan', totalDAs.toLocaleString('id-ID')], ['Total LL Dipakai / CALL', `${totalLL.toLocaleString('id-ID')} / ${totalCalls.toLocaleString('id-ID')}`],
    ].map(x => `<div class="dwk-kpi"><small>${esc(x[0])}</small><b>${esc(x[1])}</b></div>`).join('');
    $('dwkOutputDate').textContent = `${dateDisplay(combined.date)} · Rute ${derived.route} · Pekan ${derived.week}`;
  }

  function renderLLCrosscheck() {
    const entries = Object.values(state.reports).flatMap(report => report.rows);
    const host = $('dwkLlCheckRows');
    if (!host) return;
    $('dwkLlCheckCount').textContent = entries.length ? `${entries.length} DA · ${dateDisplay(state.date)}` : 'Belum ada data.';
    if (!entries.length) {
      host.innerHTML = '<tr><td colspan="10" class="dwk-muted">Proses file TXT untuk membandingkan LL.</td></tr>';
      return;
    }
    const orderDepo = { '2612-CLC': 1, '2613-PWK': 2 };
    entries.sort((a, b) => (orderDepo[a.depo] || 9) - (orderDepo[b.depo] || 9) || a.displayOrder - b.displayOrder);
    host.innerHTML = entries.map(row => {
      const m = row.metric;
      const hasTxt = Number.isInteger(m.llDwk);
      const delta = hasTxt ? m.llDwk - m.llDatabase : null;
      const compare = !hasTxt
        ? '<span class="dwk-ll-no-file">DA tidak ditemukan di TXT</span>'
        : delta === 0
          ? '<span class="dwk-ll-delta dwk-ll-match">Cocok</span>'
          : `<span class="dwk-ll-delta dwk-ll-diff">${delta > 0 ? '+' : ''}${delta}</span>`;
      const key = llOverrideKey(state.date, row.depo, row.code);
      return `<tr>
        <td>${esc(row.depo)}</td><td><b>${esc(row.code)}</b></td><td>${esc(row.name)}</td><td>${esc(row.divisi)}</td>
        <td>${m.llDatabase.toLocaleString('id-ID')}</td>
        <td>${hasTxt ? m.llDwk.toLocaleString('id-ID') : '—'}</td>
        <td>${compare}</td>
        <td><input class="dwk-ll-input" type="number" min="0" step="1" inputmode="numeric" data-dwk-ll="${esc(key)}" value="${m.ll}" aria-label="LL dipakai untuk ${esc(row.code)}"></td>
        <td>${m.llManual ? '<span class="dwk-badge warn">Manual</span>' : '<span class="dwk-badge">Database</span>'}</td>
        <td><button type="button" class="dwk-ll-reset" data-dwk-ll-reset="${esc(key)}" ${m.llManual ? '' : 'disabled'}>Gunakan DB</button></td>
      </tr>`;
    }).join('');
    const totalDb = entries.reduce((sum, row) => sum + Number(row.metric.llDatabase || 0), 0);
    const rowsWithTxt = entries.filter(row => Number.isInteger(row.metric.llDwk));
    const totalTxt = rowsWithTxt.reduce((sum, row) => sum + Number(row.metric.llDwk || 0), 0);
    const totalUsed = entries.reduce((sum, row) => sum + Number(row.metric.ll || 0), 0);
    const missingTxt = entries.length - rowsWithTxt.length;
    const totalDelta = totalTxt - totalDb;
    host.insertAdjacentHTML('beforeend', `<tr style="font-weight:800;background:var(--soft,#eef2f8)">
      <td colspan="4">TOTAL DA AKTIF</td>
      <td>${totalDb.toLocaleString('id-ID')}</td>
      <td>${totalTxt.toLocaleString('id-ID')}</td>
      <td class="dwk-ll-delta ${totalDelta===0?'dwk-ll-match':'dwk-ll-diff'}">${totalDelta>0?'+':''}${totalDelta.toLocaleString('id-ID')}</td>
      <td>${totalUsed.toLocaleString('id-ID')}</td>
      <td colspan="2" class="dwk-ll-no-file">${missingTxt ? missingTxt.toLocaleString('id-ID')+' DA tidak ditemukan di TXT' : 'Semua DA ditemukan di TXT'}</td>
    </tr>`);
  }

  function renderReasonTable() {
    const entries = Object.values(state.reports).flatMap(x => x.rows);
    $('dwkReasonCount').textContent = `${entries.length} DA aktif · ${dateDisplay(state.date)}`;
    if (!entries.length) { $('dwkReasonRows').innerHTML = '<tr><td colspan="9" class="dwk-muted">Belum ada data DA aktif dari Depo yang diproses.</td></tr>'; return; }
    const orderDepo = { '2612-CLC': 1, '2613-PWK': 2 };
    entries.sort((a, b) => (orderDepo[a.depo] || 9) - (orderDepo[b.depo] || 9) || a.displayOrder - b.displayOrder);
    $('dwkReasonRows').innerHTML = entries.map(r => {
      const m = r.metric;
      const depLate = timeToSeconds(m.departure) !== null && timeToSeconds(m.departure) > thresholdSeconds('dwkThresholdDeparture', '08:00');
      const firstLate = timeToSeconds(m.firstCall) !== null && timeToSeconds(m.firstCall) > thresholdSeconds('dwkThresholdFirstCall', '09:15');
      const notStd = (depLate ? 1 : 0) + (firstLate ? 1 : 0);
      const key = reasonKey(state.date, r.depo, r.code);
      return `<tr><td>${esc(r.depo)}</td><td><b>${esc(r.code)}</b></td><td>${esc(r.name)}</td><td>${esc(r.divisi)}</td><td>${esc(formatClock(m.departure))}</td><td>${esc(formatClock(m.firstCall))}</td><td>${notStd}</td><td>${esc(r.suggestion || '—')}</td><td><input class="dwk-reason-input" data-dwk-reason="${esc(key)}" value="${esc(r.manualReason)}" placeholder="Keterangan tambahan…"></td></tr>`;
    }).join('');
  }

  function renderOutputs() {
    const keys = ['ot_clp', 'ot_pwk', 'ab4_clp', 'ab4_pwk'];
    const depotHasData = new Set(state.sourceInfo.map(x => x.depo));
    $('dwkOutputGrid').innerHTML = keys.map(key => {
      const report = state.reports[key];
      const labelMap = { ot_clp: 'OT CLP · AB2 / AB3', ot_pwk: 'OT PWK · AB2 / AB3', ab4_clp: 'AB4 CLP', ab4_pwk: 'AB4 PWK' };
      const outputId = `dwkCanvas_${key}`;
      if (!depotHasData.has(key.endsWith('_clp') ? '2612-CLC' : '2613-PWK')) {
        return `<div class="card dwk-output-card"><div class="dwk-output-head"><h3>${labelMap[key]}</h3><span class="dwk-badge warn">TXT belum diunggah</span></div><div class="dwk-status">Unggah file TXT dari depo ini untuk membentuk laporan ${labelMap[key]}.</div></div>`;
      }
      return `<div class="card dwk-output-card"><div class="dwk-output-head"><div><h3>${labelMap[key]}</h3><div class="dwk-muted">${report ? `${report.rows.length} DA · ${dateDisplay(state.date)} · Rute ${state.route} · Pekan ${state.week}` : 'Tidak ada DA aktif untuk kelompok ini.'}</div></div><div class="dwk-output-actions"><button type="button" class="primary" data-dwk-copy="${key}" ${report && report.rows.length ? '' : 'disabled'}>▣ Copy gambar</button><button type="button" data-dwk-download="${key}" ${report && report.rows.length ? '' : 'disabled'}>⇩ Unduh PNG</button></div></div><div class="dwk-preview-wrap">${report && report.rows.length ? `<img id="${outputId}" class="dwk-preview" alt="Laporan DWK ${labelMap[key]}">` : '<div class="dwk-status">Tidak ada DA aktif pada kelompok ini.</div>'}</div></div>`;
    }).join('');

    keys.forEach(key => {
      const report = state.reports[key];
      if (report && report.rows.length) {
        const canvas = drawReportCanvas(report);
        state.canvases[key] = canvas;
        const img = $(`dwkCanvas_${key}`);
        if (img) img.src = canvas.toDataURL('image/png');
      } else state.canvases[key] = null;
    });

    $('dwkOutputGrid').querySelectorAll('[data-dwk-copy]').forEach(btn => btn.addEventListener('click', () => copyReportImage(btn.dataset.dwkCopy)));
    $('dwkOutputGrid').querySelectorAll('[data-dwk-download]').forEach(btn => btn.addEventListener('click', () => downloadReportImage(btn.dataset.dwkDownload)));
  }

  function drawReportCanvas(report) {
    // Size Nama DA to the longest rendered DA name so it stays on one line.
    const nameMeasure = document.createElement('canvas').getContext('2d');
    nameMeasure.font = '17px Arial';
    const nameColumnWidth = Math.max(350, Math.ceil(Math.max(0, ...report.rows.map(r => nameMeasure.measureText(String(r.name ?? '')).width)) + 24));
    // Match the workbook layout: weekday is only a merged cyan band, never a data column.
    const columns = [
      ['NO', 48, 'no'], ['Kode DA', 96, 'code'], ['Nama DA', nameColumnWidth, 'name'], ['Tim', 270, 'team'],
      ['LL', 55, 'll'], ['CALL', 64, 'calls'], ['% CALL', 72, 'callPct'], ['FLAG 3', 68, 'flag3'],
      ['% FLAG 3 VS CALL', 86, 'flagPct'], ['EC SESUAI RUTE', 88, 'ec'],
      ['Jam Berangkat Dagang', 120, 'departure'], ['Jam Call Pertama', 120, 'firstCall'],
      ['JAM CALL TERAKHIR', 122, 'lastCall'], ['JAM PULANG KE DEPO', 122, 'returnTime'],
      ['LAMA DI TOKO', 112, 'shop'], ['% LAMA DI TOKO', 84, 'shopPct'], ['RATA2 DI TOKO', 102, 'average'],
      ['TOTAL', 104, 'total'], ['LAMA DI JALAN', 112, 'road'], ['KETERANGAN', 540, 'keterangan'], ['LB', 55, 'lb'],
    ];

    const totalW = columns.reduce((n, c) => n + c[1], 0);
    const titleH = 58, subH = 32, headerH = 112, footerH = 34;
    // Larger lettering keeps the report readable after WhatsApp/image downscaling.
    const rowFont = 17;
    const noteLineHeight = 22;
    const noteWidth = columns[19][1] - 16;
    const textProbe = document.createElement('canvas').getContext('2d');
    textProbe.font = `${rowFont}px Arial`;
    const noteLines = report.rows.map(r => {
      const probe = document.createElement('canvas').getContext('2d');
      probe.font = `${rowFont}px Arial`;
      const note = String(r.keterangan ?? '');
      // Keep every line; long reasons increase the row height instead of being cut off.
      return splitCanvasText(probe, note, noteWidth, Math.max(3, note.split(/\s+/).length));
    });
    const teamLines = report.rows.map(r => splitCanvasText(textProbe, String(r.team ?? ''), columns[3][1] - 16, 20));
    const rowHeights = report.rows.map((r, i) => Math.max(36, noteLines[i].length * noteLineHeight + 10, teamLines[i].length * noteLineHeight + 10));
    const bodyH = rowHeights.reduce((sum, h) => sum + h, 0);
    const totalH = titleH + subH + headerH + bodyH + footerH + 18;

    const canvas = document.createElement('canvas');
    // Render at 2x pixel density for sharper clipboard and downloaded PNG output.
    const renderScale = 2;
    canvas.width = Math.round(totalW * renderScale);
    canvas.height = Math.round(totalH * renderScale);
    const ctx = canvas.getContext('2d', { alpha: false });
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    ctx.textBaseline = 'middle';

    // Cell and header colors are sampled to match the supplied Excel example.
    const colors = {
      grid: '#686868', greenHead: '#C6E0B2', cyan: '#00FFFF',
      yellow: '#FFFF00', white: '#FFFFFF', black: '#111111',
      red: '#FF0000', good: '#00CC00', neutral: '#FFFFFF',
      paleGreen: '#D9EAD3', blueHead: '#95AAD8',
      ecHead: '#EAC2E6', redHead: '#FF0000',
      shopHead: '#B9D9EC', avgHead: '#F4E4D8',
      totalHead: '#B7DEE8', roadHead: '#FFC000',
      noteHead: '#93D151', lbHead: '#B7DEE8'
    };

    ctx.fillStyle = colors.white;
    ctx.fillRect(0, 0, totalW, totalH);

    // Report labels occupy a separate band above the weekday and table headers.
    ctx.fillStyle = colors.black;
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('STD 2,5 JAM', totalW / 2, 19, 220);
    ctx.font = 'bold 15px Arial';
    ctx.textAlign = 'right';
    ctx.fillText(`RUTE ${state.route} · PEKAN ${state.week} · ${dateDisplay(state.date)}`, totalW - 12, 19, 430);
    ctx.font = 'bold 18px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(`Div : ${report.label}`, 12, 42, 320);

    // Weekday label is merged over all columns to the right of Tim.
    const subY = titleH;
    const leftOffset = columns.slice(0, 4).reduce((n, c) => n + c[1], 0);
    ctx.fillStyle = colors.cyan;
    ctx.fillRect(leftOffset, subY, totalW - leftOffset, subH);
    ctx.strokeStyle = colors.grid;
    ctx.lineWidth = 1;
    ctx.strokeRect(leftOffset, subY, totalW - leftOffset, subH);
    ctx.fillStyle = colors.black;
    ctx.font = 'bold 17px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(state.dayName, leftOffset + (totalW - leftOffset) / 2, subY + subH / 2, totalW - leftOffset - 16);

    const headerY = titleH + subH;
    const headerFill = (i) => {
      if (i <= 3) return colors.greenHead;
      if (i >= 4 && i <= 8) return colors.yellow;
      if (i === 9) return colors.ecHead;
      if (i === 10 || i === 11) return colors.blueHead;
      if (i === 12 || i === 13) return colors.redHead;
      if (i === 14 || i === 15) return colors.shopHead;
      if (i === 16) return colors.avgHead;
      if (i === 17) return colors.totalHead;
      if (i === 18) return colors.roadHead;
      if (i === 19) return colors.noteHead;
      if (i === 20) return colors.lbHead;
      return colors.blueHead;
    };

    let x = 0;
    columns.forEach((col, i) => {
      ctx.fillStyle = headerFill(i);
      ctx.fillRect(x, headerY, col[1], headerH);
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(x, headerY, col[1], headerH);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x + 3, headerY + 3, col[1] - 6, headerH - 6);
      ctx.clip();
      ctx.fillStyle = colors.black;
      ctx.font = 'bold 14px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      drawWrappedHeader(ctx, col[0], x + 4, headerY + 3, col[1] - 8, headerH - 6);
      ctx.restore();
      x += col[1];
    });

    const totals = { ll: 0, calls: 0, flag3: 0, ec: 0, shop: 0, road: 0, total: 0, lb: 0 };
    const callColor = (ratio) => {
      if (ratio === null || ratio === undefined || !Number.isFinite(Number(ratio))) return colors.neutral;
      const value = Number(ratio);
      return value > 1 ? colors.red : value < 1 ? colors.good : colors.neutral;
    };
    let y = headerY + headerH;

    report.rows.forEach((r, index) => {
      const m = r.metric;
      totals.ll += m.ll;
      totals.calls += m.calls;
      totals.flag3 += m.flag3;
      totals.ec += m.ec;
      totals.shop += m.shopSeconds;
      totals.road += m.roadSeconds;
      totals.total += m.totalSeconds;
      totals.lb += m.lb;

      // The weekday is shown only in the merged cyan band above the table.
      const values = [
        index + 1, r.code, r.name, r.team,
        m.ll, m.calls, formatPercent(m.callRatio), m.flag3, formatPercent(m.flagRatio), m.ec,
        formatClock(m.departure, '0:00:00'), formatClock(m.firstCall, '0:00:00'),
        formatClock(m.lastCall, '0:00:00'), formatClock(m.returnTime, '0:00:00'),
        formatDuration(m.shopSeconds), formatPercent(m.shopRatio),
        formatDuration(m.averageShopSeconds), formatDuration(m.totalSeconds),
        formatDuration(m.roadSeconds), r.keterangan, m.lb || ''
      ];

      const rowH = rowHeights[index];
      let cx = 0;
      columns.forEach((col, colIndex) => {
        // Workbook sample uses white body cells; conditional colors are applied only where specified.
        let fill = colors.white;

        // CALL and % CALL: above 100% red, below 100% green.
        if (colIndex === 5 || colIndex === 6) fill = callColor(m.callRatio);
        // FLAG 3 and % FLAG 3 VS CALL: above 100% red, below 100% green.
        if (colIndex === 7 || colIndex === 8) fill = callColor(m.flagRatio);

        // Departure: later than 08:00 green; earlier than 08:00 red.
        if (colIndex === 10) {
          const seconds = timeToSeconds(m.departure);
          if (seconds !== null) fill = seconds > 8 * 3600 ? colors.good : seconds < 8 * 3600 ? colors.red : colors.neutral;
        }

        // First call: >09:15 green; 09:00–09:15 yellow; <09:00 red.
        if (colIndex === 11) {
          const seconds = timeToSeconds(m.firstCall);
          if (seconds !== null) {
            if (seconds > 9 * 3600 + 15 * 60) fill = colors.good;
            else if (seconds >= 9 * 3600) fill = colors.yellow;
            else fill = colors.red;
          }
        }

        // Shop duration standard is 2.5 hours = 02:30:00.
        if (colIndex === 14 && Number(m.shopSeconds) > 0) {
          fill = Number(m.shopSeconds) > 2.5 * 3600 ? colors.red : Number(m.shopSeconds) < 2.5 * 3600 ? colors.good : colors.neutral;
        }

        // Preserve the subtle return-to-depot highlight visible in the workbook example.
        if (colIndex === 13 && m.returnTime) fill = colors.paleGreen;

        ctx.fillStyle = fill;
        ctx.fillRect(cx, y, col[1], rowH);
        ctx.strokeStyle = '#888888';
        ctx.lineWidth = 0.7;
        ctx.strokeRect(cx, y, col[1], rowH);

        // Every table cell is clipped and vertically centered like Excel's middle alignment.
        ctx.save();
        ctx.beginPath();
        ctx.rect(cx + 2, y + 1, col[1] - 4, rowH - 2);
        ctx.clip();
        // Red/green conditional cells use white bold text for strong contrast.
        const emphasizedCell = fill === colors.red || fill === colors.good;
        ctx.fillStyle = emphasizedCell ? colors.white : colors.black;
        ctx.font = emphasizedCell ? `bold ${rowFont}px Arial` : `${rowFont}px Arial`;
        ctx.textBaseline = 'middle';
        ctx.textAlign = [2, 3, 19].includes(colIndex) ? 'left' : 'center';
        const textX = ctx.textAlign === 'left' ? cx + 6 : cx + col[1] / 2;
        if (colIndex === 3 || colIndex === 19) {
          const lines = colIndex === 3 ? teamLines[index] : noteLines[index];
          wrapCanvasText(ctx, String(values[colIndex] ?? ''), textX, y, col[1] - 12, noteLineHeight, Math.max(1, lines.length), rowH);
        } else {
          // Nama DA uses its measured dynamic width and is always rendered as one line.
          ctx.fillText(String(values[colIndex] ?? ''), textX, y + rowH / 2, col[1] - 10);
        }
        ctx.restore();
        cx += col[1];
      });
      y += rowH;
    });

    // Total row: align all values vertically in the middle of their cells.
    const fy = headerY + headerH + bodyH;
    const totalValues = {
      2: `${report.depo} · TOTAL ${report.label}`,
      4: totals.ll, 5: totals.calls,
      6: formatPercent(totals.ll ? totals.calls / totals.ll : null),
      7: totals.flag3,
      8: formatPercent(totals.calls ? totals.flag3 / totals.calls : null),
      9: totals.ec, 14: formatDuration(totals.shop),
      15: formatPercent(totals.total ? totals.shop / totals.total : null),
      17: formatDuration(totals.total), 18: formatDuration(totals.road), 20: totals.lb || ''
    };
    let fx = 0;
    columns.forEach((col, i) => {
      const fill = i <= 3 ? '#B7D7A8' : i === 19 ? '#93D151' : i === 20 ? colors.lbHead : '#D9EAD3';
      ctx.fillStyle = fill;
      ctx.fillRect(fx, fy, col[1], footerH);
      ctx.strokeStyle = colors.grid;
      ctx.lineWidth = 1;
      ctx.strokeRect(fx, fy, col[1], footerH);
      if (totalValues[i] !== undefined) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(fx + 2, fy + 1, col[1] - 4, footerH - 2);
        ctx.clip();
        ctx.fillStyle = colors.black;
        ctx.font = 'bold 15px Arial';
        ctx.textBaseline = 'middle';
        ctx.textAlign = i === 2 ? 'left' : 'center';
        const value = String(totalValues[i]);
        if (i === 2) ctx.fillText(value, fx + 6, fy + footerH / 2, col[1] - 12);
        else ctx.fillText(value, fx + col[1] / 2, fy + footerH / 2, col[1] - 8);
        ctx.restore();
      }
      fx += col[1];
    });

    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '13px Arial';
    ctx.fillStyle = '#444';
    ctx.fillText(`CustomerStudio V95 · DWK ${dateDisplay(state.date)} · Rute ${state.route} · Pekan ${state.week}`, 10, totalH - 8);
    return canvas;
  }

  function splitCanvasText(ctx, text, maxWidth, maxLines = 3) {
    const source = String(text || '').trim();
    if (!source) return [];
    const lines = [];
    let line = '';
    // DWK names/team values often contain long hyphenated tokens without spaces.
    // Break those tokens too, otherwise canvas clips the entire value.
    const tokens = source.split(/\\s+/).filter(Boolean);
    const splitLongToken = (token) => {
      let rest = token;
      while (rest && ctx.measureText(rest).width > maxWidth) {
        let cut = 1;
        for (let i = 1; i <= rest.length; i++) {
          if (ctx.measureText(rest.slice(0, i)).width > maxWidth) break;
          cut = i;
        }
        const hyphen = rest.slice(0, cut + 1).lastIndexOf('-');
        if (hyphen > 0) cut = hyphen + 1;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      return rest;
    };
    for (const token of tokens) {
      const candidate = line ? line + ' ' + token : token;
      if (ctx.measureText(candidate).width <= maxWidth) {
        line = candidate;
      } else {
        if (line) { lines.push(line); line = ''; }
        line = splitLongToken(token);
      }
    }
    if (line) lines.push(line);
    const shown = lines.slice(0, maxLines);
    if (lines.length > maxLines && shown.length) {
      let last = shown[shown.length - 1];
      while (last && ctx.measureText(last + '…').width > maxWidth) last = last.slice(0, -1);
      shown[shown.length - 1] = last.replace(/[\\s.,;:]+$/, '') + '…';
    }
    return shown;
  }

  function drawWrappedHeader(ctx, text, x, y, maxWidth, maxHeight) {
    const lines = splitCanvasText(ctx, text, maxWidth, 4);
    if (!lines.length) return;
    const lineHeight = 23;
    const blockHeight = lines.length * lineHeight;
    const firstCenter = y + maxHeight / 2 - blockHeight / 2 + lineHeight / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    lines.forEach((lineText, i) => {
      ctx.fillText(lineText, x + maxWidth / 2, firstCenter + i * lineHeight, maxWidth);
    });
  }

  function wrapCanvasText(ctx, text, x, y, maxWidth, lineHeight, maxLines, boxHeight) {
    const lines = splitCanvasText(ctx, text, maxWidth, maxLines);
    if (!lines.length) return;
    const blockHeight = lines.length * lineHeight;
    const firstCenter = y + boxHeight / 2 - blockHeight / 2 + lineHeight / 2;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    lines.forEach((lineText, i) => {
      ctx.fillText(lineText, x, firstCenter + i * lineHeight, maxWidth);
    });
  }

  async function copyReportImage(key) {
    const canvas = state.canvases[key]; if (!canvas) return;
    try {
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG tidak dapat dibuat.');
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') throw new Error('Clipboard gambar tidak didukung browser ini.');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      notify('Gambar DWK berhasil disalin. Tempelkan langsung ke grup WhatsApp.', 'success');
    } catch (e) {
      downloadReportImage(key);
      notify('Browser tidak mengizinkan salin gambar; PNG diunduh sebagai alternatif.', 'info');
    }
  }

  function downloadReportImage(key) {
    const canvas = state.canvases[key]; if (!canvas) return;
    const link = document.createElement('a');
    link.download = `DWK_${key.toUpperCase()}_${state.date || 'tanggal'}.png`;
    link.href = canvas.toDataURL('image/png'); link.click();
  }

  function readTextFile(file) {
    return file.arrayBuffer().then(buffer => {
      try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); }
      catch (_) { return new TextDecoder('windows-1252').decode(buffer); }
    });
  }

  async function processFiles() {
    const files = Array.from($('dwkFiles')?.files || []);
    if (!files.length) { notify('Pilih minimal satu file TXT DWK.', 'error'); return; }
    if (typeof db === 'undefined' || !db) { notify('Buka database utama CustomerStudio terlebih dahulu agar LL dapat dihitung.', 'error'); return; }
    $('dwkProcess').disabled = true; $('dwkProcess').textContent = 'Memproses…';
    $('dwkStatus').textContent = 'Membaca file TXT dan menyusun data per DA…';
    try {
      const parsedFiles = [];
      for (const file of files) {
        const content = await readTextFile(file);
        parsedFiles.push(parseDWKText(content, file.name));
      }
      const combined = mergeParsedFiles(parsedFiles);
      const derived = deriveRouteWeek(combined.date);
      state.reasons = storageLoad();
      state.llOverrides = storageLoadLL();
      state.archive = archiveStorageLoad();
      state.archiveRuns = archiveRunsStorageLoad();
      state.archiveDeletedDates = archiveDeletedDatesStorageLoad();
      applyArchiveDeletedDates();
      applyPoint2AutoNotesToExistingArchive();
      if ($('dwkArchiveSave')) $('dwkArchiveSave').disabled = true;
      buildState(combined);
      storageSave();
      const missingMaster = [];
      for (const depo of ['2612-CLC', '2613-PWK']) {
        const uploaded = combined.sourceInfo.some(x => x.depo === depo);
        if (!uploaded) continue;
        const importedCodes = new Set([...combined.depots[depo].keys()].map(upper));
        const masterCodes = new Set((state.salesByDepot[depo] || []).map(x => upper(x.da_code)));
        importedCodes.forEach(code => { if (/^\d{6}$/.test(code) && !masterCodes.has(code)) missingMaster.push(`${depo}: ${code}`); });
      }
      if (missingMaster.length) {
        $('dwkStatus').innerHTML += `<div class="dwk-alert">Ada ${missingMaster.length} kode DA enam digit pada TXT yang tidak ditemukan sebagai DA aktif pada Master Sales. Kode tersebut tidak masuk empat output: ${esc(missingMaster.slice(0, 12).join(', '))}${missingMaster.length > 12 ? '…' : ''}.</div>`;
      }
      const extraMotoris = [...combined.depots['2612-CLC'].keys(), ...combined.depots['2613-PWK'].keys()].filter(x => !/^\d{6}$/.test(x));
      if (extraMotoris.length) $('dwkStatus').innerHTML += `<div class="dwk-alert">${extraMotoris.length} kode non-6-digit (misalnya kode motoris) dibaca dari TXT, tetapi tidak dimasukkan ke laporan DA aktif.</div>`;
      notify(`DWK ${dateDisplay(combined.date)} berhasil diproses.`, 'success');
    } catch (e) {
      console.error('DWK processing error:', e);
      $('dwkStatus').textContent = `Proses DWK gagal: ${e.message || e}`;
      notify(`Proses DWK gagal: ${e.message || e}`, 'error');
    } finally {
      $('dwkProcess').disabled = false; $('dwkProcess').textContent = 'Proses DWK';
    }
  }

  function refreshSummaryLL() {
    const totalLL = Object.values(state.reports).flatMap(report => report.rows).reduce((sum, row) => sum + Number(row.metric.ll || 0), 0);
    const cards = $('dwkSummary')?.querySelectorAll('.dwk-kpi b');
    if (cards && cards.length >= 4) {
      const callTotal = Object.values(state.reports).flatMap(report => report.rows).reduce((sum, row) => sum + Number(row.metric.calls || 0), 0);
      cards[3].textContent = `${totalLL.toLocaleString('id-ID')} / ${callTotal.toLocaleString('id-ID')}`;
    }
  }

  function onLLChange(event) {
    const reset = event.target.closest('[data-dwk-ll-reset]');
    const input = event.target.closest('[data-dwk-ll]');
    const key = reset?.dataset.dwkLlReset || input?.dataset.dwkLl;
    if (!key) return;
    // The click handler is only for the reset button. Let a text/number input
    // stay focused until its change event so LL Dipakai can actually be edited.
    if (event.type === 'click' && !reset) return;
    const row = Object.values(state.reports).flatMap(report => report.rows).find(item => llOverrideKey(state.date, item.depo, item.code) === key);
    if (!row) return;
    if (reset) {
      delete state.llOverrides[key];
      setMetricLL(row.metric, row.metric.llDatabase, false);
      storageSaveLL();
    } else {
      const raw = String(input.value ?? '').trim();
      const value = Number(raw);
      if (raw === '' || !Number.isInteger(value) || value < 0) {
        input.value = String(row.metric.ll);
        notify('LL harus berupa bilangan bulat nol atau lebih.', 'error');
        return;
      }
      state.llOverrides[key] = { value, manual: true };
      setMetricLL(row.metric, value, true);
      storageSaveLL();
    }
    row.keterangan = finalKeterangan(row.metric, row.manualReason);
    renderLLCrosscheck();
    renderReasonTable();
    refreshSummaryLL();
    renderOutputs();
    syncArchivedDAFromCrosscheck(row);
    updateArchiveSaveButton();
  }

  function onReasonInput(event) {
    const input = event.target.closest('[data-dwk-reason]');
    if (!input) return;
    const key = input.dataset.dwkReason;
    const value = input.value;
    state.reasons[key] = { value, manual: true };
    storageSave();
    for (const report of Object.values(state.reports)) {
      for (const row of report.rows) {
        if (reasonKey(state.date, row.depo, row.code) !== key) continue;
        row.manualReason = value;
        row.keterangan = finalKeterangan(row.metric,row.manualReason);
      }
    }
    clearTimeout(state._reasonTimer);
    state._reasonTimer = setTimeout(renderOutputs, 180);
  }

  function onThresholdChange() {
    if (!state.ready) return;
    for (const report of Object.values(state.reports)) {
      for (const row of report.rows) {
        const key = reasonKey(state.date, row.depo, row.code);
        row.suggestion = suggestionFor(row.metric);
        const saved = ensureReasonValue(state.date,row.depo,row.code,row.suggestion);
        row.manualReason = String(saved.value || '');
        row.keterangan = finalKeterangan(row.metric,row.manualReason);
      }
    }
    storageSave(); renderReasonTable(); renderOutputs();
  }

  function clearModule() {
    state.imported = []; state.date = ''; state.route = null; state.week = ''; state.dayName = '';
    state.sourceInfo = []; state.recordsByDepot = { '2612-CLC': [], '2613-PWK': [] };
    state.daByDepot = { '2612-CLC': new Map(), '2613-PWK': new Map() };
    state.salesByDepot = { '2612-CLC': [], '2613-PWK': [] }; state.reports = {}; state.canvases = {}; state.ready = false;
    $('dwkFiles').value = ''; $('dwkFileList').innerHTML = ''; $('dwkSummary').classList.add('dwk-hidden');
    $('dwkStatus').textContent = 'Data DWK dikosongkan. Pilih TXT untuk memproses ulang.';
    $('dwkOutputDate').textContent = 'Belum diproses.';
    $('dwkReasonCount').textContent = 'Belum ada data.';
    $('dwkLlCheckCount').textContent = 'Belum ada data.';
    $('dwkLlCheckRows').innerHTML = '<tr><td colspan="10" class="dwk-muted">Proses file TXT untuk membandingkan LL.</td></tr>';
    $('dwkReasonRows').innerHTML = '<tr><td colspan="9" class="dwk-muted">Belum ada rekap DWK.</td></tr>';
    $('dwkOutputGrid').innerHTML = '<div class="dwk-status">Output akan muncul setelah TXT diproses.</div>';
    updateArchiveSaveButton();
    renderDWKArchive();
  }

  function bindUI() {
    $('dwkFiles').addEventListener('change', () => {
      const files = Array.from($('dwkFiles').files || []);
      $('dwkFileList').innerHTML = files.map(f => `<span class="dwk-chip">${esc(f.name)} · ${(f.size / 1024).toFixed(0)} KB</span>`).join('');
      if (files.length) $('dwkStatus').textContent = `${files.length} file dipilih. Klik Proses DWK untuk membaca tanggal dan depo dari isi TXT.`;
    });
    $('dwkProcess').addEventListener('click', processFiles);
    $('dwkClear').addEventListener('click', clearModule);
    $('dwkReasonRows').addEventListener('input', onReasonInput);
    $('dwkSaveSuggestionCaptions').addEventListener('click', saveSuggestionCaptions);
    $('dwkResetSuggestionCaptions').addEventListener('click', () => {
      if (confirm('Kembalikan semua teks Keterangan otomatis ke default?')) resetSuggestionCaptions();
    });
    $('dwkFarRouteMappingSave').addEventListener('click', saveFarRouteDistrictMapping);
    $('dwkFarRouteMappingList').addEventListener('click', event => {
      const button=event.target.closest('[data-dwk-far-route-delete]');
      if(button)deleteFarRouteDistrictMapping(button.dataset.dwkFarRouteDelete);
    });
    $('dwkLlCheckRows').addEventListener('change', onLLChange);
    $('dwkLlCheckRows').addEventListener('click', onLLChange);
    $('dwkArchiveRows').addEventListener('input', onDWKArchiveNoteInput);
    $('dwkArchiveRows').addEventListener('change', onDWKArchiveNoteInput);
    $('dwkArchiveSave').addEventListener('click', saveCurrentReportToArchive);
    $('dwkArchiveSync').addEventListener('click', () => syncDWKArchiveCloud({manual:true}).catch(()=>{}));
    $('dwkArchiveExportDate').addEventListener('change', renderDWKArchive);
    $('dwkArchiveDeleteDate').addEventListener('click', deleteSelectedArchiveDate);
    $('dwkArchiveExport').addEventListener('click', exportDWKArchiveExcel);
    ['dwkThresholdDeparture', 'dwkThresholdFirstCall', 'dwkThresholdLate'].forEach(id => $(id).addEventListener('change', onThresholdChange));
    const prevSetPage = setPage;
    setPage = function (p) {
      prevSetPage(p);
      if (p === 'dwkPage') {
        if ($('pageTitle')) $('pageTitle').textContent = 'Laporan DWK';
        const desc = $('pageTitle')?.parentElement?.querySelector('.desc');
        if (desc) desc.textContent = 'Olah data mentah Daftar Waktu Kunjung dan buat gambar rekap untuk WhatsApp.';
        if (typeof db === 'undefined' || !db) $('dwkStatus').textContent = 'Database utama belum terbuka. Buka database CustomerStudio sebelum memproses DWK agar LL dapat dihitung.';
        syncDWKArchiveCloud({manual:false}).catch(error=>console.warn('Muat Arsip DWK cloud:',error.message||error));
      }
    };
    window.setPage = setPage;
    const prevAfterOpen = afterOpen;
    afterOpen = function () {
      prevAfterOpen();
      if ($('dwkPage')?.classList.contains('active')) {
        $('dwkStatus').textContent = 'Database aktif. Pilih file TXT DWK untuk diproses.';
        syncDWKArchiveCloud({manual:false}).catch(error=>console.warn('Muat Arsip DWK cloud:',error.message||error));
      }
    };
  }

  function init() {
    loadSuggestionCaptions();
    loadFarRouteDistricts();
    state.archive = archiveStorageLoad();
    state.archiveRuns = archiveRunsStorageLoad();
    state.archiveDeletedDates = archiveDeletedDatesStorageLoad();
    applyArchiveDeletedDates();
    styleAndMarkup();
    renderFarRouteMappings();
    applyPoint2AutoNotesToExistingArchive();
    bindUI();
    renderDWKArchive();
    // Make sure DWK does not trigger the expensive global filter-fill logic on page open.
    // It only queries active sales and active LL once the user explicitly processes TXT.
  }

  // Allow a lightweight Node.js parser check without needing a browser DOM.
  if (typeof document === 'undefined') {
    if (typeof module !== 'undefined' && module.exports) module.exports = { parseDWKText, mergeParsedFiles, deriveRouteWeek, computeDAMetrics, timeToSeconds, archiveViolationReasons, mergeArchiveItems, archiveItemAfterTombstone };
    return;
  }
  init();
})();
