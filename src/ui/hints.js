// Teks bantuan di bawah bilah pengunjung (kontrol tiap mode, hilang sendiri setelah beberapa detik)
// dan pemberitahuan singkat di bawah layar ("toast", mis. kualitas diturunkan).
// Hanya UI HTML; tidak ada Three.js di sini.
const MODE_TEXT = {
  orbit: 'Seret untuk memutar · klik benda untuk info · F: jalan',
  fpp: 'Klik untuk melihat sekitar · WASD jalan · Shift lari · Spasi lompat · E info · V perspektif · F orbit · Esc menu',
  tpp: 'Klik, lalu mouse memutar kamera · WASD jalan · Shift lari · Spasi lompat · E info · V perspektif · F orbit',
  spectator: 'Klik untuk melihat sekitar · WASD terbang · Spasi naik · Q turun · Shift cepat · V perspektif · F orbit',
};
const MODE_TEXT_TOUCH = {
  orbit: 'Seret untuk memutar · cubit untuk zoom · ketuk penanda untuk info',
  fpp: 'Stik untuk jalan · seret layar untuk melihat · ketuk penanda untuk info',
  tpp: 'Stik untuk jalan · seret layar untuk memutar kamera · ketuk penanda untuk info',
  spectator: 'Stik untuk terbang · Lompat untuk naik · seret layar untuk melihat',
};

// modeInfo: elemen teks bantuan; helpBtn: tombol "?"; toastEl: elemen pemberitahuan; isTouch(): layar sentuh?
export function createHints({ modeInfo, helpBtn, toastEl, isTouch }) {
  let helpTimer = 0, helpText = '', toastTimer = 0;

  function hideHelp() {
    clearTimeout(helpTimer);
    modeInfo.classList.add('is-faded');
    helpBtn?.setAttribute('aria-pressed', 'false');
  }
  function showHelp(text = helpText, ms = 12000) {
    helpText = text;
    modeInfo.textContent = text;
    modeInfo.classList.remove('is-faded');
    helpBtn?.setAttribute('aria-pressed', 'true');
    clearTimeout(helpTimer);
    helpTimer = setTimeout(hideHelp, ms);   // hilang setelah beberapa saat; ganti mode atau tombol ? memunculkannya lagi
  }
  const toggleHelp = () => (modeInfo.classList.contains('is-faded') ? showHelp(helpText, 30000) : hideHelp());
  helpBtn?.addEventListener('click', () => { toggleHelp(); helpBtn.blur(); });

  return {
    showHelp, hideHelp, toggleHelp,
    showModeHelp: (mode) => showHelp((isTouch() ? MODE_TEXT_TOUCH : MODE_TEXT)[mode]),
    isShown: () => !modeInfo.classList.contains('is-faded'),
    toast(text, ms = 7000) {
      toastEl.textContent = text; toastEl.hidden = false;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
    },
  };
}
