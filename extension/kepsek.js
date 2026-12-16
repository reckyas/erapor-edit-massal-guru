(() => {
  'use strict';
  if (window.__eraporKepsek) return;
  window.__eraporKepsek = true;

  const BASE = location.origin + '/';
  const KEY = 'erapor_massal_kepsek';
  const bersih = s => String(s || '').replace(/\s+/g, ' ').trim();
  const sama = (a, b) => bersih(a.nama) === bersih(b.nama) && bersih(a.nip) === bersih(b.nip);
  const teks = k => `${k.nama || '(kosong)'}, NIP ${k.nip || '(kosong)'}`;
  const post = (path, data, type) => new Promise((ok, no) => window.jQuery.ajax({ url: BASE + path, method: 'POST', data, dataType: type, timeout: 30000 })
    .done(ok).fail((x, t) => no(new Error(t === 'parsererror' ? 'jawaban server tidak dikenali, sesi login mungkin habis' : 'server ' + (x.status || t)))));

  function baca() {
    try { const k = JSON.parse(localStorage.getItem(KEY)); return k && ['id', 'nama', 'nip'].every(x => typeof k[x] === 'string') && k.nama ? k : null; } catch { return null; }
  }
  function catat(k) {
    try { localStorage.setItem(KEY, JSON.stringify({ id: k.id, nama: bersih(k.nama), nip: bersih(k.nip), waktu: new Date().toISOString() })); return true; } catch { return false; }
  }
  async function dariServer() {
    const r = await fetch(BASE + 'data_sekolah', { credentials: 'same-origin', cache: 'no-store' });
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    const a = d.querySelector('[onclick*="ubah_kepsek"]');
    const id = a && (a.getAttribute('onclick').match(/ubah_kepsek\(\s*['"]?([\w-]+)/) || [])[1];
    if (!id) throw new Error('data kepala sekolah tidak terbaca');
    const f = new DOMParser().parseFromString(await post('editkepsek/' + id, {}, 'html'), 'text/html');
    const v = i => { const e = f.getElementById(i); if (!e) throw new Error('form kepala sekolah tidak terbaca'); return bersih(e.value); };
    if (v('id_sekolah') !== id) throw new Error('ID sekolah tidak cocok');
    return { id, nama: v('nm_kepsek'), nip: v('nip_kepsek') };
  }

  const host = document.createElement('div');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>
.n{position:fixed;right:20px;top:68px;z-index:99980;font:14px/1.45 system-ui,"Segoe UI",sans-serif;color:#1c2733;background:#fff;border:1px solid #d9a441;border-left:5px solid #e08a00;border-radius:6px;padding:10px 12px;width:340px;max-width:calc(100vw - 40px);box-sizing:border-box;box-shadow:0 3px 14px rgba(0,0,0,.22)}
.n[hidden]{display:none}
#t{white-space:pre-line}
#b{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}
button{font:inherit;border:1px solid #b9c4d0;background:#fff;color:#1c2733;border-radius:5px;padding:6px 11px;cursor:pointer}
button.p{background:#003a78;border-color:#003a78;color:#fff}
button:disabled{opacity:.5}
:focus-visible{outline:2px solid #e08a00;outline-offset:1px}
</style><div class="n" id="n" role="status" hidden><div id="t"></div><div id="b"></div></div>`;
  const $ = i => root.getElementById(i);
  const tutup = () => { $('n').hidden = true; };
  function tampil(t, tombol) {
    $('t').textContent = t;
    $('b').replaceChildren(...tombol.map(([label, aksi, utama]) => {
      const b = document.createElement('button');
      b.textContent = label; b.className = utama ? 'p' : '';
      b.onclick = () => { $('b').querySelectorAll('button').forEach(x => { x.disabled = true; }); aksi(); };
      return b;
    }));
    $('n').hidden = false;
  }
  function simpanCatatan(k) {
    tampil(catat(k) ? `Tercatat: ${teks(k)}.` : 'Gagal mencatat: penyimpanan browser penuh.', [['Tutup', tutup]]);
  }

  async function pulihkan(lama) {
    tampil('Memulihkan data kepala sekolah...', []);
    try {
      const kini = await dariServer();
      const f = await post('simpan_ks', { id_sekolah: kini.id, nm_kepsek: lama.nama, nip_kepsek: lama.nip }, 'json');
      if (!f || f.type !== 'success') throw new Error(bersih(f && f.message) || 'ditolak server');
      if (!sama(await dariServer(), lama)) throw new Error('data di server tidak berubah');
      const diSekolah = /\/data_sekolah/.test(location.pathname);
      tampil(`Kepala sekolah sudah dipulihkan: ${teks(lama)}.`, [diSekolah ? ['Muat ulang halaman', () => location.reload(), true] : ['Tutup', tutup]]);
    } catch (e) {
      tampil(`Gagal memulihkan kepala sekolah: ${e.message}.`, [['Coba lagi', () => pulihkan(lama), true], ['Tutup', tutup]]);
    }
  }

  async function cek() {
    let kini;
    try { kini = await dariServer(); } catch { return; }
    const lama = baca();
    if (!lama || lama.id !== kini.id) {
      if (kini.nama) tampil(`Catat data kepala sekolah ini agar bisa dipulihkan setelah tarik Dapodik?\n${teks(kini)}`, [['Catat', () => simpanCatatan(kini), true], ['Nanti', tutup]]);
      return;
    }
    if (sama(lama, kini)) return;
    tampil(`Data kepala sekolah berubah.\nSekarang: ${teks(kini)}\nTercatat: ${teks(lama)}`,
      [['Pulihkan', () => pulihkan(lama), true], ['Pakai yang sekarang', () => simpanCatatan(kini)], ['Nanti', tutup]]);
  }

  // Perubahan lewat tombol Edit KS asli otomatis menjadi catatan terbaru
  window.jQuery(document).ajaxSuccess((ev, x, o, f) => {
    if (!/\/simpan_ks$/.test(o.url) || !f || f.type !== 'success') return;
    const d = new URLSearchParams(typeof o.data === 'string' ? o.data : '');
    if (d.get('id_sekolah') && bersih(d.get('nm_kepsek'))) catat({ id: d.get('id_sekolah'), nama: d.get('nm_kepsek'), nip: d.get('nip_kepsek') });
  });

  document.documentElement.append(host);
  cek();
})();
