// KARAKTER MODE JALAN: pria dewasa sekitar 1,72 m, dibangun dari bola dan kapsul pada hierarki sendi
// (pelvis -> spine -> chest -> neck -> head; chest -> bahu -> siku -> pergelangan; pelvis -> pinggul -> lutut ->
// pergelangan kaki) dan diberi pose tiap frame dari gait.js. Baju polos, material murah, segmen sedikit.
//   Konsep   Transformasi hierarkis (Object3D bersarang: memutar sendi memutar semua yang di bawahnya),
//            CapsuleGeometry/SphereGeometry, MeshStandardMaterial.
//   Bayangan Karakter TIDAK melempar bayangan ke peta bayangan matahari yang statis; bayangan semu (blob) berupa
//            bidang lembut di tanah yang menggantikannya.
import {
  CapsuleGeometry, DataTexture, Group, LinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D,
  PlaneGeometry, SphereGeometry, SRGBColorSpace,
} from 'three';
import { BODY } from './gait.js';

export const LOOK = {
  skin: 0xa8765a,
  hair: 0x1a1512,
  shirt: 0x4f7186,      // plain blue-grey shirt, short sleeves
  trousers: 0x3a3c44,   // dark grey trousers
  shoes: 0x241c17,      // dark brown shoes
};

// a capsule hanging from its joint: from y = 0 down to y = -len (the rounded ends overlap the joints)
// Anggota badan = CapsuleGeometry yang digantung pada sendi (Object3D): memutar sendi memutar seluruh anggota di bawahnya.
function limb(parent, mat, r, len, { sx = 1, sz = 1, y0 = 0 } = {}) {
  const m = new Mesh(new CapsuleGeometry(r, Math.max(0.001, len - r * 0.6), 3, 10), mat);
  m.position.y = y0 - len / 2;
  m.scale.set(sx, 1, sz);
  parent.add(m);
  return m;
}
function ball(parent, mat, r, [x, y, z], [sx, sy, sz] = [1, 1, 1], seg = [14, 10]) {
  const m = new Mesh(new SphereGeometry(r, seg[0], seg[1]), mat);
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  parent.add(m);
  return m;
}
function joint(name, parent, [x, y, z], order = 'XYZ') {
  const o = new Object3D();
  o.name = name;
  o.position.set(x, y, z);
  o.rotation.order = order;
  parent.add(o);
  return o;
}

// Membangun seluruh badan: material, lalu bagian-bagiannya dipasang ke sendi. Letak dan ukuran bagian mengikuti BODY di gait.js.
export function createCharacter() {
  const mat = (color, roughness = 0.85) => new MeshStandardMaterial({ color, roughness, metalness: 0 });
  const M = { skin: mat(LOOK.skin, 0.7), hair: mat(LOOK.hair, 0.9), shirt: mat(LOOK.shirt), trousers: mat(LOOK.trousers), shoes: mat(LOOK.shoes, 0.6) };

  const root = new Group();
  root.name = 'character';
  const j = {};
  j.pelvis = joint('pelvis', root, [0, BODY.hipStand, 0]);
  ball(j.pelvis, M.trousers, 1, [0, 0.05, -0.005], [0.155, 0.115, 0.11]);           // hips / seat
  ball(j.pelvis, M.shoes, 1, [0, 0.105, 0.0], [0.15, 0.025, 0.105], [14, 6]);         // belt

  j.spine = joint('spine', j.pelvis, [0, BODY.spine, 0]);
  const torso = (parent, r, h, [sx, sy, sz], y) => {
    const m = new Mesh(new CapsuleGeometry(r, h, 4, 12), M.shirt);
    m.scale.set(sx, sy, sz); m.position.y = y; parent.add(m);
  };
  torso(j.spine, 0.132, 0.06, [1, 0.85, 0.72], 0.09);                                 // waist / belly
  j.chest = joint('chest', j.spine, [0, BODY.chest, 0]);
  torso(j.chest, 0.155, 0.13, [1.12, 0.78, 0.66], 0.135);                             // rib cage, up to the shoulders
  for (const s of [1, -1]) ball(j.chest, M.shirt, 0.056, [s * (BODY.shoulderHalf - 0.008), BODY.shoulderY - 0.01, 0], [1, 0.9, 1.05]);

  j.neck = joint('neck', j.chest, [0, BODY.neck, 0]);
  limb(j.neck, M.skin, 0.048, 0.1, { y0: 0.1 });
  j.head = joint('head', j.neck, [0, BODY.head, 0]);
  ball(j.head, M.skin, 0.1, [0, 0.085, 0.008], [0.9, 1.12, 1.02], [16, 12]);         // skull + face
  ball(j.head, M.skin, 0.06, [0, 0.035, 0.035], [1.05, 0.8, 1.05], [12, 8]);         // jaw
  ball(j.head, M.skin, 0.017, [0, 0.075, 0.106], [0.9, 1.2, 1.1], [8, 6]);           // nose
  for (const s of [1, -1]) {
    ball(j.head, M.skin, 0.02, [s * 0.09, 0.08, 0], [0.5, 1, 0.8], [8, 6]);          // ears
    ball(j.head, M.hair, 0.011, [s * 0.034, 0.1, 0.093], [1, 0.8, 0.6], [8, 6]);     // eyes
  }
  const hair = new Mesh(new SphereGeometry(0.104, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.52), M.hair);
  hair.position.set(0, 0.098, -0.004);
  hair.scale.set(0.93, 1.08, 1.06);
  hair.rotation.x = -0.25;                                                            // lower at the back
  j.head.add(hair);

  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const sh = j['shoulder' + side] = joint('shoulder' + side, j.chest, [s * BODY.shoulderHalf, BODY.shoulderY, 0], 'ZXY');
    limb(sh, M.shirt, 0.054, BODY.upperArm * 0.6);                                  // sleeve
    limb(sh, M.skin, 0.044, BODY.upperArm);                                          // upper arm
    const el = j['elbow' + side] = joint('elbow' + side, sh, [0, -BODY.upperArm, 0]);
    limb(el, M.skin, 0.038, BODY.forearm, { sz: 0.95 });
    const wr = joint('wrist' + side, el, [0, -BODY.forearm, 0]);
    ball(wr, M.skin, 1, [0, -0.07, 0.008], [0.03, 0.085, 0.045], [10, 8]);            // hand
    ball(wr, M.skin, 1, [-s * 0.012, -0.035, 0.035], [0.016, 0.04, 0.018], [8, 6]);  // thumb

    const hip = j['hip' + side] = joint('hip' + side, j.pelvis, [s * BODY.hipHalf, 0, 0], 'ZXY');
    limb(hip, M.trousers, 0.078, BODY.thigh, { sx: 0.95 });
    const kn = j['knee' + side] = joint('knee' + side, hip, [0, -BODY.thigh, 0]);
    limb(kn, M.trousers, 0.056, BODY.shin, { sz: 1.05 });
    const an = j['ankle' + side] = joint('ankle' + side, kn, [0, -BODY.shin, 0]);
    const shoe = new Mesh(new CapsuleGeometry(0.046, 0.17, 3, 10), M.shoes);
    shoe.rotation.x = Math.PI / 2;
    shoe.scale.set(1.15, 1, 0.78);                       // capsule's local z (after the turn: height) flattened
    shoe.position.set(0, -BODY.ankleH + 0.036, 0.06);
    an.add(shoe);
  }

  root.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } });
  return { root, joints: j, materials: Object.values(M) };
}

