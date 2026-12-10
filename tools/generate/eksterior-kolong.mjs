// [RINGKASAN] ASET: lantai kayu dek dan bayangan di tanah di bawah kolong. Susunannya nyata: balok induk (gelagar), balok anak, papan lantai.
// Dibuat dengan: BufferGeometry untuk decal bayangan (tekstur transparan), kotak untuk balok dan papan.
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// The timber floor of the deck (lantai) and the shade on the ground under it (kolong).
// Used by eksterior.mjs (lantai). Deck-local coordinates: floor top y 0, pillar tops y -0.2.
//
// The 0.2 m between the pillar tops and the floor top is a real floor structure:
//   gelagar       main beams along x on every pillar row, on the pillar tops   y -0.2  … -0.08 (0.16 wide)
//   balok anak    joists along z across the beams, every 0.5 m               y -0.08 … -0.03 (0.08 wide)
//                 a doubled joist (0.16 wide) under each inner wall line x = ±7
//   papan         floor boards over the whole deck outline                    y -0.03 … 0
//   lis           rim board round the deck edge (hides the beam/joist ends)    y -0.2  … -0.03, 0.04 thick
// Plus kolong_bayangan: a soft dark decal on the ground (fake ambient occlusion), transparent,
// texture written here as public/textures/eksterior/bayangan_kolong.png.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import * as THREE from 'three';
import { MAT, boxFromMin, merge } from '../lib/geom.mjs';

// Deck outline (deck-local): main body + usei, and the atang deck behind it.
export const DECK = { x: 15.25, z0: -10.2, z1: 7.0 };
export const DECK_ATANG = { x: 2.7, z0: -15.2, z1: -10.2 };
export const KOLONG = {
  beamTop: -0.08, beamHalf: 0.08,          // gelagar: y -0.2 … -0.08, 0.16 wide
  joistTop: -0.03, joistHalf: 0.04,        // balok anak: y -0.08 … -0.03, 0.08 wide, every JOIST_STEP
  joistStep: 0.5,
  wallJoistX: 7, wallJoistHalf: 0.08,      // doubled joist under each inner wall (x = ±7)
  rim: 0.04,                               // lis: rim board thickness
  shadeY: -1.79,                           // decal: 1 cm above the ground (deck-local y -1.8)
  shadeFade: 1.5,                          // the shade fades out 1.5 m outside the deck edge
  shadeAlpha: 0.55,
};

// UVs with the wood grain along the member: kayu_tiang.jpg has its grain along the image's v
// (vertical on posts), so v runs along `axis` ('x' or 'z') on every face.
function grainUVs(geometry, axis, tile) {
  geometry.computeBoundingBox();
  const min = geometry.boundingBox.min;
  const pos = geometry.getAttribute('position'), nrm = geometry.getAttribute('normal');
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - min.x, y = pos.getY(i) - min.y, z = pos.getZ(i) - min.z;
    const along = axis === 'x' ? x : z;
    const vertical = Math.abs(nrm.getY(i)) > 0.5;
    const across = vertical ? (axis === 'x' ? z : x) : y;   // top/bottom faces: the width; sides: the depth
    uv[i * 2] = across / tile;
    uv[i * 2 + 1] = along / tile;
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geometry;
}

function member(name, axis, x0, y0, z0, x1, y1, z1) {
  const m = boxFromMin(name, MAT.kayuTiang, x0, y0, z0, x1, y1, z1);
  grainUVs(m.geometry, axis, MAT.kayuTiang.userData.tile ?? 1);
  return m;
}

// rows: z of every pillar row (main), atangRows: the atang rows.
export function kolongStructure({ rows, atangRows }) {
  const K = KOLONG, R = K.rim;
  const xIn = DECK.x - R, axIn = DECK_ATANG.x - R;          // inner faces of the side rims

  // gelagar: one per pillar row (one mesh each), from rim to rim, on the pillar tops
  const f2 = (n) => String(n).padStart(2, '0');
  const beams = [
    ...rows.map((z) => [z, xIn]), ...atangRows.map((z) => [z, axIn]),
  ].sort((a, b) => a[0] - b[0]).map(([z, half], i) =>
    member(`lantai_gelagar_${f2(i)}`, 'x', -half, -0.2, z - K.beamHalf, half, K.beamTop, z + K.beamHalf));

  // balok anak: every 0.5 m along x, front rim to back rim; the atang ones run on to the atang back rim
  const joists = [];
  const zMain0 = DECK.z0 + R, zMain1 = DECK.z1 - R, zAtang0 = DECK_ATANG.z0 + R;
  const n = Math.round((2 * 15) / K.joistStep);
  for (let k = 0; k <= n; k++) {
    const x = -15 + k * K.joistStep;
    if (Math.abs(Math.abs(x) - K.wallJoistX) < 1e-6) continue;                 // doubled joist there
    joists.push(member(`j${k}`, 'z', x - K.joistHalf, K.beamTop, zMain0, x + K.joistHalf, K.joistTop, zMain1));
    if (Math.abs(x) <= 2.5 + 1e-6) joists.push(member(`ja${k}`, 'z', x - K.joistHalf, K.beamTop, zAtang0, x + K.joistHalf, K.joistTop, zMain0));
  }
  // S4: the inner walls (x = ±7) stand on a doubled joist that runs the full depth of the deck
  const wallJoists = [['kiri', -1], ['kanan', 1]].map(([tag, s]) => member(`lantai_balok_dinding_${tag}`, 'z',
    s * K.wallJoistX - K.wallJoistHalf, K.beamTop, zMain0, s * K.wallJoistX + K.wallJoistHalf, K.joistTop, zMain1));

  // papan: floor boards over the whole outline (kayu_lantai: grain along x, so the planks run along x)
  const boards = [
    boxFromMin('lantai_papan', MAT.kayuLantai, -DECK.x, K.joistTop, DECK.z0, DECK.x, 0, DECK.z1),
    boxFromMin('lantai_papan_atang', MAT.kayuLantai, -DECK_ATANG.x, K.joistTop, DECK_ATANG.z0, DECK_ATANG.x, 0, DECK_ATANG.z1),
  ];

  // lis: rim board under the board edges, round the outline (the back of the main deck stops at the atang)
  const y0 = -0.2, y1 = K.joistTop;
  const rim = [
    boxFromMin('r_depan', MAT.kayuLantai, -DECK.x, y0, DECK.z1 - R, DECK.x, y1, DECK.z1),
    boxFromMin('r_kiri', MAT.kayuLantai, -DECK.x, y0, DECK.z0, -xIn, y1, DECK.z1 - R),
    boxFromMin('r_kanan', MAT.kayuLantai, xIn, y0, DECK.z0, DECK.x, y1, DECK.z1 - R),
    boxFromMin('r_belakang_kiri', MAT.kayuLantai, -xIn, y0, DECK.z0, -DECK_ATANG.x, y1, DECK.z0 + R),
    boxFromMin('r_belakang_kanan', MAT.kayuLantai, DECK_ATANG.x, y0, DECK.z0, xIn, y1, DECK.z0 + R),
    boxFromMin('r_atang_belakang', MAT.kayuLantai, -DECK_ATANG.x, y0, DECK_ATANG.z0, DECK_ATANG.x, y1, DECK_ATANG.z0 + R),
    boxFromMin('r_atang_kiri', MAT.kayuLantai, -DECK_ATANG.x, y0, DECK_ATANG.z0 + R, -axIn, y1, DECK_ATANG.z1),
    boxFromMin('r_atang_kanan', MAT.kayuLantai, axIn, y0, DECK_ATANG.z0 + R, DECK_ATANG.x, y1, DECK_ATANG.z1),
  ];

  return [
    ...beams,
    merge('lantai_balok', joists),
    ...wallJoists,
    ...boards,
    merge('lantai_lis', rim),
  ];
}

