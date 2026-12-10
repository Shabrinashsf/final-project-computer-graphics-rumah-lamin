// [RINGKASAN] ASET: benda pamer di dalam amin (tengkorak berukir, ambinan, set tato, tameng, mandau, topeng hudoq, sape', dan lain-lain).
// Bahannya hasil pindai 3D (raw/) yang disederhanakan jumlah segitiganya (MeshoptSimplifier) dan diberi tekstur warna dan normal 512 px.
// Collider mengikuti bentuk benda (shape-collider.mjs). Info yang tampil di viewer ada di public/data/koleksi.json.
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// The collection shown in the middle room (the "dalam amin", a small museum): pieces for the display tables and for the wall, built from the
// raw models in parts/interior/raw/display/ (photogrammetry scans of 0.5-1 M triangles: simplified to a few thousand, with a 512 px colour and
// normal map, which carry the detail the triangles no longer do) and a few earlier models.
// Each part: origin at the centre of its footprint on its base (table top / floor), y up. Table pieces rest on y 0.
//   rawY, scale   the raw model's height (raw units) and raw -> metres          yaw   degrees baked into the geometry
//   tris          triangle budget       maps  textures to keep                   back  true: the model's back is at z 0 (wall pieces)
//   align         length (m): the model is turned so its long axis is vertical, its thin axis towards the viewer (a flat paddle), the wider end down
//   upright       after level: stand the leveled model up      hang   after level: face to +z (a flat instrument hung on a wall), the neck at local -x
//   level         the model's long axis is turned horizontal (the raw sapek leans diagonally), then set back on y 0 and centred
//   tilt, mirror  wall pieces: lean (rad, about z) and mirror image (the right mandau)
import path from 'node:path';
import * as THREE from 'three';
import { anchor, collider, group } from '../lib/geom.mjs';
import { shapeColliders } from '../lib/shape-collider.mjs';
import { loadSketchfabParts } from '../lib/sketchfab.mjs';

const RAW = path.resolve(import.meta.dirname, '../../parts/interior/raw');
const SCAN = ['base', 'normal'];

export const KOLEKSI = {
  gucci:          { file: 'display/gucci.glb',                       rawY: 1.95,  scale: 0.42 / 1.95,  tris: 2500, maps: SCAN },    // jar, 0.42 m high
  engge:          { file: 'display/engge_dayak.glb',                 rawY: 0.874, scale: 0.42 / 0.874, tris: 3000, maps: SCAN, err: 0.12 },    // 0.42 m
  // two sapeks lie on the usei floor in front of the middle of the front wall (leveled, face up, the neck at -x; the second is turned 180° by its anchor)
  sapek_rebah:    { file: 'display/sapek.glb',                       rawY: 1.771, scale: 1.6 / 4.008,  tris: 3000, maps: ['base'], level: true, neckLeft: true, collide: true, minColH: 0.4 },
  // the sapek (lute, ~1.7 m) hangs on the partition walls (x ±7), its face to the room, the neck towards the back (the gong's corner); the two walls mirror each other
  sapek_kanan:    { file: 'display/sapek.glb',                       rawY: 1.771, scale: 1.6 / 4.008,  tris: 3000, maps: ['base'], level: true, hang: true, back: true },
  sapek_kiri:     { file: 'display/sapek.glb',                       rawY: 1.771, scale: 1.6 / 4.008,  tris: 3000, maps: ['base'], level: true, hang: true, back: true, mirror: true },
  ambinan:        { file: 'display/ambinan_dayak.glb',               rawY: 0.513, scale: 0.6 / 1.115,  tris: 3000, maps: SCAN, err: 0.06 },    // 0.6 m wide
  skull:          { file: 'display/ukir_skull_dayak_kalimantan.glb', rawY: 1.891, scale: 0.38 / 1.891, tris: 3500, maps: SCAN, err: 0.06 },    // carved skull, 0.38 m
  gong:           { file: 'display/gong.glb',                        rawY: 2.18,  scale: 0.8,          tris: 5000, maps: ['base'], collide: true },                  // gong on its frame, 1.58 x 1.74 m: one in each back corner
  // wall pieces (back at z 0, the front towards +z)
  paddle:         { file: 'display/iban_dayak_paddle.glb',           rawY: 8.631, scale: 0.18,         tris: 3000, maps: ['base'], back: true, align: 1.65 },   // paddle, hung upright, 1.65 m, the blade down
  tameng_dinding: { file: 'tameng.glb',                              rawY: 4.93,  scale: 1.2 / 4.93,   tris: 2500, maps: ['base', 'normal'], back: true },   // shield, 1.2 m
  topeng_hudoq:   { file: 'display/topeng_hudoq_dayak.glb',          rawY: 0.514, scale: 0.55 / 0.514, tris: 2266, maps: ['base'], back: true },             // mask, 0.55 m
  mandau_kiri:    { file: 'mandau.glb',                              rawY: 0.468, scale: 1.0 / 0.468,  tris: 3000, maps: ['base', 'normal', 'mr'], back: true, tilt: 0.2 },
  mandau_kanan:   { file: 'mandau.glb',                              rawY: 0.468, scale: 1.0 / 0.468,  tris: 3000, maps: ['base', 'normal', 'mr'], back: true, tilt: -0.2, mirror: true },
};

