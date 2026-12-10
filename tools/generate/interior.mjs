// [RINGKASAN] ASET: dinding dalam (pemisah dalam amin, tilong, dan atang), tiang_penyangga (lewat tiang-penyangga.mjs), dan rangka atap.
// Dibuat dengan: kotak untuk dinding dan balok rangka (gording, kasau, balok bubungan), ExtrudeGeometry untuk tebeng
// (penutup segitiga di ujung atap).
// Rangka adalah dasar tempat atap (tim atap) dipasang; anchor_atap menentukan letak atap.
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// Generates the interior parts: dinding_dalam (inner walls), tiang_penyangga (the one carved
// support post, placed in the tilong, the dalam amin and the usei — see tiang-penyangga.mjs) and rangka (the roof frame between the
// wall/post tops and the roofs).
// Run: npm run gen:interior   (then npm run build:models)
//
// The roof team builds on the rangka. Every roof is a gable; its underside must follow the
// purlin (gording) and ridge-beam tops. In rangka-local coordinates (origin = front wall top centre, world (0, 4.8, 0)):
//   atap (main)      : anchor_atap (0, 0.2, 0). Eaves on the wall lines z +0.1 / -10.1, ridge along x
//                      at z -5, 3.0 up, x ±15.8
//   atap_atang       : anchor_atap_atang (0, 0.2, -12.5). Eaves x ±3.2, ridge along z at x 0, 2.2 up.
//                      Frame from the back wall line (z -10.1) to z -15.5; the roof runs on forward
//                      into the main roof's back slope (valleys)
//   atap_usei_kiri   : anchor_atap_usei_kiri (-11.425, 0.2, 0.1). Eaves z 0.1 / 7.4, ridge at z 3.75,
//                      2.0 up. The back eave is the main front eave: the roofs meet in a valley on the wall
//   atap_usei_tengah : anchor_atap_usei_tengah (0, 0.7, 0.1). Same shape, 0.5 m higher ("_ - _"); the
//                      frame ends at the wall, the roof's back slope runs on until it lands on the main roof
//   atap_usei_kanan  : anchor_atap_usei_kanan (11.425, 0.2, 0.1)
import path from 'node:path';
import * as THREE from 'three';
import { MAT, meterUVs, boxFromMin, cylinder, anchor, merge, group, beam } from '../lib/geom.mjs';
import { wall } from '../lib/walls.mjs';
import { band as polaBand } from '../lib/pola.mjs';
import { writeGLB } from '../lib/glb-writer.mjs';
import { tiangPenyangga, SIKU_DIM } from './tiang-penyangga.mjs';
import { lampu } from './lampu.mjs';
import { bench } from './bench.mjs';
import { perabot, PERABOT } from './perabot.mjs';
import { koleksi, KOLEKSI_PARTS } from './koleksi.mjs';

const OUT = path.resolve(import.meta.dirname, '../../parts/interior');
const H = 3.0;                          // wall height = floor to frame (floor plan: dinding 3 m)
const TILE_DALAM = { u: 1.7, v: 2.25 };

function emit(name, root) {
  const info = writeGLB(path.join(OUT, `${name}.glb`), root);
  console.log(`parts/interior/${name}.glb: ${info.nodes} nodes, ${info.meshes} meshes, ${info.bytes} bytes`);
}

// ---------------- dinding_dalam: inner walls at x = ±7 (amin | tilong | amin) ----------------
// Origin = floor-top centre. Each wall has a doorway at z = -5.
function dindingDalam() {
  const parts = [];
  for (const [name, x] of [['dinding_dalam_kiri', -7], ['dinding_dalam_kanan', 7]]) {
    const w = wall(name, {
      axis: 'x', c: x, t: 0.1, a0: -9.94, a1: -0.06, H,
      openings: [{ a0: -5.425, a1: -4.575, y0: 0, y1: 1.8 }],
      faces: [{ side: 1, decor: polaBand }, { side: -1, decor: polaBand }],
      frameSide: x < 0 ? 1 : -1, // frames face the tilong (middle room)
    });
    parts.push(...w.meshes, ...w.colliders);
  }
  return group('dinding_dalam', parts, anchor('anchor_base', 0, 0, 0));
}

// ---------------- rangka: roof frames ----------------
const K = () => MAT.kayuRangka;

