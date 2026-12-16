// Jalankan: node --test ".claude/skills/uji-fitur/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { gabungKonfig, apakahDokumen, cariPemicu, tentukanTingkat, blokWajib, ujiDasar, areaTersentuh, BLOK } from "./triase-lib.mjs";

const cfg = gabungKonfig({});
const nilai = (files, added = {}, c = cfg, rilis = false) => {
  const hits = cariPemicu(files, added, c);
  return { hits, ...tentukanTingkat({ files, hits, rilis, cfg: c }) };
};

test("tanpa perubahan → —; hanya dokumen/aset/.claude → T0", () => {
  assert.equal(nilai([]).tingkat, "—");
  assert.equal(nilai(["README.md", "docs/plans/PRD.md", "design/logo.svg", ".claude/agents/cto.md"]).tingkat, "T0");
  assert.ok(apakahDokumen("CHANGELOG.md", cfg) && !apakahDokumen("src/index.ts", cfg));
});

test("kode tanpa pemicu → T1; dokumen ikut berubah tidak menurunkan", () => {
  assert.equal(nilai(["src/util/format.ts", "README.md"], { "src/util/format.ts": ["export const a = 1;"] }).tingkat, "T1");
});

test("pemicu lewat path dan lewat isi baris tambahan → T2", () => {
  const r1 = nilai(["server/src/routes/pelanggan.ts"]);
  assert.equal(r1.tingkat, "T2");
  assert.deepEqual(r1.hits.map((h) => h.id), ["ENDPOINT"]);
  const r2 = nilai(["src/app.ts"], { "src/app.ts": ["app.post('/x', h)"] });
  assert.deepEqual(r2.hits.map((h) => h.id), ["ENDPOINT"]);
  assert.deepEqual(blokWajib(r2.tingkat, r2.hits), ["K1", "K2"]);
});

test("isi pemicu di berkas dokumen tidak dihitung (contoh kode di .md bukan permukaan)", () => {
  assert.equal(nilai(["docs/api.md"], { "docs/api.md": ["router.post('/login')", "jwt.sign()"] }).tingkat, "T0");
});

test("pemicu kritis → T3; ≥ 3 pemicu tinggi berbeda → T3; T3 mewajibkan semua blok", () => {
  const k = nilai(["src/lib/crypto.ts"]);
  assert.equal(k.tingkat, "T3");
  assert.match(k.alasan[0], /RAHASIA/);
  const t = nilai(["src/auth/login.ts", "db/migrations/001.sql", "src/berkas.ts"], { "src/berkas.ts": ["const up = multer()"] });
  assert.deepEqual(t.hits.map((h) => h.id).sort(), ["AUTH", "SKEMA-DB", "UNGGAH"]);
  assert.equal(t.tingkat, "T3");
  assert.equal(blokWajib("T3", []).length, 7);
  // dua pemicu tinggi saja → tetap T2
  assert.equal(nilai(["src/auth/login.ts", "db/migrations/001.sql"]).tingkat, "T2");
});

test("--rilis memaksa T3 walau hanya dokumen", () => {
  assert.equal(nilai(["README.md"], {}, cfg, true).tingkat, "T3");
});

test("konfigurasi proyek: pemicu baru, menimpa, menghapus, dan area uji dasar", () => {
  const c = gabungKonfig({
    pemicu: [
      { id: "PEMBAYARAN", bobot: "kritis", path: ["^server/src/bayar/"], blok: ["K1", "K2", "P2"] },
      { id: "DEPENDENSI", hapus: true },
      { id: "ENDPOINT", bobot: "tinggi", path: ["^api/"] },
    ],
    area: { server: { path: "^server/", dasar: ["npm test --prefix server"] }, web: { path: "^web/", dasar: ["npm run build --prefix web"] } },
  });
  assert.equal(nilai(["server/src/bayar/tagihan.ts"], {}, c).tingkat, "T3");
  assert.equal(nilai(["package.json"], {}, c).tingkat, "T1"); // DEPENDENSI dihapus
  assert.equal(nilai(["api/x.ts"], {}, c).hits[0].bobot, "tinggi");
  assert.deepEqual(ujiDasar(["server/a.ts", "docs/x.md"], c), [{ area: "server", perintah: ["npm test --prefix server"] }]);
});

