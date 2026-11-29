// Generates the exterior parts that follow the front layout of the reference Lamin:
// lantai (deck), tiang / tiang_ukir (deck pillars, see eksterior-tiang.mjs), dinding_luar (outer
// walls), pagar (usei railing), tiang_usei (usei posts) and tangga (stairs, see eksterior-tangga.mjs).
// Run: npm run gen:eksterior   (then npm run build:models)
//
// Layout (world, deck top y 1.8): main body x ±15, z -10..0; atang x ±2.5, z -15..-10;
// usei (veranda) z 0..7; two stairs at x = ±6.25, in front of the two doors.
import path from 'node:path';
import { MAT, boxFromMin, cylinder, collider, anchor, merge, group } from '../lib/geom.mjs';
import { wall } from '../lib/walls.mjs';
import { writeGLB } from '../lib/glb-writer.mjs';
import { tiang, tiangUkir } from './eksterior-tiang.mjs';
import { tangga, RAIL_X as STAIR_RAIL_X, NEWEL } from './eksterior-tangga.mjs';

const OUT = path.resolve(import.meta.dirname, '../../parts/eksterior');
const f2 = (n) => String(n).padStart(2, '0');

// Floor plan (docs/design/denah-rumah-lamin.png): stairs at the two front corners, doors into the
// dalam amin at x = ±6.25, one pamen matai window in the middle of the front wall.
export const STAIR_X = 13.75;      // stairs at the front corners, midway between deck pillars
export const DOOR_X = 6.25;
const FRONT_ROW_Z = 6.7;           // front pillar row = usei post line (deck-local z 7 + USEI_POST.z)        // front doors, at the edges of the dalam amin
const H = 3.0;                     // wall height above the deck
const DOOR = { w: 0.85, h: 1.8 };
const PAMEN = { w: 0.8, y0: 0.6, y1: 1.8 }; // pamen matai: 0.8 × 1.2 window, sill 0.6
const TILE_USEI = { u: 3.375, v: 2.25 };  // motif_usei.jpg is 3:2
const TILE_DALAM = { u: 1.7, v: 2.25 };   // motif_dalam.jpg is ~3:4

function emit(name, root) {
  const info = writeGLB(path.join(OUT, `${name}.glb`), root);
  console.log(`parts/eksterior/${name}.glb: ${info.nodes} nodes, ${info.meshes} meshes, ${info.bytes} bytes`);
}

// ---------------- lantai: deck slab + atang deck, pillar grid, attachment anchors ----------------
function lantai() {
  const kids = [
    // x ±15.25: the carved corner pillars (radius ≤ 0.25) stay under the deck
    boxFromMin('lantai_slab', MAT.kayuUlin, -15.25, -0.2, -10.2, 15.25, 0, 7.0),
    collider('col_lantai', -15.25, -0.2, -10.2, 15.25, 0, 7.0),
    boxFromMin('lantai_atang', MAT.kayuUlin, -2.7, -0.2, -15.2, 2.7, 0, -10.2),
    collider('col_lantai_atang_0', -2.7, -0.2, -15.2, 2.7, 0, -10.2),
    anchor('anchor_base', 0, -1.8, 0),
    anchor('anchor_dinding', 0, 0, 0),
    anchor('anchor_interior', 0, 0, 0),
    anchor('anchor_pagar', 0, 0, 7),
    anchor('anchor_tangga_kiri', -STAIR_X, 0, 7),
    anchor('anchor_tangga_kanan', STAIR_X, 0, 7),
  ];
  // Pillar tops at y -0.2. The front row sits on the usei post line (z 6.7 = USEI_POST.z + 7), so
  // every usei post and the railing stand directly over a pillar. It gets carved figure pillars
  // (anchor_ukir_NN); everything else is a plain pillar (anchor_tiang_NN).
  let n = 0, u = 0;
  for (const z of [-10, -5, 0, 2.5, 5])
    for (let c = 0; c < 13; c++) kids.push(anchor(`anchor_tiang_${f2(n++)}`, -15 + 2.5 * c, -0.2, z));
  for (let c = 0; c < 13; c++) kids.push(anchor(`anchor_ukir_${f2(u++)}`, -15 + 2.5 * c, -0.2, FRONT_ROW_Z));
  for (const z of [-12.5, -15])
    for (const x of [-2.5, 0, 2.5]) kids.push(anchor(`anchor_tiang_${f2(n++)}`, x, -0.2, z));
  return group('lantai', kids);
}

