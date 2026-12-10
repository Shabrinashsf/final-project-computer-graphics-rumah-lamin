// PANEL PENGATURAN (⚙ Pengaturan): formulir yang dibangun dari skema di settings.js. Ia hanya mengubah; pemanggil yang
// menyimpan dan menerapkan (hud.js -> onChange). Tiap kontrol adalah <input>/<select> asli dengan <label>, jadi bisa dipakai lewat keyboard.
import { DEFAULTS, SCHEMA } from './settings.js';

const LAYOUT = [
  { title: 'Tampilan', rows: [
    { key: 'quality', label: 'Kualitas', kind: 'segment', options: [['auto', 'Auto'], ['high', 'Tinggi'], ['low', 'Rendah']],
      hint: { auto: 'Menurunkan bayangan dan resolusi sendiri bila gambar tersendat.', high: 'Kualitas penuh, tidak diturunkan otomatis.', low: 'Tanpa bayangan lampu, resolusi lebih rendah.' } },
    { key: 'lampShadows', label: 'Bayangan lampu', kind: 'switch' },
    { key: 'fov', label: 'Sudut pandang (FOV)', kind: 'range', unit: '°' },
    { key: 'minimap', label: 'Denah kecil', kind: 'switch', note: 'Mode jalan (M)' },
  ] },
  { title: 'Info', rows: [
    { key: 'markers', label: 'Penanda', kind: 'select', options: [['always', 'Selalu'], ['near', 'Hanya yang dekat'], ['off', 'Mati']] },
    { key: 'infoStyle', label: 'Gaya info', kind: 'segment', options: [['card', 'Kartu kecil'], ['panel', 'Panel penuh']] },
    { key: 'textSize', label: 'Ukuran teks', kind: 'segment', options: [['s', 'S'], ['m', 'M'], ['l', 'L']] },
    { key: 'autoInfo', label: 'Info otomatis saat membidik', kind: 'switch', note: 'Mode jalan' },
  ] },
  { title: 'Kontrol', rows: [
    { key: 'sensitivity', label: 'Sensitivitas melihat', kind: 'range', unit: '×', note: 'Mouse atau geser jari' },
    { key: 'invertY', label: 'Balik sumbu Y', kind: 'switch' },
    { key: 'headBob', label: 'Guncangan kepala saat berjalan', kind: 'switch', note: 'Head bob' },
  ] },
];

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