test("konfigurasi rusak ditolak dengan pesan jelas", () => {
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "kecil", bobot: "tinggi" }] }), /pemicu\.id/);
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "berat" }] }), /bobot/);
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "tinggi", blok: ["Z9"] }] }), /blok/);
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "tinggi", path: ["("] }] }));
  assert.throws(() => gabungKonfig({ area: { a: { path: "^a/" } } }), /area/);
});

// ---------------------------------------------------------------- 0.3.0: konfigurasi kaya

test("blok kustom: tambah (teks/objek), timpa ket bawaan, null menghapus; pemicu boleh memakai blok baru", () => {
  const c = gabungKonfig({
    area: { android: { path: "^android/", dasar: ["./gradlew test"] } },
    blok: { K5: "OWASP ZAP baseline", H1: { ket: "Uji HP fisik", area: ["android"] }, K1: "Suite serangan server", P2: null },
    pemicu: [{ id: "LOCKDOWN", bobot: "tinggi", path: ["^android/.*/lock"], blok: ["K2", "H1"] }],
  });
  assert.equal(c.blok.K5.ket, "OWASP ZAP baseline");
  assert.deepEqual(c.blok.H1.area, ["android"]);
  assert.equal(c.blok.K1.ket, "Suite serangan server");
  assert.equal(c.blok.P2, undefined);
  assert.deepEqual(blokWajib("T3", [], { cfg: c, files: ["android/a/lock.kt"] }), ["K1", "K2", "K3", "K4", "P1", "P3", "K5", "H1"]);
  const r = nilai(["android/a/lock.kt"], {}, c);
  assert.deepEqual(blokWajib(r.tingkat, r.hits, { cfg: c, files: ["android/a/lock.kt"] }), ["K2", "H1"]);
  assert.equal(BLOK.P2, "Uji beban jalur panas, dibandingkan baseline"); // objek bawaan modul tetap utuh
});

test("blok ber-area dipangkas bila area tak tersentuh; kecualiPemicu & --rilis menahan pemangkasan", () => {
  const c = gabungKonfig({
    area: { server: { path: "^server/", dasar: ["npm test"] }, android: { path: "^android/", dasar: ["gradlew test"] } },
    blok: { K1: { ket: "Suite serangan server", area: ["server"] }, H1: { ket: "Uji HP", area: ["android"], kecualiPemicu: ["RAHASIA"] } },
  });
  assert.deepEqual(areaTersentuh(["admin/x.ts", "docs/a.md"], c), []);
  assert.deepEqual(areaTersentuh(["server/a.ts", "android/b.kt"], c), ["server", "android"]);
  assert.deepEqual(areaTersentuh(["server/README.md"], c), []); // dokumen tidak menyentuh area
  const t3 = (files, hits = [], rilis = false) => blokWajib("T3", hits, { cfg: c, files, rilis });
  assert.ok(!t3(["admin/x.ts"]).includes("K1") && !t3(["admin/x.ts"]).includes("H1"));
  assert.ok(t3(["server/x.ts"]).includes("K1"));
  assert.ok(t3(["admin/x.ts"], [{ id: "RAHASIA", blok: [] }]).includes("H1"));
  assert.ok(t3(["admin/x.ts"], [], true).includes("K1") && t3(["admin/x.ts"], [], true).includes("H1"));
  assert.deepEqual(blokWajib("T2", [{ id: "ENDPOINT", blok: ["K1", "K2"] }], { cfg: c, files: ["admin/routes/x.ts"] }), ["K2"]);
  // tanpa opsi: perilaku lama (tanpa pemangkasan)
  assert.deepEqual(blokWajib("T2", [{ id: "ENDPOINT", blok: ["K1", "K2"] }]), ["K1", "K2"]);
});

test("pemicu isiPath membatasi pencocokan isi ke path tertentu; path tetap berlaku di mana pun", () => {
  const c = gabungKonfig({ pemicu: [{ id: "JALUR_PANAS", bobot: "tinggi", dim: "P", path: ["^server/src/hot/"], isi: ["\\bfindMany\\("], isiPath: "^server/", blok: ["P1"] }] });
  assert.deepEqual(nilai(["admin/src/a.ts"], { "admin/src/a.ts": ["db.findMany("] }, c).hits, []);
  const r2 = nilai(["server/src/a.ts"], { "server/src/a.ts": ["db.findMany("] }, c);
  assert.deepEqual(r2.hits.map((h) => [h.id, h.dim]), [["JALUR_PANAS", "P"]]);
  assert.match(r2.alasan[0], /performa/);
  assert.equal(nilai(["server/src/hot/x.ts"], {}, c).hits[0].id, "JALUR_PANAS");
});

