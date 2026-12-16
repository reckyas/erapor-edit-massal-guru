// Pengganti kecil jQuery: hanya $.ajax, $.post, dan $(document).ajaxSuccess yang dipakai ekstensi.
(() => {
  const dengar = [];
  const $ = () => ({ ajaxSuccess: f => dengar.push(f) });
  $.ajax = o => {
    const ok = [], no = [], data = new URLSearchParams(o.data || {}).toString();
    fetch(o.url, { method: o.method, body: data, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } }).then(async r => {
      let v = await r.text(), jenis = o.dataType;
      if (!r.ok) return no.forEach(f => f({ status: r.status }, 'error'));
      if (!jenis && (r.headers.get('content-type') || '').includes('json')) jenis = 'json';
      if (jenis === 'json') try { v = JSON.parse(v); } catch { return no.forEach(f => f({ status: 200 }, 'parsererror')); }
      ok.forEach(f => f(v)); dengar.forEach(f => f({}, {}, { url: o.url, data }, v));
    });
    const p = { done: f => (ok.push(f), p), fail: f => (no.push(f), p) };
    return p;
  };
  $.post = (url, data, f) => $.ajax({ url, data, method: 'POST' }).done(f);
  window.jQuery = window.$ = $;
})();
