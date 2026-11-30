# Panel Ornamen Depan — 3 Modul Motif Full Width

## Perubahan

- Lebar panel dipertahankan **15,70 m**, sama dengan batas kiri-kanan komponen `atap_usei_tengah` (X = -7,85 hingga +7,85 m).
- Pengulangan motif dikurangi dari **5 menjadi 3 kali**.
- Satu motif kini mengisi sekitar **5,233 m** lebar panel, atau 66,7% lebih besar daripada versi 5 pengulangan (sekitar 3,14 m per motif).
- Motif sumber tidak diregangkan; UV U=0…3 menggunakan sampler glTF `REPEAT`.
- Tinggi panel mengikuti rasio gambar dan jumlah pengulangan menjadi sekitar **0,905 m**.
- Posisi lokal tetap `(0.00, 0.14, 7.50)`; panel tetap berada pada muka depan atap Usei tengah.
- Material tetap `doubleSided = true` dan hanya menggunakan satu plane.

## Hal yang tidak diubah

- Geometri sirap 18 mm dan kenaikan course 24 mm.
- Lima root instance atap dan semua matriks pemasangannya.
- Crest tengah serta crest ujung di bubungan utama.
- Geometri rangka, backing, dan lis tepi.

## Validasi

- Lebar panel: 15,70 m, sama dengan lebar komponen muka depan.
- UV maksimum U: 3.0; sampler S: REPEAT.
- Satu node ornamen depan, satu plane, material double-sided.
- Lima root instance atap identik dengan model sebelumnya.
