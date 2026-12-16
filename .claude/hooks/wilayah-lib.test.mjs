// Test logika murni penjaga wilayah Mode Tim. Jalankan: node --test .claude/hooks/
import { test } from "node:test";
import assert from "node:assert/strict";
import { globToRegExp, relatifKeRoot, tentukanPeran, periksa, tulisTambahanSah } from "./wilayah-lib.mjs";

const ATURAN = {
  singleWriter: ["docs/PROGRESS.md", "docs/BUGLOG.md", "docs/plans/IMPLEMENTATION_PLAN*.md", "**/CLAUDE.md", ".claude/**"],
  peran: {
    cto: { tulis: ["**"], bolehSingleWriter: true },
    "backend-engineer": { tulis: ["server/**", "integrations/**", "docs/tim/laporan/**"] },
    "qa-engineer": { tulis: ["**/test/**", "**/*.test.*", "docs/tim/laporan/**"] },
    "code-reviewer": { tulis: [] },
  },
};

test("glob: ** melintasi folder, * tidak", () => {
  assert.ok(globToRegExp("server/**").test("server/src/a/b.ts"));
  assert.ok(globToRegExp("**/test/**").test("server/test/x.test.ts"));
  assert.ok(globToRegExp("**/test/**").test("site/test/a.mjs"));
  assert.ok(globToRegExp("**/*.test.*").test("admin/src/lib/api.test.ts"));
  assert.ok(globToRegExp("docs/plans/IMPLEMENTATION_PLAN*.md").test("docs/plans/IMPLEMENTATION_PLAN_KOMERSIAL.md"));
  assert.ok(!globToRegExp("docs/*.md").test("docs/plans/PRD.md"));
  assert.ok(globToRegExp("**/CLAUDE.md").test("CLAUDE.md"));
  assert.ok(globToRegExp("**/CLAUDE.md").test("server/CLAUDE.md"));
  assert.ok(!globToRegExp("server/**").test("serverx/a.ts"));
});

test("glob: tidak peka huruf besar (Windows) & titik literal", () => {
  assert.ok(globToRegExp("docs/PROGRESS.md").test("Docs/progress.md"));
  assert.ok(!globToRegExp("docs/PROGRESS.md").test("docs/PROGRESSxmd"));
});

test("relatifKeRoot menormalkan path Windows", () => {
  const root = "D:\\KERJA\\PROJECT\\APLIKASI CONTOH";
  assert.equal(relatifKeRoot("D:\\KERJA\\PROJECT\\APLIKASI CONTOH\\server\\src\\a.ts", root), "server/src/a.ts");
  assert.equal(relatifKeRoot("d:/kerja/project/aplikasi contoh/admin/x.tsx", root), "admin/x.tsx");
  assert.equal(relatifKeRoot("server/src/a.ts", root), "server/src/a.ts");
  assert.equal(relatifKeRoot("D:\\KERJA\\PROJECT\\worktrees\\x\\a.ts", root), null);
  assert.equal(relatifKeRoot("D:\\KERJA\\PROJECT\\APLIKASI CONTOH-lain\\a.ts", root), null);
});

test("tentukanPeran: agent_type dikenal > meja > solo", () => {
  assert.equal(tentukanPeran("backend-engineer", "qa-engineer", ATURAN), "backend-engineer");
  assert.equal(tentukanPeran("Explore", "qa-engineer", ATURAN), "qa-engineer");
  assert.equal(tentukanPeran("general-purpose", null, ATURAN), null);
  assert.equal(tentukanPeran(undefined, undefined, ATURAN), null);
  assert.equal(tentukanPeran(undefined, "peran-asing", ATURAN), null);
});

test("Mode Solo (tanpa peran) selalu diizinkan", () => {
  assert.equal(periksa({ peran: null, rel: "docs/PROGRESS.md", diLuarRepo: false, aturan: ATURAN }).izin, true);
});

test("engineer di wilayahnya diizinkan, di luar ditolak", () => {
  assert.equal(periksa({ peran: "backend-engineer", rel: "server/src/app.ts", aturan: ATURAN }).izin, true);
  assert.equal(periksa({ peran: "backend-engineer", rel: "docs/tim/laporan/T-001.md", aturan: ATURAN }).izin, true);
  const r = periksa({ peran: "backend-engineer", rel: "admin/src/App.tsx", aturan: ATURAN });
  assert.equal(r.izin, false);
  assert.match(r.alasan, /wilayah backend-engineer/);
});

test("berkas single-writer ditolak untuk worker walau cocok glob wilayahnya", () => {
  const r = periksa({ peran: "backend-engineer", rel: "server/CLAUDE.md", aturan: ATURAN });
  assert.equal(r.izin, false);
  assert.match(r.alasan, /CTO/);
  assert.equal(periksa({ peran: "qa-engineer", rel: "docs/BUGLOG.md", aturan: ATURAN }).izin, false);
  assert.equal(periksa({ peran: "qa-engineer", rel: ".claude/hooks/test/x.mjs", aturan: ATURAN }).izin, false);
});

test("CTO boleh menulis berkas single-writer", () => {
  assert.equal(periksa({ peran: "cto", rel: "docs/PROGRESS.md", aturan: ATURAN }).izin, true);
  assert.equal(periksa({ peran: "cto", rel: ".claude/settings.json", aturan: ATURAN }).izin, true);
});

