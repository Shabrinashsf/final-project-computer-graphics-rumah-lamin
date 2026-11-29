// Generates the roofs into parts/atap/ and the whitebox guardian statue into parts/props/
// (then run npm run build:models).
// The roofs sit on the roof frame (parts/interior/rangka.glb) and the usei posts (pagar). Their
// soffit follows the rafters, see tools/generate/interior.mjs. Run: npm run gen:placeholder
//
// Every roof is a gable built from the same pieces, one merged mesh per material:
//   <name>_gable_sirap   the two shingle slopes (UVs in metres along the eave / up the slope)
//   <name>_gable_tebeng  the gable-end triangles (dark Dayak motif)
//   <name>_kayu          soffit under the slopes, inner faces of the gable ends, ridge cap
//   <name>_lisplang      fascia boards along the eaves, bargeboards along the rakes
//   <name>_ornamen_*     alpha cut-out ornaments standing on the ridge cap
// The shingle surface starts LIFT above the eave line (the soffit stays on the rafter line), so
// the roof has a visible thickness at the eave that the fascia closes.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { MAT, boxFromMin, anchor, collider, group, merge } from '../lib/geom.mjs';
import { writeGLB } from '../lib/glb-writer.mjs';

const PARTS = path.resolve(import.meta.dirname, '../../parts');
const W = MAT.whitebox;

const LIFT = 0.22;                         // shingle surface above the eave line, at the eave
const BOARD_H = 0.28;                      // lisplang height (fascia; bargeboard measured vertically)
const BOARD_T = 0.03;                      // lisplang thickness
const SIRAP_TILE = { u: 1.25, v: 0.625 };  // sirap.png has 5 shingles per row -> 0.25 m shingles
const MOTIF_TILE = { u: 1.6, v: 0.8 };     // motif_gelap.png is 2:1
const PAGAR_ASPECT = 686 / 112;            // motif_pagar.png width / height

// ---- triangle soup for one material ----
class Soup {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; }
  // Convex planar polygon, fan-triangulated, wound so its face normal points along n.
  poly(pts, n, uvOf) {
    const e1 = pts[1].clone().sub(pts[0]), e2 = pts[2].clone().sub(pts[0]);
    const p = e1.cross(e2).dot(n) < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i < p.length - 1; i++) {
      for (const v of [p[0], p[i], p[i + 1]]) {
        this.pos.push(v.x, v.y, v.z);
        this.nrm.push(n.x, n.y, n.z);
        this.uv.push(...uvOf(v));
      }
    }
  }
  // Board: polygon `pts` (back face) extruded by t along the unit normal n (front face).
  slab(pts, n, t, uvOf) {
    const front = pts.map((p) => p.clone().addScaledVector(n, t));
    this.poly(front, n, uvOf);
    this.poly(pts, n.clone().negate(), uvOf);
    const c = pts.reduce((a, p) => a.add(p), new THREE.Vector3()).divideScalar(pts.length);
    for (let i = 0; i < pts.length; i++) {
      const j = (i + 1) % pts.length;
      const s = pts[j].clone().sub(pts[i]).cross(n).normalize();
      if (s.dot(pts[i].clone().sub(c)) < 0) s.negate();
      this.poly([pts[i], pts[j], front[j], front[i]], s, uvOf);
    }
  }
  mesh(name, material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    const m = new THREE.Mesh(g, material);
    m.name = name;
    return m;
  }
}

// Right-hand direction of a viewer looking at a face with outward normal n (horizontal part),
// so textures read left-to-right from outside.
function viewRight(n) {
  const h = new THREE.Vector3(n.x, 0, n.z).normalize();
  return new THREE.Vector3(h.z, 0, -h.x);
}

// Lisplang band UVs on a vertical board: u along the board, v 0 at the top edge .. 1 at the bottom.
const bandUV = (R, yTop) => (v) => [v.dot(R) / (BOARD_H * PAGAR_ASPECT), (yTop - v.y) / BOARD_H];

// Vertical alpha cut-out ornament, UVs 0..1 (glTF: v = 0 at the image top). axis 'x': plane in
// the X-Y plane facing +Z; axis 'z': plane in the Y-Z plane facing +X (u runs toward -Z).
// Base centre at (x, y, z). `mirror` flips u.
function ornament(material, w, h, x, y, z, axis, mirror = false) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) uv.setXY(i, mirror ? 1 - uv.getX(i) : uv.getX(i), 1 - uv.getY(i));
  if (axis === 'z') g.rotateY(Math.PI / 2);
  g.translate(x, y + h / 2, z);
  return new THREE.Mesh(g, material);
}

