# Sistem Atap Sirap 3D Modular — Stacked Step 24 mm

## Tujuan

Menutup seluruh bidang atap dengan keping sirap kayu Ulin yang merupakan geometri 3D solid. Sistem produksi sekarang mengikuti prototipe 3×3 yang disetujui: baris sirap yang lebih dekat bubungan dinaikkan sehingga tampak membentuk undakan kecil dari samping.

## Spesifikasi satu keping

- Ukuran nominal: lebar 0,76 m × panjang utama 0,62 m, ditambah profil scallop bawah.
- Kedalaman scallop: 0,105 m.
- Ketebalan solid: 0,018 m (18 mm).
- Bevel fisik perimeter: 0,0018 m (1,8 mm).
- Empat Base Color kayu Ulin 512×512 px: natural, hangat, tua, dan madu.
- Material PBR: metallic 0,0; roughness 0,87.

## Pola susunan

- Jarak kursus sepanjang bidang miring: nominal 0,36 m; generator menyesuaikan jarak secara merata agar baris pertama dan terakhir mengisi panjang bidang.
- Setiap kursus dinaikkan 0,024 m (24 mm) sepanjang normal bidang atap.
- Karena sirap tebalnya 18 mm, terdapat celah 6 mm di area lap antarkursus. Celah ini diisi shim/penyangga tersembunyi agar kursus atas benar-benar tertopang.
- Jarak pusat antarkeping dalam satu kursus: 0,765 m untuk sirap 0,760 m (reveal nominal 5 mm).
- Kursus berselang-seling dengan stagger 50% (0,3825 m), sehingga sambungan vertikal tidak membentuk garis lurus.
- Footprint scallop tiap keping dipertahankan utuh; bagian overlap tidak dipotong. Ketinggian kursus yang berbeda membentuk tumpukan fisik seperti undakan.

## Backing dan penopang

- Bagian kursus yang tidak ditutupi kursus sebelumnya ditopang oleh backing bertingkat di belakang sirap.
- Area overlap ditopang shim tersembunyi. Jika pada bidang pendek satu kursus beririsan dengan kursus yang lebih jauh, generator memilih kursus bawah tertinggi yang benar-benar berada di bawah area tersebut sebagai titik dukung.
- Backing berada 1 mm di belakang underside kursus; backing memakai material kayu gelap yang sama dengan trim.
- Penutup bubungan disesuaikan dengan elevasi kursus paling atas. Eave/fascia tetap pada elevasi awal.

## Pembagian komponen atap

1. Atap utama (`atap`) terdiri dari dua bidang pelana.
2. Atap Atang (`atap_atang`) tetap sebagai aset belakang terpisah.
3. Atap Usei tetap mengikuti tiga gable proyek: `atap_usei_kiri`, `atap_usei_tengah`, dan `atap_usei_kanan`. Modul sisi dipakai dua kali; modul tengah memiliki bubungan lebih tinggi.

## Dampak elevasi kursus

Elevasi kursus bersifat kumulatif sepanjang bidang miring. Atap utama memiliki 17 kursus (kenaikan maksimum dari kursus eave ke kursus bubungan 384 mm). Atang dan bidang Usei memiliki 11 kursus (kenaikan maksimum 240 mm). Balok penutup bubungan dinaikkan/diperlebar untuk bertemu tepi kursus atas. Ini adalah konsekuensi visual dari susunan stacked-step yang disetujui dan perlu dilihat kembali pada viewer proyek.

## Generator dan build

- Generator: `tools/generate/roof_tiles.py`.
- Wrapper: `tools/generate/roof_tiles.mjs`.
- Jalankan seluruh komponen: `npm run gen:roof` (membuat source GLB, memasang ornamen ke file komponen atap, lalu merakit `public/model/atap.glb` memakai anchor dari manifest terkini).
- Jalankan hanya satu komponen untuk iterasi: `python tools/generate/roof_tiles.py atap`, `atap_atang`, `atap_usei_sisi`, atau `atap_usei_tengah`.
- Source parts: `parts/atap/`; model runtime: `public/model/atap.glb`; modul reusable: `resource/roof/sirap_modul_3d.glb`. Ornamen 2D double-sided disimpan di dalam source component GLB agar `npm run build:models` dan pengujian menghasilkan model yang sama.

Empat aset ornamen 2D double-sided (crest tengah, crest ujung kiri/kanan, dan panel depan tiga pengulangan) terintegrasi ke source component `atap` dan `atap_usei_tengah`. Lisplang bermotif belum menjadi bagian dari generator ini.

## Optimasi untuk web

Versi awal atap = 1,05 juta segitiga dan 75 MB. Sekarang 0,36 juta segitiga (-66%) dan 13,8 MB (-82%).

- Bevel 1,8 mm dimatikan (`BEVEL_WIDTH = 0`): tidak terlihat dari viewer, tetapi memakan ±40% segitiga.
- Kurva scallop disampel 3 titik per segmen (`SCALLOP_STEPS`), dulu 5.
- Backing dan shim yang tersembunyi di belakang sirap memakai outline yang disederhanakan 10 mm (`BACKING_SIMPLIFY`).
- `public/model/atap.glb` dikompresi lossless dengan `EXT_meshopt_compression` (`tools/lib/glb-compress.mjs`, otomatis untuk area > 4 MB di `npm run build:models` dan `npm run gen:roof`). Viewer memakai `MeshoptDecoder` di `src/viewer/assemble.js`.
- Source `parts/atap/*.glb` tetap tidak terkompresi supaya bisa dirakit ulang oleh `glb-merge`.
