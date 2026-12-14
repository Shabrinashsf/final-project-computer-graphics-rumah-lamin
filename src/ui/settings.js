// PENGATURAN PENGUNJUNG: skema beserta nilai bawaan, pembacaan aman isi localStorage (bisa saja versi lama, hasil
// ubahan tangan, atau sampah), dan rencana kualitas (qualityPlan) yang diturunkan darinya. Logika murni, tanpa DOM:
// diuji di Node (tests/ui.test.mjs). Panel yang mengubahnya adalah settings-panel.js.

export const SETTINGS_KEY = 'lamin.settings';
export const SETTINGS_VERSION = 1;

// type: enum (values), bool, number (min, max, step). Labels are the Indonesian UI text.
export const SCHEMA = {
  // Tampilan
  quality: { type: 'enum', values: ['auto', 'high', 'low'], default: 'auto' },
  lampShadows: { type: 'bool', default: true },
  fov: { type: 'number', min: 60, max: 90, step: 1, default: 60 },
  minimap: { type: 'bool', default: true },                                  // the floor plan while walking
  // Info
  info: { type: 'bool', default: true },                                     // the bar's Info toggle: markers, highlight, cards
  markers: { type: 'enum', values: ['always', 'near', 'off'], default: 'always' },
  infoStyle: { type: 'enum', values: ['card', 'panel'], default: 'card' },
  textSize: { type: 'enum', values: ['s', 'm', 'l'], default: 'm' },
  autoInfo: { type: 'bool', default: false },                                // walk mode: open the card when the crosshair rests on a piece
  // Kontrol
  sensitivity: { type: 'number', min: 0.2, max: 3, step: 0.1, default: 1 },
  invertY: { type: 'bool', default: false },
  headBob: { type: 'bool', default: true },
  // Developer
  developer: { type: 'bool', default: false },
};

export const DEFAULTS = Object.freeze(Object.fromEntries(Object.entries(SCHEMA).map(([k, s]) => [k, s.default])));

const roundStep = (v, step, min) => {
  const n = Math.round((v - min) / step) * step + min;
  return Number(n.toFixed(6));
};

// One value, checked against its schema entry; the default when it does not fit.
export function sanitizeValue(key, value) {
  const s = SCHEMA[key];
  if (!s) return undefined;
  if (s.type === 'bool') {
    if (typeof value === 'boolean') return value;
    if (value === 'true' || value === 1) return true;
    if (value === 'false' || value === 0) return false;
    return s.default;
  }
  if (s.type === 'enum') return s.values.includes(value) ? value : s.default;
  const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return s.default;
  return roundStep(Math.min(s.max, Math.max(s.min, n)), s.step, s.min);
}

// Older stored shapes → the current one. v0 (no `v`): `markers` was a boolean and the quality names were Indonesian.
export function migrate(obj) {
  const o = { ...obj };
  const v = Number.isInteger(o.v) ? o.v : 0;
  if (v < 1) {
    if (typeof o.markers === 'boolean') o.markers = o.markers ? 'always' : 'off';
    const q = { otomatis: 'auto', tinggi: 'high', rendah: 'low' };
    if (q[o.quality]) o.quality = q[o.quality];
  }
  delete o.v;
  return o;
}

// raw: the stored string (or an already parsed object, or null). Always returns a complete, valid settings object.
export function parseSettings(raw) {
  let obj = raw;
  if (typeof raw === 'string') {
    try { obj = JSON.parse(raw); } catch { obj = null; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return { ...DEFAULTS };
  const m = migrate(obj);
  const out = {};
  for (const k of Object.keys(SCHEMA)) out[k] = k in m ? sanitizeValue(k, m[k]) : SCHEMA[k].default;
  return out;
}

export const serializeSettings = (s) => JSON.stringify({ v: SETTINGS_VERSION, ...parseSettings(s) });

// Changing one setting; some choices pull another along (choosing "Tinggi" turns the lamp shadows on).
export function applyChange(settings, key, value) {
  if (!(key in SCHEMA)) return settings;
  const next = { ...settings, [key]: sanitizeValue(key, value) };
  if (key === 'quality' && next.quality === 'high') next.lampShadows = true;
  return next;
}

// storage: anything with getItem / setItem (localStorage, or a stub in tests). Never throws (private mode, quota, disabled storage).
export function loadSettings(storage) {
  try { return parseSettings(storage?.getItem(SETTINGS_KEY) ?? null); } catch { return { ...DEFAULTS }; }
}
export function saveSettings(storage, settings) {
  try { storage?.setItem(SETTINGS_KEY, serializeSettings(settings)); return true; } catch { return false; }
}

// What the quality choice means for the renderer. dpr: window.devicePixelRatio.
//   auto: the frame-time governor (perf.js) may lower shadows / resolution; at most 1x (on a sharp laptop screen
//         1.5x means 2.25x the pixels for a difference that is hard to see)
//   high: governor off, up to 1.5x, lamp shadows as chosen (switched on when "Tinggi" is picked)
//   low:  governor off, lamp shadows off, 0.75x..1x (every lantern stays lit: no 4-light pool, ?pool=1 still forces it)
export function qualityPlan(settings, dpr = 1) {
  const d = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  if (settings.quality === 'low') return { governor: false, lampShadows: false, lampPool: false, pixelRatio: Math.max(0.75, Math.min(1, d * 0.75)) };
  return { governor: settings.quality === 'auto', lampShadows: settings.lampShadows, lampPool: false, pixelRatio: Math.min(d, settings.quality === 'high' ? 1.5 : 1) };
}

export const TEXT_SCALE = { s: 0.9, m: 1, l: 1.15 };
