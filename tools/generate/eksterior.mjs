// [RINGKASAN] ASET: lantai (dek), dinding luar, pagar usei, dan perakitan eksterior (tiang dan tangga di file lain).
// Dibuat dengan Three.js di Node: BoxGeometry lewat helper geom.mjs, dinding dengan lubang pintu oleh walls.mjs,
// tekstur kayu diberi UV per meter (meterUVs), lalu diekspor jadi GLB oleh glb-writer.mjs.
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// Generates the exterior parts that follow the front layout of the reference Lamin:
// lantai (deck), tiang / tiang_ukir (deck pillars, see eksterior-tiang.mjs), dinding_luar (outer
// walls), pagar (usei railing) and tangga (stairs, see eksterior-tangga.mjs).
// Run: npm run gen:eksterior   (then npm run build:models)
//
// Layout (world, deck top y 1.8): main body x ±15, z -10..0; atang x ±2.5, z -15..-10;
// usei (veranda) z 0..7; two stairs at x = ±6.25, in front of the two doors.
import path from 'node:path';
import * as THREE from 'three';
import { traceMotif } from '../lib/motif-trace.mjs';
import { tataRuangAnchors } from './tata-ruang.mjs';
import { plainGLB } from '../lib/sketchfab.mjs';
import { dinding as polaDinding, band as polaBand } from '../lib/pola.mjs';
import { MAT, boxFromMin, collider, anchor, merge, group, beam } from '../lib/geom.mjs';
import { wall } from '../lib/walls.mjs';
import { writeGLB } from '../lib/glb-writer.mjs';
import { tiang, tiangUkir } from './eksterior-tiang.mjs';
import { tangga, RAIL_X as STAIR_RAIL_X, NEWEL } from './eksterior-tangga.mjs';
import { PENYANGGA } from './tiang-penyangga.mjs';
import { kolongStructure, kolongShade } from './eksterior-kolong.mjs';

const OUT = path.resolve(import.meta.dirname, '../../parts/eksterior');
const f2 = (n) => String(n).padStart(2, '0');

// Floor plan (docs/design/denah-rumah-lamin.png): stairs at the two front corners, doors into the
// dalam amin at x = ±6.25. The middle of the front wall (facing the usei) is closed: no window.
export const STAIR_X = 13.75;      // stairs at the front corners, midway between deck pillars
export const DOOR_X = 6.25;
const FRONT_ROW_Z = 6.7;           // front pillar row = usei post line (deck-local z 7 + USEI_POST.z)
export const USEI_MID_Z = FRONT_ROW_Z / 2;   // 3.35: the usei's middle pillar row, halfway between the front wall (z 0) and the front row
const H = 3.0;                     // wall height above the deck
// Support posts: two in the tilong (x ±2.5), one in the middle of each dalam amin (x ±11, the amin
// runs from the side wall x ±15 to the inner wall x ±7); four in the middle of the usei; the usei
// front row keeps the corner posts (x ±15) plus every other post between them.
export const PENYANGGA_DALAM_X = [-11, -2.5, 2.5, 11];
export const PENYANGGA_USEI_X = [-12.5, -5, 5, 12.5];
export const PENYANGGA_DEPAN_X = [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5];
const AMIN_X = 11;                 // centre of each dalam amin
const DOOR = { w: 0.85, h: 1.8 };
const TILE_USEI = { u: 3.375, v: 2.25 };  // motif_usei.jpg is 3:2
const TILE_DALAM = { u: 1.7, v: 2.25 };   // motif_dalam.jpg is ~3:4

function emit(name, root) {
  const info = writeGLB(path.join(OUT, `${name}.glb`), root);
  console.log(`parts/eksterior/${name}.glb: ${info.nodes} nodes, ${info.meshes} meshes, ${info.bytes} bytes`);
}

// ---------------- lantai: deck slab + atang deck, pillar grid, attachment anchors ----------------
const PILLAR_ROWS = [-10, -5, 0, USEI_MID_Z, FRONT_ROW_Z];   // main pillar rows (z)
const ATANG_ROWS = [-12.5, -15];