// ---------------- kolong_bayangan: soft shade on the ground under the deck ----------------
const SHADE_TEX = 'eksterior/bayangan_kolong.png';
const SHADE_PX = 256;

// Extent of the decal: the outline plus the fade distance (and a little margin of fully clear pixels).
const M = KOLONG.shadeFade + 0.1;
export const SHADE = { x0: -DECK.x - M, x1: DECK.x + M, z0: DECK_ATANG.z0 - M, z1: DECK.z1 + M };

// Signed distance to a rectangle (negative inside).
function sdRect(x, z, r) {
  const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2, hx = (r.x1 - r.x0) / 2, hz = (r.z1 - r.z0) / 2;
  const dx = Math.abs(x - cx) - hx, dz = Math.abs(z - cz) - hz;
  return Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) + Math.min(Math.max(dx, dz), 0);
}
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

// RGBA PNG (dark brown-black; alpha from the distance to the deck outline): 0.55 well inside,
// fading smoothly to 0 at 1.5 m outside the edge. Pure Node (zlib), so `npm run gen` rebuilds it.
function shadePNG(file) {
  const rects = [
    { x0: -DECK.x, x1: DECK.x, z0: DECK.z0, z1: DECK.z1 },
    // the atang rectangle runs on into the main deck, so the shade is continuous across the junction
    { x0: -DECK_ATANG.x, x1: DECK_ATANG.x, z0: DECK_ATANG.z0, z1: DECK_ATANG.z1 + 5 },
  ];
  const W = SHADE_PX, H = SHADE_PX;
  const raw = Buffer.alloc((W * 4 + 1) * H);
  for (let j = 0; j < H; j++) {
    raw[j * (W * 4 + 1)] = 0;                                   // filter: none
    const z = SHADE.z0 + ((j + 0.5) / H) * (SHADE.z1 - SHADE.z0); // row 0 (image top, v 0) = back
    for (let i = 0; i < W; i++) {
      const x = SHADE.x0 + ((i + 0.5) / W) * (SHADE.x1 - SHADE.x0);
      const inside = -Math.min(...rects.map((r) => sdRect(x, z, r)));   // > 0 inside the outline
      const a = KOLONG.shadeAlpha * smooth(-KOLONG.shadeFade, 2.5, inside);
      const o = j * (W * 4 + 1) + 1 + i * 4;
      raw[o] = 26; raw[o + 1] = 20; raw[o + 2] = 14; raw[o + 3] = Math.round(a * 255);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td));
    return Buffer.concat([len, td, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;   // 8 bit RGBA
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, png);
}

export function kolongShade() {
  shadePNG(path.resolve(import.meta.dirname, '../../public/textures', SHADE_TEX));
  const mat = new THREE.MeshStandardMaterial({ name: 'Bayangan_Kolong', color: 0xffffff, roughness: 1, metalness: 0, transparent: true });
  mat.depthWrite = false;            // a decal: never hides what is drawn after it
  mat.userData.texture = SHADE_TEX;
  const { x0, x1, z0, z1 } = SHADE, y = KOLONG.shadeY;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([x0, y, z0, x0, y, z1, x1, y, z1, x1, y, z0]), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
  // u along x, v along z (v 0 = image top = back edge z0), matching shadePNG
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 1, 1, 1, 1, 0]), 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);    // counter-clockwise seen from above: faces +y
  const m = new THREE.Mesh(g, mat);
  m.name = 'kolong_bayangan';
  m.userData.castShadow = false;     // a shade decal casts no shadow of its own
  return m;
}
