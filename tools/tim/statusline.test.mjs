// Test status line kit (.claude/statusline.mjs). Jalankan: node --test "tools/tim/*.test.mjs"
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { akun, bacaMeja, bacaRantai, jalankanRantai, barisStatus } from "../../.claude/statusline.mjs";

const polos = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const folder = (t) => { const d = mkdtempSync(join(tmpdir(), "statusline-")); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const tulisJson = (d, rel, isi) => { mkdirSync(join(d, rel, ".."), { recursive: true }); writeFileSync(join(d, rel), typeof isi === "string" ? isi : JSON.stringify(isi)); };
const SKRIP = fileURLToPath(new URL("../../.claude/statusline.mjs", import.meta.url));

test("barisStatus: tanpa meja & tanpa limit", () => {
  const b = polos(barisStatus({ model: { display_name: "Opus" }, context_window: { used_percentage: 42 } }));
  assert.equal(b, "[Opus] · ctx ▓▓▓▓░░░░░░ 42% · limit –");
  assert.equal(polos(barisStatus(null)), "[?] · ctx ░░░░░░░░░░ – · limit –");
});

test("barisStatus: akun, meja, limit + reset, tambahan", () => {
  const kini = 1_000_000_000_000;
  const d = {
    model: { display_name: "Sonnet" },
    context_window: { used_percentage: 90 },
    rate_limits: {
      five_hour: { used_percentage: 61.4, resets_at: kini / 1000 + 2 * 3600 + 5 * 60 },
      seven_day: { used_percentage: 10, resets_at: kini / 1000 + 50 * 3600 },
    },
  };
  const b = barisStatus(d, { nama: "recky", meja: { tiket: "T-7", peran: "backend" }, tambahan: "kuota ok", kini });
  assert.equal(polos(b), "@recky · T-7 backend · [Sonnet] · ctx ▓▓▓▓▓▓▓▓▓░ 90% · 5j 61% (reset 2j5m) · 7h 10% (reset 2h2j) · kuota ok");
  assert.match(b, /\x1b\[31m90%/); // ≥85 merah
  assert.match(b, /\x1b\[33m61%/); // ≥60 kuning
});

test("barisStatus: reset lampau/tidak sah tidak dicetak; persen di luar rentang tidak merusak bar", () => {
  const kini = 2_000_000_000_000;
  const b = polos(barisStatus({ context_window: { used_percentage: 130 }, rate_limits: { five_hour: { used_percentage: 5, resets_at: kini / 1000 - 10 }, seven_day: { used_percentage: 1, resets_at: "x" } } }, { kini }));
  assert.equal(b, "[?] · ctx ▓▓▓▓▓▓▓▓▓▓ 130% · 5j 5% · 7h 1%");
  assert.equal(polos(barisStatus({ context_window: { used_percentage: -5 } })), "[?] · ctx ░░░░░░░░░░ -5% · limit –");
});

test("barisStatus: karakter kendali di nama/model dibuang", () => {
  const b = barisStatus({ model: { display_name: "A\x1b[2Jb\nc" } }, { nama: "x\ry" });
  assert.ok(!b.includes("\x1b[2J") && !b.includes("\n") && !b.includes("\r"));
  assert.match(polos(b), /^@xy · \[A\[2Jbc\]/);
});

test("bacaMeja: dari meja.local.json; -engineer dibuang; null bila tidak ada/rusak", (t) => {
  const d = folder(t);
  assert.equal(bacaMeja(d), null);
  tulisJson(d, ".claude/tim/meja.local.json", "{rusak");
  assert.equal(bacaMeja(d), null);
  tulisJson(d, ".claude/tim/meja.local.json", { tiket: "T-012", peran: "backend-engineer", slot: 2 });
  assert.deepEqual(bacaMeja(d), { tiket: "T-012", peran: "backend" });
  tulisJson(d, ".claude/tim/meja.local.json", { slot: 2 });
  assert.equal(bacaMeja(d), null);
});

test("bacaRantai: sah → objek; tidak sah → null", (t) => {
  const d = folder(t);
  assert.equal(bacaRantai(d), null);
  const rel = ".claude/tim/studio.config.json";
  tulisJson(d, rel, { statusline: null });
  assert.equal(bacaRantai(d), null);
  tulisJson(d, rel, { statusline: { rantai: ["node", "tools/x.mjs"] } });
  assert.deepEqual(bacaRantai(d), { rantai: ["node", "tools/x.mjs"], sambung: false });
  tulisJson(d, rel, { statusline: { rantai: ["node", "x.mjs"], sambung: true } });
  assert.deepEqual(bacaRantai(d), { rantai: ["node", "x.mjs"], sambung: true });
  for (const rantai of [[], "node x.mjs", ["node", ""], ["node", 1], ["node", "a\nb"]]) {
    tulisJson(d, rel, { statusline: { rantai } });
    assert.equal(bacaRantai(d), null, JSON.stringify(rantai));
  }
});

test("jalankanRantai: stdin sama, cwd root; sambung → baris pertama, tidak → '' tetapi tetap jalan", (t) => {
  const d = folder(t);
  writeFileSync(join(d, "x.mjs"), [
    'import { readFileSync, writeFileSync } from "node:fs";',
    'const raw = readFileSync(0, "utf8");',
    'writeFileSync("jejak.txt", raw);',
    'process.stdout.write("proyek:" + JSON.parse(raw).n + "\\x1b[0m\\x07\\nbaris kedua\\n");',
  ].join("\n"));
  assert.equal(jalankanRantai({ rantai: ["node", "x.mjs"], sambung: true }, '{"n":1}', d), "proyek:1\x1b[0m");
  assert.equal(readFileSync(join(d, "jejak.txt"), "utf8"), '{"n":1}');
  assert.equal(jalankanRantai({ rantai: ["node", "x.mjs"], sambung: false }, '{"n":2}', d), "");
  assert.equal(readFileSync(join(d, "jejak.txt"), "utf8"), '{"n":2}');
});

test("jalankanRantai: perintah gagal / tidak ada → ''", (t) => {
  const d = folder(t);
  assert.equal(jalankanRantai({ rantai: ["perintah-yang-tidak-ada-xyz"], sambung: true }, "{}", d), "");
  writeFileSync(join(d, "galat.mjs"), "throw new Error('x');");
  assert.equal(jalankanRantai({ rantai: ["node", "galat.mjs"], sambung: true }, "{}", d), "");
});

test("akun: displayName, lalu email, lalu null", (t) => {
  const d = folder(t);
  assert.equal(akun(d), null);
  writeFileSync(join(d, ".claude.json"), JSON.stringify({ oauthAccount: { emailAddress: "a@b.c" } }));
  assert.equal(akun(d), "a@b.c");
  writeFileSync(join(d, ".claude.json"), JSON.stringify({ oauthAccount: { displayName: "Ani", emailAddress: "a@b.c" } }));
  assert.equal(akun(d), "Ani");
});

test("dijalankan langsung: membaca stdin dan mencetak satu baris (guard jalan di path ini)", () => {
  const r = spawnSync(process.execPath, [SKRIP], { input: JSON.stringify({ model: { display_name: "Uji" } }), encoding: "utf8", timeout: 10000 });
  assert.equal(r.status, 0);
  assert.match(polos(r.stdout), /\[Uji\] · ctx /);
  const kosong = spawnSync(process.execPath, [SKRIP], { input: "bukan json", encoding: "utf8", timeout: 10000 });
  assert.match(polos(kosong.stdout), /\[\?\]/);
});
