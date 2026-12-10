// [RINGKASAN] Mengubah motif pagar (model SketchUp ~95.000 segitiga) menjadi aset ringan: menggambar motif ke bitmap, menelusuri tepi
// tiap warna (marching squares), menyederhanakannya (Douglas-Peucker), lalu mengekstrusi (ExtrudeGeometry).
// Catatan teknis (Inggris) di bawah.
// Turns the railing motif GLB delivered from SketchUp (parts/eksterior/raw/pagar-motif.glb:
// ~95 000 triangles, vertex colours, a thin openwork plate) into a light 3D asset: one geometry per
// colour, a few thousand triangles, all copies sharing it.
//
// The motif is a flat plate (thin in y). So instead of decimating 95 000 triangles, this
//   1. paints the front faces of the plate into a bitmap (1.5 mm per pixel), one class per colour,
//   2. traces the outline of every colour region (marching squares) and simplifies it
//      (Douglas-Peucker, tolerance MOTIF.eps pixels),
//   3. extrudes the outlines (holes included) into a plate MOTIF.depth thick.
// Result: local space, x centred, y 0 … height (up), z 0 … depth (front). A thin black layer that
// only sits behind the colours in the source is dropped.
import fs from 'node:fs';
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

export const MOTIF = {
  pix: 0.0015,    // bitmap resolution (m per pixel)
  eps: 3,         // outline simplification tolerance (pixels) = 4.5 mm (1.5 doubled the triangles for no visible gain)
  minArea: 10,    // regions smaller than this (pixels) are dropped (specks)
  minPixels: 400, // a colour covering less than this (pixels, about 1 cm2) is dropped altogether
  depth: 0.02,    // tile thickness (m) of the simplified asset (the source is 5 cm)
  twoSided: false,// the tile sits on a wall, so its back cap is never seen (true keeps it: a free-standing plate)
  frontOnly: false, // keep only the front face (no side walls): about half the triangles, for flat inlay seen from the front
  flip: false,    // the artwork's "up" is +y when the plate is thin in z; when it is thin in y (a plate lying flat after a SketchUp Y-up
                  // export) it is -z. Set true if the motif comes out upside down.
};

// ---- minimal GLB reader: front-facing coloured triangles ----
export function readColouredTriangles(file) {
  const d = fs.readFileSync(file);
  const jsonLen = d.readUInt32LE(12);
  const json = JSON.parse(d.subarray(20, 20 + jsonLen).toString('utf8'));
  const bin = d.subarray(20 + jsonLen + 8);
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const read = (ai) => {
    const a = json.accessors[ai], bv = json.bufferViews[a.bufferView];
    const nc = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
    const size = { 5126: 4, 5125: 4, 5123: 2, 5121: 1 }[a.componentType];
    const get = { 5126: 'getFloat32', 5125: 'getUint32', 5123: 'getUint16', 5121: 'getUint8' }[a.componentType];
    const stride = bv.byteStride ?? nc * size;
    const base = (bv.byteOffset ?? 0) + (a.byteOffset ?? 0);
    const out = new Array(a.count);
    for (let i = 0; i < a.count; i++) {
      const row = new Array(nc);
      for (let k = 0; k < nc; k++) row[k] = view[get](base + i * stride + k * size, true);
      out[i] = nc === 1 ? row[0] : row;
    }
    return out;
  };
  const tris = [];
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const prims = [];
  for (const m of json.meshes) for (const p of m.primitives) {
    if ((p.mode ?? 4) !== 4 || p.attributes.COLOR_0 === undefined) continue;
    prims.push({ P: read(p.attributes.POSITION), C: read(p.attributes.COLOR_0), I: p.indices !== undefined ? read(p.indices) : null });
    for (const q of prims.at(-1).P) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
  }
  // the plate is thin along one axis; its faces lie in the plane of the other two. Front = the upper layer.
  const ext = [0, 1, 2].map((k) => hi[k] - lo[k]);
  const thin = ext.indexOf(Math.min(...ext));
  const mid = (lo[thin] + hi[thin]) / 2;
  for (const { P, C, I } of prims) {
    const n = I ? I.length : P.length;
    for (let k = 0; k < n; k += 3) {
      const ids = I ? [I[k], I[k + 1], I[k + 2]] : [k, k + 1, k + 2];
      const p = ids.map((i) => P[i]);
      if (!p.every((q) => q[thin] > mid)) continue;
      tris.push({ p, c: C[ids[0]].slice(0, 3), depth: (p[0][thin] + p[1][thin] + p[2][thin]) / 3 });
    }
  }
  tris.sort((a, b) => a.depth - b.depth);   // painter's order: where layers overlap, the nearer colour wins
  return { tris, thin };
}

