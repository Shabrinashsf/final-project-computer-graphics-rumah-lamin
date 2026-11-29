// Generates the roofs into parts/atap/ and the whitebox guardian statue into parts/props/
// (then run npm run build:models).
// The roofs sit on the roof frame (parts/interior/rangka.glb) and the usei posts (pagar). Their
// soffit follows the rafters, see tools/generate/interior.mjs. Run: npm run gen:placeholder
//
// Every roof is a gable built from the same pieces, one merged mesh per material:
//   <name>_gable_sirap   the two shingle slopes (UVs in metres along the eave / up the slope)
//   <name>_gable_tebeng  the gable-end triangles (dark Dayak motif)
//   <name>_kayu          soffit under the slopes, inner faces of the gable ends, ridge cap
//   <name>_lisplang      fascia boards along the free eaves, bargeboards along the rakes
//   <name>_ornamen_*     alpha cut-out ornaments standing on the ridge cap
// The shingle surface starts LIFT above the eave line (the soffit stays on the rafter line), so
// the roof has a visible thickness at the eave that the fascia closes.
// The roofs meet at the walls: the main eaves lie on the wall lines (z 0.1 / -10.1); the usei
// roofs meet the main front eave in valleys, the raised tengah and the atang run on into the
// main roof and are cut on its surfaces. Valleys have no fascia.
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

// ---- convex polygon clipping: keep the part on the positive side of a THREE.Plane ----
function clipPoly(pts, plane) {
  if (!plane) return pts;
  const out = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const da = plane.distanceToPoint(a), db = plane.distanceToPoint(b);
    if (da >= 0) out.push(a);
    if ((da >= 0) !== (db >= 0)) out.push(a.clone().lerp(b, da / (da - db)));
  }
  // drop repeated points (a vertex lying on the plane is emitted twice)
  return out.filter((p, i) => p.distanceTo(out[(i + 1) % out.length]) > 1e-6);
}

// Newell normal of a planar polygon (robust when some vertices are collinear).
function polyNormal(pts) {
  const n = new THREE.Vector3();
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n;
}

