# Sampel warna sirap ulin 3D — 4 keping

Sampel ini dibuat untuk mengevaluasi warna dan tekstur material. Empat tekstur yang disetujui di sini juga dipakai oleh generator produksi untuk seluruh permukaan atap.

## Isi
- `sirap_warna_sample_4pcs.glb`: empat keping sirap 3D solid, masing-masing objek dan material terpisah; seluruh tekstur tertanam di dalam GLB.
- `sirap_ulin_sample_textures/`: empat gambar Base Color 512 × 512 px yang digunakan oleh tiap keping.
- `public/textures/atap/sirap_ulin_woodgrain_sample.png`: lembar kontak tekstur empat variasi warna.
- `docs/design/images/sirap_4pcs_color_sample.png`: preview visual susunan 2 × 2.
- `tools/generate/roof_shingle_color_sample.py`: skrip untuk menghasilkan ulang sampel empat keping.
- `tools/generate/roof_tiles.py`: generator produksi yang menerapkan empat tekstur Base Color tersebut ke seluruh sirap atap utama, Atang, serta bidang-bidang Usei.

## Karakter material
- Keluarga warna: cokelat ulin natural, cokelat hangat, cokelat tua, dan cokelat madu.
- Detail: serat kayu memanjang, variasi rona lembut, guratan halus, dan knot kayu yang tidak dominan.
- Roughness glTF: 0.87; metallic: 0.0.
- Sampel geometri warna awal memakai ketebalan historis 0.045 m; spesifikasi produksi terkini adalah lebar 0.76 m, panjang utama 0.62 m ditambah scallop bawah, dan tebal 0.018 m (18 mm).
- Sistem produksi terkini menaikkan setiap kursus 0.024 m (24 mm) sepanjang normal atap, dengan shim 6 mm tersembunyi di area lap untuk membentuk undakan.

## Membuka di Blender
1. Buka Blender.
2. Pilih `File > Import > glTF 2.0`.
3. Pilih `sirap_warna_sample_4pcs.glb`.
4. Periksa material di Material Preview atau Rendered View. Tekstur sudah tertanam di file GLB.

## Membuat ulang sampel
Dari root proyek jalankan:

```bash
npm run gen:roof-sample
```

Atau:

```bash
python3 tools/generate/roof_shingle_color_sample.py
```

**Penting:** skrip sampel tetap hanya menulis aset uji 4 keping. Untuk menerapkan ulang material ke seluruh atap, jalankan `npm run gen:roof` lalu `npm run build:models`. Geometri atap produksi tetap sama; yang berubah adalah material Base Color sirap.
