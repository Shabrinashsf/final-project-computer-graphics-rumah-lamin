# Penyesuaian Ornamen Bubungan dan Ornamen Horizontal Depan

## Tujuan perubahan

- Mengganti dua crest kecil yang sebelumnya dipasang pada bubungan Usei tengah dengan satu panel ornamen horizontal di bidang muka depan kanopi/Usei tengah.
- Memperbesar dua crest ujung atap utama dan menempatkan batas luar masing-masing tepat pada ujung bubungan.
- Memperbesar crest tengah belakang sebesar 50% dari lebar sebelumnya.
- Mempertahankan seluruh geometri sirap, material kayu, dan transformasi root assembly.

## Hasil konfigurasi

| Ornamen | Parent | Translation lokal (m) | Ukuran plane (lebar × tinggi) | Catatan |
|---|---|---:|---:|---|
| Crest tengah belakang | `atap` | `(0.00, 3.46, -4.68)` | `7.80 × 3.911` | Lebar 5.20 m → 7.80 m (+50%) |
| Crest ujung kiri belakang | `atap` | `(-13.70, 3.46, -4.68)` | `4.40 × 3.485` | Batas luar X = -15.90 m, sejajar ujung bubungan |
| Crest ujung kanan belakang | `atap` | `(13.70, 3.46, -4.68)` | `4.40 × 3.485` | Batas luar X = +15.90 m, sejajar ujung bubungan |
| Panel horizontal depan | `atap_usei_tengah` | `(0.00, 0.14, 7.50)` | `3.40 × 0.588` | Satu panel terpusat pada muka depan; menggantikan dua crest kecil |

## Sistem koordinat dan orientasi

- Komponen atap memakai X = lebar, Y = vertikal, Z = kedalaman.
- Crest belakang memakai bidang XY pada bidang bubungan utama.
- Panel depan memakai bidang XY dengan normal +Z, sehingga menghadap keluar ke arah depan bangunan.
- Panel depan berada 0.04 m di depan batas geometri lokal Usei tengah (Z = 7.46 m). Dasar panel berada pada Y = 0.14 m, sejajar dengan batas atas balok tepi depan.
- Semua motif menggunakan satu plane dan material glTF `doubleSided: true`; tidak ada plane depan-belakang duplikat.

## Yang dihapus

- `Ornamen_Atap_Kecil_Kiri`
- `Ornamen_Atap_Kecil_Kanan`

Kedua crest kecil di bubungan Usei tengah tidak lagi diintegrasikan. Sebagai gantinya hanya ada satu `Ornamen_Depan_Horizontal`.

## Yang dipertahankan

- Root instance atap: `atap`, `atap_atang`, `atap_usei_kiri`, `atap_usei_tengah`, `atap_usei_kanan`.
- Matriks pemasangan seluruh root instance.
- Geometri sirap 18 mm dan kenaikan course 24 mm.
- Tekstur kayu Ulin, backing, rangka, dan geometri balok tepi/bubungan.
- Tiga motif crest belakang tetap menggunakan PNG sumber masing-masing.

## Cara regenerasi

```bash
npm run gen:roof-ornaments-2d
```

Atau bangun ulang model atap dari komponen:

```bash
node tools/build-roof-model.mjs
```

Source gambar panel horizontal berada di `resource/roof/ornament_source/Ornamen_Depan_Horizontal.png`.
