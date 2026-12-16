(() => {
  'use strict';
  if (window.__eraporMassal) return;
  window.__eraporMassal = true;

  const BASE = location.origin + '/';
  const PAGE = BASE + 'data_pembelajaran';
  const LOG_KEY = 'erapor_massal_terakhir';
  const PETA_KEY = 'erapor_massal_peta';
  const MAX_PETA = 5;        // jumlah riwayat peta yang disimpan
  const JEDA = 250;          // jeda antar-simpan (ms) agar server tidak terbebani
  const MAX_GAGAL = 3;       // berhenti setelah gagal beruntun

  const st = { rows: [], guru: new Map(), byLabel: new Map(), byNama: new Map(), semester: '', pending: new Map(), picked: new Set(), status: new Map(), running: false, stop: false, saved: false };
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const clean = s => (s || '').replace(/\s+/g, ' ').trim();
  const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

  // ---------- data ----------
  function post(path, data, type) {
    return new Promise((ok, no) => {
      window.jQuery.ajax({ url: BASE + path, method: 'POST', data, dataType: type, timeout: 30000 })
        .done(ok)
        .fail((x, t) => no(new Error(t === 'parsererror' ? 'Jawaban server tidak dikenali (sesi login mungkin habis)' : 'Server: ' + (x.status || t))));
    });
  }

  async function fetchRows() {
    const r = await fetch(PAGE, { credentials: 'same-origin', cache: 'no-store' });
    if (!r.ok) throw new Error('Gagal memuat data (HTTP ' + r.status + ')');
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    st.semester = (d.body.textContent.match(/\d{4}\/\d{4}\s+(?:Ganjil|Genap)/) || [''])[0].replace(/\s+/g, ' ');
    const rows = [];
    const trs = d.querySelectorAll('#tbl_data tbody tr');
    for (const tr of trs) {
      const c = tr.cells;
      const id = (tr.innerHTML.match(/edit_pembelajaran\('([^']+)'\)/) || [])[1];
      const sub = tr.querySelector('a[onclick*="tambah_subpembelajaran"]');
      const ids = ((sub && sub.getAttribute('onclick')) || '').match(/[0-9a-f]{8}-[0-9a-f-]{27}/gi) || [];
      // urutan argumen: rombel, guru, pembelajaran
      if (!id || ids.length < 3 || ids[2] !== id) continue;
      const tk = clean(c[3].textContent);
      const p = tk.indexOf(' / ');
      rows.push({ id, kode: clean(c[1].textContent), mapel: clean(c[2].textContent), tingkat: p > 0 ? tk.slice(0, p) : '', kelas: p > 0 ? tk.slice(p + 3) : tk, rombel: clean(c[4].textContent), guruId: ids[1], guruNama: clean(c[5].textContent) });
    }
    if (!rows.length) throw new Error('Data pembelajaran tidak terbaca. Pastikan Anda masih login.');
    if (rows.length !== trs.length) throw new Error('Sebagian baris tidak terbaca. Susunan halaman e-Rapor mungkin berubah setelah update.');
    return rows;
  }

  async function fetchGuru(id) {
    const d = new DOMParser().parseFromString(await post('edit_pembelajaran', { id_pembelajaran: id }, 'html'), 'text/html');
    const list = [...d.querySelectorAll('#idguru option')].filter(o => o.value).map(o => [o.value, clean(o.textContent)]);
    if (!list.length) throw new Error('Daftar guru tidak terbaca.');
    st.byNama = new Map();
    list.forEach(([i, nm]) => st.byNama.set(nm, [...(st.byNama.get(nm) || []), i]));
    const n = {};
    list.forEach(([, nm]) => { n[nm] = (n[nm] || 0) + 1; });
    list.sort((a, b) => a[1].localeCompare(b[1], 'id'));
    // nama kembar diberi akhiran ID supaya bisa dibedakan
    return new Map(list.map(([i, nm]) => [i, n[nm] > 1 ? `${nm} [${i.slice(0, 8)}]` : nm]));
  }
  const nama = (id, alt) => st.guru.get(id) || alt || '(tidak ada di daftar guru)';

  async function load() {
    say('Memuat data...');
    st.rows = await fetchRows();
    st.guru = await fetchGuru(st.rows[0].id);
    lengkapiPeta();
    st.byLabel = new Map([...st.guru].map(([i, l]) => [l.toLowerCase(), i]));
    fillFilters();
    fillPeta();
    render();
    say('');
  }

  function setPending(row, gid) {
    st.status.delete(row.id);
    if (!gid || gid === row.guruId) st.pending.delete(row.id); else st.pending.set(row.id, gid);
  }

  // ---------- peta guru ----------
  // Isi peta: { waktu, semester, baris: [{ id, k: kelas, c: kode, m: mapel, r: rombel, g: idGuru, n: namaGuru }] }
  const keyOf = (k, c, r) => [k, c, r].join('|').toLowerCase();
  const entry = r => ({ id: r.id, k: r.kelas, c: r.kode, m: r.mapel, r: r.rombel, g: r.guruId, n: r.guruNama });
  const validPeta = p => !!p && typeof p.waktu === 'string' && !isNaN(Date.parse(p.waktu)) && typeof p.semester === 'string' && Array.isArray(p.baris) && p.baris.length > 0 &&
    p.baris.every(b => b && ['id', 'k', 'c', 'm', 'r', 'g', 'n'].every(x => typeof b[x] === 'string'));
  function readPeta() { try { const l = JSON.parse(localStorage.getItem(PETA_KEY)); return Array.isArray(l) ? l.filter(validPeta) : []; } catch { return []; } }
  function writePeta(l) { try { localStorage.setItem(PETA_KEY, JSON.stringify(l.slice(0, MAX_PETA))); return true; } catch { return false; } }
  const latest = l => l.find(p => p.semester === st.semester);
  const waktu = p => new Date(p.waktu).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  function finder(peta) {
    const byId = new Map(peta.baris.map(b => [b.id, b])), byKey = new Map(peta.baris.map(b => [keyOf(b.k, b.c, b.r), b]));
    // ID dipakai hanya bila kelas dan mapelnya masih sama; selain itu cocokkan lewat kelas + kode + rombel
    return r => { const key = keyOf(r.kelas, r.kode, r.rombel), b = byId.get(r.id); return b && keyOf(b.k, b.c, b.r) === key ? b : byKey.get(key); };
  }
  function guruDari(b) {
    if (st.guru.has(b.g)) return b.g;
    const ids = st.byNama.get(b.n) || []; // ID guru bisa berganti, misalnya di tahun ajaran baru
    return ids.length === 1 ? ids[0] : null;
  }
  function banding(peta) {
    const find = finder(peta), beda = [], tanpaGuru = [], cocok = new Set();
    let baru = 0;
    for (const r of st.rows) {
      const b = find(r);
      if (!b) { baru++; continue; }
      cocok.add(b);
      const g = guruDari(b);
      if (!g) tanpaGuru.push(b); else if (g !== r.guruId) beda.push([r, g]);
    }
    return { beda, tanpaGuru, baru, hilang: peta.baris.length - cocok.size };
  }
  function addPeta(peta) { return writePeta([peta, ...readPeta()]); }
  const petaSekarang = () => ({ waktu: new Date().toISOString(), semester: st.semester, baris: st.rows.map(entry) });

  // Setelah simpan berhasil, hanya baris itu yang diperbarui di peta terakhir.
  // Baris lain dibiarkan, sebab bisa saja sedang tertimpa data Dapodik.
  function mergePeta(rows) {
    const l = readPeta(), p = latest(l);
    if (!p) return addPeta(petaSekarang());
    const find = finder(p);
    for (const r of rows) { const b = find(r); if (b) Object.assign(b, entry(r)); else p.baris.push(entry(r)); }
    p.waktu = new Date().toISOString();
    return writePeta(l);
  }
  // Baris yang belum dikenal peta (mis. pembelajaran baru) ikut dicatat.
  function lengkapiPeta() {
    const l = readPeta(), p = latest(l);
    if (!p) return;
    const find = finder(p), baru = st.rows.filter(r => !find(r));
    if (baru.length) { p.baris.push(...baru.map(entry)); writePeta(l); }
  }

  // ---------- UI ----------
  const host = el('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `
<style>
*{box-sizing:border-box}
:host{all:initial}
.fab,.wrap{font:14px/1.45 system-ui,"Segoe UI",sans-serif;color:#1c2733}
.fab{position:fixed;right:20px;bottom:44px;z-index:99990;display:flex;flex-direction:column;align-items:flex-end;gap:8px}
.note{background:#fff;border:1px solid #d9a441;border-left:5px solid #e08a00;border-radius:6px;padding:10px 12px;max-width:330px;box-shadow:0 3px 14px rgba(0,0,0,.22)}
.note div{display:flex;gap:8px;margin-top:8px}
button{font:inherit;border:1px solid #b9c4d0;background:#fff;color:#1c2733;border-radius:5px;padding:7px 12px;cursor:pointer}
button:hover:not(:disabled){background:#eef3f8}
button:disabled{opacity:.5;cursor:default}
button.p{background:#003a78;border-color:#003a78;color:#fff}
button.p:hover:not(:disabled){background:#002c5c}
:focus-visible{outline:2px solid #e08a00;outline-offset:1px}
.wrap{position:fixed;inset:0;z-index:99999;background:#fff;display:flex;flex-direction:column}
[hidden]{display:none!important}
header{display:flex;align-items:center;gap:10px;padding:10px 16px;background:#003a78;color:#fff}
header h2{font-size:17px;margin:0;flex:1;font-weight:600}
.bar{display:flex;flex-wrap:wrap;gap:8px;align-items:end;padding:10px 16px;border-bottom:1px solid #dde4eb}
.bar.act{background:#f3f6fa}
label{display:flex;flex-direction:column;font-size:12px;color:#4a5968;gap:2px}
select,input[type=text],input[type=search]{font:14px system-ui,"Segoe UI",sans-serif;padding:6px 8px;border:1px solid #b9c4d0;border-radius:5px;background:#fff;color:#1c2733;max-width:260px}
.grow{flex:1}
.list{flex:1;overflow:auto}
table{border-collapse:collapse;width:100%}
th{position:sticky;top:0;background:#e6edf4;text-align:left;z-index:1}
th,td{padding:6px 10px;border-bottom:1px solid #e6ebf0;vertical-align:middle}
tr.ch{background:#fff6df}
td select{width:100%;min-width:180px}
.old{font-size:12px;color:#6b5312}
.ok{color:#14692f}.err{color:#a81c1c}
footer{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 16px;border-top:1px solid #dde4eb}
.msg{flex:1;min-width:180px}
.conf{position:absolute;inset:0;background:rgba(10,25,45,.5);display:flex;align-items:center;justify-content:center;z-index:5}
.box{background:#fff;border-radius:8px;width:min(760px,94vw);max-height:86vh;display:flex;flex-direction:column;padding:16px;gap:10px}
.box h3{margin:0;font-size:16px}.box .list{border:1px solid #dde4eb}
.box div.r{display:flex;gap:8px;justify-content:flex-end}
</style>
<div class="fab"><div class="note" id="note" role="status" hidden><span id="nt"></span><div><button class="p" id="ngo"></button><button id="nx">Nanti</button></div></div><button class="p" id="open">Edit Massal Guru</button></div>
<div class="wrap" id="wrap" role="dialog" aria-label="Edit massal guru mapel" hidden>
  <header><h2>Edit Massal Guru Mapel</h2><button id="close">Tutup</button></header>
  <div class="bar">
    <label>Tingkat<select id="fT"></select></label>
    <label>Kelas<select id="fK"></select></label>
    <label>Mata pelajaran<select id="fM"></select></label>
    <label>Guru saat ini<select id="fG"></select></label>
    <label>Cari<input type="search" id="fQ"></label>
    <label>Tampilkan<select id="fS"><option value="">Semua</option><option value="ch">Yang diubah saja</option></select></label>
    <button id="reset">Hapus filter</button>
  </div>
  <div class="bar act">
    <label>Guru baru untuk baris tercentang<input type="text" id="bulk" list="guru" placeholder="Ketik nama guru" autocomplete="off"></label>
    <datalist id="guru"></datalist>
    <button class="p" id="apply">Terapkan</button>
    <span id="count"></span><span class="grow"></span>
    <button id="exp">Ekspor CSV</button><button id="imp">Impor CSV</button>
    <button id="undo">Kembalikan simpanan terakhir</button>
    <input type="file" id="file" accept=".csv,text/csv" hidden>
  </div>
  <div class="bar">
    <label>Peta guru tersimpan<select id="peta" style="max-width:340px"></select></label>
    <button class="p" id="prest">Pulihkan Peta</button><button id="psave">Simpan Peta Sekarang</button>
    <span id="pinfo"></span><span class="grow"></span>
    <button id="pexp">Unduh cadangan peta</button><button id="pimp">Buka cadangan peta</button>
    <input type="file" id="pfile" accept=".json,application/json" hidden>
  </div>
  <div class="list"><table><thead><tr><th><input type="checkbox" id="all" aria-label="Centang semua yang tampil"></th><th>Kelas</th><th>Kode</th><th>Mata pelajaran</th><th>Rombel</th><th>Guru mengajar</th><th>Status</th></tr></thead><tbody id="tb"></tbody></table></div>
  <footer><span class="msg" id="msg" role="status"></span>
    <button id="clear">Batalkan perubahan</button><button id="stop" hidden>Hentikan</button><button class="p" id="save">Simpan</button></footer>
  <div class="conf" id="conf" hidden><div class="box"><h3 id="ch"></h3>
    <div class="list"><table><thead><tr><th><span id="cn"></span></th><th>Kelas</th><th>Mata pelajaran</th><th>Dari</th><th>Menjadi</th></tr></thead><tbody id="cb"></tbody></table></div>
    <div class="r"><button id="cno">Kembali</button><button class="p" id="cyes"></button></div></div></div>
</div>`;
  const $ = id => root.getElementById(id);
  const say = (t, cls = '') => { $('msg').textContent = t; $('msg').className = 'msg ' + cls; };

  function options(sel, first, vals) {
    const keep = sel.value;
    sel.replaceChildren(el('option', { value: '', textContent: first }), ...vals.map(([v, t]) => el('option', { value: v, textContent: t })));
    sel.value = vals.some(v => v[0] === keep) ? keep : '';
  }
  function fillFilters() {
    const uniq = k => [...new Set(st.rows.map(r => r[k]))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true })).map(v => [v, v]);
    options($('fT'), 'Semua', uniq('tingkat'));
    fillKelas();
    options($('fM'), 'Semua', uniq('mapel'));
    const g = new Map(st.rows.map(r => [r.guruId, nama(r.guruId, r.guruNama)]));
    options($('fG'), 'Semua', [...g].sort((a, b) => a[1].localeCompare(b[1], 'id')));
    $('guru').replaceChildren(...[...st.guru.values()].map(l => el('option', { value: l })));
  }
  function fillKelas() {
    const t = $('fT').value;
    const k = [...new Set(st.rows.filter(r => !t || r.tingkat === t).map(r => r.kelas))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
    options($('fK'), 'Semua', k.map(v => [v, v]));
  }
  function shown() {
    const [t, k, m, g, s] = ['fT', 'fK', 'fM', 'fG', 'fS'].map(i => $(i).value);
    const q = $('fQ').value.trim().toLowerCase();
    return st.rows.filter(r => (!t || r.tingkat === t) && (!k || r.kelas === k) && (!m || r.mapel === m) && (!g || r.guruId === g) &&
      (!s || st.pending.has(r.id) || st.status.has(r.id)) && (!q || `${r.kode} ${r.mapel} ${r.kelas} ${nama(r.guruId, r.guruNama)}`.toLowerCase().includes(q)));
  }

  function rowEl(r) {
    const gid = st.pending.get(r.id) || r.guruId;
    const cb = el('input', { type: 'checkbox', checked: st.picked.has(r.id), disabled: st.running, ariaLabel: `Pilih ${r.kelas} ${r.mapel}` });
    cb.onchange = () => { cb.checked ? st.picked.add(r.id) : st.picked.delete(r.id); counts(); };
    // daftar guru lengkap baru diisi saat disentuh, supaya 500+ baris tetap ringan
    const sel = el('select', { disabled: st.running, ariaLabel: `Guru ${r.kelas} ${r.mapel}` }, el('option', { value: gid, textContent: nama(gid, r.guruNama) }));
    const fill = () => {
      if (sel.dataset.full) return;
      sel.dataset.full = '1';
      const os = [...st.guru].map(([v, l]) => el('option', { value: v, textContent: l }));
      if (!st.guru.has(gid)) os.unshift(el('option', { value: gid, textContent: nama(gid, r.guruNama) }));
      sel.replaceChildren(...os);
      sel.value = gid;
    };
    sel.onpointerenter = sel.onfocus = fill;
    const tr = el('tr');
    sel.onchange = () => { setPending(r, sel.value); tr.replaceWith(rowEl(r)); counts(); };
    const g = el('td', {}, sel);
    if (st.pending.has(r.id)) { tr.className = 'ch'; g.append(el('div', { className: 'old', textContent: 'Semula: ' + nama(r.guruId, r.guruNama) })); }
    const s = st.status.get(r.id);
    tr.append(el('td', {}, cb), ...[r.kelas, r.kode, r.mapel, r.rombel].map(x => el('td', { textContent: x })), g,
      el('td', { className: s ? s[0] : '', textContent: s ? s[1] : st.pending.has(r.id) ? 'Belum disimpan' : '' }));
    return tr;
  }
  function render() { const v = shown(); $('tb').replaceChildren(...(v.length || !st.rows.length ? v.map(rowEl) : [el('tr', {}, el('td', { colSpan: 7, textContent: 'Tidak ada baris yang cocok dengan filter.' }))])); counts(); }
  function counts() {
    const v = shown(), n = v.filter(r => st.picked.has(r.id)).length;
    // hanya baris tercentang yang sedang tampil yang dihitung dan diubah
    $('count').textContent = `${n} tercentang dari ${v.length} baris tampil`;
    $('all').checked = v.length > 0 && n === v.length;
    $('all').indeterminate = n > 0 && n < v.length;
    const p = st.pending.size;
    $('save').textContent = p ? `Simpan ${p} perubahan` : 'Simpan';
    $('save').disabled = $('clear').disabled = !p || st.running;
    for (const i of ['apply', 'all', 'imp', 'exp', 'close', 'bulk', 'peta', 'psave', 'pimp']) $(i).disabled = st.running;
    $('undo').disabled = st.running || !readLog().length;
    $('stop').hidden = !st.running;
    $('prest').disabled = $('pexp').disabled = st.running || !readPeta().length;
  }

  // ---------- simpan ----------
  function readLog() { try { const l = JSON.parse(localStorage.getItem(LOG_KEY)); return Array.isArray(l) ? l : []; } catch { return []; } }
  function writeLog(l) { try { localStorage.setItem(LOG_KEY, JSON.stringify(l)); } catch { /* penyimpanan penuh/ditolak */ } }

  const kecuali = new Set();
  function confirmSave() {
    const rows = st.rows.filter(r => st.pending.has(r.id));
    kecuali.clear();
    const hitung = () => {
      const n = rows.length - kecuali.size;
      $('ch').textContent = `Simpan ${n} perubahan guru?`;
      $('cyes').textContent = `Simpan ${n} perubahan`;
      $('cyes').disabled = !n;
    };
    $('cb').replaceChildren(...rows.map(r => {
      const c = el('input', { type: 'checkbox', checked: true, ariaLabel: `Sertakan ${r.kelas} ${r.mapel}` });
      c.onchange = () => { c.checked ? kecuali.delete(r.id) : kecuali.add(r.id); hitung(); };
      return el('tr', {}, el('td', {}, c), ...[r.kelas, r.mapel, nama(r.guruId, r.guruNama), nama(st.pending.get(r.id))].map(x => el('td', { textContent: x })));
    }));
    hitung();
    $('conf').hidden = false;
    $('cno').focus();
  }

  async function save() {
    $('conf').hidden = true;
    kecuali.forEach(id => st.pending.delete(id));
    st.running = true; st.stop = false; st.status.clear();
    const sent = [], logLama = readLog();
    let gagalBeruntun = 0, note = '';
    render();
    try {
      say('Memeriksa data terbaru di server...');
      const now = new Map((await fetchRows()).map(r => [r.id, r]));
      const todo = [];
      for (const r of st.rows.filter(x => st.pending.has(x.id))) {
        const n = now.get(r.id);
        if (!n) st.status.set(r.id, ['err', 'Dilewati: sudah tidak ada di server']);
        else if (n.guruId !== r.guruId) st.status.set(r.id, ['err', 'Dilewati: guru sudah diubah pihak lain']);
        else todo.push({ id: r.id, dari: r.guruId, ke: st.pending.get(r.id) });
      }
      for (const [i, t] of todo.entries()) {
        if (st.stop) { note = 'Dihentikan. '; break; }
        say(`Menyimpan ${i + 1} dari ${todo.length}...`);
        sent.push(t);
        writeLog(sent); // dicatat sebelum dikirim agar tetap bisa dikembalikan bila tab tertutup
        try {
          const f = await post('simpan_editpembelajaran', { pembelajaran_id: t.id, idguru: t.ke }, 'json');
          if (!f || f.type !== 'success') throw new Error(clean((f && f.message) || 'Ditolak server'));
          gagalBeruntun = 0;
        } catch (e) {
          st.status.set(t.id, ['err', 'Gagal: ' + e.message]);
          if (++gagalBeruntun >= MAX_GAGAL) { note = `Dihentikan karena ${MAX_GAGAL} kegagalan beruntun. `; break; }
        }
        await sleep(JEDA);
      }
      say('Memverifikasi hasil...');
      const fresh = await fetchRows();
      const after = new Map(fresh.map(r => [r.id, r]));
      const ok = [];
      for (const t of sent) {
        const a = after.get(t.id);
        if (a && a.guruId === t.ke) { ok.push(t); st.status.set(t.id, ['ok', 'Tersimpan']); st.pending.delete(t.id); st.picked.delete(t.id); }
        else if (!st.status.has(t.id)) st.status.set(t.id, ['err', 'Gagal: data di server tidak berubah']);
      }
      if (sent.length) writeLog(ok.length ? ok : logLama);
      if (ok.length) st.saved = true;
      st.rows = fresh;
      const petaOk = !ok.length || mergePeta(ok.map(t => after.get(t.id)));
      for (const id of [...st.pending.keys()]) { const a = after.get(id); if (!a || a.guruId === st.pending.get(id)) st.pending.delete(id); }
      const sisa = st.pending.size;
      say(`${note}${ok.length} tersimpan dan terverifikasi.${sisa ? ` ${sisa} belum tersimpan.` : ''}${petaOk ? (ok.length ? ' Peta guru ikut diperbarui.' : '') : ' Peta guru gagal diperbarui: penyimpanan browser penuh.'}`, sisa || !petaOk ? 'err' : 'ok');
      fillFilters();
      fillPeta();
    } catch (e) {
      if (sent.length) st.saved = true;
      say(`Terhenti: ${e.message}${sent.length ? ' Sebagian mungkin sudah tersimpan; muat ulang halaman untuk memeriksa.' : ''}`, 'err');
    }
    st.running = false;
    render();
  }

  function undo() {
    let n = 0, lewat = 0;
    const m = new Map(st.rows.map(r => [r.id, r]));
    st.pending.clear(); st.status.clear();
    for (const t of readLog()) {
      const r = m.get(t.id);
      if (r && r.guruId === t.ke && st.guru.has(t.dari)) { setPending(r, t.dari); n++; } else lewat++;
    }
    clearFilters(); $('fS').value = 'ch'; render();
    say(`${n} baris disiapkan kembali ke guru semula${lewat ? `, ${lewat} dilewati` : ''}. Klik Simpan untuk menerapkan.`);
  }

  // ---------- aksi peta ----------
  function fillPeta() {
    const l = readPeta(), p = latest(l);
    $('peta').replaceChildren(...(l.length ? l.map((x, i) => el('option', { value: String(i), textContent: `${waktu(x)} - ${x.semester || 'semester ?'} (${x.baris.length} mapel)` })) : [el('option', { value: '', textContent: 'Belum ada peta tersimpan' })]));
    if (p) $('peta').value = String(l.indexOf(p));
    infoPeta();
  }
  const petaTerpilih = () => readPeta()[Number($('peta').value || 0)];
  function infoPeta() {
    const p = petaTerpilih();
    if (!p || !st.guru.size) { $('pinfo').textContent = ''; return; }
    const n = banding(p).beda.length;
    $('pinfo').textContent = n ? `${n} guru berbeda dari peta ini` : 'Sesuai dengan peta ini';
    $('pinfo').className = n ? 'err' : 'ok';
  }
  let siapTimpa = false;
  async function simpanPeta() {
    if (st.pending.size) return say('Simpan atau batalkan dulu perubahan yang belum disimpan.', 'err');
    try { st.rows = await fetchRows(); } catch (e) { return say(e.message, 'err'); }
    const p = latest(readPeta()), n = p ? banding(p).beda.length : 0;
    if (n && !siapTimpa) {
      siapTimpa = true; render(); infoPeta();
      return say(`${n} guru berbeda dari peta terakhir. Kalau ini akibat tarik Dapodik, klik Pulihkan Peta. Kalau memang sudah benar, klik Simpan Peta Sekarang sekali lagi.`, 'err');
    }
    siapTimpa = false;
    const ok = addPeta(petaSekarang());
    fillPeta(); render(); $('note').hidden = true;
    say(ok ? `Peta ${st.rows.length} pembelajaran tersimpan.` : 'Gagal menyimpan peta: penyimpanan browser penuh.', ok ? 'ok' : 'err');
  }
  async function pulihkan() {
    const p = petaTerpilih();
    if (!p) return say('Belum ada peta tersimpan.', 'err');
    say('Membandingkan dengan data terbaru...');
    try { st.rows = await fetchRows(); } catch (e) { return say(e.message, 'err'); }
    const b = banding(p);
    st.pending.clear(); st.status.clear(); siapTimpa = false;
    b.beda.forEach(([r, g]) => setPending(r, g));
    clearFilters(); if (b.beda.length) $('fS').value = 'ch';
    render(); infoPeta();
    const ket = [];
    if (p.semester !== st.semester) ket.push(`peta ini dari ${p.semester || 'semester lain'}`);
    if (b.hilang) ket.push(`${b.hilang} baris peta tidak ada lagi di e-Rapor`);
    if (b.tanpaGuru.length) ket.push(`${b.tanpaGuru.length} dilewati karena gurunya tidak ada di daftar (${[...new Set(b.tanpaGuru.map(x => x.n))].slice(0, 3).join(', ')})`);
    const akhir = ket.length ? ' Catatan: ' + ket.join('; ') + '.' : '';
    if (!b.beda.length) return say('Semua guru yang bisa dicocokkan sudah sesuai peta.' + akhir, ket.length ? '' : 'ok');
    say(`${b.beda.length} guru siap dipulihkan.${akhir}`);
    confirmSave();
  }
  function unduhPeta() {
    const p = petaTerpilih();
    if (!p) return;
    const u = URL.createObjectURL(new Blob([JSON.stringify(p, null, 1)], { type: 'application/json' }));
    el('a', { href: u, download: `peta_guru_${p.semester.replace(/\W+/g, '-') || 'erapor'}_${p.waktu.slice(0, 10)}.json` }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
  }
  function bukaPeta(text) {
    let p; try { p = JSON.parse(text); } catch { /* ditangani di bawah */ }
    if (!validPeta(p)) return say('File ini bukan cadangan peta guru yang valid.', 'err');
    const ok = addPeta({ waktu: p.waktu, semester: p.semester, baris: p.baris });
    fillPeta(); if (ok) $('peta').value = '0'; infoPeta(); counts();
    say(ok ? 'Cadangan peta dibuka. Klik Pulihkan Peta untuk menerapkannya.' : 'Penyimpanan browser penuh.', ok ? 'ok' : 'err');
  }

  // Dicek setiap halaman Data Pembelajaran dibuka
  async function cekAwal() {
    try {
      st.rows = await fetchRows();
      const p = latest(readPeta());
      if (!p) {
        $('nt').textContent = 'Belum ada peta guru tersimpan untuk semester ini. Simpan sekarang sebelum menarik data Dapodik.';
        $('ngo').textContent = 'Simpan Peta'; $('ngo').onclick = async () => { await buka(); simpanPeta(); };
        $('note').hidden = false;
        return;
      }
      const find = finder(p);
      if (!st.rows.some(r => { const b = find(r); return !b || b.g !== r.guruId; })) return;
      await load();
      const n = banding(p).beda.length;
      if (!n || !$('wrap').hidden) return;
      $('nt').textContent = `${n} guru mapel berbeda dari peta terakhir (${waktu(p)}).`;
      $('ngo').textContent = 'Pulihkan'; $('ngo').onclick = async () => { await buka(); pulihkan(); };
      $('note').hidden = false;
    } catch { /* panel tetap bisa dibuka manual */ }
  }

  // Edit lewat form asli e-Rapor juga dicatat ke peta
  window.jQuery(document).ajaxSuccess((ev, x, o, f) => {
    if (st.running || !/\/simpan_editpembelajaran$/.test(o.url) || !f || f.type !== 'success') return;
    const d = new URLSearchParams(typeof o.data === 'string' ? o.data : ''), g = d.get('idguru');
    const r = st.rows.find(y => y.id === d.get('pembelajaran_id')), p = latest(readPeta());
    if (!r || !g || !p) return;
    const op = [...document.querySelectorAll('#idguru option')].find(y => y.value === g);
    r.guruId = g; r.guruNama = op ? clean(op.textContent) : r.guruNama;
    mergePeta([r]);
  });

  // ---------- CSV ----------
  const HEAD = ['id_pembelajaran', 'kelas', 'kode_mapel', 'mata_pelajaran', 'guru_saat_ini', 'guru_baru'];
  function exportCsv() {
    const q = s => `"${String(s).replace(/"/g, '""')}"`;
    const rows = shown();
    if (!rows.length) return say('Tidak ada baris yang tampil. Hapus filter dulu.', 'err');
    const txt = '﻿' + [HEAD, ...rows.map(r => [r.id, r.kelas, r.kode, r.mapel, nama(r.guruId, r.guruNama), st.pending.has(r.id) ? nama(st.pending.get(r.id)) : ''])].map(l => l.map(q).join(';')).join('\r\n');
    const u = URL.createObjectURL(new Blob([txt], { type: 'text/csv' }));
    el('a', { href: u, download: 'data_pembelajaran_guru.csv' }).click();
    setTimeout(() => URL.revokeObjectURL(u), 5000);
    say(`${rows.length} baris diekspor. Isi kolom guru_baru, lalu impor kembali.`);
  }
  function parseCsv(t) {
    t = t.replace(/^﻿/, '').replace(/^sep=.*\r?\n/i, '');
    const l1 = t.split(/\r?\n/, 1)[0];
    const sep = [';', ',', '\t'].sort((a, b) => l1.split(b).length - l1.split(a).length)[0];
    const out = []; let row = [], c = '', inQ = false;
    for (let i = 0; i < t.length; i++) {
      const x = t[i];
      if (inQ) { if (x === '"') { if (t[i + 1] === '"') { c += x; i++; } else inQ = false; } else c += x; }
      else if (x === '"') inQ = true;
      else if (x === sep) { row.push(c); c = ''; }
      else if (x === '\n') { row.push(c.replace(/\r$/, '')); out.push(row); row = []; c = ''; }
      else c += x;
    }
    if (c || row.length) { row.push(c); out.push(row); }
    return out;
  }
  function importCsv(text) {
    const [h = [], ...lines] = parseCsv(text);
    const iId = h.findIndex(x => clean(x) === HEAD[0]), iG = h.findIndex(x => clean(x) === HEAD[5]);
    if (iId < 0 || iG < 0) return say('CSV harus memuat kolom id_pembelajaran dan guru_baru. Gunakan file hasil Ekspor CSV.', 'err');
    const m = new Map(st.rows.map(r => [r.id, r]));
    let n = 0; const bad = [];
    for (const [k, l] of lines.entries()) {
      const g = clean(l[iG]);
      if (!g) continue;
      const r = m.get(clean(l[iId])), gid = st.byLabel.get(g.toLowerCase());
      if (!r || !gid) { bad.push(`baris ${k + 2} (${r ? 'guru "' + g + '" tidak dikenal' : 'ID tidak dikenal'})`); continue; }
      setPending(r, gid); if (st.pending.has(r.id)) n++;
    }
    clearFilters(); $('fS').value = 'ch'; render();
    say(`${n} perubahan disiapkan dari CSV.${bad.length ? ` ${bad.length} dilewati: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? ', ...' : ''}` : ' Periksa, lalu klik Simpan.'}`, bad.length ? 'err' : '');
  }

  // ---------- event ----------
  function clearFilters() { for (const i of ['fT', 'fK', 'fM', 'fG', 'fQ', 'fS']) $(i).value = ''; fillKelas(); }
  async function buka() {
    $('wrap').hidden = false; $('note').hidden = true;
    if (!st.rows.length || !st.guru.size) try { await load(); } catch (e) { st.rows = []; render(); say(e.message, 'err'); }
  }
  $('open').onclick = buka;
  $('nx').onclick = () => { $('note').hidden = true; };
  $('peta').onchange = infoPeta;
  $('psave').onclick = simpanPeta;
  $('prest').onclick = pulihkan;
  $('pexp').onclick = unduhPeta;
  $('pimp').onclick = () => $('pfile').click();
  $('pfile').onchange = async () => { const f = $('pfile').files[0]; $('pfile').value = ''; if (f) bukaPeta(await f.text()); };
  $('close').onclick = () => { if (st.saved && !st.pending.size) location.reload(); else $('wrap').hidden = true; };
  $('fT').onchange = () => { fillKelas(); render(); };
  for (const i of ['fK', 'fM', 'fG', 'fS']) $(i).onchange = render;
  $('fQ').oninput = render;
  $('reset').onclick = () => { clearFilters(); render(); };
  $('all').onchange = () => { const on = $('all').checked; shown().forEach(r => on ? st.picked.add(r.id) : st.picked.delete(r.id)); render(); };
  $('apply').onclick = () => {
    const gid = st.byLabel.get(clean($('bulk').value).toLowerCase());
    if (!gid) return say('Pilih nama guru dari daftar dulu.', 'err');
    const rows = shown().filter(r => st.picked.has(r.id));
    if (!rows.length) return say('Centang dulu baris yang ingin diubah.', 'err');
    rows.forEach(r => { setPending(r, gid); st.picked.delete(r.id); });
    $('bulk').value = '';
    render();
    say(`${rows.length} baris diatur ke ${nama(gid)}. Belum disimpan.`);
  };
  $('clear').onclick = () => { st.pending.clear(); st.status.clear(); render(); say('Perubahan yang belum disimpan dibatalkan.'); };
  $('save').onclick = confirmSave;
  $('cno').onclick = () => { $('conf').hidden = true; };
  $('cyes').onclick = save;
  $('stop').onclick = () => { st.stop = true; say('Menghentikan...'); };
  $('undo').onclick = undo;
  $('exp').onclick = exportCsv;
  $('imp').onclick = () => $('file').click();
  $('file').onchange = async () => { const f = $('file').files[0]; $('file').value = ''; if (f) importCsv(await f.text()); };
  window.addEventListener('beforeunload', e => { if (st.running || st.pending.size) e.preventDefault(); });

  document.documentElement.append(host);
  cekAwal();
})();
