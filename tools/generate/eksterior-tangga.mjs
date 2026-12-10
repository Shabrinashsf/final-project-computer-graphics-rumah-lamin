// [RINGKASAN] ASET: tangga dari tepi usei ke tanah (dipakai dua kali di sudut depan). Anak tangga dari kotak, collider per anak tangga
// supaya pemain bisa menaikinya (tinggi 0,18 m <= stepUp pemain di walk/collision.js).
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// Staircase from the usei (veranda) edge down to the ground. Used twice, at the front corners
// (x = ±13.75). Floor plan: 1.3 m wide, 2.28 m long.
// Contract (local space, origin = top landing at the deck front edge; the stair runs toward +z
// and down to the ground at y = -1.8):
//   anchors  anchor_top (0, 0, 0) · anchor_ground (0, -1.8, 2.28)
//            anchor_patung_kiri (-1.8, -1.8, 1.9) · anchor_patung_kanan (1.8, -1.8, 1.9)
//   steps    N = 9, rise 0.18, run 2.28/9; step i (1…9) top at y = -0.18·i over z (i-1)·run … i·run
//   colliders (walking depends on them, keep exactly):
//            col_step_i  x ±0.65, y -1.8 … -0.18·i, z (i-1)·run … i·run
//            col_rail_l / col_rail_r  x ∓(0.69 … 0.77), y -1.8 … 0.9, z 0 … 2.28
//   extents  visible geometry within x ±0.85 (deck pillars stand 1.25 m to each side); the
//            handrails start at the usei railing's newel posts (stair-local z -0.3, 1.3 up)
import * as THREE from 'three';
import { MAT, boxFromMin, cylinder, collider, anchor, merge, group } from '../lib/geom.mjs';

export const STEP = { n: 9, rise: 0.18, run: 2.28 / 9, halfW: 0.65 };
export const RAIL_X = 0.73; // handrail centre line (the usei railing's newel posts stand on it too)
// Top of the handrail: it runs into the newel post of the usei railing (pagar), which stands on
// the usei post line (world z 6.7 = stair-local z -0.3) with its top rail at 1.3 above the deck.
export const NEWEL = { z: -0.3, railTop: 1.3 };   // usei railing height (was 1.08, +20 % rounded to 1.3)

function colliders() {
  const { n, rise, run, halfW } = STEP;
  const cols = [];
  for (let i = 1; i <= n; i++) cols.push(collider(`col_step_${i}`, -halfW, -1.8, (i - 1) * run, halfW, -rise * i, i * run));
  cols.push(collider('col_rail_l', -RAIL_X - 0.04, -1.8, 0, -RAIL_X + 0.04, 0.9, n * run));
  cols.push(collider('col_rail_r', RAIL_X - 0.04, -1.8, 0, RAIL_X + 0.04, 0.9, n * run));
  return cols;
}

function anchors() {
  return [
    anchor('anchor_top', 0, 0, 0), anchor('anchor_ground', 0, -1.8, STEP.n * STEP.run),
    anchor('anchor_patung_kiri', -1.8, -1.8, 1.9), anchor('anchor_patung_kanan', 1.8, -1.8, 1.9),
  ];
}

// Notched-log stair: two round log stringers, thick treads seated on them, round-pole handrails
// whose posts are lapped onto the logs. Each handrail starts at a newel post of the usei railing
// and ends on a foot post that stands on the ground, so nothing hangs in the air.
const SLOPE = STEP.rise / STEP.run;
const lineY = (z) => -SLOPE * (z + STEP.run / 2); // line through the middle of every tread top
const LOG = { x: 0.62, r: 0.11, dy: -0.22 };      // log axis 0.22 below the tread line
const UP = new THREE.Vector3(0, 1, 0);

// Round pole between two points.
function pole(name, mat, r, p0, p1, seg = 8) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1);
  const m = cylinder(name, mat, r, a.distanceTo(b), 0, 0, 0, seg, 0.5);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(UP, b.clone().sub(a).normalize());
  return m;
}

export function tangga() {
  const { n, rise, run, halfW } = STEP;
  const treads = [], wood = [];
  const zFoot = (n - 0.5) * run;                        // foot post, on the last step
  const top = [NEWEL.z, NEWEL.railTop - 0.04];          // rail end inside the newel post, just under its cap
  const foot = [zFoot, -rise * n + 0.9];                // 0.9 above the last tread
  const railY = (z) => top[1] + (foot[1] - top[1]) * (z - top[0]) / (foot[0] - top[0]);
  for (const s of [-1, 1]) {
    const x = s * RAIL_X;
    wood.push(pole('log', MAT.kayuTiang, LOG.r, [s * LOG.x, lineY(-0.1) + LOG.dy, -0.1], [s * LOG.x, lineY(n * run) + LOG.dy, n * run], 12));
    // posts at steps 4 and 7: from the log axis (lapped onto the log's outer side) up to the rail
    for (const i of [4, 7]) {
      const z = (i - 0.5) * run;
      wood.push(pole('post', MAT.kayuTiang, 0.045, [x, lineY(z) + LOG.dy, z], [x, railY(z) + 0.03, z], 8));
    }
    // foot post on the ground, and the handrail from the newel to the foot post
    wood.push(pole('post_kaki', MAT.kayuTiang, 0.055, [x, -1.8, zFoot], [x, foot[1] + 0.05, zFoot], 8));
    wood.push(pole('rail', MAT.kayuTiang, 0.04, [x, top[1], top[0]], [x, foot[1], foot[0]], 8));
  }
  for (let i = 1; i <= n; i++) {
    const t = -rise * i, z0 = (i - 1) * run, z1 = i * run;
    treads.push(boxFromMin(`tread_${i}`, MAT.kayuLantai, -halfW, t - 0.08, z0, halfW, t, z1));
  }
  return group('tangga', merge('tangga_treads', treads), merge('tangga_kayu', wood), colliders(), anchors());
}

export { colliders as tanggaColliders, anchors as tanggaAnchors };
