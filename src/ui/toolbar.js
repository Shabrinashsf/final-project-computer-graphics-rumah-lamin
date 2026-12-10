// Tombol bilah atas yang sederhana: "Pandangan awal" dan "Layar penuh". Hanya UI HTML.
import { redraw } from '../state.js';

const $ = (id) => document.getElementById(id);

export function toggleFullscreen() {
  if (!document.fullscreenEnabled) return;
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {});
}

// goHome: fungsi yang mengembalikan kamera orbit ke pandangan awal (didefinisikan di main.js)
export function bindToolbar({ goHome }) {
  $('ui-btn-home').addEventListener('click', (e) => { goHome(); e.currentTarget.blur(); });
  const fullBtn = $('ui-btn-full');
  if (document.fullscreenEnabled) {
    fullBtn.hidden = false;
    fullBtn.addEventListener('click', () => { toggleFullscreen(); fullBtn.blur(); });
    document.addEventListener('fullscreenchange', () => { fullBtn.setAttribute('aria-pressed', String(!!document.fullscreenElement)); redraw(); });
  }
}
