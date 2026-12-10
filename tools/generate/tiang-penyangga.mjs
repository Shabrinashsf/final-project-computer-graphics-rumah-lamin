// [RINGKASAN] ASET: tiang penyangga berukir yang memikul rangka atap (di tilong, dalam amin, dan usei).
// Ukirannya geometri 3D sungguhan: ExtrudeGeometry (panel ukir), TubeGeometry (sulur), IcosahedronGeometry, digabung dengan
// mergeGeometries (satu mesh per bahan = sedikit draw call). Collider mengikuti bentuk tiang sampai ke atas.
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// tiang_penyangga: the one support post used everywhere a post carries the roof frame — in the
// tilong, the dalam amin and the usei (middle row and front row). Plain wood, no picture
// textures; every carving is real 3D geometry. After the joglo references in docs/design:
//
//   umpak         carved plinth band (leaf frieze), a bulging body (square plan, rounded
//                 corners, belly low and narrowing up), stepped mouldings on top.
//   kaki          the post foot: a slightly thicker sleeve with a pointed carved panel on each
//                 face (rim, central flower, stem, paired scrolls, leaf fans, a crown at the tip).
//   batang        a straight, plain square shaft.
//   kepala        neck + bearing plate under the beams.
//   siku ×4       plain polished curved brackets: an arm under the beam, a smooth curved band
//                 from the shaft up to the arm with an open sliver between them, and a short
//                 hanging tip with a rounded end; all edges rounded. One node per side, so an
//                 instance can leave some out (manifest `hide`): tiang_penyangga_siku_px / _nx /
//                 _pz / _nz.
//
// Origin = bottom centre on the deck. Height H = floor to the tie beams (wall-top level).
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT, boxFromMin, collider, anchor, group, meterUVs, simplify } from '../lib/geom.mjs';

export const PENYANGGA = {
  half: 0.11,       // shaft half width (0.22 m square); the railing's top rail butts into it
  umpakHalf: 0.27,  // umpak half width; the railing's bottom rail butts into it
  umpakTop: 0.42,   // top of the umpak mouldings
  footHalf: 0.16,   // carved post foot: face of its panels (the relief stands ~4 cm proud of it); the railing panel butts into it
  baseTop: 1.2,     // the carved foot ends 1.2 m above the deck (= top of the railing panel, bottom of its top rail)
  reach: 0.78,      // brackets (outer face of the hanging tip) reach 0.78 m out from the post centre
  drop: 0.6,        // brackets start 0.6 m below the top
};
// Bracket proportions. Thick enough to carry a hanging lamp from the tip (anchor_lampu_px / _nx).
export const SIKU_DIM = {
  ARM: 0.12,                  // arm depth under the beam
  BAND: 0.1,                  // width of the curved band
  TIP: 0.1, TIP_LEN: 0.26,    // hanging tip: width, length below the beam (the lamp hangs from its end)
  T: 0.16,                    // thickness (z)
};
export const SIKU = { px: 'tiang_penyangga_siku_px', nx: 'tiang_penyangga_siku_nx', pz: 'tiang_penyangga_siku_pz', nz: 'tiang_penyangga_siku_nz' };

const W = () => MAT.kayuTiang;
const ring = (name, h, y0, y1) => boxFromMin(name, W(), -h, y0, -h, h, y1, h);

// Like geom.merge, but keeps the result indexed (shared vertices): the carvings have many
// vertices, and an indexed mesh is several times smaller in the GLB.
function merge(name, meshes) {
  const geos = meshes.map((m) => {
    m.updateMatrix();
    const g = m.geometry.clone().applyMatrix4(m.matrix);
    g.clearGroups();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) meterUVs(g);
    return g.index ? g : mergeVertices(g);
  });
  const out = new THREE.Mesh(mergeGeometries(geos), meshes[0].material);
  out.name = name;
  return out;
}