function lantai() {
  const kids = [
    // The deck is a timber floor inside the 0.2 m between the pillar tops (y -0.2) and the floor top (y 0):
    // gelagar on every pillar row, joists across them (a doubled one under each inner wall, x ±7), floor
    // boards and a rim board (tools/generate/eksterior-kolong.mjs). x ±15.25: the carved corner pillars
    // (radius ≤ 0.25) stay under the deck. The colliders stay one box per deck area.
    ...kolongStructure({ rows: PILLAR_ROWS, atangRows: ATANG_ROWS }),
    kolongShade(),
    collider('col_lantai', -15.25, -0.2, -10.2, 15.25, 0, 7.0),
    collider('col_lantai_atang_0', -2.7, -0.2, -15.2, 2.7, 0, -10.2),
    anchor('anchor_base', 0, -1.8, 0),
    anchor('anchor_dinding', 0, 0, 0),
    anchor('anchor_interior', 0, 0, 0),
    anchor('anchor_pagar', 0, 0, 7),
    anchor('anchor_tangga_kiri', -STAIR_X, 0, 7),
    anchor('anchor_tangga_kanan', STAIR_X, 0, 7),
  ];
  // Pillar tops at y -0.2. The front row sits on the usei post line (z 6.7 = USEI_POST.z + 7), so
  // every usei post and the railing stand directly over a pillar.
  // Pillars on the outline of the house are carved figures (tiang_ukir), facing out of their side:
  //   anchor_ukir_depan_NN     front row (z 6.7), facing the front (+z)
  //   anchor_ukir_belakang_NN  back of the main body (z -10, except x 0 under the atang doorway)
  //                            and the back of the atang (z -15), facing the back (-z)
  //   anchor_ukir_kiri_NN      left side (x -15) and the atang's left side (x -2.5), facing -x
  //   anchor_ukir_kanan_NN     right side (x 15) and the atang's right side (x 2.5), facing +x
  // The corners belong to the front or back row. Every other pillar is a plain post (anchor_tiang_NN).
  const pillars = [];
  // Rows z = -10, -5, 0, the usei middle row (3.35) and the front row. The usei (z 0 … 6.7) has three
  // evenly spaced rows: 0, 3.35, 6.7.
  for (const z of PILLAR_ROWS)
    for (let c = 0; c < 13; c++) pillars.push([-15 + 2.5 * c, z]);
  for (const z of ATANG_ROWS) for (const x of [-2.5, 0, 2.5]) pillars.push([x, z]);
  for (const x of [-AMIN_X, AMIN_X]) pillars.push([x, -5]);   // under the posts of the side rooms (off the grid)
  const near = (a, b) => Math.abs(a - b) < 1e-6;
  const side = ([x, z]) => {
    if (near(z, FRONT_ROW_Z)) return 'depan';
    if ((near(z, -10) && !near(x, 0)) || near(z, -15)) return 'belakang';
    if (near(x, -15) || (near(x, -2.5) && z < -10)) return 'kiri';
    if (near(x, 15) || (near(x, 2.5) && z < -10)) return 'kanan';
    return null;
  };
  const count = { polos: 0, depan: 0, belakang: 0, kiri: 0, kanan: 0 };
  for (const p of pillars) {
    const sd = side(p);
    const name = sd ? `anchor_ukir_${sd}_${f2(count[sd]++)}` : `anchor_tiang_${f2(count.polos++)}`;
    kids.push(anchor(name, p[0], -0.2, p[1]));
  }
  // Support posts (interior/tiang_penyangga.glb, one asset placed on each anchor), on the deck top
  // and always over a deck pillar: in the tilong/amin under the ridge (z -5), clear of the doors
  // and the inner-wall doorways; in the usei on the middle pillar row (z 3.35), clear of the side railings;
  // and the usei front row (z 6.7, over the carved pillars) that carries the railing and the plate.
  // The two front corner posts get their own anchors: the manifest hides their outward brackets.
  PENYANGGA_DALAM_X.forEach((x, i) => kids.push(anchor(`anchor_penyangga_dalam_${f2(i + 1)}`, x, 0, -5)));
  PENYANGGA_USEI_X.forEach((x, i) => kids.push(anchor(`anchor_penyangga_usei_${f2(i + 1)}`, x, 0, USEI_MID_Z)));
  PENYANGGA_DEPAN_X.forEach((x, i) => kids.push(anchor(`anchor_penyangga_depan_${f2(i + 2)}`, x, 0, FRONT_ROW_Z)));
  // Benches on the usei (interior/bench.glb, a 3-seat bench 1.45 x 0.6 m, the seat faces the part's +z), on the deck top:
  //   anchor_bench_kiri_NN / _kanan_NN   side areas: 4 rows facing the middle of the usei (the manifest turns them: kiri +90,
  //                                      kanan -90), each row 3 benches pushed together along z; the first row is just inside the
  //                                      first front post (x 12.5), the last just inside the second (x 7.5); the strip between the
  //                                      row ends and the walls / railing stays open to walk (and the stairs stay clear)
  //   anchor_bench_tengah_NN             one row of 3 along the front railing, backs to the railing, facing the house (-z; turned 180)
  const BENCH_LEN = 1.45, BENCH_ROWS_X = [11.7, 10.2, 8.7, 7.2], BENCH_ROW_Z = [-1, 0, 1].map((k) => USEI_MID_Z + k * BENCH_LEN);
  BENCH_ROWS_X.forEach((x, r) => BENCH_ROW_Z.forEach((z, c) => {
    kids.push(anchor(`anchor_bench_kiri_${f2(r * 3 + c + 1)}`, -x, 0, z));
    kids.push(anchor(`anchor_bench_kanan_${f2(r * 3 + c + 1)}`, x, 0, z));
  }));
  [-1, 0, 1].forEach((k, i) => kids.push(anchor(`anchor_bench_tengah_${f2(i + 1)}`, k * BENCH_LEN, 0, 6.3)));
  kids.push(...tataRuangAnchors(anchor));   // the furniture of the two side rooms
  kids.push(anchor('anchor_penyangga_ujung_kiri', -15, 0, FRONT_ROW_Z));
  kids.push(anchor('anchor_penyangga_ujung_kanan', 15, 0, FRONT_ROW_Z));
  return group('lantai', kids);
}

