// One list of "things with information" for the info system (info.js): the hotspots (a point) and the collection
// pieces (a world box), each as { id, srcId, kind, title, chip, origin, summary, full, anchor, box }.
// Also the rules the markers follow (visibility, fade by distance) and where the card goes on screen.
// Pure logic on plain {x, y, z} / {min, max} objects (three's Vector3 / Box3 fit): tested in Node (tests/ui.test.mjs).

export const AREA_LABEL = { eksterior: 'Eksterior', interior: 'Interior', atap: 'Atap', props: 'Perlengkapan' };

// The first n sentences of a text, cut at maxLen characters (on a word) when they are still long.
export function firstSentences(text, n = 2, maxLen = 240) {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const parts = t.split(/(?<=[.!?])\s+/);   // a sentence ends at . ! ? followed by a space (2.5 m stays whole)
  let out = parts.slice(0, n).join(' ');
  if (out.length > maxLen) {
    const cut = out.slice(0, maxLen);
    out = cut.slice(0, Math.max(cut.lastIndexOf(' '), maxLen * 0.6)).replace(/[\s,;:]+$/, '') + '…';
  }
  return out;
}

const point = (v) => ({ x: v.x, y: v.y, z: v.z });

export function hotspotItem(h) {
  if (!Array.isArray(h?.position) || h.position.length !== 3 || !h.position.every(Number.isFinite)) return null;
  const [x, y, z] = h.position;
  const title = h.title ?? h.id;
  return {
    id: `hotspot:${h.id}`, srcId: h.id, kind: 'hotspot', area: h.area ?? null,
    title, chip: AREA_LABEL[h.area] ?? h.area ?? 'Info', origin: null,
    summary: firstSentences(h.description, 3),
    // the full panel uses the collection panel's layout (koleksi.js renderPanel)
    full: {
      judul: title, kategori: AREA_LABEL[h.area] ?? h.area ?? null, ringkasan: h.description ?? '',
      ...Object.fromEntries(['fakta', 'penempatan', 'fungsi', 'makna', 'bagian', 'bagianJudul', 'sumber', 'draft'].filter((k) => h[k] != null).map((k) => [k, h[k]])),
    },
    anchor: { x, y, z }, box: null,
  };
}

// t: a collection target from koleksi.js makeTargets ({ id, key, box }); entry: its koleksi.json item
export function koleksiItem(t, entry) {
  if (!t?.box || !entry) return null;
  const { min, max } = t.box;
  return {
    id: `koleksi:${t.id}`, srcId: t.id, kind: 'koleksi', key: t.key,
    title: entry.judul ?? t.key, chip: entry.kategori ?? 'Koleksi', origin: entry.asal ?? null,
    // the entry's own short summary when it has one, else the opening of its meaning
    summary: firstSentences(entry.ringkasan || entry.makna || entry.fungsi, 2),
    full: entry,
    anchor: { x: (min.x + max.x) / 2, y: max.y, z: (min.z + max.z) / 2 },   // top centre: the pin sits on the piece
    box: { min: point(min), max: point(max) },
  };
}

export function buildItems({ hotspots = [], targets = [], koleksi = {} } = {}) {
  const out = [];
  const seen = new Set();
  const add = (it) => { if (it && !seen.has(it.id)) { seen.add(it.id); out.push(it); } };
  for (const h of hotspots) add(hotspotItem(h));
  for (const t of targets) add(koleksiItem(t, koleksi.items?.[t.key]));
  return out;
}

// ?info=<id> / ?hover=<id>: the item's own id, or the hotspot / instance id it was made from
export const findItem = (items, id) => items.find((it) => it.id === id || it.srcId === id) ?? null;

// ---------------------------------------------------------------- markers
export const MARKER = {
  near: 12,            // m, "Hanya yang dekat"
  koleksiFar: { orbit: 30, walk: 20 },   // the pieces are indoors: their pins never show from far away
  fadeFrom: 0.7,       // fraction of the range where the fade-out starts
  minScale: 0.7,
};

// mode: 'orbit' | 'fpp' | 'tpp' | 'spectator'; markers: 'always' | 'near' | 'off'; info: the Info toggle.
// behind: the anchor is behind the camera; occluded: something solid is between the camera and the anchor.
// Returns { visible, opacity, scale, label } (label: show the title next to the dot).
export function markerState({ kind, dist, mode = 'orbit', markers = 'always', info = true, behind = false, occluded = false }) {
  const hidden = { visible: false, opacity: 0, scale: 1, label: false };
  if (!info || markers === 'off' || behind || !Number.isFinite(dist)) return hidden;
  if (occluded && kind === 'koleksi') return hidden;
  let far = Infinity;
  if (kind === 'koleksi') far = MARKER.koleksiFar[mode === 'orbit' ? 'orbit' : 'walk'];
  if (markers === 'near') far = Math.min(far, MARKER.near);
  if (dist > far) return hidden;
  let opacity = 1, scale = 1;
  if (Number.isFinite(far)) {
    const start = far * MARKER.fadeFrom;
    const k = dist <= start ? 0 : (dist - start) / (far - start);
    opacity = 1 - k;
    scale = 1 - (1 - MARKER.minScale) * k;
  } else {
    scale = Math.max(MARKER.minScale, 1 - Math.max(0, dist - 15) / 100);
  }
  if (occluded) opacity *= 0.45;   // a hotspot behind a wall: still there, dimmed
  // the title next to the dot: hotspots from further away (there are few), pieces only up close
  const labelDist = kind === 'hotspot' ? (mode === 'orbit' ? 70 : 14) : (mode === 'orbit' ? 12 : 6);
  return { visible: opacity > 0.02, opacity, scale, label: dist <= labelDist && !occluded };
}