// host: the <aside> to fill; get(): the current settings; onChange(key, value); onReset(); onClose().
// lampShadowsInput: the existing #opt-lamp-shadows checkbox (the governor and the URL options use it); it becomes the
// "Bayangan lampu" switch, so there is only one source of truth on the page.
export function createSettingsPanel({ host, get, onChange, onReset, onClose, lampShadowsInput }) {
  host.classList.add('ui-settings', 'ui-surface');
  host.setAttribute('role', 'dialog');
  host.setAttribute('aria-labelledby', 'ui-settings-title');
  host.tabIndex = -1;
  host.textContent = '';
  const head = el('header', 'ui-settings-head');
  const title = el('h2', null, 'Pengaturan'); title.id = 'ui-settings-title';
  const close = el('button', 'ui-icon-btn', '×'); close.type = 'button'; close.setAttribute('aria-label', 'Tutup pengaturan');
  close.addEventListener('click', () => onClose());
  head.append(title, close);
  const pause = el('p', 'ui-pause', 'Jalan dijeda · klik layar untuk lanjut'); pause.hidden = true;
  const body = el('div', 'ui-settings-body');
  host.append(head, pause, body);

  const sync = [];   // functions that copy the current settings into the controls
  for (const sec of LAYOUT) {
    const fs = el('fieldset', 'ui-sec');
    fs.append(el('legend', null, sec.title));
    for (const row of sec.rows) fs.append(makeRow(row));
    body.append(fs);
  }
  // developer + reset
  const dev = el('fieldset', 'ui-sec');
  dev.append(el('legend', null, 'Lanjutan'));
  dev.append(makeRow({ key: 'developer', label: 'Bagian developer', kind: 'switch', note: 'Pemeriksaan rakitan, collider, anchor' }));
  const reset = el('button', 'ui-btn', 'Kembalikan bawaan');
  reset.type = 'button';
  reset.addEventListener('click', () => onReset());
  const resetRow = el('div', 'ui-row ui-row--end'); resetRow.append(reset);
  dev.append(resetRow);
  body.append(dev);
  const foot = el('p', 'ui-settings-foot', 'Tersimpan otomatis di peramban ini. Esc: tutup');
  body.append(foot);

  function makeRow(row) {
    const s = SCHEMA[row.key];
    const id = `set-${row.key}`;
    const wrap = el('div', `ui-row ui-row--${row.kind}`);
    const lab = el('label', 'ui-row-label');
    lab.append(el('span', null, row.label));
    if (row.note) lab.append(el('small', null, row.note));
    if (row.kind === 'switch') {
      const input = row.key === 'lampShadows' && lampShadowsInput ? lampShadowsInput : el('input');
      input.type = 'checkbox';
      if (input !== lampShadowsInput) input.id = id;
      input.classList.add('ui-switch');
      input.setAttribute('role', 'switch');
      lab.htmlFor = input.id;
      input.addEventListener('change', () => onChange(row.key, input.checked));
      wrap.append(lab, input);
      sync.push((v) => {
        if (row.key === 'lampShadows') {
          const forcedOff = v.quality === 'low';
          input.disabled = forcedOff;
          wrap.classList.toggle('is-disabled', forcedOff);
          if (forcedOff) input.checked = false;
          return;   // otherwise the checkbox keeps its own state (the governor may have switched it off for now)
        }
        input.checked = !!v[row.key];
      });
    } else if (row.kind === 'range') {
      const input = el('input'); input.type = 'range'; input.id = id;
      Object.assign(input, { min: s.min, max: s.max, step: s.step });
      const out = el('output', 'ui-range-val'); out.htmlFor = id;
      lab.htmlFor = id;
      const fmt = (x) => `${Number(x).toFixed(s.step < 1 ? 1 : 0)}${row.unit ?? ''}`;
      input.addEventListener('input', () => { out.textContent = fmt(input.value); onChange(row.key, Number(input.value)); });
      const box = el('div', 'ui-range'); box.append(input, out);
      wrap.append(lab, box);
      sync.push((v) => { input.value = v[row.key]; out.textContent = fmt(v[row.key]); });
    } else if (row.kind === 'select') {
      const sel = el('select'); sel.id = id; lab.htmlFor = id;
      for (const [val, text] of row.options) { const o = el('option', null, text); o.value = val; sel.append(o); }
      sel.addEventListener('change', () => onChange(row.key, sel.value));
      wrap.append(lab, sel);
      sync.push((v) => { sel.value = v[row.key]; });
    } else {
      // segmented control: radio buttons styled as one bar
      lab.removeAttribute('for');
      const group = el('div', 'ui-segment'); group.setAttribute('role', 'radiogroup');
      const labelId = `${id}-label`; lab.id = labelId; group.setAttribute('aria-labelledby', labelId);
      const radios = row.options.map(([val, text]) => {
        const l = el('label');
        const r = el('input'); r.type = 'radio'; r.name = id; r.value = val;
        r.addEventListener('change', () => { if (r.checked) onChange(row.key, val); });
        l.append(r, el('span', null, text));
        group.append(l);
        return r;
      });
      const hint = row.hint ? el('p', 'ui-row-hint') : null;
      wrap.append(lab, group);
      if (hint) wrap.append(hint);
      sync.push((v) => {
        for (const r of radios) r.checked = r.value === v[row.key];
        if (hint) hint.textContent = row.hint[v[row.key]] ?? '';
      });
    }
    return wrap;
  }

  const refresh = () => { const v = { ...DEFAULTS, ...get() }; for (const f of sync) f(v); };
  refresh();
  let returnFocus = null;
  return {
    refresh,
    get isOpen() { return !host.hidden; },
    show({ paused = false } = {}) {
      pause.hidden = !paused;
      if (!host.hidden) return;
      returnFocus = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
      refresh();
      host.hidden = false;
      host.focus({ preventScroll: true });
    },
    hide() {
      if (host.hidden) return false;
      host.hidden = true;
      if (returnFocus && document.contains(returnFocus)) returnFocus.focus({ preventScroll: true });
      else if (host.contains(document.activeElement)) document.activeElement.blur();
      returnFocus = null;
      return true;
    },
  };
}