// Apply a gaitPose() result to the rig.
// Memasang hasil gaitPose() (sudut tiap sendi) ke rig, tiap frame.
export function applyPose(ch, pose) {
  const j = ch.joints;
  j.pelvis.position.set(pose.pelvis.x, pose.pelvis.y, pose.pelvis.z);
  const set = (o, r) => o.rotation.set(r.rx ?? 0, r.ry ?? 0, r.rz ?? 0);
  set(j.spine, pose.spine); set(j.chest, pose.chest); set(j.neck, pose.neck); set(j.head, pose.head);
  for (const s of ['L', 'R']) {
    set(j['hip' + s], pose['hip' + s]); set(j['knee' + s], pose['knee' + s]); set(j['ankle' + s], pose['ankle' + s]);
    set(j['shoulder' + s], pose['shoulder' + s]); set(j['elbow' + s], pose['elbow' + s]);
  }
}

// Soft round shadow on the ground under the character (transparent, casts nothing, writes no depth).
// Bayangan semu: tekstur lingkaran lembut (DataTexture 64x64) pada bidang di lantai; transparan, tanpa depth write,
// dengan polygonOffset supaya tidak berkedip bertumpuk dengan lantai.
export function createBlobShadow() {
  const N = 64, data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const r = Math.hypot((x + 0.5) / N * 2 - 1, (y + 0.5) / N * 2 - 1);
    const a = Math.max(0, 1 - r) ** 1.6;
    data.set([0, 0, 0, Math.round(255 * a)], (y * N + x) * 4);
  }
  const tex = new DataTexture(data, N, N);
  tex.colorSpace = SRGBColorSpace;
  tex.magFilter = tex.minFilter = LinearFilter;
  tex.needsUpdate = true;
  const m = new Mesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new MeshBasicMaterial({
    map: tex, transparent: true, opacity: 0.55, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  m.name = 'character-blob-shadow';
  m.castShadow = false; m.receiveShadow = false;
  m.renderOrder = 1;
  return m;
}
// Place the blob at the ground height under the feet; fainter and wider the higher the feet are above it.
export function placeBlobShadow(blob, x, groundY, z, feetY) {
  const h = Math.max(0, feetY - groundY);
  const s = 0.75 * (1 + h * 0.35);
  blob.position.set(x, groundY + 0.012, z);
  blob.scale.set(s, 1, s);
  blob.material.opacity = 0.55 / (1 + h * 1.2);
}