// ---------------- dinding_luar: outer walls, two doors + pamen matai (front), doorway to the atang ----------------
function dindingLuar() {
  const parts = [];
  const add = (w) => parts.push(...w.meshes, ...w.colliders);
  const door = (a) => ({ a0: a - DOOR.w / 2, a1: a + DOOR.w / 2, y0: 0, y1: DOOR.h });
  const win = (a) => ({ a0: a - PAMEN.w / 2, a1: a + PAMEN.w / 2, y0: PAMEN.y0, y1: PAMEN.y1 });
  const dalam = { mat: MAT.motifDalam, tile: TILE_DALAM };

  // Front wall: faces the usei (veranda) → motif_usei outside, motif_dalam inside.
  add(wall('dinding_depan', {
    axis: 'z', c: 0, t: 0.12, a0: -15, a1: 15, H,
    openings: [door(-DOOR_X), win(0), door(DOOR_X)],
    faces: [{ side: 1, mat: MAT.motifUsei, tile: TILE_USEI }, { side: -1, ...dalam }],
    frameSide: 1,
  }));
  // Back wall: doorway to the atang.
  // The middle part (x ±2.5) faces into the atang, so it is motif_dalam on both sides.
  add(wall('dinding_belakang', {
    axis: 'z', c: -10, t: 0.12, a0: -15, a1: 15, H,
    openings: [door(0)],
    splits: [-2.5, 2.5],
    faces: [
      { side: -1, mat: (a) => (Math.abs(a) < 2.5 ? MAT.motifDalam : null), tile: TILE_DALAM },
      { side: 1, ...dalam },
    ],
    frameSide: -1,
  }));
  // Side walls (between the front and back walls).
  add(wall('dinding_kiri', {
    axis: 'x', c: -15, t: 0.12, a0: -9.94, a1: -0.06, H,
    faces: [{ side: 1, ...dalam }],
  }));
  add(wall('dinding_kanan', {
    axis: 'x', c: 15, t: 0.12, a0: -9.94, a1: -0.06, H,
    faces: [{ side: -1, ...dalam }],
  }));
  // Atang (rear annex) walls.
  add(wall('dinding_atang_belakang', {
    axis: 'z', c: -15, t: 0.12, a0: -2.56, a1: 2.56, H,
    faces: [{ side: 1, ...dalam }],
  }));
  add(wall('dinding_atang_kiri', {
    axis: 'x', c: -2.5, t: 0.12, a0: -14.94, a1: -10.06, H,
    faces: [{ side: 1, ...dalam }],
  }));
  add(wall('dinding_atang_kanan', {
    axis: 'x', c: 2.5, t: 0.12, a0: -14.94, a1: -10.06, H,
    faces: [{ side: -1, ...dalam }],
  }));

  return group('dinding_luar', parts,
    anchor('anchor_base', 0, 0, 0),
    anchor('anchor_rangka', 0, H, 0)); // roof frame (interior/rangka.glb) sits on the wall tops
}