test("dim pemicu: K/P/KP tercatat di hasil & alasan; id boleh memuat _", () => {
  const c = gabungKonfig({ pemicu: [{ id: "TENANT_ISOLASI", bobot: "tinggi", dim: "KP", path: ["^server/tenant"] }, { id: "UI", bobot: "sedang", dim: "P", path: ["^web/"] }] });
  const r = nilai(["server/tenant.ts"], {}, c);
  assert.equal(r.hits[0].dim, "KP");
  assert.match(r.alasan[0], /keamanan \+ performa/);
  assert.doesNotMatch(nilai(["web/a.ts"], {}, c).alasan[0], /performa/); // pemicu sedang tidak memberi arah
  assert.equal(nilai(["src/auth/x.ts"]).hits[0].dim, undefined); // bawaan tanpa dim → kunci tidak muncul
});

test("kombinasi: semua pemicu kena → T3 dengan alasan; sebagian saja → tetap T2", () => {
  const c = gabungKonfig({
    pemicu: [{ id: "JALUR_PANAS", bobot: "sedang", path: ["^server/hot/"] }],
    kombinasi: [{ semua: ["SKEMA-DB", "JALUR_PANAS"], tingkat: "T3", ket: "DB + jalur panas berubah bersamaan" }, { semua: ["ENDPOINT", "JALUR_PANAS"], tingkat: "T2" }],
  });
  const r = nilai(["db/migrations/1.sql", "server/hot/a.ts"], {}, c);
  assert.equal(r.tingkat, "T3");
  assert.deepEqual(r.alasan, ["DB + jalur panas berubah bersamaan"]);
  assert.equal(nilai(["db/migrations/1.sql"], {}, c).tingkat, "T2");
  const r2 = nilai(["server/routes/a.ts", "server/hot/a.ts"], {}, c);
  assert.equal(r2.tingkat, "T2");
  assert.ok(r2.alasan.includes("kombinasi ENDPOINT + JALUR_PANAS"));
});

test("bukanDokumen: berkas cocok tetap dihitung kode (mis. test vector .md)", () => {
  const c = gabungKonfig({ bukanDokumen: ["^docs/test-vectors\\.md$"] });
  assert.equal(nilai(["docs/test-vectors.md"], {}, c).tingkat, "T1");
  assert.equal(nilai(["docs/lain.md"], {}, c).tingkat, "T0");
});

test("abaikanIsi: baris tambahan di berkas test tidak memicu `isi`, tetapi `path` tetap; bisa ditimpa", () => {
  const added = { "server/test/serang.test.ts": ["const t = jwt.sign({})", "app.post('/x')"] };
  assert.equal(nilai(["server/test/serang.test.ts"], added).tingkat, "T1");
  assert.equal(nilai(["src/lib/crypto.test.ts"]).tingkat, "T3"); // path RAHASIA tetap kena
  for (const f of ["a/b_test.go", "x/__tests__/a.js", "py/test_a.py", "app/src/androidTest/A.kt", "w/a.spec.tsx"]) {
    assert.equal(nilai([f], { [f]: ["jwt.sign()"] }).hits.length, 0, f);
  }
  assert.equal(nilai(["src/a.ts"], { "src/a.ts": ["jwt.sign()"] }).hits[0].id, "AUTH"); // kode biasa tetap kena
  const c = gabungKonfig({ abaikanIsi: [] });
  assert.deepEqual(nilai(["server/test/serang.test.ts"], added, c).hits.map((h) => h.id).sort(), ["AUTH", "ENDPOINT"]);
});

