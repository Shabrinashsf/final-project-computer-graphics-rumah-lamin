// PENGATUR KUALITAS OTOMATIS (governor). Viewer tak tahu secepat apa GPU pengunjung, jadi ia memantau selang waktu
// antar frame yang digambar; bila rata-ratanya terlalu lama, kualitas diturunkan satu langkah per jendela waktu,
// menurut urutan `steps` (penghematan terbesar dulu). Ia tidak pernah naik lagi: pengunjung bisa menyalakannya kembali.
// Langkah-langkahnya didefinisikan di quality.js.
//
// steps: [{ name, applicable(): boolean, apply(): void }]
// tick(ms) dipanggil dengan selang sejak frame yang digambar sebelumnya, hanya saat adegan digambar terus
// (orbit, jalan). Mengembalikan { step, avg } bila satu langkah diterapkan.
export function createGovernor(steps, { slowMs = 33, window = 60, warmup = 180, ignoreAbove = 250 } = {}) {
  let frames = 0, acc = 0, n = 0, next = 0;
  return {
    tick(ms) {
      frames++;
      if (frames < warmup || ms > ignoreAbove) return null;   // start-up (shader compile) and one-off hitches do not count
      acc += ms; n++;
      if (n < window) return null;
      const avg = acc / n;
      acc = 0; n = 0;
      if (avg <= slowMs) return null;
      while (next < steps.length) {
        const st = steps[next++];
        if (st.applicable()) { st.apply(); return { step: st.name, avg }; }
      }
      return null;
    },
    // Start counting again (after a mode switch or a settings change that needs a few frames to settle)
    reset() { frames = 0; acc = 0; n = 0; },
  };
}
