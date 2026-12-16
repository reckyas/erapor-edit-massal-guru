// Logika murni triase uji fitur (tanpa I/O). Dipakai triase.mjs; diuji triase-lib.test.mjs.
// Pemicu & blok bawaan bersifat umum; proyek menambah/menimpa lewat .claude/tim/uji.config.json.

export const DOKUMEN_BAWAAN = [
  "\\.(md|mdx|txt|rst|png|jpe?g|gif|webp|svg|ico|pdf)$",
  "^docs/",
  "^\\.claude/",
  "^(LICENSE|CHANGELOG)[^/]*$",
];

/** Berkas test: baris tambahannya tidak dihitung untuk pemicu `isi` (test serangan baru bukan permukaan baru). Pemicu `path` tetap berlaku. */
export const ABAIKAN_ISI_BAWAAN = [
  "\\.(test|spec)\\.[cm]?[jt]sx?$",
  "(^|/)(tests?|__tests__|androidTest|spec)/",
  "_(test|spec)\\.(go|rs|py|rb)$",
  "(^|/)test_[^/]+\\.py$",
];

/** bobot: kritis → T3 langsung; tinggi/sedang → T2 (≥ 3 pemicu tinggi berbeda → T3). */
export const PEMICU_BAWAAN = [
  { id: "AUTH", bobot: "tinggi", ket: "autentikasi / otorisasi / sesi",
    path: ["(^|/)(auth|login|session|permission|rbac|acl)[^/]*"],
    isi: ["\\b(jwt|jsonwebtoken|bcrypt|argon2|passport|authorize|requireRole|requireAuth|isAdmin)\\b"], blok: ["K1", "K2"] },
  { id: "ENDPOINT", bobot: "sedang", ket: "endpoint / socket baru atau berubah",
    path: ["(^|/)(routes?|controllers?|handlers?)/"],
    isi: ["\\b(router|app)\\.(get|post|put|patch|delete)\\(", "@(Get|Post|Put|Patch|Delete)\\(", "\\b(io|socket)\\.on\\("], blok: ["K1", "K2"] },
  { id: "SKEMA-DB", bobot: "tinggi", ket: "skema / migrasi DB",
    path: ["(^|/)migrations?/", "schema\\.prisma$", "\\.sql$"], isi: [], blok: ["K2", "P1"] },
  { id: "UNGGAH", bobot: "tinggi", ket: "unggahan berkas / masukan besar",
    path: [], isi: ["\\b(multer|multipart|formidable|busboy|upload\\w*)\\b"], blok: ["K2", "P3"] },
  { id: "RAHASIA", bobot: "kritis", ket: "kriptografi / kunci / data rahasia",
    path: ["(^|/)(crypto|kripto|secrets?)[^/]*"],
    isi: ["\\b(createHmac|createCipheriv|createSign|privateKey|secretKey|signingKey)\\b"], blok: ["K1", "K2", "K3"] },
  { id: "DEPLOY", bobot: "sedang", ket: "infrastruktur / CI / reverse proxy",
    path: ["(^|/)Dockerfile$", "docker-compose[^/]*\\.ya?ml$", "^\\.github/workflows/", "(^|/)(Caddyfile|nginx[^/]*\\.conf)$", "^(deploy|infra)/"], isi: [], blok: ["K4"] },
  { id: "DEPENDENSI", bobot: "sedang", ket: "dependensi berubah",
    path: ["(^|/)(package(-lock)?\\.json|pnpm-lock\\.yaml|yarn\\.lock|requirements[^/]*\\.txt|go\\.(mod|sum)|build\\.gradle(\\.kts)?|Cargo\\.(toml|lock)|composer\\.(json|lock))$"], isi: [], blok: ["K3"] },
];

