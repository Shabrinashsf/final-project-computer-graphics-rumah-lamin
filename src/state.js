// Status bersama seluruh aplikasi: beberapa bendera sederhana yang dibaca banyak modul.
//
//   ready        true setelah rumah selesai dimuat dan semua shader terkompilasi (src/viewer/loader.js).
//                Sebelum itu loop render tidak menggambar apa pun.
//   needsRender  true kalau ada yang berubah dan layar harus digambar ulang. Loop render menggambar sekali
//                lalu mengembalikannya ke false. Adegan yang diam tidak memakai GPU sama sekali.
//   walking      true saat mode jalan (tekan F); false saat mode orbit.
//   perspective  'fpp' | 'tpp' | 'spectator': sudut pandang saat berjalan.
export const state = { ready: false, needsRender: true, walking: false, perspective: 'fpp' };

// Panggil ini setiap kali sesuatu berubah di layar (opsi, ukuran jendela, mode, ...).
export const redraw = () => { state.needsRender = true; };
