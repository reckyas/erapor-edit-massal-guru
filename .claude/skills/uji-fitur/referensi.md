# Referensi uji fitur — e-Rapor Edit Massal Guru

> Berkas ini **milik proyek** (tidak ditimpa pembaruan studio-kit). Isi perintah nyata proyek di tiap blok;
> blok yang belum punya perkakas ditulis "belum ada — <rencana>" agar tidak dianggap lulus diam-diam.

## Uji dasar (T1+)
| Paket | Lint / tipe | Test | Build |
|---|---|---|---|
| `extension/` | `node --check extension/content.js` · `node --check extension/kepsek.js` | `pytest tests` | tidak ada (dimuat langsung lewat Load unpacked) |
| `tests/` | — | `pytest tests` | — |

## Blok keamanan
| Blok | Isi | Perintah di proyek ini |
|---|---|---|
| K1 | Suite serangan yang sudah ada | `pytest tests` (belum ada `tests/test_keamanan*.py` khusus — rencana: XSS lewat CSV/cadangan peta) |
| K2 | Test serangan baru + uji mutasi | lihat "Serangan minimum" di bawah |
| K3 | Pindai rahasia & audit dependensi | `git ls-files | grep -Ei 'peta_guru_|data_pembelajaran_guru|\.csv$'` harus kosong · `gitleaks detect` bila terpasang · tanpa dependensi runtime (tidak ada audit npm) |
| K4 | Header keamanan / CSP / TLS / kontainer | tinjau `manifest.json`: `matches` sesempit mungkin, tanpa `permissions` tambahan; tidak ada `innerHTML` untuk data halaman (`grep -n innerHTML extension/`) |

### Serangan minimum per permukaan baru (K2)
| Permukaan | Wajib diuji |
|---|---|
| Endpoint / socket | tanpa login → ditolak · peran lebih rendah → ditolak · **milik pengguna/tenant lain → ditolak** · masukan tak sah → 4xx, bukan 5xx |
| Unggahan | ukuran di atas batas → ditolak · tipe palsu → ditolak · nama berkas berbahaya dinetralkan |
| Data rahasia | tidak muncul di respons, log, atau galat · tidak bocor sebelum waktunya |
| Publik tanpa login | pembatas laju aktif · batas ukuran body |

**Uji mutasi**: untuk setiap penjaga baru, hapus/lemahkan penjaganya sementara → minimal satu test harus gagal → kembalikan. Catat di laporan: "mutasi: <apa> → <n> gagal ✅".

## Blok performa
| Blok | Isi | Perintah di proyek ini |
|---|---|---|
| P1 | EXPLAIN query jalur yang berubah; tidak ada pemindaian penuh tabel besar | tidak berlaku (tanpa DB) |
| P2 | Uji beban jalur panas (mis. k6), dibandingkan baseline | tidak berlaku; jaga `JEDA` antar-simpan (250 ms) & `MAX_GAGAL` agar server sekolah tidak terbebani |
| P3 | Batas ukuran masukan & waktu respons | CSV/cadangan peta besar tidak membekukan tab; timeout `post` 30 dtk |

### Baseline performa
Belum ada baseline (belum ada putaran T3). Regresi > 20 % = bug.
| Skenario | Beban | p95 | Galat | Tanggal |
|---|---|---|---|---|
| — | — | — | — | — |
