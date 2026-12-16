# PROGRESS — e-Rapor Edit Massal Guru

## Status saat ini
- Versi ekstensi: 1.2.0 (`extension/manifest.json`). Semua fitur simpan lolos di server tiruan; **belum** dibuktikan di e-Rapor asli maupun setelah tarik Dapodik sungguhan.
- Fase aktif: 0 — penyiapan Mode Tim (studio-kit 0.4.0) selesai dipasang & disesuaikan, belum di-commit.
- Task berikutnya:
  1. Commit pertama (repo baru `git init`, branch `main`, belum ada remote) — menunggu izin CEO.
  2. Jalankan `triase.mjs` setelah commit pertama (butuh `HEAD`) untuk memastikan pemicu `uji.config.json` bekerja.
  3. Onboarding vault Second Brain (catatan proyek, pengetahuan, Proyek Aktif, "Dipakai di" Studio Kit, bagian `## Second Brain` di `CLAUDE.md`).
  4. Uji di e-Rapor sekolah yang asli (kunci `ERAPOR-ASLI`, hanya CEO).
- Menunggu user/CEO: izin commit; keputusan lokasi worktree (`../worktrees`); izin lanjut onboarding vault.

## Catatan handoff aktif
- Studio-kit: jabatan cto, frontend-engineer (`extension/**`, `README.md`), qa-engineer (`tests/**`), security-engineer (`tests/test_keamanan*.py`, `docs/SECURITY*.md`), code-reviewer. Data sekolah (`peta_guru_*.json`, CSV guru) masuk `terlarang` di `wilayah.json`.
- Tanpa port & DB (`studio.config.json`: `port: {}`, `db: null`); uji = `pytest tests` dengan server tiruan lewat `ctx.route`, aman paralel antar-meja.
- Pemicu triase khas: `TULIS-SERVER` (kritis → T3), `PETA-GURU`, `MANIFEST`, `DOM-HTML` (tinggi).
- Berkas kit memakai CRLF; saat mengedit lewat skrip, normalkan baris dulu.
- Uji perkakas kit: 97/97 lulus; `meja.mjs buka --dry-run` mencetak slot 1, `feat/coba`, worktree `../worktrees/coba`.

## Log (terbaru di atas)
| Tanggal | Fase.Task | Status | Ringkasan (+ laporan uji) | Commit |
|---|---|---|---|---|
| 2026-12-16 | 0.1 | selesai | `git init -b main`; studio-kit 0.4.0 dipasang (5 jabatan) & semua penanda SESUAIKAN diisi (wilayah, uji.config, jabatan, referensi uji, PAPAN, SOP §5). Uji perkakas 97/97 lulus; kode ekstensi & tes produk tidak diubah. | belum |