/** Blok bawaan. Proyek menambah/menimpa lewat `blok` di uji.config.json: { "K5": "ket" } atau { "K5": { ket, area, kecualiPemicu } }. */
export const BLOK = {
  K1: "Suite serangan yang sudah ada (regresi keamanan)",
  K2: "Test serangan BARU untuk permukaan baru + uji mutasi penjaganya",
  K3: "Pindai rahasia & audit dependensi",
  K4: "Konfigurasi: header keamanan / CSP / TLS / hak akses kontainer",
  P1: "Rencana query (EXPLAIN) & index untuk jalur yang berubah",
  P2: "Uji beban jalur panas, dibandingkan baseline",
  P3: "Batas ukuran masukan / unggahan & waktu respons",
};
const BOBOT = ["sedang", "tinggi", "kritis"];
const POLA_ID_PEMICU = /^[A-Z][A-Z0-9_-]{1,30}$/;
const POLA_ID_BLOK = /^[A-Z][A-Z0-9]{0,7}$/;

const re = (s) => new RegExp(s, "i");
const larikTeks = (x) => Array.isArray(x) && x.every((s) => typeof s === "string");

/** Normalkan definisi blok: teks → { ket }. `area`: blok hanya wajib bila salah satu area itu tersentuh (kecuali --rilis atau pemicu di `kecualiPemicu` kena). `null` = hapus blok bawaan. */
function aturBlok(mentah) {
  const hasil = Object.fromEntries(Object.entries(BLOK).map(([id, ket]) => [id, { ket }]));
  if (!mentah || typeof mentah !== "object" || Array.isArray(mentah)) throw new Error("uji.config: blok harus objek { ID: ket | { ket, area, kecualiPemicu } }");
  for (const [id, d] of Object.entries(mentah)) {
    if (!POLA_ID_BLOK.test(id)) throw new Error(`uji.config: id blok '${id}' tidak sah (huruf besar + angka, mis. K5)`);
    if (d === null) { delete hasil[id]; continue; }
    const def = typeof d === "string" ? { ket: d } : d;
    if (!def || typeof def.ket !== "string" || !def.ket) throw new Error(`uji.config: blok ${id} wajib punya ket`);
    if (def.area !== undefined && !larikTeks(def.area)) throw new Error(`uji.config: blok ${id} area harus larik nama area`);
    if (def.kecualiPemicu !== undefined && !larikTeks(def.kecualiPemicu)) throw new Error(`uji.config: blok ${id} kecualiPemicu harus larik id pemicu`);
    hasil[id] = { ket: def.ket, ...(def.area ? { area: def.area } : {}), ...(def.kecualiPemicu ? { kecualiPemicu: def.kecualiPemicu } : {}) };
  }
  return hasil;
}

/**
 * Gabungkan konfigurasi proyek dengan bawaan. Pemicu ber-id sama menimpa bawaan; `"hapus": true` membuangnya.
 * Kunci: dokumen, bukanDokumen, abaikanIsi, blok, pemicu (id, bobot, ket, dim, path, isi, isiPath, blok), kombinasi, area.
 */
