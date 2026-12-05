# Ornamen Atap Rumah Lamin — 3D Penuh (Openwork, Dua Sisi)

Menggantikan ornamen 2D (`roof_ornaments_2d_doublesided.md`). Tiga crest bubungan dan panel horizontal depan kini
solid 3D tertutup dengan bolongan tembus dan relief ukir di kedua sisi.

## Alur (sama dengan tahap ornamen 2D)

`parts/atap/ornamen_3d_*.glb` → ditempel ke part sumber atap oleh `tools/generate/roof_ornaments_3d.mjs`
(`parts/atap/atap.glb` dan `parts/atap/atap_usei_tengah.glb`) → dirakit `build:models` → Draco + WebP.

```bash
node tools/generate/roof_ornaments_3d.mjs   # tempel (idempoten; membuang ornamen lama beserta data binernya)
npm run compress:parts                      # kompres part sumber
npm run build:models                        # rakit public/model/*.glb
```

`npm run gen:roof` memanggil tahap tempel ini otomatis (menggantikan integrasi 2D).
Membangun ulang bentuk part dari gambar sumber: `python -m pip install -r requirements_ornaments_3d.txt`
lalu `npm run gen:roof-ornaments-3d-parts` (parameter di `run_all()` pada `roof_ornaments_3d_parts.py`).

## Penempatan (koordinat lokal komponen)

| Ornamen | Komponen | Translation (m) | Ukuran | Tebal | Segitiga |
|---|---|---|---|---|---|
| Crest tengah | `atap` | `(0, 3.247, -5.00)` | 7,72 × 3,75 | 8 cm | 80 rb |
| Crest ujung kiri | `atap` | `(-13.848, 3.136, -5.00)` | 4,13 × 3,24 | 8 cm | 60 rb |
| Crest ujung kanan | `atap` | `(13.848, 3.136, -5.00)` | 4,13 × 3,24 | 8 cm | 60 rb |
| Panel depan | `atap_usei_tengah` | `(0, 0.14, 7.50)` | 15,70 × 0,90 (3 modul, 1 mesh) | 6 cm | 50 rb × 3 |

- Crest dipusatkan di garis bubungan z = -5,00 (versi 2D di -4,68). Titik terendah tertanam 3 cm ke tutup bubungan
  (puncak tutup y = 3,309; versi 2D di y = 3,46 melayang sekitar 15 cm). Tepi luar crest ujung tepat di x = ±15,90.
  Translasi crest dihitung otomatis dari bounds mesh (`RIDGE_TOP_Y`, `SINK`, `RIDGE_END_X` di `roof_ornaments_3d.mjs`);
  ubah `RIDGE_TOP_Y` bila profil bubungan berubah.
- Panel depan memakai bidang yang sama dengan panel 2D yang sudah disetujui.

## Konstruksi

1. Gambar sumber diklasifikasi per warna: cokelat (latar/outline), emas, krem, merah.
2. Solid = potongan emas/krem/merah ditambah rim outline; celah sempit ditutup menjadi jembatan kayu; area cokelat yang
   lebar tetap bolong tembus. Pulau terpisah disambung jembatan tipis sehingga menjadi satu badan.
3. Relief timbul di kedua sisi (emas tertinggi, krem 60%, merah 35%), alas 5 cm (panel 4 cm), tepi membulat 1 cm.
4. Mesh dari marching cubes, didesimasi; material PBR putih/kuning, tekstur resolusi asli gambar.
5. Crest kanan = cermin crest kiri. Panel depan = satu mesh modul yang di-instance 3 kali.
6. Goresan krem melayang pada gambar `02` (artefak sumber) dibuang.

Dari belakang, motif tampil sebagai bayangan cermin dari depan, seperti papan ukir dua sisi.

## Anggaran performa

Ornamen menambah sekitar 350 rb segitiga yang dirender (crest 200 rb + panel 3 × 50 rb) dan ukuran `atap.glb`
naik dari 1,9 MB menjadi 2,6 MB. Untuk menurunkan: kecilkan `target_faces` pada `run_all()`
(argumen terakhir `build(...)`), lalu jalankan ulang part dan tahap tempel.
