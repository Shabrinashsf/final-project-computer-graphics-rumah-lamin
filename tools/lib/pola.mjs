// [RINGKASAN] Pola Dayak 3D di permukaan dinding (inlay): pola dinding usei dan pita atas/bawah dinding dalam. Warna dipilih dari
// palet Dayak (kuning, hitam, merah).
// Catatan teknis (Inggris) di bawah.
// Dayak patterns stuck on wall faces (the walls stay as they are, the patterns are 3D inlay):
//   pattern-dinding.glb           parts/interior/raw/  openwork scrolls, 6.56 x 4.63 m
//                                 -> the usei side of the front wall
//   pattern-top-down-dinding.glb  same folder                    a vertical border 0.79 x 2.71 m
//                                 -> turned on its side, as a band along the top and the bottom of
//                                    every inside wall (tilong, dalam amin, atang)
// The SketchUp files have one colour, so the colours are chosen here, from the Dayak palette:
//   kuning (gold, greatness)  the patterns and the rails   hitam (firmness, protection)  the grounds
// (yellow and black only: no red)
// Each pattern is traced like the railing motif (tools/lib/motif-trace.mjs) into one shared geometry,
// so all copies are one mesh in the GLB and one draw call. The front wall scrolls keep the asset's full
// thickness (solid relief, 8.8 cm before scaling); the bands, which are many, are a 4 mm inlay (front face only).
import path from 'node:path';
import * as THREE from 'three';
import { traceMotif } from './motif-trace.mjs';
import { boxFromMin } from './geom.mjs';
import { shapeColliders } from './shape-collider.mjs';
import { loadSketchfab, loadSketchfabParts, plainGLB } from './sketchfab.mjs';

const RAW = path.resolve(import.meta.dirname, '../../parts/interior/raw');
export const PALET = { kuning: '#FED700', hitam: '#1A1A1A' };
export const POLA = {
  bandHeight: 0.6,        // m, height of the border band on the inside walls (the pattern is scaled to it)
  railHeight: 0.035,      // m, gold rail on the inner edge of each band
  reliefDepth: 0.08,      // m, thickness of the front wall scrolls (the asset is 8.8 cm), scaled with the tile
  inlay: 0.004,           // m, how far the pattern stands off its ground
  ground: 0.006,          // m, thickness of the coloured ground panel
  gap: 0.004,             // m, ground panel offset from the wall core (as the old texture panels had)
};

// Sculptures from Sketchfab (tools/lib/sketchfab.mjs): the shield (tameng) fills the black space between the scroll
// tiles of the front wall; the hudoq mask hangs on the wall above each door.
const sculpt = {};
for (const [key, file, height, triangles] of [['tameng', 'tameng.glb', 2.4, 5000], ['hudoq', 'makser_hudoq.glb', 0.85, 4000]]) {
  const name = key === 'hudoq' ? 'makser_hudoq' : 'tameng';
  const r = await loadSketchfab(path.join(RAW, file), { height, triangles, name });
  const m = new THREE.MeshStandardMaterial({ name: `Hiasan_${key}`, roughness: 0.75, metalness: 0 });
  m.userData.texture = r.texture;
  m.userData.normal = r.normal;
  sculpt[key] = { geometry: r.geometry, material: m, height };
}
// the mandau (sword) has four materials
const MANDAU_H = 1.0;
const mandau = await loadSketchfabParts(path.join(RAW, 'mandau.glb'), { height: MANDAU_H, triangles: 6000, name: 'mandau' });
sculpt.mandau = {
  height: MANDAU_H,
  parts: mandau.parts.map((p, i) => {
    const m = new THREE.MeshStandardMaterial({ name: `Hiasan_mandau_${i}`, roughness: 0.7, metalness: 0 });
    m.color.setRGB(...p.color);
    if (p.texture) m.userData.texture = p.texture;
    if (p.normal) m.userData.normal = p.normal;
    if (p.mr) m.userData.mr = p.mr;
    return { geometry: p.geometry, material: m };
  }),
};
function figure(key, name, flip = false) {
  if (sculpt[key].parts) {
    const g = new THREE.Group();
    g.name = name;
    sculpt[key].parts.forEach((p, i) => {
      const m = new THREE.Mesh(flip ? mirrorX(p.geometry) : p.geometry, p.material);
      m.name = `hiasan_${key}_${i}`;
      m.userData.castShadow = false;
      g.add(m);
    });
    return g;
  }
  const g = new THREE.Group();
  g.name = name;
  const m = new THREE.Mesh(sculpt[key].geometry, sculpt[key].material);
  m.name = `hiasan_${key}`;
  m.userData.castShadow = false;
  g.add(m);
  return g;
}

// the pattern files may be Draco-compressed (SketchUp -> Blender exports): decoded once, here
const PLAIN = {
  dinding: await plainGLB(path.join(RAW, 'pattern-dinding.glb')),
  band: await plainGLB(path.join(RAW, 'pattern-top-down-dinding.glb')),
};