// The tattoo set: five pieces as one display (inks, needles, stamp board), sizes in metres for a 0.74 x 0.43 m table top
//   x, z   centre on the table top    rawY, scale   as above
const SET_TATO = [
  { name: 'alat_motif_tato_dayak', rawY: 0.348, scale: 0.4 / 1.162,  x: 0,     z: -0.15, tris: 1200 },   // stamp board, 0.4 m, stands at the back
  { name: 'dawat_tato_3_dayak',    rawY: 0.386, scale: 0.17,         x: -0.22,  z: 0.0,   tris: 1200 },   // ink pots
  { name: 'dawat_tato_2_dayak',    rawY: 0.368, scale: 0.17,         x: 0,      z: 0.0,   tris: 1200 },
  { name: 'dawat_tato_1',          rawY: 0.197, scale: 0.17,         x: 0.22,   z: 0.0,   tris: 1200 },
  { name: 'jarumtato_dayak',       rawY: 0.088, scale: 0.2,          x: 0,      z: 0.13,  tris: 1000 },   // needles
];

function material(name, p, doubleSided = false) {
  const m = new THREE.MeshStandardMaterial({ name, roughness: 0.8, metalness: 0 });
  if (doubleSided) m.side = THREE.DoubleSide;                              // a flat blade is a single sheet: seen from both sides
  m.color.setRGB(...p.color);
  if (p.texture) m.userData.texture = p.texture;
  if (p.normal) m.userData.normal = p.normal;
  if (p.mr) m.userData.mr = p.mr;
  return m;
}
function mirrorX(geo) {
  for (const a of [geo.attributes.position, geo.attributes.normal]) for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i));
  const idx = geo.index.array;
  for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t; }
}

export async function koleksi(name) {
  if (name === 'set_tato') return setTato();
  const sp = KOLEKSI[name];
  const stem = name === 'mandau_kanan' ? 'mandau_kiri' : name.startsWith('sapek') ? 'sapek' : name;   // mirrored pieces share the textures
  const r = await loadSketchfabParts(path.join(RAW, sp.file), { height: sp.rawY * sp.scale, triangles: sp.tris, name: stem, textureSize: 512, maps: sp.maps, errorFactor: sp.err ?? 0.01, permissive: !!sp.err });
  const geos = r.parts.map((p) => p.geometry);
  if (sp.level) levelAxis(geos, sp.upright);
  if (sp.neckLeft) neckLeft(geos);
  if (sp.hang) hangFlat(geos, sp.hang === 'vertical');
  if (sp.align) alignFlat(geos, sp.align);
  const meshes = r.parts.map((p, i) => {
    if (!sp.back) p.geometry.translate(0, 0, -r.depth / 2);                    // centre the footprint (the loader puts the back at z 0)
    if (sp.mirror) mirrorX(p.geometry);
    if (sp.tilt) {                                                              // lean about the centre of the piece
      const h = sp.rawY * sp.scale;
      p.geometry.translate(0, -h / 2, 0); p.geometry.rotateZ(sp.tilt); p.geometry.translate(0, h / 2, 0);
    }
    const mesh = new THREE.Mesh(p.geometry, material(`Koleksi_${name}_${i}`, p, !!sp.align));
    mesh.name = `${name}_${i}`;
    mesh.userData.castShadow = false;
    return mesh;
  });
  const kids = [...meshes, anchor('anchor_base', 0, 0, 0)];
  if (sp.collide) {                                                            // floor pieces block walking (wall pieces and table tops do not need one)
    if (sp.minColH) {                                                          // a low piece still blocks (not stepped onto): one box, at least minColH high
      const box = new THREE.Box3();
      for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
      kids.push(collider('col_' + name, box.min.x, 0, box.min.z, box.max.x, Math.max(box.max.y, sp.minColH), box.max.z));
    } else kids.push(...shapeColliders(name, meshes.map((m) => m.geometry)));   // boxes that follow the shape (shape-collider.mjs)
  }
  return group(name, kids);
}

// Turn the long axis (principal axis of the vertices in the x-y plane) of a model's geometries to x, then stand it on y 0, centred in x.
function levelAxis(geos, upright = false) {
  let n = 0, mx = 0, my = 0;
  for (const g of geos) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { mx += P.getX(i); my += P.getY(i); n++; } }
  mx /= n; my /= n;
  let sxx = 0, syy = 0, sxy = 0;
  for (const g of geos) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) { const dx = P.getX(i) - mx, dy = P.getY(i) - my; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; } }
  const angle = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  for (const g of geos) { g.translate(-mx, -my, 0); g.rotateZ(-angle + (upright ? Math.PI / 2 : 0)); }
  const box = new THREE.Box3();
  for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox); }
  for (const g of geos) g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -box.min.z);
}

