// [RINGKASAN] ASET: lampion gantung segi enam. Inti pijar di dalamnya memakai material emissive (selalu terlihat menyala);
// cahaya sungguhan (PointLight) dipasang di viewer pada node anchor_cahaya (src/viewer/lamps.js), bukan di file ini.
// Dibuat dengan: CylinderGeometry 6 sisi (atap, alas, dan bingkai segi enam), ExtrudeGeometry (panel berlubang ukir),
// SphereGeometry dan TorusGeometry (puncak, tetes, dan manik rumbai).
// Alur: generator (file ini) -> parts/<area>/*.glb -> npm run compress:parts -> npm run build:models -> public/model/<area>.glb -> dimuat viewer (src/viewer/assemble.js).
// Catatan teknis (Inggris) di bawah.
// lampu: the hanging lantern (design B, docs/design/rancangan-lampu-gantung.png): a hexagonal
// wooden lantern with pierced carved panels, a small lamin-style roof cap and a bead tassel. A
// glowing core inside shows through the piercings. It hangs from the support posts' left and
// right bracket tips (tiang_penyangga anchor_lampu_px / _nx) and, in the atang, from a short cord
// under the middle tie beam (rangka anchor_lampu_atang).
//
// Origin = the hook at the top (anchor_gantung). The lantern hangs 0.56 m down from it.
// anchor_cahaya marks the light centre: the viewer puts a point light there.
// The lantern does not cast shadows, so its own light is not blocked by its panels.
import * as THREE from 'three';
import { MAT, meterUVs, cylinder, boxFromMin, collider, anchor, merge, group, simplify } from '../lib/geom.mjs';

const R = 0.15;            // hexagon radius (corner posts)
const BODY = [-0.16, -0.44]; // body top / bottom (y)

const W = () => MAT.kayuTiang;
const mesh = (name, g, mat = W()) => { const m = new THREE.Mesh(meterUVs(g, mat.userData.tile ?? 1), mat); m.name = name; return m; };

// A pierced panel in the X-Y plane facing +z: a carved board with a pointed-arch opening in the
// middle, a diamond under it and round holes in the corners.
function panel(w, h) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(-w / 2, h / 2); s.closePath();
  const arch = new THREE.Path();                                   // pointed arch (flame) opening
  arch.moveTo(-0.022, -0.04);
  arch.lineTo(0.022, -0.04);
  arch.lineTo(0.022, 0.03);
  arch.quadraticCurveTo(0.02, 0.07, 0, 0.09);
  arch.quadraticCurveTo(-0.02, 0.07, -0.022, 0.03);
  arch.closePath();
  s.holes.push(arch);
  const diamond = new THREE.Path();
  diamond.moveTo(0, -0.065); diamond.lineTo(0.016, -0.085); diamond.lineTo(0, -0.105); diamond.lineTo(-0.016, -0.085); diamond.closePath();
  s.holes.push(diamond);
  for (const [x, y, r] of [[-0.04, 0.095, 0.011], [0.04, 0.095, 0.011], [-0.04, -0.1, 0.011], [0.04, -0.1, 0.011], [-0.042, 0.02, 0.008], [0.042, 0.02, 0.008]]) {
    const c = new THREE.Path(); c.absarc(x, y, r, 0, Math.PI * 2, true); s.holes.push(c);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.012, bevelEnabled: false, curveSegments: 6 });
}

export function lampu() {
  const wood = [];
  // hook, rod and finial
  const ring = new THREE.TorusGeometry(0.022, 0.006, 6, 14);
  wood.push(mesh('kait', ring.translate(0, -0.022, 0)));
  wood.push(cylinder('batang', W(), 0.009, 0.05, 0, -0.065, 0, 8));
  wood.push(mesh('puncak', new THREE.SphereGeometry(0.024, 10, 8).translate(0, -0.09, 0)));
  // roof cap (hexagonal frustum) and its eave
  wood.push(mesh('atap', new THREE.CylinderGeometry(0.05, 0.2, 0.06, 6).translate(0, -0.12, 0)));
  wood.push(mesh('lisplang', new THREE.CylinderGeometry(0.215, 0.215, 0.02, 6).translate(0, -0.155, 0)));
  // corner posts and the six pierced panels between them
  const [yTop, yBot] = BODY, h = yTop - yBot, yMid = (yTop + yBot) / 2;
  for (let k = 0; k < 6; k++) {
    const phi = (k * Math.PI) / 3;
    const x = R * Math.sin(phi), z = R * Math.cos(phi);
    wood.push(boxFromMin(`tiang${k}`, W(), x - 0.013, yBot, z - 0.013, x + 0.013, yTop, z + 0.013));
    const a = R * Math.cos(Math.PI / 6);                     // apothem
    const p = mesh(`panel${k}`, panel(R - 0.022, h - 0.02));
    p.geometry.translate(0, 0, -0.006);
    p.geometry.rotateY(phi + Math.PI / 6);
    p.geometry.translate(a * Math.sin(phi + Math.PI / 6), yMid, a * Math.cos(phi + Math.PI / 6));
    wood.push(p);
  }
  // base, drop finial and a bead tassel
  wood.push(mesh('alas', new THREE.CylinderGeometry(0.2, 0.11, 0.05, 6).translate(0, yBot - 0.025, 0)));
  wood.push(mesh('tetes', new THREE.SphereGeometry(0.03, 10, 8).translate(0, yBot - 0.075, 0)));
  for (let k = 0; k < 6; k++) {
    const phi = (k * Math.PI) / 3;
    for (let i = 0; i < 3; i++) {
      wood.push(mesh('manik', new THREE.SphereGeometry(0.009, 6, 4).translate(0.018 * Math.sin(phi), yBot - 0.105 - i * 0.017, 0.018 * Math.cos(phi))));
    }
  }
  // glowing core (seen through the piercings)
  const core = cylinder('lampu_cahaya', MAT.lampuCahaya, 0.11, h - 0.03, 0, yMid, 0, 6);

  const kayu = simplify(merge('lampu_kayu', wood), 0.5, 0.002);
  for (const m of [kayu, core]) m.userData.castShadow = false;
  // one box round the lantern (a hexagon, 0.4 m across): it hangs above the walkway, so only a jump or the third-person camera meets it
  kayu.geometry.computeBoundingBox();
  const bb = kayu.geometry.boundingBox;
  return group('lampu', kayu, core,
    collider('col_lampu', bb.min.x, bb.min.y, bb.min.z, bb.max.x, bb.max.y, bb.max.z),
    anchor('anchor_gantung', 0, 0, 0),
    anchor('anchor_cahaya', 0, yMid, 0));
}
