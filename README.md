# e-Rapor SMK: Edit Massal Guru Mapel

Ekstensi Chrome (Manifest V3) untuk admin e-Rapor SMK:

- mengganti guru pengajar banyak kelas dan mapel sekaligus, termasuk lewat CSV;
- menyimpan **peta guru** dan memulihkannya setelah tarik data Dapodik;
- mencatat dan memulihkan nama serta NIP kepala sekolah.

Ekstensi tidak mengubah kelas atau mata pelajaran, karena endpoint edit e-Rapor hanya menerima guru.

## Pasang

1. Buka `chrome://extensions`, aktifkan **Developer mode**.
2. Klik **Load unpacked**, pilih folder `extension/`.
3. Muat ulang halaman Data Pembelajaran.

Untuk dipakai di sekolah lain, ganti alamat pada `matches` di `extension/manifest.json`.

## Uji

```
pip install -r tests/requirements.txt
playwright install chromium
pytest tests
```

Uji berjalan di Chromium terhadap server tiruan dan tidak menghubungi e-Rapor asli.

## Data

Peta guru, catatan kepala sekolah, dan riwayat simpan berada di `localStorage` browser.
File cadangan peta dan CSV memuat nama guru, jadi jangan diunggah ke repo (sudah ada di `.gitignore`).