// ---- carving helpers ----
const mesh = (name, g) => { const m = new THREE.Mesh(meterUVs(g, W().userData.tile ?? 1), W()); m.name = name; return m; };
function tube(name, pts3, r, segs = 16, radial = r < 0.009 ? 3 : 5) {  // thin relief tubes: triangular section
  return mesh(name, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts3), segs, r, radial ?? (r < 0.009 ? 3 : 5), false));
}
function ball(name, p, r) {
  const g = r < 0.015 ? new THREE.IcosahedronGeometry(r, 0) : new THREE.SphereGeometry(r, 6, 4);
  g.translate(p.x, p.y, p.z);
  return mesh(name, g);
}
function spiral2(cu, cv, r0, turns, dir, start = 0, n = 30, shrink = 0.8) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, r = r0 * (1 - shrink * t), a = start + dir * t * turns * 2 * Math.PI;
    pts.push([cu + r * Math.cos(a), cv + r * Math.sin(a)]);
  }
  return pts;
}
// Extruded flat shape with rounded (bevelled) edges, laid in the X-Y plane at z = z0 … z0 + d.
function slab(name, shape, d, z0, bevel = 0.006, curveSegments = 4) {
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments });
  g.translate(0, 0, z0);
  return mesh(name, g);
}
// Leaf frond: lanceolate, three lobes on the upper edge, two on the lower; length L along +x.
function frondShape(L, w) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(0.12 * L, 0.55 * w, 0.3 * L, 0.5 * w);
  s.quadraticCurveTo(0.38 * L, 0.3 * w, 0.48 * L, 0.48 * w);
  s.quadraticCurveTo(0.58 * L, 0.26 * w, 0.68 * L, 0.38 * w);
  s.quadraticCurveTo(0.8 * L, 0.18 * w, L, 0.05 * w);
  s.quadraticCurveTo(0.8 * L, -0.12 * w, 0.62 * L, -0.22 * w);
  s.quadraticCurveTo(0.5 * L, -0.1 * w, 0.4 * L, -0.3 * w);
  s.quadraticCurveTo(0.2 * L, -0.3 * w, 0, 0);
  return s;
}
// Bakes a rotation about Y into meshes (to copy a carved face / bracket to the other sides).
function rotateY(meshes, deg) {
  const m = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(deg));
  return meshes.map((x) => { const c = x.clone(); c.geometry = x.geometry.clone(); c.updateMatrix(); c.applyMatrix4(m); return c; });
}
// Bakes position/rotation into a mesh's geometry (so it can be merged after further moves).
function place(m, { x = 0, y = 0, z = 0, rz = 0, ry = 0 } = {}) {
  m.geometry.applyMatrix4(new THREE.Matrix4().makeRotationZ(rz));
  m.geometry.applyMatrix4(new THREE.Matrix4().makeRotationY(ry));
  m.geometry.translate(x, y, z);
  return m;
}