// One gable frame with its ridge along x. Pushes meshes into `out` (arrays per member kind).
//   x0..x1          extent along the ridge (rafters), trusses at `trusses`
//   zA > zR > zB    front eave, ridge, back eave;  wA / wB: where the truss rafters start
//   yBase, rise     roof underside at the eaves / ridge height above that
//   tieTop          top of the tie beams the trusses stand on
//   flushX0         purlins and ridge beam start at x0 instead of overhanging it (x0 meets another roof)
//   over            how far purlins and ridge beam run past x0/x1 (must stay inside the roof's own edge)
function gableFrame(out, { x0, x1, trusses, zA, zR, zB, wA, wB, yBase, rise, tieTop, flushX0 = false, over = 0.2 }) {
  // Simplified traditional gable frame: on each tie beam a kuda-kuda (two principal rafters, a
  // king post, two struts); along the roof two purlins (gording) per slope and the ridge beam
  // (bubungan). The roof rests directly on the purlins and the ridge beam (their tops lie on the
  // roof plane), so there are no common rafters, collar ties or wind braces.
  const top = yBase + rise;
  const roof = (z) => yBase + rise * (z >= zR ? (zA - z) / (zA - zR) : (z - zB) / (zR - zB));
  const GD = 0.12;                                 // purlin depth
  const xa = flushX0 ? x0 : x0 - over, xb = x1 + over;
  for (const zE of [zA, zB]) {
    for (const t of [1 / 3, 2 / 3]) {
      const z = zE + t * (zR - zE);
      out.gording.push(boxFromMin('g', K(), xa, roof(z) - GD, z - 0.06, xb, roof(z), z + 0.06));
    }
  }
  out.bubungan.push(boxFromMin('r', K(), xa, top - 0.2, zR - 0.08, xb, top, zR + 0.08));
  for (const x of trusses) {
    // principal rafters carry the purlins: their top face lies GD under the roof plane
    out.kuda.push(beam('p', K(), [x, roof(wA) - GD, wA], [x, top - GD, zR], 0.12, 0.16, true));
    out.kuda.push(beam('p', K(), [x, roof(wB) - GD, wB], [x, top - GD, zR], 0.12, 0.16, true));
    out.kuda.push(boxFromMin('kp', K(), x - 0.07, tieTop, zR - 0.07, x + 0.07, top - 0.2, zR + 0.07));
    for (const w of [wA, wB]) {
      const z = (w + zR) / 2;
      out.kuda.push(beam('st', K(), [x, tieTop + 0.05, zR + Math.sign(w - zR) * 0.08], [x, roof(z) - GD - 0.16, z], 0.1, 0.1));
    }
  }
}

// Bakes a rotation about Y (degrees) into the meshes, so a frame built along x can run along z.
function rotateY(meshes, deg) {
  const m = new THREE.Matrix4().makeRotationY(THREE.MathUtils.degToRad(deg));
  for (const mesh of meshes) { mesh.updateMatrix(); mesh.applyMatrix4(m); }
  return meshes;
}

const newOut = () => ({ plate: [], tie: [], kuda: [], kasau: [], gording: [], bubungan: [], tebeng: [] });

// Gable infill (tebeng): a plank panel closing the triangle between the frame and the roof at a
// gable end, so the roof space is not open to the sky. The panel lies in the y-z plane at
// x = xFace (outer face), `dir` = ±1 pointing outwards, D thick (inwards). Its top follows the
// roof underside (a hair below it) from z1 over the ridge to z0; its bottom is level at y0, or
// follows `below(z)` (another roof's underside) where only a band between two roofs is open.
const TEBENG_D = 0.05;
function tebeng(out, { xFace, dir, zA, zR, zB, yBase, rise, z0, z1, y0 = 0, below = null }) {
  const roof = (z) => yBase + rise * (z >= zR ? (zA - z) / (zA - zR) : (z - zB) / (zR - zB)) - 0.01;
  const pts = [[z1, roof(z1)], [zR, roof(zR)], [z0, roof(z0)]];
  if (below) pts.push([z0, below(z0)], [zR, below(zR)], [z1, below(z1)]);
  else pts.push([z0, y0], [z1, y0]);
  // shape u = -z, v = y; extruded along local +z, then turned +90° about y: (u, v, w) -> (w, v, -u)
  const shape = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: TEBENG_D, bevelEnabled: false });
  g.rotateY(Math.PI / 2);
  g.translate(dir > 0 ? xFace - TEBENG_D : xFace, 0, 0);
  const m = new THREE.Mesh(meterUVs(g, MAT.kayuDinding.userData.tile ?? 1), MAT.kayuDinding);
  m.name = 'tb';
  out.tebeng.push(m);
}