// Names a colour for the GLB material and node names.
function colourName([r, g, b], i) {
  if (r > 0.9 && g > 0.9 && b > 0.9) return 'putih';
  if (Math.abs(r - g) < 0.08 && Math.abs(g - b) < 0.08) return 'abu';
  if (b > 0.8 && g > 0.8 && r < 0.3) return 'biru';
  if (r > 0.5 && g < 0.35 && b < 0.35) return 'merah';
  if (g > r * 1.5 && g > b * 1.5) return 'hijau';
  if (r > 0.5 && g > 0.25 && b < 0.2) return 'emas';
  if (r > 0.8 && g > 0.8 && b < 0.4) return 'kuning';
  return `warna${i}`;
}

// ---- classes = the colours that cover a real area ----
const keyOf = (c) => c.map((x) => (Math.round(x * 10) / 10).toFixed(1)).join(',');   // colours that differ by less than 0.1 are one
export function colourClasses(tris) {
  const groups = new Map();
  for (const t of tris) {
    const key = keyOf(t.c);
    const g = groups.get(key) ?? groups.set(key, { key, n: 0, sum: [0, 0, 0] }).get(key);
    g.n++;
    for (let k = 0; k < 3; k++) g.sum[k] += t.c[k];
  }
  const names = new Set();
  return [...groups.values()]
    .filter((g) => g.n >= 10 && Math.max(...g.sum) / g.n > 0.05)             // black layers and stray triangles are dropped
    .sort((a, b) => (a.key < b.key ? -1 : 1))
    .map((g, i) => {
      const rgb = g.sum.map((x) => x / g.n);
      let name = colourName(rgb, i);
      while (names.has(name)) name += '2';
      names.add(name);
      return { key: g.key, rgb, name };
    });
}

// ---- 1. paint the bitmap ----
export function paint(tris, thin, classes, { pix, flip }) {
  const [U, V] = [0, 1, 2].filter((k) => k !== thin);       // the axes of the plate's plane: U to the right, V up (or down, see below)
  const vUp = (thin === 1 ? -1 : 1) * (flip ? -1 : 1);       // a plate lying flat (thin in y) has its artwork's top at -z
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const t of tris) for (const q of t.p) { x0 = Math.min(x0, q[U]); x1 = Math.max(x1, q[U]); z0 = Math.min(z0, q[V]); z1 = Math.max(z1, q[V]); }
  const W = Math.ceil((x1 - x0) / pix) + 1, H = Math.ceil((z1 - z0) / pix) + 1;
  const grid = new Uint8Array(W * H);                       // 0 = empty, c + 1 = class c
  const idx = new Map(classes.map((c, i) => [c.key, i + 1]));
  const row = (v) => (vUp < 0 ? (v - z0) / pix : (z1 - v) / pix);   // row 0 is the top of the artwork
  for (const t of tris) {
    const cls = idx.get(keyOf(t.c));
    if (!cls) continue;
    const a = t.p.map((q) => [(q[U] - x0) / pix, row(q[V])]);
    const minI = Math.max(0, Math.floor(Math.min(a[0][0], a[1][0], a[2][0]) - 1)), maxI = Math.min(W - 1, Math.ceil(Math.max(a[0][0], a[1][0], a[2][0]) + 1));
    const minJ = Math.max(0, Math.floor(Math.min(a[0][1], a[1][1], a[2][1]) - 1)), maxJ = Math.min(H - 1, Math.ceil(Math.max(a[0][1], a[1][1], a[2][1]) + 1));
    const den = (a[1][1] - a[2][1]) * (a[0][0] - a[2][0]) + (a[2][0] - a[1][0]) * (a[0][1] - a[2][1]);
    if (Math.abs(den) < 1e-9) continue;                      // edge-on (the plate's side walls)
    for (let j = minJ; j <= maxJ; j++) for (let i = minI; i <= maxI; i++) {
      const px = i + 0.5, py = j + 0.5;
      const l1 = ((a[1][1] - a[2][1]) * (px - a[2][0]) + (a[2][0] - a[1][0]) * (py - a[2][1])) / den;
      const l2 = ((a[2][1] - a[0][1]) * (px - a[2][0]) + (a[0][0] - a[2][0]) * (py - a[2][1])) / den;
      const l3 = 1 - l1 - l2;
      if (l1 >= -1e-6 && l2 >= -1e-6 && l3 >= -1e-6) grid[j * W + i] = cls;
    }
  }
  return { grid, W, H };
}