const mats = {};
function colour(name) {
  if (!mats[name]) {
    const m = new THREE.MeshStandardMaterial({ name: `Pola_${name}`, roughness: 0.6, metalness: 0 });
    m.color.set(PALET[name]);
    mats[name] = m;
  }
  return mats[name];
}

const traced = {};
// kind 'dinding' | 'band'; variant 'half': the left half of the scrolls mirrored onto the right (a symmetric tile)
function pattern(kind, variant = '') {
  const key = kind + variant;
  if (!traced[key]) {
    const file = PLAIN[kind];
    traced[key] = traceMotif(file, kind === 'dinding'
      ? { pix: 0.005, eps: 2.5, minArea: 6, minPixels: 100, depth: POLA.reliefDepth, rgb: [1, 1, 1], ...(variant === 'half' && { mirrorHalf: 'left' }) }                 // solid, as the asset
      : { pix: 0.006, eps: 3, minArea: 6, minPixels: 100, depth: POLA.inlay, frontOnly: true, rgb: [1, 1, 1] });
  }
  return traced[key];
}

// One tile: a group with one mesh per traced part, sharing the traced geometry.
const flipped = new Map();
function mirrorX(geo) {                          // mirror image about the tile's centre line (winding turned back outwards)
  if (!flipped.has(geo)) {
    const g = geo.clone();
    for (const a of [g.attributes.position, g.attributes.normal]) for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i));
    const idx = g.index.array.slice();
    for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
    g.index.array.set(idx);
    flipped.set(geo, g);
  }
  return flipped.get(geo);
}
function tile(kind, name, { variant = '', flip = false } = {}) {
  const P = pattern(kind, variant);
  const g = new THREE.Group();
  g.name = name;
  for (const p of P.parts) {
    const m = new THREE.Mesh(flip ? mirrorX(p.geometry) : p.geometry, colour('kuning'));
    m.name = `pola_${kind}`;
    m.userData.castShadow = false;
    g.add(m);
  }
  return g;
}

// The frame of a wall face: a = position along the run, n = distance from the wall centre line towards the
// viewer. Returns the placement of a tile of the face's plane at (a, y).
// Colliders that follow the sculpture (a few boxes, shape-collider.mjs), as children of its group: they stand where it hangs
function withColliders(g, name) {
  const geos = g.children.filter((c) => c.isMesh).map((c) => c.geometry);
  for (const c of shapeColliders(name, geos, { maxBoxes: 4 })) g.add(c);
  return g;
}
function place(g, ctx, a, y, n) {
  const { axis, c, side } = ctx;
  if (axis === 'z') { g.position.set(a, y, c + side * n); g.rotation.y = side > 0 ? 0 : Math.PI; }
  else { g.position.set(c + side * n, y, a); g.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2; }
  return g;
}
function flat(ctx, name, mat, a0, a1, y0, y1, n0, n1) {
  const { axis, c, side } = ctx;
  const lo = c + side * n0, hi = c + side * n1, nl = Math.min(lo, hi), nh = Math.max(lo, hi);
  return axis === 'z' ? boxFromMin(name, mat, a0, y0, nl, a1, y1, nh) : boxFromMin(name, mat, nl, y0, a0, nh, y1, a1);
}

// ctx: { axis, c, t, side, H }; piece: { a0, a1, y0, y1 } (a wall piece between openings)
// Returns { flat: Mesh[] (coloured ground panels, merged per material by wall()), tiles: Group[] }.