test("berkas terlarang (keystore) ditolak untuk semua peran, termasuk CTO", () => {
  const aturan = { ...ATURAN, terlarang: ["**/keystore.properties", "**/*.jks"] };
  aturan.peran = { ...ATURAN.peran, "android-engineer": { tulis: ["android/**"] } };
  assert.equal(periksa({ peran: "android-engineer", rel: "android/keystore.properties", aturan }).izin, false);
  assert.equal(periksa({ peran: "cto", rel: "android/app/rilis.jks", aturan }).izin, false);
  assert.equal(periksa({ peran: "android-engineer", rel: "android/app/build.gradle.kts", aturan }).izin, true);
  assert.equal(periksa({ peran: null, rel: "android/keystore.properties", aturan }).izin, true);
});

test("reviewer read-only ditolak di mana pun", () => {
  assert.equal(periksa({ peran: "code-reviewer", rel: "server/src/a.ts", aturan: ATURAN }).izin, false);
});

test("berkas di checkout/repo lain ditolak untuk peran, di luar repo diizinkan", () => {
  const r = periksa({ peran: "backend-engineer", rel: null, diLuarRepo: false, aturan: ATURAN });
  assert.equal(r.izin, false);
  assert.match(r.alasan, /checkout lain/);
  assert.equal(periksa({ peran: "backend-engineer", rel: null, diLuarRepo: true, aturan: ATURAN }).izin, true);
});

test("tulisTambahan per tiket memperluas wilayah peran, tetapi tidak pernah membuka terlarang / single-writer", () => {
  const aturan = { ...ATURAN, terlarang: ["**/keystore.properties", "**/*.jks"] };
  const tambahan = ["docs/qa/**", "android/**", "**"];
  assert.equal(periksa({ peran: "backend-engineer", rel: "docs/qa/rencana.md", aturan }).izin, false);
  assert.equal(periksa({ peran: "backend-engineer", rel: "docs/qa/rencana.md", aturan, tulisTambahan: ["docs/qa/**"] }).izin, true);
  // uji mutasi-pikiran: andai urutan penjaga dibalik (tulis dicek dulu), tiga baris ini akan lolos → harus tetap ditolak
  assert.equal(periksa({ peran: "backend-engineer", rel: "android/keystore.properties", aturan, tulisTambahan: tambahan }).izin, false);
  assert.equal(periksa({ peran: "backend-engineer", rel: "android/app/rilis.jks", aturan, tulisTambahan: tambahan }).izin, false);
  for (const rel of ["docs/PROGRESS.md", "server/CLAUDE.md", ".claude/settings.json", ".claude/tim/meja.local.json"]) {
    const r = periksa({ peran: "backend-engineer", rel, aturan, tulisTambahan: tambahan });
    assert.equal(r.izin, false, rel);
  }
  // tanpa tambahan perilaku lama; reviewer read-only bisa dibuka hanya lewat tambahan eksplisit
  assert.equal(periksa({ peran: "code-reviewer", rel: "docs/qa/x.md", aturan }).izin, false);
  assert.equal(periksa({ peran: "code-reviewer", rel: "docs/qa/x.md", aturan, tulisTambahan: ["docs/qa/**"] }).izin, true);
  // berkas di luar root tetap ditolak walau tambahan "**"
  assert.equal(periksa({ peran: "backend-engineer", rel: null, diLuarRepo: false, aturan, tulisTambahan: ["**"] }).izin, false);
});

test("tulisTambahanSah membuang glob rusak/berbahaya dari meja.local.json", () => {
  assert.deepEqual(tulisTambahanSah(["docs/qa/**", "../luar/**", "a/../b", "/etc/**", "\\\\srv\\x", "a\\..\\b", "C:/x", "", " ", "x\ny", 5, null]), ["docs/qa/**"]);
  assert.deepEqual(tulisTambahanSah("docs/**"), []);
  assert.deepEqual(tulisTambahanSah(undefined), []);
  assert.equal(periksa({ peran: "backend-engineer", rel: "admin/a.ts", aturan: ATURAN, tulisTambahan: "**" }).izin, false);
});

test("integrasi hook: tulisTambahan meja berlaku untuk peran meja, tidak untuk agent_type jabatan lain", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { fileURLToPath } = await import("node:url");
  const hook = fileURLToPath(new URL("./jaga-wilayah.mjs", import.meta.url));
  const root = mkdtempSync(join(tmpdir(), "jaga-wilayah-"));
  try {
    mkdirSync(join(root, ".claude/tim"), { recursive: true });
    writeFileSync(join(root, ".claude/tim/wilayah.json"), JSON.stringify(ATURAN));
    writeFileSync(join(root, ".claude/tim/meja.local.json"), JSON.stringify({ peran: "backend-engineer", tulisTambahan: ["docs/qa/**"] }));
    const jalan = (input) => spawnSync(process.execPath, [hook], { input: JSON.stringify(input), env: { ...process.env, CLAUDE_PROJECT_DIR: root }, encoding: "utf8" }).status;
    const berkas = { file_path: join(root, "docs/qa/rencana.md") };
    assert.equal(jalan({ tool_input: berkas }), 0); // peran dari meja
    assert.equal(jalan({ agent_type: "backend-engineer", tool_input: berkas }), 0); // agent_type sama dengan peran meja
    assert.equal(jalan({ agent_type: "qa-engineer", tool_input: berkas }), 2); // jabatan lain: tambahan tak berlaku
    assert.equal(jalan({ tool_input: { file_path: join(root, "docs/PROGRESS.md") } }), 2); // single-writer tetap tertutup
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