// ---------------- door leaf (pintu), standing open ----------------
// jambX: x of the hinge jamb of the opening; s: +1 when the opening runs from the jamb towards +x, -1 towards -x.
// faceZ: z of the hinge line, just off the wall face (or frame) on the side the door opens to (-z).
// Leaf: four vertical planks (alternating 4 / 3.4 cm, so the joints read), two ledges and a brace on the face
// it opens to, 1 cm clear of the jambs and the floor. Open by DOOR_OPEN past closed, i.e. 10° past square.
export const DOOR_OPEN = 100;
export const DOOR_LEAF = { gap: 0.01, t: 0.04, ledge: 0.025 };
function pintu(name, jambX, faceZ, s) {
  const { gap, t, ledge } = DOOR_LEAF;
  const W = DOOR.w - 2 * gap, y0 = gap, y1 = DOOR.h - gap;
  const U = (u0, u1) => (s > 0 ? [u0, u1] : [-u1, -u0]);   // leaf-local x: along the closed leaf, away from the hinge
  const boxes = [];
  for (let k = 0; k < 4; k++) {
    const [a, b] = U((k * W) / 4, ((k + 1) * W) / 4);
    boxes.push(boxFromMin(`p${k}`, MAT.kayuDinding, a, y0, 0, b, y1, k % 2 ? t - 0.006 : t));
  }
  for (const [ya, yb] of [[0.25, 0.37], [1.42, 1.54]]) {
    const [a, b] = U(0.05, W - 0.05);
    boxes.push(boxFromMin(`l${ya}`, MAT.kayuDinding, a, ya, -ledge, b, yb, 0));
  }
  // brace from the low ledge at the hinge side up to the high ledge at the latch side
  boxes.push(beam('brace', MAT.kayuDinding, [s * 0.14, 0.37, -ledge / 2 + 0.001], [s * (W - 0.14), 1.42, -ledge / 2 + 0.001], ledge - 0.002, 0.1));
  const leaf = merge(name, boxes);
  // closed: leaf-local +z is the side away from where it opens; open: turn about the hinge (y axis)
  const rot = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(s * DOOR_OPEN));
  leaf.geometry.applyMatrix4(rot.setPosition(jambX + s * gap, 0, faceZ));
  leaf.geometry.computeBoundingBox();
  const b = leaf.geometry.boundingBox;
  return [leaf, collider(`col_${name}`, b.min.x, 0, b.min.z, b.max.x, DOOR.h, b.max.z)];
}