// ---- 2. outlines (marching squares on one class) ----
function outlines(grid, W, H, cls) {
  const on = (i, j) => (i >= 0 && j >= 0 && i < W && j < H && grid[j * W + i] === cls ? 1 : 0);
  // every point is an edge midpoint, keyed by doubled integer coordinates
  const key = (x2, y2) => x2 * 8192 + y2;
  const segs = [];
  for (let j = -1; j < H; j++) for (let i = -1; i < W; i++) {
    const tl = on(i, j), tr = on(i + 1, j), br = on(i + 1, j + 1), bl = on(i, j + 1);
    const c = tl * 8 + tr * 4 + br * 2 + bl;
    if (c === 0 || c === 15) continue;
    const T = [2 * i + 1, 2 * j], R = [2 * i + 2, 2 * j + 1], B = [2 * i + 1, 2 * j + 2], L = [2 * i, 2 * j + 1];
    const add = (p, q) => segs.push([p, q]);
    switch (c) {
      case 1: add(L, B); break; case 2: add(B, R); break; case 3: add(L, R); break;
      case 4: add(T, R); break; case 5: add(T, R); add(L, B); break; case 6: add(T, B); break;
      case 7: add(L, T); break; case 8: add(T, L); break; case 9: add(T, B); break;
      case 10: add(T, L); add(B, R); break; case 11: add(T, R); break; case 12: add(L, R); break;
      case 13: add(B, R); break; case 14: add(L, B); break;
    }
  }
  const at = new Map();
  segs.forEach(([p, q], s) => { for (const e of [p, q]) { const k = key(...e); (at.get(k) ?? at.set(k, []).get(k)).push(s); } });
  const used = new Uint8Array(segs.length), loops = [];
  for (let s0 = 0; s0 < segs.length; s0++) {
    if (used[s0]) continue;
    const loop = [];
    let s = s0, from = segs[s0][0];
    for (;;) {
      used[s] = 1;
      const [p, q] = segs[s];
      const to = key(...p) === key(...from) ? q : p;
      loop.push([from[0] / 2, from[1] / 2]);
      from = to;
      const nxt = at.get(key(...to)).find((t) => !used[t]);
      if (nxt === undefined) break;
      s = nxt;
    }
    if (loop.length >= 4) loops.push(loop);
  }
  return loops;
}

const area = (p) => { let s = 0; for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; s += x1 * y2 - x2 * y1; } return s / 2; };

