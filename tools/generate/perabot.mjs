// [RINGKASAN] ASET: perabot tilong (tempat tidur, lemari, peti, meja, kursi, tikar, dan lain-lain), satu bagian per benda, dari model mentah
// (parts/interior/raw/). Ukuran diskalakan ke meter, hadapnya diputar ke +z, segitiga disederhanakan, tekstur diperkecil.
// Letak perabot di ruangan: tata-ruang.mjs.
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// Furniture parts for the side rooms (the "tilong"): one part per piece, built from the raw models in
// parts/interior/raw/ (Sketchfab / hand made, any compression). Each part: origin at the centre of its footprint on the floor,
// y up, its front (the side a person uses it from; for a bed the foot end) towards +z, colliders that follow its shape (none for the mat).
//   scale     raw units -> metres      rawY  the raw model's height in raw units (the loader sizes by height)
//   yaw       degrees baked into the geometry to turn the raw model so that its front faces +z (the raw chair faces +x: -90)
//   stretchY  extra height factor (the raw desk is 0.59 m high at its size: a desk is 0.76 m, so its chairs fit)
//   triangles budget (the heavy models are simplified)   tex  texture size (px): 512 is plenty for a piece of furniture seen from a metre or two
import path from 'node:path';
import * as THREE from 'three';
import { anchor, collider, group } from '../lib/geom.mjs';
import { shapeColliders } from '../lib/shape-collider.mjs';
import { loadSketchfabParts } from '../lib/sketchfab.mjs';

const RAW = path.resolve(import.meta.dirname, '../../parts/interior/raw');

export const PERABOT = {
  single_bed:    { scale: 2.2 / 14.057, rawY: 4.581, yaw: 0, collider: true },        // 1.32 x 2.2 m, 0.72 m high
  camp_bed:      { scale: 0.0115, rawY: 108.312, yaw: 0, collider: true },              // 1.04 x 2.07 m
  chest:         { scale: 0.001, rawY: 821.886, yaw: 180, collider: true, shadow: false },           // 1.2 x 0.82 x 0.64 m
  cabinet:       { scale: 1.0, rawY: 2, yaw: 0, collider: true, triangles: 3500 },   // 1.95 x 2.0 x 0.59 m
  chair:         { scale: 1, rawY: 1.174, yaw: -90, collider: true, shadow: false },                   // 0.56 x 1.17 x 0.55 m
  table:         { scale: 2.0 / 600, rawY: 294.273, yaw: -90, collider: true, triangles: 3000, shadow: false, stretchY: 0.78 / 0.9809 },  // desk 2.0 x 1.0 m, 0.78 m high (45 k triangles raw; its long side turned to x, drawers to +z)
  display_table: { scale: 1.2, rawY: 0.711, yaw: 0, collider: true, triangles: 3000, shadow: false },  // 0.74 x 0.85 x 0.43 m (the raw model 0.62 x 0.71 x 0.36 scaled up 20 %), for the middle room (dalam amin)
  mat:           { scale: 1.1, rawY: 0.029, yaw: 0, collider: false, triangles: 1500, shadow: false }, // 3.0 x 1.8 m straw mat, walked over
};

export async function perabot(name) {
  const sp = PERABOT[name];
  const r = await loadSketchfabParts(path.join(RAW, `${name}.glb`), { height: sp.rawY * sp.scale, triangles: sp.triangles, name, textureSize: 512, maps: ['base'] });
  const meshes = r.parts.map((p, i) => {
    const m = new THREE.MeshStandardMaterial({ name: `Perabot_${name}_${i}`, roughness: 0.8, metalness: 0 });
    m.color.setRGB(...p.color);
    if (p.texture) m.userData.texture = p.texture;
    if (p.normal) m.userData.normal = p.normal;
    if (p.mr) m.userData.mr = p.mr;
    p.geometry.translate(0, 0, -r.depth / 2);            // centre the footprint (the loader puts the back at z 0)
    if (sp.yaw) p.geometry.rotateY(THREE.MathUtils.degToRad(sp.yaw));
    if (sp.stretchY) {
      p.geometry.scale(1, sp.stretchY, 1);
      const N = p.geometry.attributes.normal, v = new THREE.Vector3();
      for (let k = 0; k < N.count; k++) v.set(N.getX(k), N.getY(k) / sp.stretchY, N.getZ(k)).normalize().toArray(N.array, 3 * k);
    }
    const mesh = new THREE.Mesh(p.geometry, m);
    mesh.name = `${name}_${i}`;
    if (sp.shadow === false) mesh.userData.castShadow = false;
    return mesh;
  });
  const box = new THREE.Box3();
  for (const m of meshes) { m.geometry.computeBoundingBox(); box.union(m.geometry.boundingBox); }
  const kids = [...meshes, anchor('anchor_base', 0, 0, 0)];
  if (sp.collider) kids.push(...shapeColliders(name, meshes.map((m) => m.geometry), { maxBoxes: sp.maxBoxes }));   // follows the shape: see shape-collider.mjs
  return { root: group(name, kids), size: box.getSize(new THREE.Vector3()), triangles: meshes.reduce((n, m) => n + m.geometry.index.count / 3, 0) };
}