// The narrow end (the neck) of a leveled flat instrument to -x: the ends compared by their extent across (z).
function neckLeft(geos) {
  const ends = (right) => { let lo = 1e9, hi = -1e9; for (const g of geos) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) if ((P.getX(i) > 0) === right) { lo = Math.min(lo, P.getZ(i)); hi = Math.max(hi, P.getZ(i)); } } return hi - lo; };
  if (ends(false) < ends(true)) for (const g of geos) g.rotateY(Math.PI);
}

// A leveled flat instrument (long axis x, thin axis y) turned to hang on a wall: its face to +z, the narrow end (the neck) at -x, the back at z 0, on y 0.
function hangFlat(geos, vertical = false) {
  const ends = (right) => { let lo = 1e9, hi = -1e9; for (const g of geos) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) if ((P.getX(i) > 0) === right) { lo = Math.min(lo, P.getZ(i)); hi = Math.max(hi, P.getZ(i)); } } return hi - lo; };
  if (ends(false) < ends(true)) for (const g of geos) g.rotateY(Math.PI);           // the wider end (the body) to +x, the neck to -x (the z extent of the ends: measured)
  for (const g of geos) g.rotateX(Math.PI / 2);                                       // the face (the +y side) to +z
  if (vertical) for (const g of geos) g.rotateZ(-Math.PI / 2);                        // the neck (at -x) up
  const box = new THREE.Box3();
  for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox); }
  for (const g of geos) g.translate(-(box.min.x + box.max.x) / 2, -box.min.y, -box.min.z);
}

// Principal axes of the vertices (Jacobi on the 3 x 3 covariance): long axis -> y, thin axis -> z (the front), the middle one -> x; the wider end down;
// scaled so that the length is `length` m, standing on y 0, centred in x, the back at z 0.
function alignFlat(geos, length) {
  const pts = [];
  for (const g of geos) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) pts.push([P.getX(i), P.getY(i), P.getZ(i)]); }
  const c = [0, 1, 2].map((k) => pts.reduce((a, p) => a + p[k], 0) / pts.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of pts) for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) C[a][b] += (p[a] - c[a]) * (p[b] - c[b]) / pts.length;
  let V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(C[p][q]) < 1e-14) continue;
      const th = 0.5 * Math.atan2(2 * C[p][q], C[q][q] - C[p][p]), cs = Math.cos(th), sn = Math.sin(th);
      for (let k = 0; k < 3; k++) { const a = C[k][p], b = C[k][q]; C[k][p] = cs * a - sn * b; C[k][q] = sn * a + cs * b; }
      for (let k = 0; k < 3; k++) { const a = C[p][k], b = C[q][k]; C[p][k] = cs * a - sn * b; C[q][k] = sn * a + cs * b; }
      for (let k = 0; k < 3; k++) { const a = V[k][p], b = V[k][q]; V[k][p] = cs * a - sn * b; V[k][q] = sn * a + cs * b; }
    }
  }
  const order = [0, 1, 2].sort((a, b) => C[b][b] - C[a][a]);                       // long, middle, thin
  const col = (k) => new THREE.Vector3(V[0][order[k]], V[1][order[k]], V[2][order[k]]);
  const ex = col(1), ey = col(0), ez = new THREE.Vector3().crossVectors(ex, ey);   // right-handed: x = middle, y = long, z = thin
  const R = new THREE.Matrix4().makeBasis(ex, ey, ez).invert();
  for (const g of geos) { g.translate(-c[0], -c[1], -c[2]); g.applyMatrix4(R); }
  // wider end down: compare the x spread of the upper and the lower half
  const spread = (up) => { let lo = 1e9, hi = -1e9; for (const g of geos) { const P = g.attributes.position; for (let i = 0; i < P.count; i++) if ((P.getY(i) > 0) === up) { lo = Math.min(lo, P.getX(i)); hi = Math.max(hi, P.getX(i)); } } return hi - lo; };
  if (spread(true) > spread(false)) for (const g of geos) g.rotateZ(Math.PI);
  const box = new THREE.Box3();
  for (const g of geos) { g.computeBoundingBox(); box.union(g.boundingBox); }
  const k = length / (box.max.y - box.min.y);
  for (const g of geos) { g.scale(k, k, k); g.translate(-k * (box.min.x + box.max.x) / 2, -k * box.min.y, -k * box.min.z); }
}

async function setTato() {
  const meshes = [];
  for (const it of SET_TATO) {
    const r = await loadSketchfabParts(path.join(RAW, `display/${it.name}.glb`), { height: it.rawY * it.scale, triangles: it.tris, name: it.name, textureSize: 512, maps: SCAN, errorFactor: 0.12, permissive: true });
    r.parts.forEach((p, i) => {
      p.geometry.translate(it.x, 0, it.z - r.depth / 2);                    // the loader's z 0 is the piece's back: centre it on (x, z)
      const mesh = new THREE.Mesh(p.geometry, material(`Koleksi_${it.name}_${i}`, p));
      mesh.name = `${it.name}_${i}`;
      mesh.userData.castShadow = false;
      meshes.push(mesh);
    });
  }
  return group('set_tato', meshes, anchor('anchor_base', 0, 0, 0));
}

export const KOLEKSI_PARTS = [...Object.keys(KOLEKSI), 'set_tato'];
