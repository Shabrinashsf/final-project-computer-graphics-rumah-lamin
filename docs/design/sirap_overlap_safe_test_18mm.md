# Prototipe Sirap 3D — susunan 3 × 3

## Model
- File GLB: `resource/roof/sirap_overlap_safe_3x3_18mm.glb` (1,329,356 bytes)
- 9 keping sirap solid yang dapat dipilih terpisah; 1 mesh backing di bawahnya.
- Geometri atap miring 30° untuk uji susunan.
- Ukuran nominal keping: 0.760 × 0.620 m.
- Tebal sirap: 18 mm (0.018 m); jarak kursus: 0.360 m.
- Jarak antar-kolom: 0.765 m; reveal samping nominal 0.005 m.
- Clearance potongan antar-kursus: 1.5 mm.
- Pergeseran normal per kursus: 1.5 mm.

## Pemeriksaan interseksi footprint
- Luas interseksi maksimum pasangan area sirap terlihat: 0.000000000000 m².
- Status: **PASS** jika nilai maksimum ≤ 1e-9 m².
- Bagian sirap bawah yang tertutup kursus berikutnya dipotong, bukan dibiarkan berada di dalam volume sirap atas.
- Sambungan dan celah kecil ditutup secara visual oleh backing kayu gelap yang terletak di bawah sirap.

## Pemeriksaan mesh
- Trimesh watertight / winding (vertex posisi disatukan untuk validasi topologi, UV/normal tetap terpisah di GLB): `[('SIRAP_R1_C1_ULIN_1', True, True, 578), ('SIRAP_R1_C2_ULIN_2', True, True, 724), ('SIRAP_R1_C3_ULIN_3', True, True, 724), ('SIRAP_R2_C1_ULIN_3', True, True, 724), ('SIRAP_R2_C2_ULIN_4', True, True, 724), ('SIRAP_R2_C3_ULIN_1', True, True, 578), ('SIRAP_R3_C1_ULIN_1', True, True, 198), ('SIRAP_R3_C2_ULIN_2', True, True, 198), ('SIRAP_R3_C3_ULIN_3', True, True, 198), ('BACKING_PAPAN_DASAR', True, True, 20)]`

## Batas prototipe
- Ini hanya patch uji 3 × 3, bukan regenerasi atap penuh.
- Bevel fisik: 1.8 mm pada perimeter atas tiap sirap.
- Tidak mengubah tekstur yang disetujui; memakai empat tekstur Ulin yang sama.
- Jika visualnya disetujui, metode clipping ini dapat dipindahkan ke generator produksi dan diterapkan ke seluruh roof slope.