// Gable roof. Roof coordinates: a along the ridge (|a| <= halfA), c across it, y up.
// axis 'x': (a, c, y) -> world (a, y, c); axis 'z': (a, c, y) -> world (c, y, a).
// eaves: [c1, c2] (eave lines at y 0); ridge at c = cr, height H (rafter line).
function gableRoof(name, o) {
  const { axis, halfA, eaves, cr, H } = o;
  const P = axis === 'x' ? (a, c, y) => new THREE.Vector3(a, y, c) : (a, c, y) => new THREE.Vector3(c, y, a);
  const D = (a, c, y) => P(a, c, y).normalize();
  const sirap = new Soup(), tebeng = new Soup(), kayu = new Soup(), lis = new Soup();

  for (const ce of eaves) {
    const out = Math.sign(ce - cr); // across direction pointing out of this eave
    // shingle slope from (ce, LIFT) to (cr, H): u along the eave, v up the slope (metres on the
    // surface). v decreases up-slope, so the image bottom (rounded shingle ends) points to the eave.
    const up = D(0, cr - ce, H - LIFT);
    const n = D(0, out * (H - LIFT), Math.abs(cr - ce)); // slope normal, up and out
    const R = viewRight(n), e0 = P(0, ce, LIFT);
    sirap.poly([P(-halfA, ce, LIFT), P(halfA, ce, LIFT), P(halfA, cr, H), P(-halfA, cr, H)], n,
      (v) => [v.dot(R) / SIRAP_TILE.u, -v.clone().sub(e0).dot(up) / SIRAP_TILE.v]);

    // soffit on the rafter line from (ce, 0) to (cr, H), facing down into the house
    const upS = D(0, cr - ce, H), nS = D(0, -out * H, -Math.abs(cr - ce)), s0 = P(0, ce, 0);
    kayu.poly([P(-halfA, ce, 0), P(halfA, ce, 0), P(halfA, cr, H), P(-halfA, cr, H)], nS,
      (v) => [v.dot(R), v.clone().sub(s0).dot(upS)]);

    // fascia along this eave: y 0 .. BOARD_H, just outside the eave line, closing the roof edge
    if (o.fascia.includes(ce)) {
      const nf = D(0, out, 0), L = halfA + BOARD_T;
      lis.slab([P(-L, ce, 0), P(L, ce, 0), P(L, ce, BOARD_H), P(-L, ce, BOARD_H)], nf, BOARD_T,
        bandUV(viewRight(nf), BOARD_H));
    }

    // bargeboards along this rake at both gable ends, just outside them. The top edge runs
    // BOARD_H - LIFT above the shingle line, so at the eave it meets the fascia top and its
    // bottom edge lands exactly on y 0.
    const top = BOARD_H - LIFT, hPerp = BOARD_H * n.y; // board height across the rake
    for (const sa of [-1, 1]) {
      const a = sa * halfA, nb = D(sa, 0, 0);
      const flip = Math.sign(up.dot(viewRight(nb))) || 1, t0 = P(a, ce, LIFT + top);
      lis.slab([P(a, ce, LIFT + top - BOARD_H), P(a, cr, H + top - BOARD_H), P(a, cr, H + top), P(a, ce, LIFT + top)],
        nb, BOARD_T,
        (v) => [flip * v.dot(up) / (hPerp * PAGAR_ASPECT), t0.clone().sub(v).dot(n) / hPerp]);
    }
  }

  // gable ends: motif outside, dark wood inside
  const [c1, c2] = eaves;
  for (const sa of [-1, 1]) {
    const a = sa * halfA, nb = D(sa, 0, 0), R = viewRight(nb);
    const pts = [P(a, c1, 0), P(a, c1, LIFT), P(a, cr, H), P(a, c2, LIFT), P(a, c2, 0)];
    tebeng.poly(pts, nb, (v) => [v.dot(R) / MOTIF_TILE.u, 1 - v.y / MOTIF_TILE.v]);
    kayu.poly(pts, nb.clone().negate(), (v) => [v.dot(R), v.y]);
  }

  // ridge cap (dark wood), merged with the soffit into one mesh
  const [r0, r1] = o.ridgeY, rh = o.ridgeHalfA, rw = o.ridgeW / 2;
  const cap = axis === 'x'
    ? boxFromMin('cap', MAT.kayuGelap, -rh, r0, cr - rw, rh, r1, cr + rw)
    : boxFromMin('cap', MAT.kayuGelap, cr - rw, r0, -rh, cr + rw, r1, rh);
  const meshes = [
    sirap.mesh(`${name}_gable_sirap`, MAT.sirap),
    tebeng.mesh(`${name}_gable_tebeng`, MAT.motifGelap),
    merge(`${name}_kayu`, [kayu.mesh('soffit', MAT.kayuGelap), cap]),
    lis.mesh(`${name}_lisplang`, MAT.lisplang),
  ];
  // ornaments standing on the ridge cap: [suffix, material, [{ w, h, a, mirror }]]
  for (const [suffix, mat, list] of o.ornaments) {
    const planes = list.map(({ w, h, a, mirror }) =>
      axis === 'x' ? ornament(mat, w, h, a, r1, cr, 'x', mirror) : ornament(mat, w, h, cr, r1, a, 'z', mirror));
    meshes.push(merge(`${name}_ornamen_${suffix}`, planes));
  }
  return meshes;
}