// ---------------- pagar: usei railing between the usei posts ----------------
// Local origin = deck front edge centre (world z 7). The front railing stands on the usei post
// line (z = USEI_POST.z): each run goes from post to post, so the posts carry it. Each stair bay
// gets an opening framed by two newel posts on the stair handrail lines (stair x ± STAIR_RAIL_X);
// the stair handrails end in these newels. Side railings stand on the corner-post line (x = ±15)
// and run from the corner post back to the front wall, with an end post against the wall.
function pagar() {
  if (NEWEL.z !== USEI_POST.z) throw new Error('stair newel line must be the usei post line');
  if (Math.abs(7 + USEI_POST.z - FRONT_ROW_Z) > 1e-9) throw new Error('usei posts must stand over the front pillar row');
  const kayu = [], panels = [], cols = [], sides = { kiri: [], kanan: [] };
  const RAIL_TOP = NEWEL.railTop;           // 1.08 above the deck
  const T = 0.08;                            // rail thickness
  const Z = USEI_POST.z, R = USEI_POST.r;
  const TILE_PAGAR = { u: 0.9 * (686 / 112), v: 0.9 };
  const FRONT_WALL = -6.9;                   // world z 0.1 (front wall outer face) in pagar-local z

  // One straight run of railing between two points on a line along x (front) or z (sides).
  const run = (out, name, along, c, a0, a1) => {
    const box = (n, mat, y0, y1, half, tile) => along === 'x'
      ? boxFromMin(n, mat, a0, y0, c - half, a1, y1, c + half, tile)
      : boxFromMin(n, mat, c - half, y0, a0, c + half, y1, a1, tile);
    out.push(box(`${name}_bawah`, MAT.kayuGelap, 0, 0.1, T / 2));
    out.push(box(`${name}_atas`, MAT.kayuGelap, 1.0, RAIL_TOP, T / 2 + 0.02));
    panels.push({ side: along === 'x' ? null : (c < 0 ? 'kiri' : 'kanan'), mesh: box(`${name}_panel`, MAT.motifPagar, 0.1, 1.0, 0.02, TILE_PAGAR) });
    cols.push(along === 'x'
      ? collider(`col_${name}`, a0, 0, c - T / 2, a1, RAIL_TOP, c + T / 2)
      : collider(`col_${name}`, c - T / 2, 0, a0, c + T / 2, RAIL_TOP, a1));
  };
  const post = (out, name, x, z, half = 0.06) => {
    out.push(boxFromMin(name, MAT.kayuGelap, x - half, 0, z - half, x + half, RAIL_TOP + 0.06, z + half));
    cols.push(collider(`col_${name}`, x - half, 0, z - half, x + half, RAIL_TOP + 0.06, z + half));
  };

  // Front: bays between neighbouring usei posts (x = -15 … 15 every 2.5 m).
  let i = 0;
  for (let x = -15; x < 15 - 1e-9; x += 2.5) {
    const a = x + R, b = x + 2.5 - R;
    const stair = [-STAIR_X, STAIR_X].find((sx) => sx > a && sx < b);
    if (stair === undefined) { run(kayu, `pagar_${i++}`, 'x', Z, a, b); continue; }
    const g0 = stair - STAIR_RAIL_X, g1 = stair + STAIR_RAIL_X;
    run(kayu, `pagar_${i++}`, 'x', Z, a, g0 - 0.06);
    run(kayu, `pagar_${i++}`, 'x', Z, g1 + 0.06, b);
    post(kayu, `newel_${i}_a`, g0, Z);
    post(kayu, `newel_${i}_b`, g1, Z);
  }

  // Sides: from the front wall (end post against the wall) to the corner usei post.
  for (const [s, tag] of [[-1, 'kiri'], [1, 'kanan']]) {
    const x = s * 15, z0 = FRONT_WALL + 0.12, z1 = Z - R;
    post(sides[tag], `sisi_${tag}_tiang_dinding`, x, FRONT_WALL + 0.06);
    const mid = (z0 + z1) / 2;
    post(sides[tag], `sisi_${tag}_tiang_tengah`, x, mid);
    run(sides[tag], `sisi_${tag}_a`, 'z', x, z0, mid - 0.06);
    run(sides[tag], `sisi_${tag}_b`, 'z', x, mid + 0.06, z1);
  }

  const panelsOf = (side) => panels.filter((p) => p.side === side).map((p) => p.mesh);
  return group('pagar',
    merge('pagar_kayu', kayu),
    merge('pagar_panel', panelsOf(null)),
    merge('pagar_sisi_kiri_kayu', sides.kiri),
    merge('pagar_sisi_kanan_kayu', sides.kanan),
    merge('pagar_sisi_kiri_panel', panelsOf('kiri')),
    merge('pagar_sisi_kanan_panel', panelsOf('kanan')),
    cols,
    anchor('anchor_base', 0, 0, 0));
}

// ---------------- tiang_usei: round posts that carry the usei roof frame ----------------
// Same origin as pagar (deck front edge). One row just behind the railing, every 2.5 m
// (x = ±15 / ±12.5 flank the stair openings), from the deck up to the wall-top level (3.0 m).
export const USEI_POST = { z: -0.3, r: 0.12 };
function tiangUsei() {
  const parts = [];
  let i = 0;
  for (let x = -15; x <= 15 + 1e-9; x += 2.5) {
    const n = String(++i).padStart(2, '0');
    parts.push(cylinder(`tiang_usei_${n}`, MAT.kayuUlin, USEI_POST.r, H, x, H / 2, USEI_POST.z, 16));
    parts.push(collider(`col_tiang_usei_${n}`, x - USEI_POST.r, 0, USEI_POST.z - USEI_POST.r, x + USEI_POST.r, H, USEI_POST.z + USEI_POST.r));
  }
  return group('tiang_usei', parts, anchor('anchor_base', 0, 0, 0));
}

emit('lantai', lantai());
emit('tiang', tiang());
emit('tiang_ukir', tiangUkir());
emit('dinding_luar', dindingLuar());
emit('pagar', pagar());
emit('tiang_usei', tiangUsei());
emit('tangga', tangga());
