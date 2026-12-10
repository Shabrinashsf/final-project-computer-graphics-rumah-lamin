// [RINGKASAN] ASET: bangku panjang di usei (model Sketchfab diskalakan ke ukuran orang yang berjalan di viewer).
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// The bench (parts/interior/raw/bench.glb, a Sketchfab model): a 3-seat bench with a backrest, placed on the usei.
// Sized for the people who walk in the viewer (PLAYER: 1.7 m tall, shoulders 0.6 m): the raw model is 2.66 x 1.2 x 0.83 m with the
// seat at 0.47 m, so it is scaled (not uniformly) to a 1.45 m long, 0.6 m deep bench, seat at 0.45 m, back 1.15 m.
// Local space: origin at the centre of the footprint on the floor, the seat faces +z (the backrest is at -z).
// Colliders: boxes that follow the shape (shape-collider.mjs). The textures go to public/textures/interior/bench*.jpg.
import path from 'node:path';
import * as THREE from 'three';
import { anchor, group } from '../lib/geom.mjs';
import { shapeColliders } from '../lib/shape-collider.mjs';
import { loadSketchfabParts } from '../lib/sketchfab.mjs';

export const BENCH = { length: 1.45, height: 1.15, depth: 0.6, seat: 0.45 };
const RAW = { length: 2.664, height: 1.196, depth: 0.834 };   // the raw model, in metres

export async function bench() {
  const raw = path.resolve(import.meta.dirname, '../../parts/interior/raw/bench.glb');
  const r = await loadSketchfabParts(raw, { height: RAW.height, triangles: 2000, name: 'bench', textureSize: 512, maps: ['base', 'normal'] });   // true size (scale 1)
  const sx = BENCH.length / r.width, sy = BENCH.height / RAW.height, sz = BENCH.depth / r.depth;
  const meshes = r.parts.map((p, i) => {
    const m = new THREE.MeshStandardMaterial({ name: `Bench_${i}`, roughness: 0.8, metalness: 0 });
    m.color.setRGB(...p.color);
    if (p.texture) m.userData.texture = p.texture;
    if (p.normal) m.userData.normal = p.normal;
    if (p.mr) m.userData.mr = p.mr;
    p.geometry.translate(0, 0, -r.depth / 2);            // centre the footprint (the loader puts the back at z 0)
    p.geometry.scale(sx, sy, sz);
    const N = p.geometry.attributes.normal;               // normals of a non-uniformly scaled mesh: divide by the scale
    for (let k = 0; k < N.count; k++) N.setXYZ(k, N.getX(k) / sx, N.getY(k) / sy, N.getZ(k) / sz), new THREE.Vector3(N.getX(k), N.getY(k), N.getZ(k)).normalize().toArray(N.array, 3 * k);
    const mesh = new THREE.Mesh(p.geometry, m);
    mesh.name = `bench_${i}`;
    mesh.userData.castShadow = true;
    return mesh;
  });
  return {
    root: group('bench', meshes, anchor('anchor_base', 0, 0, 0), ...shapeColliders('bench', meshes.map((m) => m.geometry))),
    width: BENCH.length, depth: BENCH.depth,
  };
}
