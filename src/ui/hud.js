// ANTARMUKA PENGUNJUNG di sekitar tampilan 3D: bilah ringkas (mode, Malam, Lampu, Info, ⚙), panel pengaturan, dan
// bagian pengembang. Ia memegang pengaturan (settings.js: disimpan di localStorage) dan meneruskan tiap perubahan ke viewer
// lewat onApply(settings, key) (key: pengaturan yang berubah, atau null untuk "semuanya": start-up dan reset).
// Markup-nya ada di index.html; file ini menghubungkannya.
import { DEFAULTS, applyChange, loadSettings, saveSettings, TEXT_SCALE } from './settings.js';
import { createSettingsPanel } from './settings-panel.js';

const $ = (id) => document.getElementById(id);

// info: the info system (info.js), or null until it exists; params: URLSearchParams.
//   ?dev=1      shows the developer section, open (not stored)
//   ?ui=settings opens the settings panel at start (screenshots)
export function createHud({ storage = globalThis.localStorage, params = new URLSearchParams(), onApply = () => {}, getInfo = () => null }) {
  let settings = loadSettings(storage);
  const devForced = params.get('dev') === '1' || params.get('dev') === '';
  const devEl = $('ui-dev');
  const infoBtn = $('ui-btn-info');
  const gearBtn = $('ui-btn-settings');
  const lampShadowsInput = $('opt-lamp-shadows');

  const panel = createSettingsPanel({
    host: $('ui-settings'),
    get: () => settings,
    onChange: (key, value) => set(key, value),
    onReset: () => { settings = { ...DEFAULTS }; saveSettings(storage, settings); applyAll(null); panel.refresh(); },
    onClose: () => panel.hide(),
    lampShadowsInput,
  });

  function set(key, value) {
    const next = applyChange(settings, key, value);
    if (next === settings) return;
    settings = next;
    saveSettings(storage, settings);
    applyAll(key);
    if (key === 'quality' || key === 'developer') panel.refresh();
  }

  function applyAll(key) {
    const root = document.documentElement;
    root.style.setProperty('--ui-scale', String(TEXT_SCALE[settings.textSize] ?? 1));
    if (devEl) {
      const show = devForced || settings.developer;
      devEl.hidden = !show;
      if (devForced && key === null) devEl.open = true;
    }
    if (infoBtn) {
      infoBtn.setAttribute('aria-pressed', String(settings.info));
      infoBtn.title = settings.info ? 'Info: aktif (I)' : 'Info: mati (I)';
    }
    getInfo()?.applySettings(settings);
    onApply(settings, key);
  }

  infoBtn?.addEventListener('click', () => { set('info', !settings.info); infoBtn.blur(); });
  gearBtn?.addEventListener('click', () => { if (panel.isOpen) panel.hide(); else panel.show(); });

  applyAll(null);
  if (params.get('ui') === 'settings') panel.show();

  return {
    get settings() { return settings; },
    set,
    toggleInfo: () => set('info', !settings.info),
    openSettings: (paused = false) => panel.show({ paused }),
    closeSettings: () => panel.hide(),
    get settingsOpen() { return panel.isOpen; },
    reapply: () => applyAll(null),
    // the visitor bar's mode chip: 'orbit' | 'fpp' | 'tpp' | 'spectator'
    setMode(mode) {
      const chip = $('ui-mode');
      if (!chip) return;
      chip.dataset.mode = mode;
      chip.querySelector('.ui-mode-text').textContent = MODE_LABEL[mode] ?? mode;
    },
  };
}

export const MODE_LABEL = { orbit: 'Orbit', fpp: 'Jalan: FPP', tpp: 'Jalan: TPP', spectator: 'Jalan: Spectator' };

// Keys typed into a form control (the settings panel) must not reach the viewer (F, V, L, E, WASD ...).
export const isTypingTarget = (t) => !!t?.closest?.('input[type="range"], select, textarea, input[type="text"]');
