// LAYAR LOADING (markup dan CSS kritisnya ada di index.html agar tampil sebelum bundel ini selesai diurai).
// set(fraction, label): kemajuan 0..1 dan baris tahap; done(): memudarkannya (paling cepat MIN_SHOWN ms setelah halaman dibuka) lalu menghapusnya.
// Animasinya transisi CSS pada clip-path / opacity: tetap berjalan walau thread utama sibuk mengompilasi shader.
const MIN_SHOWN = 600;
const FADE = 500;
const FACTS = [
  'Lamin adalah rumah panjang suku Dayak, dibangun di atas tiang kayu.',
  'Satu lamin dihuni banyak keluarga yang hidup berdampingan di bawah satu atap.',
  'Ukiran dan lukisan pada dinding dan tiang lamin membawa makna dan cerita leluhur.',
];

export function createLoading() {
  const root = document.getElementById('loading');
  if (!root) return { set() {}, done() {} };
  const q = (s) => root.querySelector(s);
  const fill = q('.ld-logo-fill'), bar = q('.ld-bar-fill'), pct = q('.ld-pct'), stage = q('.ld-stage'), fact = q('.ld-fact');
  const t0 = performance.now();
  let shown = 0, finished = false;
  fact.textContent = FACTS[Math.floor(Math.random() * FACTS.length)];
  const paint = (f) => {
    shown = Math.max(shown, Math.min(1, f));             // never goes backwards
    fill.style.clipPath = `inset(${((1 - shown) * 100).toFixed(1)}% 0 0 0)`;
    bar.style.transform = `scaleX(${shown.toFixed(3)})`;
    pct.textContent = `${Math.round(shown * 100)}%`;
  };
  const remove = () => { finished = true; root.remove(); document.documentElement.classList.remove('ld-active'); };
  if (new URLSearchParams(location.search).has('noload')) { remove(); return { set() {}, done() {} }; }
  return {
    set(f, label) { if (finished) return; paint(f); if (label) stage.textContent = label; },
    done() {
      if (finished) return;
      paint(1); stage.textContent = 'Siap';
      setTimeout(() => {
        root.classList.add('ld-out');
        setTimeout(remove, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FADE);
      }, Math.max(0, MIN_SHOWN - (performance.now() - t0)));
    },
  };
}
