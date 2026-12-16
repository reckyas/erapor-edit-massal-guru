# PROGRESS — e-Rapor Edit Massal Guru

## Status saat ini
- Versi ekstensi: 1.2.0 (`extension/manifest.json`). Semua fitur simpan lolos di server tiruan; **belum** dibuktikan di e-Rapor asli maupun setelah tarik Dapodik sungguhan.
- Fase aktif: 0 — penyiapan selesai: studio-kit 0.4.0 di-commit (`426e734`), onboarding vault Second Brain selesai.
- Task berikutnya:
  1. Uji di e-Rapor sekolah yang asli (kunci `ERAPOR-ASLI`, hanya CEO).
- Menunggu user/CEO: keputusan lokasi worktree (`../worktrees`); perlu tidaknya remote GitHub.

## Catatan handoff aktif
- Studio-kit: jabatan cto, frontend-engineer (`extension/**`, `README.md`), qa-engineer (`tests/**`), security-engineer (`tests/test_keamanan*.py`, `docs/SECURITY*.md`), code-reviewer. Data sekolah (`peta_guru_*.json`, CSV guru) masuk `terlarang` di `wilayah.json`.
- Tanpa port & DB (`studio.config.json`: `port: {}`, `db: null`); uji = `pytest tests` dengan server tiruan lewat `ctx.route`, aman paralel antar-meja.
- Pemicu triase khas: `TULIS-SERVER` (kritis → T3), `PETA-GURU`, `MANIFEST`, `DOM-HTML` (tinggi).
- Berkas kit memakai CRLF; saat mengedit lewat skrip, normalkan baris dulu.
- Uji perkakas kit: 97/97 lulus; `meja.mjs buka --dry-run` mencetak slot 1, `feat/coba`, worktree `../worktrees/coba`.

## Log (terbaru di atas)
| Tanggal | Fase.Task | Status | Ringkasan (+ laporan uji) | Commit |
|---|---|---|---|---|
| 2026-12-16 | 0.2 | selesai | Onboarding vault: catatan proyek + Arsitektur + Setup Lokal di Second Brain, baris Proyek Aktif & Studio Kit, bagian `## Second Brain` di CLAUDE.md. Triase berjalan setelah commit pertama. | belum |
| 2026-12-16 | 0.1 | selesai | `git init -b main`; studio-kit 0.4.0 dipasang (5 jabatan) & semua penanda SESUAIKAN diisi (wilayah, uji.config, jabatan, referensi uji, PAPAN, SOP §5). Uji perkakas 97/97 lulus; kode ekstensi & tes produk tidak diubah. | 426e734 |