// ---------------- umpak: carved plinth, bulging body, stepped top ----------------
// Loft of rounded-square sections (superellipse, n = 5) with a half width that follows `w(y)`.
function bulge(name, y0, y1, w, levels = 10, seg = 32) {
  const pos = [], idx = [];
  const sec = [];
  for (let k = 0; k < seg; k++) {
    const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const n = 9, e = 2 / n;
    sec.push([Math.sign(c) * Math.abs(c) ** e, Math.sign(s) * Math.abs(s) ** e]);
  }
  for (let i = 0; i <= levels; i++) {
    const t = i / levels, y = y0 + t * (y1 - y0), r = w(t);
    for (const [cx, cz] of sec) pos.push(cx * r, y, cz * r);
  }
  for (let i = 0; i < levels; i++) {
    for (let k = 0; k < seg; k++) {
      const a = i * seg + k, b = i * seg + ((k + 1) % seg), c = a + seg, d = b + seg;
      idx.push(a, c, b, b, c, d);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return mesh(name, g);
}

function umpak() {
  const { umpakHalf: U, umpakTop } = PENYANGGA;
  const out = [];
  out.push(ring('alas', U, 0, 0.04));
  out.push(ring('pita', U - 0.02, 0.04, 0.12));
  // leaf frieze on the band: small fronds standing in a row on each face, alternating tilt
  const face = [];
  for (let k = -4; k <= 4; k++) {
    const f = slab('daun', frondShape(0.07, 0.04), 0.02, 0, 0, 2);
    place(f, { rz: Math.PI / 2 + (k % 2 ? 0.25 : -0.25), x: k * 0.055, y: 0.05, z: U - 0.02 });
    face.push(f);
  }
  face.push(tube('pita_garis', [new THREE.Vector3(-U + 0.03, 0.115, U - 0.012), new THREE.Vector3(U - 0.03, 0.115, U - 0.012)], 0.007, 4));
  for (const deg of [0, 90, 180, 270]) out.push(...rotateY(face, deg));
  // bulging body: belly low, drawn in towards the top
  out.push(bulge('perut', 0.12, 0.33, (t) => 0.215 + 0.035 * Math.sin(Math.PI * (0.05 + 0.85 * t)) ** 0.8 - 0.035 * t));
  // stepped mouldings
  out.push(ring('undak1', 0.235, 0.33, 0.36));
  out.push(ring('undak2', 0.21, 0.36, 0.39));
  out.push(ring('undak3', 0.18, 0.39, umpakTop));
  return merge('tiang_penyangga_umpak', out);
}

// ---------------- kaki: carved post foot ----------------
function kaki() {
  // Ground (sleeve, cap, panel) in the post's mahoni, relief in the lighter jati: the carving
  // stands out by its colour as well as its depth. (A darkened ground on the already dark mahoni
  // read as black.)
  const { umpakTop: Y0, baseTop } = PENYANGGA;
  const G = MAT.kayuTiang, UKIR = MAT.kayuLantai;
  const bg = [
    boxFromMin('kaki_inti', G, -0.13, Y0, -0.13, 0.13, baseTop - 0.02, 0.13),
    boxFromMin('kaki_tutup', G, -0.14, baseTop - 0.02, -0.14, 0.14, baseTop, 0.14),
  ];
  const HT = baseTop - 0.03 - Y0, Wd = 0.128, RECT = 0.16;
  const panel = new THREE.Shape();
  panel.moveTo(-Wd, 0);
  panel.lineTo(Wd, 0);
  panel.lineTo(Wd, RECT);
  panel.bezierCurveTo(Wd, RECT + 0.08, 0.075, RECT + 0.07, 0.065, RECT + 0.14);   // shoulder
  panel.bezierCurveTo(0.055, HT - 0.16, 0.014, HT - 0.08, 0, HT);
  panel.bezierCurveTo(-0.014, HT - 0.08, -0.055, HT - 0.16, -0.065, RECT + 0.14);
  panel.bezierCurveTo(-0.075, RECT + 0.07, -Wd, RECT + 0.08, -Wd, RECT);
  panel.closePath();
  const ground = [], relief = [];
  const p = slab('panel', panel, 0.03, 0.13, 0.004, 8);   // panel ground, face at 0.16
  p.geometry.translate(0, Y0, 0);
  p.material = G;
  ground.push(p);
  const Z = 0.162;                 // relief sits on the panel face and stands up to ~4 cm proud of it
  const V = (u, v, dz = 0) => new THREE.Vector3(u, Y0 + v, Z + dz);
  const rim = panel.getSpacedPoints(80).map((q) => V(q.x * 0.84, 0.02 + q.y * 0.93));
  relief.push(tube('rim', rim, 0.016, 70));
  // central flower: a ring of petals around a raised heart, low on the panel
  const fc = [0, 0.2];
  relief.push(ball('jantung', V(...fc, 0.01), 0.036));
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    relief.push(ball('kelopak', V(fc[0] + 0.056 * Math.cos(a), fc[1] + 0.056 * Math.sin(a)), 0.022));
  }
  // stem up to the crown, with two tiers of scrolls and leaves
  relief.push(tube('batang', [V(0, 0.26), V(0.008, 0.36), V(-0.008, 0.46), V(0.006, 0.56), V(0, HT - 0.08)], 0.016, 24));
  for (const s of [1, -1]) {
    const sc = (pts, r, n) => tube('ikal', pts.map(([u, v]) => V(s * u, v)), r, n);
    relief.push(sc([[0.03, 0.16], [0.07, 0.12], ...spiral2(0.08, 0.075, 0.036, 1.5, 1, Math.PI / 2)], 0.02, 30));   // lower scroll
    relief.push(sc([[0.02, 0.03], [0.05, 0.02], ...spiral2(0.035, 0.05, 0.017, 1.2, -1, -Math.PI / 2, 16)], 0.014, 18)); // base curl
    relief.push(sc([[0.03, 0.27], [0.06, 0.3], ...spiral2(0.078, 0.34, 0.03, 1.3, -1, -Math.PI / 2)], 0.017, 24));  // middle scroll
    relief.push(sc([[0.006, 0.44], [0.03, 0.45], ...spiral2(0.045, 0.49, 0.022, 1.3, -1, -Math.PI / 2, 20)], 0.014, 20)); // upper scroll
    relief.push(sc([[0.004, 0.56], [0.02, 0.57], ...spiral2(0.028, 0.6, 0.013, 1.2, -1, -Math.PI / 2, 16)], 0.011, 16));
    for (const [u, v, a, L] of [[0.012, 0.28, 0.6, 0.08], [0.006, 0.52, 0.9, 0.055], [0.006, 0.39, 0.45, 0.065], [0.02, 0.1, -0.3, 0.08], [0.004, 0.62, 1.1, 0.045]]) {
      const f = slab('daun', frondShape(L, L * 0.45), 0.022, 0, 0, 2);
      place(f, { rz: s > 0 ? a : Math.PI - a, x: s * u, y: Y0 + v, z: Z - 0.002 });
      relief.push(f);
    }
  }
  // crown at the tip
  relief.push(ball('mahkota', V(0, HT - 0.055), 0.025), ball('mahkota', V(-0.026, HT - 0.09), 0.017), ball('mahkota', V(0.026, HT - 0.09), 0.017));
  for (const deg of [0, 90, 180, 270]) { bg.push(...rotateY(ground, deg)); }
  const carved = [];
  for (const deg of [0, 90, 180, 270]) carved.push(...rotateY(relief, deg));
  for (const m of carved) m.material = UKIR;
  // the relief is 16k triangles as modelled; a third of that looks the same at viewing distance
  return [merge('tiang_penyangga_kaki', bg), simplify(merge('tiang_penyangga_kaki_ukir', carved), 0.3, 0.003)];
}

// ---------------- siku: curved bracket towards +x, rotated for the other sides ----------------
// Plain, polished wood in one piece: an arm under the beam, a smooth curved band rising from the
// shaft to the arm, and a short hanging tip with a rounded end at the outer end. The sliver
// between band, shaft and arm stays open. All edges rounded (bevel). In the bracket plane
// u = distance out from the post centre (+x), y = height; the piece is centred on z = 0.
function sikuPlusX(H) {
  const { half, reach, drop } = PENYANGGA;
  const { ARM, BAND, TIP, TIP_LEN, T } = SIKU_DIM;
  const BV = 0.01;                   // edge rounding (bevel grows the outline by BV)
  const GAP = 0.03;                  // the opening keeps 3 cm clear of shaft, arm and band
  const uEnd = reach - TIP;          // the band lands under the arm at the inner face of the tip
  const cx = uEnd, cy = H - drop;    // centre of the band's two quarter ellipses
  const rxO = uEnd - half, ryO = drop - ARM;   // outer (lower) edge: shaft → under the arm
  const rxI = rxO + BAND, ryI = ryO + BAND;    // inner (upper) edge
  const ell = (rx, ry, a) => [cx + rx * Math.cos(a), cy + ry * Math.sin(a)];

  const s = new THREE.Shape();
  s.moveTo(half, cy);
  s.lineTo(half, H - BV);
  s.lineTo(reach - BV, H - BV);
  s.lineTo(reach - BV, H - TIP_LEN + TIP / 2);
  s.absarc(reach - TIP / 2, H - TIP_LEN + TIP / 2, TIP / 2 - BV, 0, Math.PI, true);   // rounded end
  s.lineTo(uEnd + BV, H - ARM);
  for (let k = 1; k <= 28; k++) s.lineTo(...ell(rxO, ryO, Math.PI / 2 + (k / 28) * (Math.PI / 2)));
  s.closePath();

  // opening: corner (shaft, arm) → down the shaft side → along the inner ellipse → back under the arm
  const a1 = Math.acos((half + GAP - cx) / rxI);              // inner ellipse meets the shaft side
  const a2 = Math.PI - Math.asin((H - ARM - GAP - cy) / ryI); // inner ellipse meets the arm side
  const R = 0.02;                                              // fillet in the corner
  const hole = new THREE.Path();
  hole.moveTo(half + GAP, H - ARM - GAP - R);
  hole.lineTo(...ell(rxI, ryI, a1));
  for (let k = 1; k <= 12; k++) hole.lineTo(...ell(rxI, ryI, a1 + (k / 12) * (a2 - a1)));
  hole.lineTo(half + GAP + R, H - ARM - GAP);
  hole.quadraticCurveTo(half + GAP, H - ARM - GAP, half + GAP, H - ARM - GAP - R);
  s.holes.push(hole);

  const g = new THREE.ExtrudeGeometry(s, { depth: T - 2 * BV, bevelEnabled: true, bevelThickness: BV, bevelSize: BV, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -(T - 2 * BV) / 2);
  return [mesh('siku', g)];
}

// The four brackets share one mesh (written once in the GLB); each node turns it to its side.
function sikuNodes(m) {
  return [[SIKU.px, 0], [SIKU.nx, 180], [SIKU.pz, -90], [SIKU.nz, 90]].map(([name, deg]) => {
    const n = new THREE.Mesh(m.geometry, m.material);
    n.name = name;
    n.rotation.y = THREE.MathUtils.degToRad(deg);
    return n;
  });
}

export function tiangPenyangga(H) {
  const { half, umpakHalf, umpakTop, footHalf, baseTop } = PENYANGGA;
  const siku = sikuPlusX(H);
  return group('tiang_penyangga',
    umpak(),
    ...kaki(),
    merge('tiang_penyangga_batang', [
      ring('shaft', half, baseTop - 0.01, H - 0.22),   // straight plain shaft
      ring('neck', 0.14, H - 0.22, H - 0.12),
      ring('plate', 0.17, H - 0.12, H),
    ]),
    ...sikuNodes(merge('siku', siku)),
    collider('col_tiang_penyangga', -half, 0, -half, half, H, half),
    collider('col_tiang_penyangga_umpak', -umpakHalf, 0, -umpakHalf, umpakHalf, umpakTop, umpakHalf),
    // the carved foot's collider runs up the whole post: ending at the foot's top (1.2 m) left a ledge a jumping visitor could stand on, a metre up the post
    collider('col_tiang_penyangga_kaki', -footHalf, umpakTop, -footHalf, footHalf, H, footHalf),
    anchor('anchor_base', 0, 0, 0),
    anchor('anchor_top', 0, H, 0),
    // lamp hooks: the bottom of the left and right bracket tips (lampu.glb hangs from them)
    anchor('anchor_lampu_px', PENYANGGA.reach - SIKU_DIM.TIP / 2, H - SIKU_DIM.TIP_LEN, 0),
    anchor('anchor_lampu_nx', -(PENYANGGA.reach - SIKU_DIM.TIP / 2), H - SIKU_DIM.TIP_LEN, 0));
}
