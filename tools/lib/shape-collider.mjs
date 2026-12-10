// [RINGKASAN] Pembuat collider yang mengikuti bentuk benda: model disampel jadi kolom-kolom, lalu digabung menjadi beberapa kotak
// (AABB), supaya pemain bisa berdiri di atas lengan tempat tidur atau lewat di kolong meja dengan tinggi yang benar.
// Catatan teknis (Inggris) di bawah.
// Shape-following colliders: a set of axis-aligned boxes that hugs the model instead of one box around all of it,
// so a visitor standing on the arm of a bed or the lid of a chest stands at its real height, and the gap
// under a table stays a gap.
//
// How: the triangles are sampled densely and dropped into a grid of columns (x/z cells). In each column the
// occupied heights are merged into runs (a gap shorter than `gap` is filled: the inside of a mattress or a
// drawer is solid), and neighbouring columns with about the same run are merged into rectangles. If that
// needs more than `maxBoxes` boxes the height tolerance (then the grid) is made coarser until it fits.
import * as THREE from 'three';
import { collider } from './geom.mjs';

const Y_CELL = 0.04;     // vertical resolution of the occupancy test (m)

function occupancy(geometries, cell, origin) {
  const cols = new Map();                                    // "ix,iz" -> Map(iy -> [minY, maxY])
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
  const put = (v) => {
    const key = `${Math.floor((v.x - origin.x) / cell)},${Math.floor((v.z - origin.z) / cell)}`;
    let col = cols.get(key);
    if (!col) cols.set(key, (col = new Map()));
    const iy = Math.floor(v.y / Y_CELL), e = col.get(iy);
    if (!e) col.set(iy, [v.y, v.y]); else { e[0] = Math.min(e[0], v.y); e[1] = Math.max(e[1], v.y); }
  };
  for (const g of geometries) {
    const P = g.attributes.position, I = g.index;
    const n = I ? I.count : P.count;
    for (let t = 0; t < n; t += 3) {
      const [i0, i1, i2] = I ? [I.getX(t), I.getX(t + 1), I.getX(t + 2)] : [t, t + 1, t + 2];
      a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1); c.fromBufferAttribute(P, i2);
      const longest = Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a));
      const steps = Math.max(1, Math.ceil(longest / (Math.min(cell, Y_CELL) * 0.5)));
      for (let i = 0; i <= steps; i++) for (let j = 0; j <= steps - i; j++) {
        p.copy(a).addScaledVector(b.clone().sub(a), i / steps).addScaledVector(c.clone().sub(a), j / steps);
        put(p);
      }
    }
  }
  return cols;
}

function runsOf(col, gapCells) {
  const ys = [...col.keys()].sort((m, n) => m - n);
  const runs = [];
  for (const iy of ys) {
    const [lo, hi] = col.get(iy), last = runs[runs.length - 1];
    if (last && iy - last.iy <= gapCells) { last.iy = iy; last.lo = Math.min(last.lo, lo); last.hi = Math.max(last.hi, hi); }
    else runs.push({ iy, lo, hi });
  }
  return runs;
}

function boxesFor(geometries, cell, gap, snap) {
  // the grid starts at the model's own corner, so the boxes do not overshoot its outline by a part of a cell
  const bb = new THREE.Box3();
  for (const g of geometries) { g.computeBoundingBox(); bb.union(g.boundingBox); }
  const origin = { x: bb.min.x, z: bb.min.z };
  const cols = occupancy(geometries, cell, origin);
  const groups = new Map();                                  // "y0,y1" -> { y0, y1, cells: Set }
  for (const [key, col] of cols) {
    for (const r of runsOf(col, Math.round(gap / Y_CELL))) {
      const k = `${Math.round(r.lo / snap)},${Math.round(r.hi / snap)}`;
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { y0: r.lo, y1: r.hi, cells: new Set() }));
      g.y0 = Math.min(g.y0, r.lo); g.y1 = Math.max(g.y1, r.hi);
      g.cells.add(key);
    }
  }
  const boxes = [];
  for (const g of groups.values()) {
    const cellsXZ = [...g.cells].map((k) => k.split(',').map(Number));
    const set = new Set(cellsXZ.map(([x, z]) => `${x},${z}`)), used = new Set();
    cellsXZ.sort((m, n) => m[1] - n[1] || m[0] - n[0]);
    for (const [x, z] of cellsXZ) {
      if (used.has(`${x},${z}`)) continue;
      let x1 = x;
      while (set.has(`${x1 + 1},${z}`) && !used.has(`${x1 + 1},${z}`)) x1++;
      let z1 = z;
      grow: for (;;) {
        for (let xx = x; xx <= x1; xx++) if (!set.has(`${xx},${z1 + 1}`) || used.has(`${xx},${z1 + 1}`)) break grow;
        z1++;
      }
      for (let xx = x; xx <= x1; xx++) for (let zz = z; zz <= z1; zz++) used.add(`${xx},${zz}`);
      boxes.push({ x0: Math.max(origin.x + x * cell, bb.min.x), x1: Math.min(origin.x + (x1 + 1) * cell, bb.max.x), z0: Math.max(origin.z + z * cell, bb.min.z), z1: Math.min(origin.z + (z1 + 1) * cell, bb.max.z), y0: g.y0, y1: g.y1 });
    }
  }
  return boxes;
}

// geometries: BufferGeometry[] in the part's local space (transforms baked). Returns collider meshes named col_<name>_NN.
export function shapeColliders(name, geometries, { maxBoxes = 12, gap = 1.0 } = {}) {
  // finer first; when a shape needs more than maxBoxes boxes, runs whose heights differ by less than `snap` are merged
  let boxes = [];
  for (const [cell, snap] of [[0.1, 0.05], [0.1, 0.1], [0.12, 0.15], [0.15, 0.2], [0.2, 0.3], [0.3, 0.5]]) {
    boxes = boxesFor(geometries, cell, gap, snap).filter((b) => b.y1 > 0.06 && b.x1 - b.x0 > 0.02 && b.z1 - b.z0 > 0.02 && b.y1 - b.y0 > 0.02);   // a few-cm foot or rug edge is not worth a bump
    if (boxes.length <= maxBoxes) break;
  }
  return boxes.map((b, i) => collider(`col_${name}_${String(i).padStart(2, '0')}`, b.x0, Math.max(0, b.y0), b.z0, b.x1, b.y1, b.z1));
}