// Which pins may show their title. entries: { id, x, y (the dot, px), r (dot radius), w, h (the label's size), dx (label's
// left edge from the dot), want (markerState allowed a label), prio (higher goes first), dist }. A label is dropped when it
// would overlap a label already placed or another pin's dot, so a crowd shows a few clear titles instead of a pile.
// Returns the Set of ids that keep their label.
export function placeLabels(entries) {
  const hit = (a, b) => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;
  const dots = entries.map((e) => ({ id: e.id, x0: e.x - e.r, x1: e.x + e.r, y0: e.y - e.r, y1: e.y + e.r }));
  const placed = [], shown = new Set();
  for (const e of [...entries].sort((a, b) => (b.prio - a.prio) || (a.dist - b.dist))) {
    if (!e.want) continue;
    const r = { x0: e.x + e.dx, x1: e.x + e.dx + e.w, y0: e.y - e.h / 2, y1: e.y + e.h / 2 };
    if (placed.some((q) => hit(r, q)) || dots.some((d) => d.id !== e.id && hit(r, d))) continue;
    shown.add(e.id); placed.push(r);
  }
  return shown;
}

// ---------------------------------------------------------------- aiming (walk modes)
// The nearest item the crosshair rests on: a piece whose box the view ray enters within reach (boxHit(item) gives the
// entry distance or Infinity), or a hotspot whose point is within reach and within `cone` radians of the view direction.
export function aimTarget(items, eye, dir, reach, boxHit, cone = 0.1) {
  let best = null, bestD = reach;
  for (const it of items) {
    let d;
    if (it.box) d = boxHit(it);
    else {
      const v = { x: it.anchor.x - eye.x, y: it.anchor.y - eye.y, z: it.anchor.z - eye.z };
      const len = Math.hypot(v.x, v.y, v.z);
      if (len > reach || len < 1e-6) continue;
      const cos = (v.x * dir.x + v.y * dir.y + v.z * dir.z) / len;
      d = Math.acos(Math.min(1, cos)) <= cone ? len : Infinity;
    }
    if (d < bestD) { bestD = d; best = it; }
  }
  return best;
}

// ---------------------------------------------------------------- the card
export const SHEET_MAX_W = 520;   // px: at or below this width the card is a bottom sheet
// Where the info card goes. ax/ay: the anchor on screen (px) or null when it is off screen / behind; cw/ch: the card's
// size; vw/vh: the viewport. The card sits beside the anchor (right, else left), a short leader line between them,
// clamped to the viewport; in walk modes it keeps clear of the crosshair (`avoid` px around the centre).
// Returns { x, y, leader: { x1, y1, x2, y2 } | null } (x, y: the card's top-left).
export function placeCard({ ax, ay, cw, ch, vw, vh, walk = false, margin = 12, gap = 44, avoid = 70, topInset = 0, sheet = SHEET_MAX_W }) {
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(Math.max(lo, hi), v));
  const top = margin + topInset;
  // a narrow screen (a phone): the card is a sheet along the bottom edge, with no leader line
  if (vw <= sheet) return { x: clamp((vw - cw) / 2, 0, vw), y: Math.max(top, vh - ch - margin), leader: null, sheet: true };
  if (ax == null || ay == null || !Number.isFinite(ax) || !Number.isFinite(ay)) {
    // nothing to point at: dock it at the right, a little below the middle
    return { x: clamp(vw - cw - margin, margin, vw), y: clamp(vh * 0.55 - ch / 2, top, vh - ch - margin), leader: null };
  }
  let x = ax + gap;
  if (x + cw > vw - margin) x = ax - gap - cw;                    // no room on the right: the left side
  x = clamp(x, margin, vw - cw - margin);
  let y = clamp(ay - ch * 0.35 - 18, top, vh - ch - margin);
  if (walk) {
    const cx = vw / 2, cy = vh / 2;
    const hitsCentre = x < cx + avoid && x + cw > cx - avoid && y < cy + avoid && y + ch > cy - avoid;
    if (hitsCentre) {
      const right = cx + avoid, left = cx - avoid - cw;
      x = (ax >= cx && right + cw <= vw - margin) || left < margin ? right : left;
      x = clamp(x, margin, vw - cw - margin);
    }
  }
  // the leader: from the anchor to the nearest point of the card's edge facing it
  const ex = clamp(ax, x, x + cw), ey = clamp(ay, y, y + ch);
  const inside = ex === ax && ey === ay;
  const ldx = x > ax ? x : x + cw < ax ? x + cw : ex;
  const leader = inside ? null : { x1: ax, y1: ay, x2: ldx, y2: clamp(ay, y + 14, y + Math.min(ch - 14, 40)) };
  return { x, y, leader };
}
