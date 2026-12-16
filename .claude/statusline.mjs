// Status line Claude Code: @akun · [tiket peran] · [model] · konteks % · limit 5 jam % · limit 7 hari %.
// - Nama akun Claude dari oauthAccount di ~/.claude.json.
// - Tiket & peran dari .claude/tim/meja.local.json bila sesi berjalan di meja (worktree).
// - Rantai opsional (.claude/tim/studio.config.json → "statusline": { "rantai": [argv…], "sambung": bool }):
//   skrip proyek dijalankan dengan stdin yang sama (tanpa shell, cwd = root repo, batas 1,5 dtk). Keluarannya diabaikan,
//   kecuali "sambung": true → baris pertamanya ditambahkan di ujung. Untuk efek samping proyek (mis. menulis berkas kuota).
//   Unsur pertama "node" diganti node yang sedang berjalan; perintah lain harus berupa berkas yang bisa dieksekusi
//   langsung (di Windows: tanpa shell, jadi `npm`/`*.cmd` tidak jalan — pakai "node", "skrip.mjs").
// Data dari stdin (JSON statusLine); field bisa absen/null → "–". Gagal = diam, tidak pernah melempar.
import { readFileSync, realpathSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const R = '\x1b[0m';
const json = (p) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch { return null; } };
const teks = (v, maks = 40) => (typeof v === 'string' ? v.replace(/[\x00-\x1f\x7f]/g, '').slice(0, maks) : '');

export const akun = (home = homedir()) => {
  const a = json(join(home, '.claude.json'))?.oauthAccount ?? {};
  return a.displayName || a.emailAddress || null;
};

/** Tiket & peran meja dari meja.local.json (null bila bukan meja). */
export function bacaMeja(root = ROOT) {
  const m = json(join(root, '.claude', 'tim', 'meja.local.json'));
  if (!m || typeof m !== 'object') return null;
  const tiket = teks(m.tiket, 20);
  const peran = teks(m.peran, 40).replace(/-engineer$/, '');
  return tiket || peran ? { tiket, peran } : null;
}

/** Rantai sah dari studio.config.json → { rantai, sambung } atau null. */
export function bacaRantai(root = ROOT) {
  const s = json(join(root, '.claude', 'tim', 'studio.config.json'))?.statusline;
  const r = s?.rantai;
  if (!Array.isArray(r) || !r.length || !r.every((x) => typeof x === 'string' && x && !/[\r\n\0]/.test(x))) return null;
  return { rantai: r, sambung: s.sambung === true };
}

/** Jalankan rantai dengan stdin yang sama; kembalikan baris pertama keluaran bila `sambung`, selain itu ''. */
export function jalankanRantai({ rantai, sambung }, raw, root = ROOT) {
  try {
    const [cmd, ...args] = rantai;
    const r = spawnSync(cmd === 'node' ? process.execPath : cmd, args, {
      cwd: root, input: raw ?? '', encoding: 'utf8', timeout: 1500, windowsHide: true,
      stdio: ['pipe', sambung ? 'pipe' : 'ignore', 'ignore'],
    });
    if (!sambung) return '';
    // Pertahankan ESC (\x1b) agar warna proyek tetap; buang kendali lain.
    return String(r.stdout ?? '').split(/\r?\n/)[0].replace(/[\x00-\x08\x0b-\x1a\x1c-\x1f\x7f]/g, '').slice(0, 200);
  } catch { return ''; }
}

/** Fungsi murni: input status line → satu baris. */
export function barisStatus(d, { nama = null, meja = null, tambahan = '', kini = Date.now() } = {}) {
  const warna = (p) => (p == null ? '' : p >= 85 ? '\x1b[31m' : p >= 60 ? '\x1b[33m' : '\x1b[32m');
  const pct = (p) => (p == null ? '–' : `${warna(p)}${Math.round(p)}%${R}`);
  const reset = (t) => {
    const s = Number(t) - kini / 1000;
    if (!t || !Number.isFinite(s) || s <= 0) return '';
    const j = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return j >= 24 ? ` (reset ${Math.floor(j / 24)}h${j % 24}j)` : ` (reset ${j}j${m}m)`;
  };
  const bar = (p) => {
    const n = p == null ? 0 : Math.max(0, Math.min(10, Math.round(p / 10)));
    return warna(p) + '▓'.repeat(n) + R + '░'.repeat(10 - n);
  };
  const ctx = d?.context_window ?? {};
  const rl = d?.rate_limits ?? {};
  const bagian = [];
  if (nama) bagian.push(`\x1b[36m@${teks(nama, 60)}${R}`);
  if (meja) bagian.push(`\x1b[35m${[meja.tiket, meja.peran].filter(Boolean).join(' ')}${R}`);
  bagian.push(`[${teks(d?.model?.display_name, 40) || '?'}]`);
  bagian.push(`ctx ${bar(ctx.used_percentage)} ${pct(ctx.used_percentage)}`);
  if (rl.five_hour) bagian.push(`5j ${pct(rl.five_hour.used_percentage)}${reset(rl.five_hour.resets_at)}`);
  if (rl.seven_day) bagian.push(`7h ${pct(rl.seven_day.used_percentage)}${reset(rl.seven_day.resets_at)}`);
  if (rl.spend_limit) bagian.push(`spend ${pct(rl.spend_limit.used_percentage)}`);
  if (!rl.five_hour && !rl.seven_day && !rl.spend_limit) bagian.push('limit –');
  if (tambahan) bagian.push(tambahan);
  return bagian.join(' · ');
}

// Dijalankan langsung? Bandingkan realpath (bukan URL) agar tahan beda huruf drive, spasi, dan junction di Windows.
function dijalankanLangsung() {
  try {
    const norm = (p) => { const r = realpathSync(p); return process.platform === 'win32' ? r.toLowerCase() : r; };
    return Boolean(process.argv[1]) && norm(process.argv[1]) === norm(fileURLToPath(import.meta.url));
  } catch { return false; }
}

// ---- dijalankan sebagai status line ----
if (dijalankanLangsung()) {
  setTimeout(() => process.exit(0), 2500).unref();
  let raw = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (c) => (raw += c));
  process.stdin.on('error', () => process.exit(0));
  process.stdin.on('end', () => {
    let baris = '';
    try {
      let d = {};
      try { d = JSON.parse(raw || '{}'); } catch {}
      const r = bacaRantai();
      const tambahan = r ? jalankanRantai(r, raw) : '';
      baris = barisStatus(d, { nama: akun(), meja: bacaMeja(), tambahan });
    } catch {}
    process.stdout.write(baris, () => process.exit(0));
  });
}