function rangka() {
  const main = newOut(), atang = newOut(), usei = newOut();
  const range = (a, b, step) => { const r = []; for (let v = a; v <= b + 1e-9; v += step) r.push(+v.toFixed(4)); return r; };

  // ---- main body (tilong + amin): plates on the walls, tie beams every 2.5 m, gable frame
  main.plate.push(boxFromMin('pd', K(), -15.1, 0, -0.1, 15.1, 0.2, 0.1));
  main.plate.push(boxFromMin('pb', K(), -15.1, 0, -10.1, 15.1, 0.2, -9.9));
  main.plate.push(boxFromMin('pl', K(), -15.1, 0, -9.9, -14.9, 0.2, -0.1));
  main.plate.push(boxFromMin('pr', K(), 14.9, 0, -9.9, 15.1, 0.2, -0.1));
  for (const x of [...range(-15, 15, 2.5), -11, 11]) main.tie.push(boxFromMin('t', K(), x - 0.08, 0, -10.1, x + 0.08, 0.2, 0.1)); // ±11: over the amin posts
  // balok melintang (along x) over the tilong/amin post row (z -5): the posts' ±x brackets carry it,
  // the ±z brackets carry the tie beams; together they make the cross the posts' brackets hold.
  main.plate.push(boxFromMin('px', K(), -15.1, 0, -5.09, 15.1, 0.2, -4.91));
  // eaves on the outer wall faces (z 0.1 / -10.1): the usei roofs meet the front eave there.
  // The truss feet stand 0.5 m in from the eaves, on the tie beams (closer in, the principal
  // rafters would dip below the wall plates).
  gableFrame(main, { x0: -15, x1: 15, trusses: range(-15, 15, 2.5), zA: 0.1, zR: -5, zB: -10.1, wA: -0.4, wB: -9.6, yBase: 0.2, rise: 3.0, tieTop: 0.2 });
  // closed gable ends over the side walls (outer face on the wall plates' outer face)
  for (const dir of [-1, 1]) tebeng(main, { xFace: 15.12 * dir, dir, zA: 0.1, zR: -5, zB: -10.1, yBase: 0.2, rise: 3.0, z0: -10.1, z1: 0.1 });

  // ---- atang: built along x in a local frame, then turned so its ridge runs along z.
  // local x = -world z, local z = world x. The frame starts at the back wall line (world z
  // -10.1), where the main back eave is; the atang roof itself runs on into the main roof.
  atang.plate.push(boxFromMin('pal', K(), -2.6, 0, -15.1, -2.4, 0.2, -10.1));
  atang.plate.push(boxFromMin('par', K(), 2.4, 0, -15.1, 2.6, 0.2, -10.1));
  atang.plate.push(boxFromMin('pab', K(), -2.4, 0, -15.1, 2.4, 0.2, -14.9));
  for (const z of [-11.25, -12.5, -13.75, -15]) atang.tie.push(boxFromMin('at', K(), -2.6, 0, z - 0.08, 2.6, 0.2, z + 0.08));
  const a = newOut();
  gableFrame(a, { x0: 10.1, flushX0: true, x1: 15.5, over: 0.15, trusses: [11.25, 12.5, 13.75, 15], zA: 3.2, zR: 0, zB: -3.2, wA: 2.5, wB: -2.5, yBase: 0.2, rise: 2.2, tieTop: 0.2 });
  // closed gable end over the back wall (local x 15 = world z -15), wall to wall (world x ±2.6)
  tebeng(a, { xFace: 15.12, dir: 1, zA: 3.2, zR: 0, zB: -3.2, yBase: 0.2, rise: 2.2, z0: -2.6, z1: 2.6 });
  for (const k of Object.keys(a)) atang[k].push(...rotateY(a[k], 90));

  // ---- usei: plate on the usei posts, tie beams back to the front wall, three gable frames
  // in a "_ - _" layout: kiri and kanan at the main roof level, tengah (over the tilong) 0.5 m higher.
  const POST_Z = 6.7;                                     // usei front post row (world z)
  usei.plate.push(boxFromMin('up', K(), -15.1, 0, POST_Z - 0.12, 15.1, 0.2, POST_Z + 0.12));
  for (const x of range(-15, 15, 2.5)) usei.tie.push(boxFromMin('ut', K(), x - 0.08, 0, 0.1, x + 0.08, 0.2, POST_Z + 0.12));
  // balok melintang (along x) over the usei middle post row (z 3.35, halfway between the front wall and the front row)
  usei.plate.push(boxFromMin('ux', K(), -15.1, 0, 3.26, 15.1, 0.2, 3.44));
  const RAISE = 0.5;
  const sec = { zA: 7.4, zR: 3.75, zB: 0.1, wA: POST_Z, wB: 0.6, rise: 2.0 };
  gableFrame(usei, { ...sec, x0: -15, x1: -7.5, trusses: range(-15, -7.5, 2.5), yBase: 0.2, tieTop: 0.2 });
  gableFrame(usei, { ...sec, x0: 7.5, x1: 15, trusses: range(7.5, 15, 2.5), yBase: 0.2, tieTop: 0.2 });
  // outer gable ends: from the front wall to the front post row (the eave overhang stays open)
  for (const dir of [-1, 1]) tebeng(usei, { ...sec, xFace: 15.12 * dir, dir, yBase: 0.2, z0: 0.1, z1: POST_Z + 0.12 });
  // tengah: short posts and a raised plate/tie level lift the middle frame
  for (const x of range(-7.5, 7.5, 2.5)) {
    for (const z of [0.3, POST_Z]) usei.kuda.push(boxFromMin('sp', K(), x - 0.08, 0.2, z - 0.08, x + 0.08, 0.2 + RAISE - 0.2, z + 0.08));
    usei.tie.push(boxFromMin('rt', K(), x - 0.08, RAISE, 0.2, x + 0.08, RAISE + 0.2, POST_Z + 0.08));
  }
  for (const z of [0.3, POST_Z]) usei.plate.push(boxFromMin('rp', K(), -7.6, RAISE, z - 0.1, 7.6, RAISE + 0.2, z + 0.1));
  // the tengah roof ends at x ±7.8 itself: purlins and ridge beam stop 5 cm short of it (no overhang poking out)
  gableFrame(usei, { ...sec, x0: -7.8, x1: 7.8, over: -0.05, trusses: range(-7.5, 7.5, 2.5), yBase: 0.2 + RAISE, tieTop: 0.2 + RAISE });
  // tengah gable ends: only the RAISE-high band between the side roofs and the raised roof is
  // open; close it just outside the end trusses (x ±7.5), its bottom tucked under the side roofs
  const sideRoof = (z) => 0.2 + sec.rise * (z >= sec.zR ? (sec.zA - z) / (sec.zA - sec.zR) : (z - sec.zB) / (sec.zR - sec.zB)) - 0.1;
  for (const dir of [-1, 1]) tebeng(usei, { ...sec, xFace: 7.62 * dir, dir, yBase: 0.2 + RAISE, z0: sec.zB, z1: sec.zA, below: sideRoof });

  const kids = [];
  for (const [name, o] of [['rangka', main], ['rangka_atang', atang], ['rangka_usei', usei]]) {
    if (o.plate.length) kids.push(merge(`${name}_balok_keliling`, o.plate));
    kids.push(merge(`${name}_balok_tarik`, o.tie));
    kids.push(merge(`${name}_kuda_kuda`, o.kuda));
    kids.push(merge(`${name}_gording`, [...o.gording, ...o.bubungan]));
    if (o.kasau.length) kids.push(merge(`${name}_kasau`, o.kasau));
    if (o.tebeng.length) kids.push(merge(`${name}_tebeng`, o.tebeng));
  }
  return group('rangka', kids,
    anchor('anchor_base', 0, 0, 0),
    anchor('anchor_atap', 0, 0.2, 0),
    anchor('anchor_atap_atang', 0, 0.2, -12.5),
    anchor('anchor_atap_usei_kiri', -11.425, 0.2, 0.1),
    anchor('anchor_atap_usei_tengah', 0, 0.2 + RAISE, 0.1),
    anchor('anchor_atap_usei_kanan', 11.425, 0.2, 0.1),
    // atang lamp: a short cord under the middle atang tie beam, its hook at the same height as the
    // lamp hooks on the support posts' bracket tips (wall top - SIKU_DIM.TIP_LEN)
    cylinder('tali_lampu_atang', MAT.kayuRangka, 0.01, SIKU_DIM.TIP_LEN, 0, -SIKU_DIM.TIP_LEN / 2, -12.5, 6),
    anchor('anchor_lampu_atang', 0, -SIKU_DIM.TIP_LEN, -12.5),
    // usei lamp: the same cord under the raised middle tie beam (x 0) at z 3.35 (the middle row); the tie beam is
    // RAISE higher, so the cord is longer and the hook hangs at the same height as the others
    cylinder('tali_lampu_usei', MAT.kayuRangka, 0.01, RAISE + SIKU_DIM.TIP_LEN, 0, (RAISE - SIKU_DIM.TIP_LEN) / 2, 3.35, 6),
    anchor('anchor_lampu_usei', 0, -SIKU_DIM.TIP_LEN, 3.35));
}

emit('dinding_dalam', dindingDalam());
emit('tiang_penyangga', tiangPenyangga(H)); // see tiang-penyangga.mjs
emit('rangka', rangka());
emit('lampu', lampu());   // see lampu.mjs
emit('bench', (await bench()).root);   // see bench.mjs
for (const name of KOLEKSI_PARTS) emit(name, await koleksi(name));   // the collection of the middle room, see koleksi.mjs
for (const name of Object.keys(PERABOT)) emit(name, (await perabot(name)).root);   // the furniture of the side rooms, see perabot.mjs and tata-ruang.mjs