// ---------------- dinding_luar: outer walls, two doors (front), doorway to the atang ----------------
function dindingLuar() {
  const parts = [];
  const add = (w) => parts.push(...w.meshes, ...w.colliders);
  const door = (a) => ({ a0: a - DOOR.w / 2, a1: a + DOOR.w / 2, y0: 0, y1: DOOR.h });
  const dalam = { decor: polaBand };   // inside: a border band along the top and the bottom (tools/lib/pola.mjs)

  // Front wall: faces the usei (veranda) → the scroll pattern on a red ground outside, border bands inside.
  add(wall('dinding_depan', {
    axis: 'z', c: 0, t: 0.12, a0: -15, a1: 15, H,
    openings: [door(-DOOR_X), door(DOOR_X)],   // the middle of the front wall stays closed
    faces: [{ side: 1, decor: polaDinding }, { side: -1, ...dalam }],
    frameSide: 1,
  }));
  // Back wall: doorway to the atang.
  // The middle part (x ±2.5) faces into the atang, so it is motif_dalam on both sides.
  add(wall('dinding_belakang', {
    axis: 'z', c: -10, t: 0.12, a0: -15, a1: 15, H,
    openings: [door(0)],
    splits: [-2.5, 2.5],
    faces: [
      { side: -1, limit: [-2.5, 2.5], decor: (ctx, piece, i) => (Math.abs((piece.a0 + piece.a1) / 2) < 2.5 ? polaBand(ctx, piece, i) : null) },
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

  // Door leaves (S10): plank doors standing open inward (-z) at DOOR_OPEN, hinged on the jamb nearer the inner
  // wall (front doors) / on the -x jamb (atang doorway, opening into the atang). Each gets a thin collider round
  // the open leaf that leaves the doorway free.
  parts.push(...pintu('pintu_depan_kiri', -DOOR_X - DOOR.w / 2, -0.06 - 0.02, 1));
  parts.push(...pintu('pintu_depan_kanan', DOOR_X + DOOR.w / 2, -0.06 - 0.02, -1));
  parts.push(...pintu('pintu_atang', -DOOR.w / 2, -10.06 - 0.04 - 0.01, 1));   // in front of the frame on the atang side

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
// the railing motif may be Draco-compressed: decoded once (tools/lib/sketchfab.mjs)
const PAGAR_MOTIF = await plainGLB(path.resolve(import.meta.dirname, '../../parts/eksterior/raw/pagar-motif.glb'));

// Pigment colours for the railing motif (sRGB), by part name of the traced motif.
const MOTIF_PIGMENT = { emas: 0xc4962f, merah: 0x9c2a1e, hijau: 0x2e4a2b, abu: 0xb8ab8e };

function pagar() {
  if (NEWEL.z !== USEI_POST.z) throw new Error('stair newel line must be the usei post line');
  if (Math.abs(7 + USEI_POST.z - FRONT_ROW_Z) > 1e-9) throw new Error('usei posts must stand over the front pillar row');
  const kayu = [], motifs = [], cols = [], sides = { kiri: [], kanan: [] };
  const RAIL_TOP = NEWEL.railTop;           // 1.3 above the deck (1.08 + 20 %, rounded)
  const PANEL_TOP = 1.2;                     // motif panel 0.1 … 1.2 (1.0 + 20 %), top rail 1.2 … 1.3
  const T = 0.08;                            // rail thickness
  const Z = USEI_POST.z, R = USEI_POST.r;
  const FRONT_WALL = -6.9;                   // world z 0.1 (front wall outer face) in pagar-local z

  // One straight run of railing between two points on a line along x (front) or z (sides).
  // An end that meets a support post (post0 / post1) follows the post's profile: the bottom rail
  // (y 0 … 0.1) butts into the umpak, the panel (y 0.1 … 1.2) into the carved foot, and the top
  // rail (y 1.2 … 1.3) runs on to the shaft.
  const UMPAK_IN = PENYANGGA.umpakHalf - PENYANGGA.half, KAKI_IN = PENYANGGA.footHalf - PENYANGGA.half;
  if (Math.abs(PENYANGGA.baseTop - PANEL_TOP) > 1e-9) throw new Error(`the carved foot must end where the top rail starts (y ${PANEL_TOP})`);
  // The carved motif tile (parts/eksterior/raw/pagar-motif.glb, traced and simplified by
  // tools/lib/motif-trace.mjs): one shared geometry per colour. The railing is a solid wall (0.04 thick,
  // 0.1 … 1.2) and the tiles are stuck on both of its faces, so the motif shows from the stairs and from
  // the veranda. A run is divided into whole tiles that fill the panel height; a run shorter than about
  // half a tile (beside the stairs) stays a plain wall.
  const MOTIF = traceMotif(PAGAR_MOTIF);
  const motifMats = MOTIF.parts.map((p) => {
    const m = new THREE.MeshStandardMaterial({ name: `Motif_Pagar_${p.name}`, roughness: 0.65, metalness: 0 });
    // The traced source uses pure primaries (yellow 1,1,0.03 / red 1,0.03,0.03 / near-white frames),
    // which look like plastic. Natural Dayak pigments are earthy: ochre, brick red, deep green, bone.
    if (MOTIF_PIGMENT[p.name]) m.color.set(MOTIF_PIGMENT[p.name]); else m.color.setRGB(...p.rgb);
    return m;
  });
  const WALL = 0.02;                                         // half thickness of the railing wall
  const PANEL_H = PANEL_TOP - 0.1;
  const S_FULL = (PANEL_H + 0.01) / MOTIF.height;            // 1 cm of overlap into the rails, so the tile is joined to them
  const placeMotifs = (along, c, m0, m1, name) => {
    const span = m1 - m0;
    if (span < 0.55 * MOTIF.width * S_FULL) return [];
    const n = Math.max(1, Math.round(span / (MOTIF.width * S_FULL * 1.04)));
    const pitch = span / n;
    const s = Math.min(S_FULL, (pitch * 0.97) / MOTIF.width);
    const out = [];
    for (let k = 0; k < n; k++) {
      for (const face of [1, -1]) {                           // +1: outwards (+z or +x), -1: towards the deck
        const g = new THREE.Group();
        g.name = `${name}_${k}${face > 0 ? 'a' : 'b'}`;
        g.scale.setScalar(s);
        const mid = m0 + (k + 0.5) * pitch;
        const y0 = 0.1 - 0.005 + (S_FULL - s) * MOTIF.height / 2;
        if (along === 'x') { g.position.set(mid, y0, c + face * WALL); g.rotation.y = face > 0 ? 0 : Math.PI; }
        else { g.position.set(c + face * WALL, y0, mid); g.rotation.y = face > 0 ? Math.PI / 2 : -Math.PI / 2; }
        MOTIF.parts.forEach((p, i) => {
          const mesh = new THREE.Mesh(p.geometry, motifMats[i]);   // shared geometry: written once in the GLB
          mesh.name = `motif_${p.name}`;
          mesh.userData.castShadow = false;                        // the sun's shadow map is static; a tile's shadow adds nothing
          g.add(mesh);
        });
        out.push(g);
      }
    }
    return out;
  };
  const run = (out, name, along, c, a0, a1, post0 = false, post1 = false) => {
    const lo0 = a0 + (post0 ? UMPAK_IN : 0), lo1 = a1 - (post1 ? UMPAK_IN : 0);
    const mid0 = a0 + (post0 ? KAKI_IN : 0), mid1 = a1 - (post1 ? KAKI_IN : 0);
    const box = (n, mat, y0, y1, half, tile, b0 = a0, b1 = a1) => along === 'x'
      ? boxFromMin(n, mat, b0, y0, c - half, b1, y1, c + half, tile)
      : boxFromMin(n, mat, c - half, y0, b0, c + half, y1, b1, tile);
    out.push(box(`${name}_bawah`, MAT.kayuDinding, 0, 0.1, T / 2, undefined, lo0, lo1));
    out.push(box(`${name}_atas`, MAT.kayuDinding, PANEL_TOP, RAIL_TOP, T / 2 + 0.02));
    out.push(box(`${name}_dinding`, MAT.kayuDinding, 0.1, PANEL_TOP, WALL, undefined, mid0, mid1));   // the railing wall
    motifs.push(...placeMotifs(along, c, mid0, mid1, `${name}_motif`));
    cols.push(along === 'x'
      ? collider(`col_${name}`, lo0, 0, c - T / 2, lo1, RAIL_TOP, c + T / 2)
      : collider(`col_${name}`, c - T / 2, 0, lo0, c + T / 2, RAIL_TOP, lo1));
  };
  const post = (out, name, x, z, half = 0.06) => {
    out.push(boxFromMin(name, MAT.kayuDinding, x - half, 0, z - half, x + half, RAIL_TOP + 0.06, z + half));
    cols.push(collider(`col_${name}`, x - half, 0, z - half, x + half, RAIL_TOP + 0.06, z + half));
  };

  // Front: bays between neighbouring usei posts (the corners and PENYANGGA_DEPAN_X).
  let i = 0;
  const posts = [-15, ...PENYANGGA_DEPAN_X, 15];
  for (let k = 0; k < posts.length - 1; k++) {
    const a = posts[k] + R, b = posts[k + 1] - R;
    const stair = [-STAIR_X, STAIR_X].find((sx) => sx > a && sx < b);
    if (stair === undefined) { run(kayu, `pagar_${i++}`, 'x', Z, a, b, true, true); continue; }
    const g0 = stair - STAIR_RAIL_X, g1 = stair + STAIR_RAIL_X;
    run(kayu, `pagar_${i++}`, 'x', Z, a, g0 - 0.06, true, false);
    run(kayu, `pagar_${i++}`, 'x', Z, g1 + 0.06, b, false, true);
    post(kayu, `newel_${i}_a`, g0, Z);
    post(kayu, `newel_${i}_b`, g1, Z);
  }

  // Sides: from the front wall (end post against the wall) to the corner usei post.
  for (const [s, tag] of [[-1, 'kiri'], [1, 'kanan']]) {
    const x = s * 15, z0 = FRONT_WALL + 0.12, z1 = Z - R;
    post(sides[tag], `sisi_${tag}_tiang_dinding`, x, FRONT_WALL + 0.06);
    const mid = USEI_MID_Z - 7;               // pagar-local z of the middle pillar row: the side railing's middle post stands over it
    post(sides[tag], `sisi_${tag}_tiang_tengah`, x, mid);
    run(sides[tag], `sisi_${tag}_a`, 'z', x, z0, mid - 0.06);
    run(sides[tag], `sisi_${tag}_b`, 'z', x, mid + 0.06, z1, false, true);
  }

  return group('pagar',
    merge('pagar_kayu', kayu),
    merge('pagar_sisi_kiri_kayu', sides.kiri),
    merge('pagar_sisi_kanan_kayu', sides.kanan),
    motifs,
    cols,
    anchor('anchor_base', 0, 0, 0));
}

// The usei front row is tiang_penyangga too (anchor_penyangga_depan_*): the railing runs from
// post to post on this line, butting into the post shafts.
export const USEI_POST = { z: -0.3, r: PENYANGGA.half };

emit('lantai', lantai());
emit('tiang', tiang());
emit('tiang_ukir', tiangUkir());
emit('dinding_luar', dindingLuar());
emit('pagar', pagar());
emit('tangga', tangga());
