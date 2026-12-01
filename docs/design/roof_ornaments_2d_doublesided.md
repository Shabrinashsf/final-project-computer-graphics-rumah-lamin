# Ornamen Atap Rumah Lamin — Double-Sided 2D

## Penempatan aktif

| Aset | Parent | Translation lokal (m) | Ukuran plane (m) |
|---|---|---:|---:|
| Crest tengah belakang | `atap` | `(0.00, 3.46, -4.68)` | `7.80 × 3.911` |
| Crest ujung kiri belakang | `atap` | `(-13.70, 3.46, -4.68)` | `4.40 × 3.485` |
| Crest ujung kanan belakang | `atap` | `(13.70, 3.46, -4.68)` | `4.40 × 3.485` |
| Panel horizontal depan | `atap_usei_tengah` | `(0.00, 0.14, 7.50)` | `3.40 × 0.588` |

## Perubahan terbaru

- Dua crest kecil di bagian depan/Usei tengah telah dihapus.
- Satu panel ornamen horizontal dipasang pada muka depan kanopi/Usei tengah.
- Dua crest ujung belakang diperbesar menjadi 4.40 m; tepi luarnya tepat sejajar dengan ujung bubungan utama X = ±15.90 m.
- Crest tengah belakang diperbesar 50% dari 5.20 m menjadi 7.80 m.

## Struktur

- Satu plane per ornamen, empat vertex, dua segitiga.
- Material glTF `doubleSided: true` dan `alphaMode: BLEND`.
- Tekstur PNG tertanam di GLB.
- Tidak ada plane depan-belakang duplikat.
- Panel horizontal depan berada pada bidang XY, normal menghadap +Z (arah depan bangunan).

## Regenerasi

```bash
npm run gen:roof-ornaments-2d
```

Atau bangun ulang atap dari komponen:

```bash
node tools/build-roof-model.mjs
```

Lihat `ornament_front_and_ridge_adjustment.md` dan `validation_ornamen_front_replacement.json` untuk detail serta hasil pemeriksaan.