// ---- triangle soup for one material ----
class Soup {
  constructor() { this.pos = []; this.nrm = []; this.uv = []; }
  // Convex planar polygon, fan-triangulated, wound so its face normal points along n.
  // With `clip`, only the part on the plane's positive side is kept.
  poly(pts, n, uvOf, clip) {
    pts = clipPoly(pts, clip);
    if (pts.length < 3) return;
    const p = polyNormal(pts).dot(n) < 0 ? [...pts].reverse() : pts;
    for (let i = 1; i < p.length - 1; i++) {
      for (const v of [p[0], p[i], p[i + 1]]) {
        this.pos.push(v.x, v.y, v.z);
        this.nrm.push(n.x, n.y, n.z);
        this.uv.push(...uvOf(v));
      }
    }
  }
  // Board: polygon `pts` (back face) extruded by t along the unit normal n (front face).
  // `clip` cuts the outline first; n must lie in its plane (the cut must not depend on n).
  slab(pts, n, t, uvOf, clip) {
    pts = clipPoly(pts, clip);
    if (pts.length < 3) return;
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

// Gable roof. Roof coordinates: a along the ridge (a0 <= a <= a1), c across it, y up.
// axis 'x': (a, c, y) -> world (a, y, c); axis 'z': (a, c, y) -> world (c, y, a).
// eaves: [c1, c2] (eave lines at y 0); ridge at c = cr, height H (rafter line).
// Junctions with another roof (valleys):
//   extend: [d1, d2]   run the slopes on past eave c1 / c2 by d metres at the same pitch
//   ends: [-1, 1]      which gable ends (a0 = -1, a1 = +1) get a gable triangle and bargeboards
//   host: { sirap, kayu }  THREE.Planes of the roof this one runs into (in this roof's coordinates,
//                      normals pointing out of the host roof): the shingles are cut on the host's
//                      shingle surface, everything else on the host's rafter line, so nothing
//                      shows below the host's soffit
//   fasciaA: [a0, a1]  extent of the eave fascia boards (default: the roof length + board ends)
function gableRoof(name, o) {
  const { axis, eaves, cr, H } = o;
  const [a0, a1] = o.a, ends = o.ends ?? [-1, 1], ext = o.extend ?? [0, 0];
  const cutS = o.host?.sirap, cutK = o.host?.kayu;
  const P = axis === 'x' ? (a, c, y) => new THREE.Vector3(a, y, c) : (a, c, y) => new THREE.Vector3(c, y, a);
  const D = (a, c, y) => P(a, c, y).normalize();
  const sirap = new Soup(), tebeng = new Soup(), kayu = new Soup(), lis = new Soup();
  const top = BOARD_H - LIFT;                          // bargeboard top above the shingle line
  const lo = {};                                      // per eave: c and the line heights at the (extended) edge

  for (const [i, ce] of eaves.entries()) {
    const out = Math.sign(ce - cr); // across direction pointing out of this eave
    const t = -ext[i] / Math.abs(cr - ce);            // slope parameter of the edge (0 = eave line, 1 = ridge)
    const c = ce + t * (cr - ce), yS = t * H, yR = LIFT + t * (H - LIFT);
    lo[ce] = { c, yS, yR, t };
    // shingle slope from (ce, LIFT) to (cr, H): u along the eave, v up the slope (metres on the
    // surface). v decreases up-slope, so the image bottom (rounded shingle ends) points to the eave.
    const up = D(0, cr - ce, H - LIFT);
    const n = D(0, out * (H - LIFT), Math.abs(cr - ce)); // slope normal, up and out
    const R = viewRight(n), e0 = P(0, ce, LIFT);
    sirap.poly([P(a0, c, yR), P(a1, c, yR), P(a1, cr, H), P(a0, cr, H)], n,
      (v) => [v.dot(R) / SIRAP_TILE.u, -v.clone().sub(e0).dot(up) / SIRAP_TILE.v], cutS);

    // soffit on the rafter line from (ce, 0) to (cr, H), facing down into the house
    const upS = D(0, cr - ce, H), nS = D(0, -out * H, -Math.abs(cr - ce)), s0 = P(0, ce, 0);
    kayu.poly([P(a0, c, yS), P(a1, c, yS), P(a1, cr, H), P(a0, cr, H)], nS,
      (v) => [v.dot(R), v.clone().sub(s0).dot(upS)], cutK);

    // fascia along this eave: y 0 .. BOARD_H, just outside the eave line, closing the roof edge
    // (none where the eave runs into another roof)
    if (o.fascia.includes(ce)) {
      const nf = D(0, out, 0), [f0, f1] = o.fasciaA ?? [a0 - BOARD_T, a1 + BOARD_T];
      lis.slab([P(f0, ce, 0), P(f1, ce, 0), P(f1, ce, BOARD_H), P(f0, ce, BOARD_H)], nf, BOARD_T,
        bandUV(viewRight(nf), BOARD_H), cutK);
    }

    // bargeboards along this rake at the gable ends, just outside them. The top edge runs
    // BOARD_H - LIFT above the shingle line, so at the eave it meets the fascia top and its
    // bottom edge lands exactly on y 0.
    const hPerp = BOARD_H * n.y; // board height across the rake
    for (const sa of ends) {
      const a = sa < 0 ? a0 : a1, nb = D(sa, 0, 0);
      const flip = Math.sign(up.dot(viewRight(nb))) || 1, t0 = P(a, ce, LIFT + top);
      lis.slab([P(a, c, yR + top - BOARD_H), P(a, cr, H + top - BOARD_H), P(a, cr, H + top), P(a, c, yR + top)],
        nb, BOARD_T,
        (v) => [flip * v.dot(up) / (hPerp * PAGAR_ASPECT), t0.clone().sub(v).dot(n) / hPerp], cutK);
    }
  }

  // gable ends: motif outside, dark wood inside. The triangle down to the eave line, plus (where
  // an eave is extended) the strip between the extended soffit and shingle lines.
  const [c1, c2] = eaves;
  for (const sa of ends) {
    const a = sa < 0 ? a0 : a1, nb = D(sa, 0, 0), R = viewRight(nb);
    const faces = [[P(a, c1, 0), P(a, c1, LIFT), P(a, cr, H), P(a, c2, LIFT), P(a, c2, 0)]];
    for (const ce of eaves) {
      const e = lo[ce];
      if (e.t < 0) faces.push([P(a, ce, 0), P(a, ce, LIFT), P(a, e.c, e.yR), P(a, e.c, e.yS)]);
    }
    for (const pts of faces) {
      tebeng.poly(pts, nb, (v) => [v.dot(R) / MOTIF_TILE.u, 1 - v.y / MOTIF_TILE.v], cutK);
      kayu.poly(pts, nb.clone().negate(), (v) => [v.dot(R), v.y], cutK);
    }
  }

  // ridge cap (dark wood): a board standing along the ridge, its side profile extruded across
  // it (so a host cut, which does not depend on c, trims its ends), merged with the soffit
  const [r0, r1] = o.ridgeY, ov = o.ridgeOver, rw = o.ridgeW / 2;
  const nc = D(0, 1, 0), along = D(1, 0, 0);
  kayu.slab([P(a0 - ov, cr - rw, r0), P(a1 + ov, cr - rw, r0), P(a1 + ov, cr - rw, r1), P(a0 - ov, cr - rw, r1)],
    nc, 2 * rw, (v) => [v.dot(along), v.y], cutK);

  const meshes = [
    sirap.mesh(`${name}_gable_sirap`, MAT.sirap),
    tebeng.mesh(`${name}_gable_tebeng`, MAT.motifGelap),
    kayu.mesh(`${name}_kayu`, MAT.kayuGelap),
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

// ---- the main roof profile, shared by the roofs that run into it ----
// Rangka-local, relative to rangka.anchor_atap: gable along x, eaves at the wall lines.
const MAIN = { eaves: [0.1, -10.1], cr: -5, H: 3.0 };

// Planes of one main-roof slope (the eave at `ce`), for a roof whose anchor sits at `off` from
// anchor_atap. sirap: the shingle surface (LIFT above the eave, H at the ridge); kayu: the rafter
// line (soffit). Normals point up, out of the main roof.
function mainSlope(ce, off) {
  const plane = (y0) => {
    const p = new THREE.Plane().setFromCoplanarPoints(
      new THREE.Vector3(0, y0, ce), new THREE.Vector3(0, MAIN.H, MAIN.cr), new THREE.Vector3(1, y0, ce));
    if (p.normal.y < 0) p.negate();
    return p.translate(off.clone().negate());
  };
  return { sirap: plane(LIFT), kayu: plane(0) };
}

// ---- a) atap: main gable roof. Origin = rangka.anchor_atap (world 0, 5.0, 0). ----
// Ridge along x at z -5, 3.0 m up; eaves exactly at the wall lines, z +0.1 (front) and -10.1
// (back). The front eave is a valley with the usei roofs, so only the back eave has a fascia.
function buildAtap() {
  return group('atap', anchor('anchor_base', 0, 0, 0), gableRoof('atap', {
    axis: 'x', a: [-15.8, 15.8], ...MAIN, fascia: [MAIN.eaves[1]],
    ridgeY: [2.95, 3.15], ridgeOver: 0.1, ridgeW: 0.3,
    ornaments: [
      ['tengah', MAT.ornamenTengah, [{ w: 3.6, h: 1.8, a: 0 }]],
      // hornbill scrolls at both ridge ends; the image faces -x, the +x one is mirrored
      ['ujung', MAT.ornamenUjung, [{ w: 2.0, h: 1.59, a: -14.9 }, { w: 2.0, h: 1.59, a: 14.9, mirror: true }]],
    ],
  }));
}

// ---- b) atap_atang: roof over the rear annex. Origin = rangka.anchor_atap_atang (world 0, 5.0, -12.5). ----
// Ridge along z at x 0, 2.2 m up; eaves at x ±3.2. Back gable end at z -3.2; the front runs on
// under the main roof's back slope and is cut on it, so both slopes end in valleys: the eaves
// meet the main back eave at the wall line (z +2.4 = world -10.1, fascias end there), the ridge
// meets the main shingles at z +6.03 (world -6.47). At the front end (z +6.4, world -6.1) the main
// rafter line is 2.41 m up, above the ridge cap top (2.35), so the whole cross-section is buried:
// no front gable end, no front bargeboards.
function buildAtapAtang() {
  const meshes = gableRoof('atap_atang', {
    axis: 'z', a: [-3.2, 6.4], eaves: [-3.2, 3.2], cr: 0, H: 2.2, fascia: [-3.2, 3.2],
    fasciaA: [-3.2 - BOARD_T, MAIN.eaves[1] + 12.5], ends: [-1],
    host: mainSlope(MAIN.eaves[1], new THREE.Vector3(0, 0, -12.5)),
    ridgeY: [2.15, 2.35], ridgeOver: 0.1, ridgeW: 0.3,
    // one hornbill scroll at the back end, beak pointing back (-z) when seen from +x
    ornaments: [['ujung', MAT.ornamenUjung, [{ w: 1.6, h: 1.27, a: -3.2 - 0.1 + 0.8, mirror: true }]]],
  });
  return group('atap_atang', anchor('anchor_base', 0, 0, 0), meshes);
}

// ---- c) usei roofs, "_ - _": atap_usei_sisi (used for kiri and kanan) and atap_usei_tengah.
// Origin = rangka.anchor_atap_usei_* (back eave line at the front wall, world z 0.1). Gable along
// x from the back eave (z 0) to the front eave (z 7.3, past the usei posts), ridge 2.0 m up.
// Only the front eave has a fascia: the back eave is a valley.
//   sisi (kiri/kanan): level with the main roof, so its back eave IS the main front eave (same
//     line, same shingle height) and the two roofs meet in a straight valley along the wall.
//   tengah: 0.5 m higher. Its back slope runs on at the same pitch until it lands on the main
//     roof's front slope (dormer-style): rafter line at z -0.440 (world z -0.340, y 5.259),
//     shingles at z -0.484 (world z -0.384, y 5.484); everything is cut on the main roof.
function buildAtapUsei(name, halfX, orn, junction = {}) {
  const meshes = gableRoof(name, {
    axis: 'x', a: [-halfX, halfX], eaves: [0, 7.3], cr: 3.65, H: 2.0, fascia: [7.3], ...junction,
    ridgeY: [1.95, 2.1], ridgeOver: 0.1, ridgeW: 0.3,
    ornaments: [['kecil', MAT.ornamenKecil, [{ ...orn, a: 0 }]]],
  });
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
  ['atap/atap_usei_tengah.glb', buildAtapUsei('atap_usei_tengah', 7.8, { w: 2.0, h: 1.0 }, { // x ±7.8, over the tilong
    // anchor_atap_usei_tengah sits (0, 0.5, 0.1) from anchor_atap; 1 m is past every cut
    extend: [1.0, 0], host: mainSlope(MAIN.eaves[0], new THREE.Vector3(0, 0.5, 0.1)),
  })],
  ['props/patung.glb', buildPatung()],
];

for (const [file, root] of outputs) {
  const out = path.join(PARTS, file);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const info = writeGLB(out, root);
  console.log(`${path.relative(process.cwd(), out)}: ${info.nodes} nodes, ${info.meshes} meshes, ${info.bytes} bytes`);
}