test("konfigurasi kaya yang rusak ditolak", () => {
  assert.throws(() => gabungKonfig({ blok: [] }), /blok harus objek/);
  assert.throws(() => gabungKonfig({ blok: { k5: "x" } }), /id blok/);
  assert.throws(() => gabungKonfig({ blok: { K5: { area: [] } } }), /ket/);
  assert.throws(() => gabungKonfig({ blok: { K5: { ket: "x", area: ["hilang"] } } }), /area 'hilang'/);
  assert.throws(() => gabungKonfig({ blok: { K5: { ket: "x", area: "server" } } }), /area harus larik/);
  assert.throws(() => gabungKonfig({ blok: { K1: null } }), /dihapus/); // AUTH bawaan memakai K1
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "tinggi", dim: "Q" }] }), /dim/);
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "tinggi", isiPath: ["^a/"] }] }), /isiPath/);
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "tinggi", isiPath: "(" }] }));
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "X1", bobot: "tinggi", path: "^a/" }] }), /path harus larik/);
  assert.throws(() => gabungKonfig({ kombinasi: [{ semua: ["AUTH"], tingkat: "T3" }] }), /kombinasi/);
  assert.throws(() => gabungKonfig({ kombinasi: [{ semua: ["AUTH", "UNGGAH"], tingkat: "T1" }] }), /tingkat/);
  assert.throws(() => gabungKonfig({ kombinasi: {} }), /larik/);
  assert.throws(() => gabungKonfig({ bukanDokumen: "^docs/" }), /bukanDokumen/);
  assert.throws(() => gabungKonfig({ abaikanIsi: ["("] }));
});

test("kompatibilitas: config gaya lama (id ber-'-', kolom id/bobot/ket/path/isi/blok, blok K1–K4/P1/P3) tetap valid & sama", () => {
  const lama = {
    $catatan: "x",
    area: { api: { path: "^(services/api|packages/core)/", dasar: ["cargo test"] }, web: { path: "^apps/web/", dasar: ["pnpm test"] } },
    pemicu: [
      { id: "KUNCI-JAWABAN", bobot: "kritis", ket: "kunci", path: ["^services/api/src/(exam|grading)", "answer_key"], isi: ["answer_keys"], blok: ["K1", "K2", "K3"] },
      { id: "MIGRASI-DB", bobot: "tinggi", ket: "migrasi", path: ["^infra/migrations/"], blok: ["K1", "K2", "P1"] },
      { id: "KIOSK", bobot: "tinggi", ket: "kiosk", path: ["^apps/android/"], isi: ["FLAG_SECURE"], blok: ["K2", "K4"] },
      { id: "OFFLINE", bobot: "tinggi", ket: "offline", path: [], isi: ["AES-GCM"], blok: ["K2", "P3"] },
    ],
  };
  const c = gabungKonfig(lama);
  assert.equal(nilai(["services/api/src/exam/x.rs"], {}, c).tingkat, "T3");
  const r = nilai(["infra/migrations/1.sql", "apps/web/a.ts"], { "apps/web/a.ts": ["AES-GCM"] }, c);
  assert.deepEqual(r.hits.map((h) => h.id).sort(), ["DEPLOY", "MIGRASI-DB", "OFFLINE", "SKEMA-DB"]);
  assert.equal(r.tingkat, "T3");
  assert.deepEqual(blokWajib("T2", [{ id: "KIOSK", blok: ["K2", "K4"] }], { cfg: c, files: ["apps/android/a.kt"] }), ["K2", "K4"]);
  assert.equal(blokWajib("T3", [], { cfg: c, files: ["x.ts"] }).length, 7); // tanpa blok ber-area: tidak ada pemangkasan
  assert.deepEqual(ujiDasar(["apps/web/a.ts"], c), [{ area: "web", perintah: ["pnpm test"] }]);
});

test("kombinasi menyebut pemicu yang tidak ada / sudah dihapus → galat jelas", () => {
  assert.throws(() => gabungKonfig({ kombinasi: [{ semua: ["AUTH", "TIDAK_ADA"], tingkat: "T3" }] }), /pemicu 'TIDAK_ADA'/);
  assert.throws(() => gabungKonfig({ pemicu: [{ id: "UNGGAH", hapus: true }], kombinasi: [{ semua: ["AUTH", "UNGGAH"], tingkat: "T3" }] }), /pemicu 'UNGGAH'/);
  assert.doesNotThrow(() => gabungKonfig({ pemicu: [{ id: "BARU", bobot: "sedang", path: ["^x/"] }], kombinasi: [{ semua: ["AUTH", "BARU"], tingkat: "T3" }] }));
});