// ---- a) atap: main gable roof. Origin = rangka.anchor_atap (world 0, 5.0, 0). ----
// Ridge along x at z -5, 3.0 m up; eaves at z +0.5 (under the usei roofs) and -10.5.
function buildAtap() {
  return group('atap', anchor('anchor_base', 0, 0, 0), gableRoof('atap', {
    axis: 'x', halfA: 15.8, eaves: [0.5, -10.5], cr: -5, H: 3.0, fascia: [0.5, -10.5],
    ridgeY: [2.95, 3.15], ridgeHalfA: 15.9, ridgeW: 0.3,
    ornaments: [
      ['tengah', MAT.ornamenTengah, [{ w: 3.6, h: 1.8, a: 0 }]],
      // hornbill scrolls at both ridge ends; the image faces -x, the +x one is mirrored
      ['ujung', MAT.ornamenUjung, [{ w: 2.0, h: 1.59, a: -14.9 }, { w: 2.0, h: 1.59, a: 14.9, mirror: true }]],
    ],
  }));
}

// ---- b) atap_atang: roof over the rear annex. Origin = rangka.anchor_atap_atang (world 0, 5.0, -12.5). ----
// Ridge along z at x 0, 2.2 m up; eaves at x ±3.2; z -3.2 … +2.5 (the front end meets the main roof).
function buildAtapAtang() {
  // gableRoof is symmetric along the ridge: build it centred, then shift it to z -3.2 … +2.5.
  const zc = (-3.2 + 2.5) / 2, half = (2.5 + 3.2) / 2;
  const meshes = gableRoof('atap_atang', {
    axis: 'z', halfA: half, eaves: [-3.2, 3.2], cr: 0, H: 2.2, fascia: [-3.2, 3.2],
    ridgeY: [2.15, 2.35], ridgeHalfA: half + 0.1, ridgeW: 0.3,
    // one hornbill scroll at the back end, beak pointing back (-z) when seen from +x
    ornaments: [['ujung', MAT.ornamenUjung, [{ w: 1.6, h: 1.27, a: -half - 0.1 + 0.8, mirror: true }]]],
  });
  for (const m of meshes) m.geometry.translate(0, 0, zc);
  return group('atap_atang', anchor('anchor_base', 0, 0, 0), meshes);
}

// ---- c) usei roofs, "_ - _": atap_usei_sisi (used for kiri and kanan) and atap_usei_tengah.
// Origin = rangka.anchor_atap_usei_* (back eave line at the front wall, world z 0.1). Gable along
// x from the back eave (z 0) to the front eave (z 7.3, past the usei posts), ridge 2.0 m up.
// The back fascia sits just inside the eave line (z 0 … 0.03), so nothing reaches the front wall.
function buildAtapUsei(name, halfX, orn) {
  const meshes = gableRoof(name, {
    axis: 'x', halfA: halfX, eaves: [0, 7.3], cr: 3.65, H: 2.0, fascia: [7.3],
    ridgeY: [1.95, 2.1], ridgeHalfA: halfX + 0.1, ridgeW: 0.3,
    ornaments: [['kecil', MAT.ornamenKecil, [{ ...orn, a: 0 }]]],
  });
  const back = new Soup(), L = halfX + BOARD_T, n = new THREE.Vector3(0, 0, -1);
  back.slab([[-L, 0], [L, 0], [L, BOARD_H], [-L, BOARD_H]].map(([x, y]) => new THREE.Vector3(x, y, BOARD_T)),
    n, BOARD_T, bandUV(viewRight(n), BOARD_H));
  const i = meshes.findIndex((m) => m.name === `${name}_lisplang`);
  meshes[i] = merge(`${name}_lisplang`, [meshes[i], back.mesh('back', MAT.lisplang)]);
  return group(name, anchor('anchor_base', 0, 0, 0), meshes);
}

// ---- d) patung: Blontang guardian statue (props area). Origin = bottom centre; it stands on
// the ground beside a stair, at tangga.anchor_patung_kiri / _kanan.
function buildPatung() {
  const post = boxFromMin('patung_tiang', W, -0.25, 0, -0.25, 0.25, 4.6, 0.25);
  const head = boxFromMin('patung_kepala', W, -0.35, 4.6, -0.35, 0.35, 5.3, 0.35);
  return group('patung', anchor('anchor_ground', 0, 0, 0), post, head,
    collider('col_patung', -0.35, 0, -0.35, 0.35, 5.3, 0.35));
}

const outputs = [
  ['atap/atap.glb', buildAtap()],
  ['atap/atap_atang.glb', buildAtapAtang()],
  ['atap/atap_usei_sisi.glb', buildAtapUsei('atap_usei_sisi', 3.925, { w: 1.5, h: 0.75 })],   // x -15.35 … -7.5 (kiri), same part for kanan
  ['atap/atap_usei_tengah.glb', buildAtapUsei('atap_usei_tengah', 7.8, { w: 2.0, h: 1.0 })], // x ±7.8, over the tilong
  ['props/patung.glb', buildPatung()],
];

for (const [file, root] of outputs) {
  const out = path.join(PARTS, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const info = writeGLB(out, root);
  console.log(`${path.relative(process.cwd(), out)}: ${info.nodes} nodes, ${info.meshes} meshes, ${info.bytes} bytes`);
}
