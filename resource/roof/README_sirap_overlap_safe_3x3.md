# Prototipe historis sirap 3D clipped — 3 × 3

Ini adalah patch uji historis dengan metode polygon clipping dan bukan lagi metode produksi. Metode produksi terbaru menggunakan susunan stacked-step 24 mm; lihat `docs/design/roof_sirap_full_update.md`.

## File

- `sirap_overlap_safe_3x3.glb`: sembilan keping sirap solid yang dapat dipilih sendiri-sendiri ditambah satu backing board.
- `docs/design/images/sirap_overlap_safe_3x3.png`: preview tampak isometrik.
- `docs/design/sirap_overlap_safe_test.md`: hasil validasi geometri.
- `tools/generate/roof_shingle_overlap_safe_test.py`: generator prototype.

## Metode

1. Setiap keping dibuat sebagai solid tertutup dengan ketebalan 14 mm dan chamfer fisik 1,8 mm.
2. Susunan kursus dibuat berselang-seling dengan pitch horizontal 0,765 m.
3. Area keping bawah yang tertutup kursus berikutnya dipotong secara geometris (polygon clipping). Geometri yang tersembunyi tidak dibiarkan berada di dalam volume keping atas.
4. Celah kecil 1,5 mm di area overlap dan 5 mm antar-keping dalam satu kursus disediakan agar permukaan tidak coplanar atau saling menembus.
5. Satu backing board kayu gelap berada 2 mm di bawah permukaan belakang sirap, sehingga celah kecil tidak memperlihatkan langit.
6. Empat tekstur kayu ulin yang sudah disetujui tetap digunakan.

## Validasi

- Area interseksi maksimum antar-footprint tampak: 0 m².
- Semua sembilan keping dan backing telah diuji sebagai closed/watertight meshes dan winding konsisten setelah posisi vertex disatukan untuk pemeriksaan topologi. Split vertex normal/UV pada GLB tetap dipertahankan untuk shading.
- Ini membuktikan geometri patch uji yang dihasilkan, bukan hasil render browser atau validasi seluruh atap.

## Menjalankan ulang

Pasang Python 3 dan dependensi opsional dari root proyek:

```bash
pip install -r requirements_roof_overlap_test.txt
npm run gen:roof-overlap-test
```

Generator hanya menulis GLB prototype, preview, dan laporan; ia tidak memodifikasi geometri atap produksi.