// The front wall, usei side: a black ground over the whole piece, the scrolls on it, whole tiles fitted to the piece.
export function dinding(ctx, piece, k = 0) {
  const { a0, a1, y0, y1 } = piece, span = a1 - a0, h = y1 - y0;
  const P = pattern('dinding');
  const out = { flat: [], tiles: [] };
  const n0 = ctx.t / 2 + POLA.gap, n1 = n0 + POLA.ground;
  out.flat.push(flat(ctx, 'dasar', colour('hitam'), a0, a1, y0, y1, n0, n1));
  if (y0 > 0.5 && h < 1.5) {                           // above a door: no scrolls, the hudoq mask hangs here
    const mid = (a0 + a1) / 2, yc = y0 + h / 2;
    out.tiles.push(place(withColliders(figure('hudoq', `hudoq_${k}`), `hudoq_${k}`), ctx, mid, y0 + (h - sculpt.hudoq.height) / 2, n1));
    for (const sx of [-1, 1]) {                         // a mandau hangs on each side of the mask, leaning outwards
      const pivot = new THREE.Group();
      pivot.name = `mandau_${k}_${sx > 0 ? 'kanan' : 'kiri'}`;
      pivot.rotation.z = -sx * 0.2;
      const f = withColliders(figure('mandau', `${pivot.name}_f`, sx > 0), pivot.name);   // the right one is the mirror image of the left
      f.position.y = -MANDAU_H / 2;
      pivot.add(f);
      const holder = new THREE.Group();
      holder.name = `${pivot.name}_h`;
      pivot.position.y = MANDAU_H / 2;
      holder.add(pivot);
      out.tiles.push(place(holder, ctx, mid + sx * 0.75, yc - MANDAU_H / 2, n1 + 0.05));
    }
    return out;
  }
  const sFull = (h * 0.97) / P.height;                // every tile has the same height: the rows line up across the wall
  if (span < 0.55 * P.width * sFull || h < 1.0) return out;
  // whole tiles side by side with no gap: the width is stretched (within about +-10 %) so they fill the piece exactly
  const n = Math.max(1, Math.round(span / (P.width * sFull))), pitch = span / n;
  // The wall reads symmetric about its middle. Side pieces (2 tiles): the scroll tile and its mirror image.
  // The middle piece (3 tiles): the scroll tile, a centre tile made of one half of the scrolls mirrored onto
  // the other (the two wings join), and the mirror image of the first.
  const layout = n === 3 ? [{}, { variant: 'half' }, { flip: true }] : n === 1 ? [{ variant: 'half' }] : Array.from({ length: n }, (_, i) => ({ flip: i % 2 === 1 }));
  for (let i = 0; i < n; i++) {
    const g = tile('dinding', `pola_dinding_${k}_${i}`, layout[i]);
    g.scale.set(pitch / P.width, sFull, 0.5);   // relief 4 cm proud (the side railing ends against the wall)
    out.tiles.push(place(g, ctx, a0 + (i + 0.5) * pitch, y0 + (h - sFull * P.height) / 2, n1 - 0.0005));
  }
  for (let i = 1; i < n; i++) {                         // a shield in the gap where two tiles meet
    out.tiles.push(place(figure('tameng', `tameng_${k}_${i}`), ctx, a0 + i * pitch, y0 + (h - sculpt.tameng.height) / 2, n1));
  }
  return out;
}

// Inside walls: a band along the top and one along the bottom, each a black ground with the border
// pattern on its side and a gold rail on its inner edge. The bottom band is cut by the doors (it stands on
// the floor); the top band runs on over them: it is laid along the whole run of pieces that reach the wall
// top (ctx.topRuns, merged by wall(); ctx.limit [a0, a1] cuts it to part of the wall), from the first piece.
export function band(ctx, piece, k = 0) {
  const H = ctx.H, B = POLA.bandHeight, R = POLA.railHeight, EPS = 1e-6;
  const P = pattern('band');
  const out = { flat: [], tiles: [] };
  const n0 = ctx.t / 2 + POLA.gap, n1 = n0 + POLA.ground;
  const sFull = B / P.width, tileLen = P.height * sFull;
  const strips = [];
  if (piece.y0 <= EPS && piece.y1 - piece.y0 >= 2 * B) strips.push({ a0: piece.a0, a1: piece.a1, yb: piece.y0, rail: piece.y0 + B, tag: 'b' });
  if (piece.y1 >= H - EPS) {
    const run = (ctx.topRuns ?? [{ a0: piece.a0, a1: piece.a1 }]).find((r) => piece.a0 >= r.a0 - EPS && piece.a1 <= r.a1 + EPS);
    const lo = Math.max(run.a0, ctx.limit?.[0] ?? -Infinity), hi = Math.min(run.a1, ctx.limit?.[1] ?? Infinity);
    if (Math.abs(piece.a0 - lo) < EPS && hi > lo) strips.push({ a0: lo, a1: hi, yb: H - B, rail: H - B - R, tag: 't' });
  }
  for (const st of strips) {
    const span = st.a1 - st.a0;
    if (span < 0.55 * tileLen) continue;
    const n = Math.max(1, Math.round(span / tileLen)), pitch = span / n;   // tiles end to end, stretched to fill the strip
    out.flat.push(flat(ctx, 'dasar_band', colour('hitam'), st.a0, st.a1, st.yb, st.yb + B, n0, n1));
    out.flat.push(flat(ctx, 'rel_band', colour('kuning'), st.a0, st.a1, st.rail, st.rail + R, n0, n1 + 0.002));
    for (let i = 0; i < n; i++) {
      const g = new THREE.Group();
      g.name = `pola_band_${k}_${st.tag}_${i}`;
      const inner = tile('band', `${g.name}_t`);
      inner.scale.set(sFull, pitch / P.height, sFull);                  // x: across the band, y: along the wall
      inner.rotation.z = Math.PI / 2;
      inner.position.set(pitch / 2, (P.width * sFull) / 2, 0);          // turned on its side, centred on the band
      g.add(inner);
      out.tiles.push(place(g, ctx, st.a0 + (i + 0.5) * pitch, st.yb + (B - P.width * sFull) / 2, n1 - 0.0005));
    }
  }
  return out;
}