function simplifyOpen(pts, eps) {            // Douglas-Peucker, iterative
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let dmax = 0, im = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const len = Math.hypot(bx - ax, by - ay) || 1e-9;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((by - ay) * pts[i][0] - (bx - ax) * pts[i][1] + bx * ay - by * ax) / len;
      if (d > dmax) { dmax = d; im = i; }
    }
    if (dmax > eps) { keep[im] = 1; stack.push([a, im], [im, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function simplifyClosed(loop, eps) {
  let far = 0, dmax = 0;
  for (let i = 1; i < loop.length; i++) { const d = Math.hypot(loop[i][0] - loop[0][0], loop[i][1] - loop[0][1]); if (d > dmax) { dmax = d; far = i; } }
  const a = simplifyOpen(loop.slice(0, far + 1), eps), b = simplifyOpen([...loop.slice(far), loop[0]], eps);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}
function inside(pt, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// ---- 3. shapes with holes ----
function shapesOf(loops, eps, minArea) {
  const polys = loops.map((l) => simplifyClosed(l, eps)).filter((p) => p.length >= 3 && Math.abs(area(p)) >= minArea);
  const depth = polys.map((p, i) => polys.reduce((n, q, k) => n + (k !== i && Math.abs(area(q)) > Math.abs(area(p)) && inside(p[0], q) ? 1 : 0), 0));
  const shapes = [];
  polys.forEach((p, i) => { if (depth[i] % 2 === 0) shapes.push({ outer: p, holes: [], d: depth[i] }); });
  polys.forEach((p, i) => {
    if (depth[i] % 2 === 0) return;
    let best = null;
    for (const s of shapes) if (s.d === depth[i] - 1 && inside(p[0], s.outer) && (!best || Math.abs(area(s.outer)) < Math.abs(area(best.outer)))) best = s;
    if (best) best.holes.push(p);
  });
  return shapes;
}

const cache = new Map();
// Returns { parts: [{ name, rgb, geometry, tris }], width, height, depth, tris, debug } (cached).
export function traceMotif(file, opts = {}) {
  const o = { ...MOTIF, ...opts };
  const ckey = `${file}|${JSON.stringify(opts)}`;
  if (!opts.nocache && cache.has(ckey)) return cache.get(ckey);
  if (!fs.existsSync(file)) throw new Error(`missing ${file}: put the motif GLB there (see docs/contract.md, railing motif)`);
  const { tris, thin } = readColouredTriangles(file);
  const classes = colourClasses(tris);
  // a single-colour artwork (the SketchUp export has no colours yet) takes the colour given in opts.rgb
  if (o.rgb) for (const c of classes) c.rgb = o.rgb;
  const { grid, W, H } = paint(tris, thin, classes, o);
  // o.mirrorHalf 'left' | 'right': keep that half of the artwork and mirror it onto the other half, so the two
  // wings join into one symmetric tile
  if (o.mirrorHalf) {
    const half = Math.floor(W / 2);
    for (let j = 0; j < H; j++) for (let i = 0; i < half; i++) {
      const a = j * W + i, b = j * W + (W - 1 - i);
      if (o.mirrorHalf === 'left') grid[b] = grid[a]; else grid[a] = grid[b];
    }
  }
  const width = W * o.pix, height = H * o.pix;
  const parts = [], debug = [];
  const pixels = new Uint32Array(classes.length + 1);
  for (const v of grid) pixels[v]++;
  // layers: the colours of the artwork, plus an optional halo: the first colour grown by o.halo pixels and
  // painted in o.haloRgb, only o.haloDepth thick, so it shows as a painted border behind the motif
  const layers = classes.map((cls, ci) => ({ cls, ci, grid, depth: o.depth }));
  if (o.halo && classes.length) {
    const g2 = new Uint8Array(W * H), r = o.halo;
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      if (grid[j * W + i] !== 1) continue;
      for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        if (di * di + dj * dj > r * r) continue;
        const jj = j + dj, ii = i + di;
        if (jj >= 0 && ii >= 0 && jj < H && ii < W) g2[jj * W + ii] = 1;
      }
    }
    layers.unshift({ cls: { name: 'halo', rgb: o.haloRgb ?? [0.8, 0, 0] }, ci: 0, grid: g2, depth: o.haloDepth ?? 0.008 });
  }
  for (const { cls, ci, grid: lg, depth: ldepth } of layers) {
    if (lg === grid && pixels[ci + 1] < o.minPixels) continue;                // a colour that covers hardly anything: skip
    const shapes = shapesOf(outlines(lg, W, H, ci + 1), o.eps, o.minArea);
    const toM = ([i, j]) => new THREE.Vector2((i + 0.5) * o.pix - width / 2, (H - j - 0.5) * o.pix);   // pixel -> metres, y up
    const geos = shapes.map((s) => {
      const ccw = (p) => (area(p) > 0 ? p : [...p].reverse());
      const cw = (p) => (area(p) < 0 ? p : [...p].reverse());
      // our rows point down, so a positive pixel area is clockwise in metres: flip the sense when converting
      const shape = new THREE.Shape(cw(s.outer).map(toM));
      for (const h of s.holes) shape.holes.push(new THREE.Path(ccw(h).map(toM)));
      return new THREE.ExtrudeGeometry(shape, { depth: ldepth, bevelEnabled: false });
    });
    const merged = mergeGeometries(geos);
    // drop the back cap (z = 0): the plate is seen from the front; keep both caps if you want a two-sided plate
    const pos = merged.attributes.position;
    const keepTris = [];
    for (let t = 0; t < pos.count; t += 3) {
      const onBack = pos.getZ(t) < 1e-9 && pos.getZ(t + 1) < 1e-9 && pos.getZ(t + 2) < 1e-9;
      const onFront = pos.getZ(t) > ldepth - 1e-9 && pos.getZ(t + 1) > ldepth - 1e-9 && pos.getZ(t + 2) > ldepth - 1e-9;
      if (o.frontOnly ? onFront : (o.twoSided || !onBack)) keepTris.push(t);
    }
    const arr = (a) => new Float32Array(keepTris.length * 3 * a.itemSize);
    const P = arr(pos), N = arr(merged.attributes.normal);
    keepTris.forEach((t, k) => { for (let v = 0; v < 3; v++) for (let c = 0; c < 3; c++) { P[(k * 3 + v) * 3 + c] = pos.array[(t + v) * 3 + c]; N[(k * 3 + v) * 3 + c] = merged.attributes.normal.array[(t + v) * 3 + c]; } });
    let geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(P, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(N, 3));
    geometry = mergeVertices(geometry);
    parts.push({ name: cls.name, rgb: cls.rgb, geometry, tris: geometry.index.count / 3 });
    debug.push({ rgb: cls.rgb, shapes: shapes.map((s) => ({ outer: s.outer.map(toM).map((v) => [v.x, v.y]), holes: s.holes.map((h) => h.map(toM).map((v) => [v.x, v.y])) })) });
  }
  const value = { parts, width, height, depth: o.depth, tris: parts.reduce((n, p) => n + p.tris, 0), debug, grid: { grid, W, H } };
  cache.set(ckey, value);
  return value;
}