export function gabungKonfig(mentah = {}) {
  const blok = aturBlok(mentah.blok ?? {});
  const peta = new Map(PEMICU_BAWAAN.map((p) => [p.id, p]));
  for (const p of mentah.pemicu ?? []) {
    if (!p || typeof p.id !== "string" || !POLA_ID_PEMICU.test(p.id)) throw new Error("uji.config: pemicu.id wajib HURUF-BESAR (mis. PEMBAYARAN, JALUR_PANAS)");
    if (p.hapus) { peta.delete(p.id); continue; }
    if (!BOBOT.includes(p.bobot)) throw new Error(`uji.config: pemicu ${p.id} bobot harus ${BOBOT.join("/")}`);
    for (const b of p.blok ?? []) if (!blok[b]) throw new Error(`uji.config: pemicu ${p.id} blok '${b}' tidak dikenal (definisikan di 'blok')`);
    for (const k of ["path", "isi"]) if (p[k] !== undefined && !larikTeks(p[k])) throw new Error(`uji.config: pemicu ${p.id} ${k} harus larik regex`);
    if (p.isiPath !== undefined && typeof p.isiPath !== "string") throw new Error(`uji.config: pemicu ${p.id} isiPath harus satu regex`);
    if (p.dim !== undefined && !/^[KP]{1,2}$/.test(p.dim)) throw new Error(`uji.config: pemicu ${p.id} dim harus K, P, atau KP`);
    for (const s of [...(p.path ?? []), ...(p.isi ?? []), ...(p.isiPath ? [p.isiPath] : [])]) re(s); // melempar bila regex rusak
    peta.set(p.id, { ket: p.id, path: [], isi: [], blok: ["K1", "K2"], ...p });
  }
  for (const p of peta.values()) for (const b of p.blok ?? []) if (!blok[b]) throw new Error(`uji.config: blok '${b}' dipakai pemicu ${p.id} tetapi dihapus`);
  const kombinasi = mentah.kombinasi ?? [];
  if (!Array.isArray(kombinasi)) throw new Error("uji.config: kombinasi harus larik");
  for (const k of kombinasi) {
    if (!k || !larikTeks(k.semua) || k.semua.length < 2 || !k.semua.every((id) => POLA_ID_PEMICU.test(id))) throw new Error("uji.config: kombinasi wajib { semua: [≥ 2 id pemicu], tingkat: T2|T3 }");
    for (const id of k.semua) if (!peta.has(id)) throw new Error(`uji.config: kombinasi ${k.semua.join("+")} menyebut pemicu '${id}' yang tidak ada (atau dihapus)`);
    if (k.ket !== undefined && typeof k.ket !== "string") throw new Error(`uji.config: kombinasi ${k.semua.join("+")} ket harus teks`);
    if (!["T2", "T3"].includes(k.tingkat)) throw new Error(`uji.config: kombinasi ${k.semua.join("+")} tingkat harus T2 atau T3`);
  }
  const area = mentah.area ?? {};
  for (const [nama, a] of Object.entries(area)) {
    if (!a || typeof a.path !== "string" || !Array.isArray(a.dasar)) throw new Error(`uji.config: area '${nama}' wajib { path, dasar: [perintah] }`);
    re(a.path);
  }
  for (const [id, b] of Object.entries(blok)) for (const n of b.area ?? []) if (!area[n]) throw new Error(`uji.config: blok ${id} menyebut area '${n}' yang tidak ada di 'area'`);
  for (const k of ["dokumen", "bukanDokumen", "abaikanIsi"]) {
    if (mentah[k] !== undefined && !larikTeks(mentah[k])) throw new Error(`uji.config: ${k} harus larik regex`);
    for (const s of mentah[k] ?? []) re(s);
  }
  return {
    dokumen: mentah.dokumen ?? DOKUMEN_BAWAAN,
    bukanDokumen: mentah.bukanDokumen ?? [],
    abaikanIsi: mentah.abaikanIsi ?? ABAIKAN_ISI_BAWAAN,
    blok, pemicu: [...peta.values()], kombinasi, area,
  };
}

/** Dokumen/aset/perkakas: tidak dihitung sebagai kode. `bukanDokumen` mengecualikan (mis. test vector berformat .md). */
export const apakahDokumen = (berkas, cfg) =>
  !(cfg.bukanDokumen ?? []).some((d) => re(d).test(berkas)) && cfg.dokumen.some((d) => re(d).test(berkas));

/** @returns {{id,bobot,ket,dim?,blok,berkas:string[]}[]} pemicu yang kena, tiap id sekali. */
export function cariPemicu(files, addedByFile, cfg) {
  const hasil = [];
  const kode = files.filter((f) => !apakahDokumen(f, cfg));
  const abaikan = (cfg.abaikanIsi ?? []).map(re);
  for (const p of cfg.pemicu) {
    const kena = new Set();
    const batasIsi = p.isiPath ? re(p.isiPath) : null;
    for (const f of kode) {
      if ((p.path ?? []).some((s) => re(s).test(f))) { kena.add(f); continue; }
      if (!(p.isi ?? []).length || (batasIsi && !batasIsi.test(f)) || abaikan.some((r) => r.test(f))) continue;
      const baris = addedByFile[f] ?? [];
      if (p.isi.some((s) => { const r = re(s); return baris.some((l) => r.test(l)); })) kena.add(f);
    }
    if (kena.size) hasil.push({ id: p.id, bobot: p.bobot, ket: p.ket, ...(p.dim ? { dim: p.dim } : {}), blok: p.blok ?? [], berkas: [...kena].sort() });
  }
  return hasil;
}

/** @returns {{tingkat:"—"|"T0"|"T1"|"T2"|"T3", alasan:string[]}} */
export function tentukanTingkat({ files, hits, rilis = false, cfg }) {
  if (rilis) return { tingkat: "T3", alasan: ["--rilis: persiapan rilis / akhir fase besar"] };
  if (!files.length) return { tingkat: "—", alasan: ["tidak ada perubahan"] };
  if (files.every((f) => apakahDokumen(f, cfg))) return { tingkat: "T0", alasan: ["hanya dokumen/aset/perkakas"] };
  if (!hits.length) return { tingkat: "T1", alasan: ["kode berubah tanpa pemicu keamanan/performa"] };
  const kritis = hits.filter((h) => h.bobot === "kritis");
  const tinggi = hits.filter((h) => h.bobot === "tinggi");
  const ids = new Set(hits.map((h) => h.id));
  const namaKombo = (k) => k.ket ?? `kombinasi ${k.semua.join(" + ")}`;
  const kombo = (cfg.kombinasi ?? []).filter((k) => k.semua.every((id) => ids.has(id)));
  const alasan3 = [];
  if (kritis.length) alasan3.push(`pemicu kritis: ${kritis.map((h) => h.id).join(", ")}`);
  if (tinggi.length >= 3) alasan3.push(`≥ 3 pemicu bobot tinggi: ${tinggi.map((h) => h.id).join(", ")}`);
  for (const k of kombo) if (k.tingkat === "T3") alasan3.push(namaKombo(k));
  if (alasan3.length) return { tingkat: "T3", alasan: alasan3 };
  const dim = [...new Set(hits.filter((h) => h.bobot !== "sedang").flatMap((h) => [...(h.dim ?? "")]))].sort();
  const arah = dim.length ? ` (${dim.map((d) => (d === "K" ? "keamanan" : "performa")).join(" + ")})` : "";
  return { tingkat: "T2", alasan: [`pemicu: ${hits.map((h) => h.id).join(", ")}${arah}`, ...kombo.map(namaKombo)] };
}

/** Area paket yang tersentuh berkas kode. */
export function areaTersentuh(files, cfg) {
  const kode = files.filter((f) => !apakahDokumen(f, cfg));
  return Object.entries(cfg.area ?? {}).filter(([, a]) => kode.some((f) => re(a.path).test(f))).map(([n]) => n);
}

/**
 * Blok yang wajib dijalankan menurut tingkat. T3 = semua blok. Blok ber-`area` dibuang bila areanya tidak tersentuh
 * (kecuali pemicu di `kecualiPemicu` kena, atau rilis). Tanpa `o.cfg` = blok bawaan tanpa pemangkasan.
 * @param {{cfg?:object, files?:string[], rilis?:boolean}} [o]
 */
export function blokWajib(tingkat, hits, o = {}) {
  const def = o.cfg?.blok ?? Object.fromEntries(Object.entries(BLOK).map(([id, ket]) => [id, { ket }]));
  const semua = Object.keys(def);
  let pilih = tingkat === "T3" ? semua : tingkat === "T2" ? semua.filter((b) => hits.some((h) => h.blok.includes(b))) : [];
  if (o.cfg && !o.rilis) {
    const area = new Set(areaTersentuh(o.files ?? [], o.cfg));
    const ids = new Set(hits.map((h) => h.id));
    pilih = pilih.filter((b) => !def[b].area || def[b].area.some((n) => area.has(n)) || (def[b].kecualiPemicu ?? []).some((id) => ids.has(id)));
  }
  return pilih;
}

/** Uji dasar (lint/test/build) untuk area paket yang tersentuh. */
export function ujiDasar(files, cfg) {
  const kena = new Set(areaTersentuh(files, cfg));
  return Object.entries(cfg.area).filter(([n]) => kena.has(n)).map(([nama, a]) => ({ area: nama, perintah: a.dasar }));
}
