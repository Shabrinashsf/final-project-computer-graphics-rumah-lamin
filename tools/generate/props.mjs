// Generates Najib's realistic 3D props & Borneo environment assets:
//   - patung.glb        : Carved Dayak Blontang guardian statue (gate beside the stairs)
//   - pohon_tinggi.glb  : Tall Kalimantan rainforest canopy tree (buttress roots, branches, organic foliage clusters)
//   - pohon_sedang.glb  : Medium tropical shade tree
//   - semak.glb         : Tropical fern/shrub clump
//   - batu_alam.glb     : River boulder cluster
//   - jalur_batu.glb    : Natural stepping-stone path leading to the front stairs
//   - plang.glb         : Carved wooden "Lamin Pamung Tawai" front signboard with shingle mini-roof
//
// Run: npm run gen:props && npm run build:models
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { boxFromMin, cylinder, collider, anchor, merge, group, meterUVs } from '../lib/geom.mjs';
import { writeGLB } from '../lib/glb-writer.mjs';

const OUT = path.resolve(import.meta.dirname, '../../parts/props');

function propMat(name, texture, { color = 0xffffff, roughness = 0.88, metalness = 0.0, doubleSided = false, normal = null } = {}) {
  const m = new THREE.MeshStandardMaterial({
    name,
    color,
    roughness,
    metalness,
    side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (texture) m.userData.texture = texture;
  if (normal) m.userData.normal = normal;
  return m;
}

const MAT_PROPS = {
  tanah: propMat('Tanah', 'props/tanah.png', { roughness: 0.96, metalness: 0.0, normal: 'props/tanah_n.jpg' }),
  blontang: propMat('Patung_Ukir', 'props/blontang_wood.png', { roughness: 0.85, metalness: 0.04 }),
  blontangDark: propMat('Patung_Aksen', 'eksterior/kayu_dinding.jpg', { color: 0x4b2e1b, roughness: 0.82 }),
  blontangIvory: propMat('Patung_Gading', null, { color: 0xe8dec8, roughness: 0.55 }),
  bark: propMat('Kulit_Pohon', 'props/bark_ulin.jpg', { roughness: 0.94, normal: 'props/bark_ulin_n.jpg' }),
  foliage: propMat('Daun_Tropis', 'props/foliage_tree.png', { roughness: 0.82, doubleSided: true }),
  leafCard: (() => {
    const m = propMat('Daun_Ranting', 'props/branch_leaves.png', { roughness: 0.65, doubleSided: true });
    m.alphaTest = 0.5;
    return m;
  })(),
  foliageLight: propMat('Daun_Semak', 'props/foliage_tree.png', { color: 0xcfe8b8, roughness: 0.8, doubleSided: true }),
  stone: propMat('Batu_Sungai', 'props/batu_sungai.jpg', { roughness: 0.88 }),
  signWood: propMat('Plang_Kayu', 'eksterior/kayu_tiang.jpg', { color: 0x5c3c24, roughness: 0.85 }),
  signBoard: propMat('Plang_Papan', 'props/plang_lamin.png', { roughness: 0.7 }),
  signRoof: propMat('Plang_Sirap', 'atap/sirap.jpg', { roughness: 0.85 }),
  soil: propMat('Tanah_Gembur', 'props/tanah_gembur.jpg', { roughness: 0.96 }),
  flowerBush: propMat('Semak_Bunga', 'props/semak_bunga.png', { roughness: 0.82, doubleSided: true }),
  palmLeaf: propMat('Daun_Palem', 'props/daun_palem.png', { roughness: 0.72, doubleSided: true }),
  potStone: propMat('Pot_Batu', null, { color: 0xd6d2c9, roughness: 0.78 }),
  waterPool: propMat('Air_Kolam', 'props/air_kolam.png', { roughness: 0.12, metalness: 0.2 }),
  waterJet: propMat('Pancuran_Air', null, { color: 0xbbeeff, roughness: 0.1, metalness: 0.15 }),
  bikeFrame: propMat('Rangka_Sepeda', null, { color: 0x1e3a2f, roughness: 0.35, metalness: 0.75 }),
  bikeTire: propMat('Ban_Sepeda', null, { color: 0x1b1b1b, roughness: 0.9, metalness: 0.05 }),
  bikeChrome: propMat('Krom_Sepeda', null, { color: 0xd8dee9, roughness: 0.22, metalness: 0.92 }),
  bikeLeather: propMat('Kulit_Sepeda', null, { color: 0x6b3e23, roughness: 0.72 }),
};

function emit(name, root) {
  fs.mkdirSync(OUT, { recursive: true });
  const info = writeGLB(path.join(OUT, `${name}.glb`), root);
  console.log(`parts/props/${name}.glb: ${info.nodes} nodes, ${info.meshes} meshes, ${info.bytes} bytes`);
}

// Deterministic pseudo-random helper for natural organic shapes
function seededNoise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Create an organic deformed foliage/rock cluster
function makeOrganicSphere(name, mat, radius, { sx = 1, sy = 1, sz = 1, detail = 1, jitter = 0.16, seed = 1, tile = 1.6 } = {}) {
  const geo = new THREE.IcosahedronGeometry(radius, detail);
  const rand = seededNoise(seed);
  const pos = geo.getAttribute('position');
  // Displace vertices deterministically by quantized position so shared vertices stay welded
  const offsetMap = new Map();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let k = offsetMap.get(key);
    if (!k) {
      k = 1 + (rand() - 0.5) * 2 * jitter;
      offsetMap.set(key, k);
    }
    pos.setXYZ(i, x * sx * k, y * sy * k, z * sz * k);
  }
  geo.computeVertexNormals();
  meterUVs(geo, tile);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = name;
  return mesh;
}

// ---------------------------------------------------------------------------
// 1. Patung Blontang (Gate di samping kiri & kanan kedua tangga depan)
//    Muat di bounding box [-0.35..0.35, 0..5.3, -0.35..0.35]
// ---------------------------------------------------------------------------
function buildPatung() {
  const parts = [];

  // Pedestal bertingkat
  parts.push(boxFromMin('alas_bawah', MAT_PROPS.blontangDark, -0.34, 0.0, -0.34, 0.34, 0.28, 0.34, 0.7));
  parts.push(boxFromMin('alas_tengah', MAT_PROPS.blontang, -0.28, 0.28, -0.28, 0.28, 0.52, 0.28, 0.7));

  // Tiang ukir utama & cincin pembatas motif Dayak
  parts.push(cylinder('tiang_inti', MAT_PROPS.blontang, 0.20, 3.15, 0, 2.095, 0, 12, 1.0));
  for (const ry of [1.15, 2.05, 2.95, 3.60]) {
    parts.push(cylinder(`cincin_${ry}`, MAT_PROPS.blontangDark, 0.235, 0.14, 0, ry, 0, 12, 0.5));
  }

  // Torso & lengan memegang perut (khas patung penjaga Dayak)
  parts.push(boxFromMin('dada', MAT_PROPS.blontang, -0.24, 3.67, -0.21, 0.24, 4.28, 0.21, 0.6));
  parts.push(boxFromMin('bahu_kiri', MAT_PROPS.blontangDark, -0.32, 3.74, -0.10, -0.23, 4.24, 0.14, 0.4));
  parts.push(boxFromMin('bahu_kanan', MAT_PROPS.blontangDark, 0.23, 3.74, -0.10, 0.32, 4.24, 0.14, 0.4));
  parts.push(boxFromMin('tangan_lipat', MAT_PROPS.blontangDark, -0.22, 3.74, 0.16, 0.22, 3.90, 0.27, 0.4));

  // Leher
  parts.push(cylinder('leher', MAT_PROPS.blontang, 0.13, 0.20, 0, 4.38, 0, 10, 0.4));

  // Kepala antropomorfik menghadap +Z
  parts.push(boxFromMin('kepala', MAT_PROPS.blontang, -0.23, 4.48, -0.22, 0.23, 5.02, 0.22, 0.6));
  parts.push(boxFromMin('alis', MAT_PROPS.blontangDark, -0.21, 4.83, 0.20, 0.21, 4.91, 0.28, 0.3));
  parts.push(boxFromMin('mata_kiri', MAT_PROPS.blontangIvory, -0.16, 4.74, 0.21, -0.06, 4.82, 0.26, 0.2));
  parts.push(boxFromMin('mata_kanan', MAT_PROPS.blontangIvory, 0.06, 4.74, 0.21, 0.16, 4.82, 0.26, 0.2));
  parts.push(boxFromMin('hidung', MAT_PROPS.blontangDark, -0.04, 4.65, 0.21, 0.04, 4.84, 0.30, 0.2));
  parts.push(boxFromMin('mulut_bingkai', MAT_PROPS.blontangDark, -0.14, 4.53, 0.21, 0.14, 4.62, 0.26, 0.2));
  // Taring penjaga
  parts.push(boxFromMin('taring_kiri', MAT_PROPS.blontangIvory, -0.11, 4.54, 0.24, -0.06, 4.61, 0.28, 0.1));
  parts.push(boxFromMin('taring_kanan', MAT_PROPS.blontangIvory, 0.06, 4.54, 0.24, 0.11, 4.61, 0.28, 0.1));

  // Telinga panjang & anting tradisional Dayak (telingaan aruu)
  parts.push(boxFromMin('telinga_kiri', MAT_PROPS.blontangDark, -0.31, 4.46, -0.04, -0.23, 4.86, 0.08, 0.3));
  parts.push(boxFromMin('telinga_kanan', MAT_PROPS.blontangDark, 0.23, 4.46, -0.04, 0.31, 4.86, 0.08, 0.3));

  // Mahkota hiasan kepala (puncak 5.30 m)
  parts.push(boxFromMin('mahkota_dasar', MAT_PROPS.blontangDark, -0.25, 5.02, -0.21, 0.25, 5.16, 0.21, 0.5));
  parts.push(boxFromMin('mahkota_sayap_kiri', MAT_PROPS.blontangIvory, -0.33, 5.12, -0.05, -0.16, 5.26, 0.05, 0.2));
  parts.push(boxFromMin('mahkota_sayap_kanan', MAT_PROPS.blontangIvory, 0.16, 5.12, -0.05, 0.33, 5.26, 0.05, 0.2));
  parts.push(boxFromMin('mahkota_puncak', MAT_PROPS.blontang, -0.10, 5.16, -0.10, 0.10, 5.30, 0.10, 0.3));

  return group(
    'patung',
    anchor('anchor_ground', 0, 0, 0),
    ...parts,
    collider('col_patung', -0.35, 0, -0.35, 0.35, 5.3, 0.35),
  );
}

// ---------------------------------------------------------------------------
// 2. Pohon Tropis Realistis: Batang TubeGeometry melengkung + Leaf Cards & Spherical Normals
// ---------------------------------------------------------------------------
function makeTaperedTube(mat, points, rStart, rEnd, tubularSegs = 10, radialSegs = 7) {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const geo = new THREE.TubeGeometry(curve, tubularSegs, 1.0, radialSegs, false);
  const pos = geo.getAttribute('position');
  const ringStride = radialSegs + 1;
  for (let t = 0; t <= tubularSegs; t++) {
    const frac = t / tubularSegs;
    const center = curve.getPointAt(frac);
    const radius = rStart + (rEnd - rStart) * frac;
    for (let j = 0; j < ringStride; j++) {
      const idx = t * ringStride + j;
      if (idx >= pos.count) break;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      const ny = center.y + vy * radius;
      pos.setXYZ(idx, center.x + vx * radius, points[0][1] === 0 && ny < 0 ? 0 : ny, center.z + vz * radius);
    }
  }
  geo.computeVertexNormals();
  meterUVs(geo, 1.1);
  return new THREE.Mesh(geo, mat);
}

function makeLeafCluster(name, center, radius, count, { seed = 100, cardSize = 2.0 } = {}) {
  const rand = seededNoise(seed);
  const cards = [];
  const cx = center[0], cy = center[1], cz = center[2];

  for (let i = 0; i < count; i++) {
    const geo = new THREE.PlaneGeometry(cardSize, cardSize, 2, 2);
    // Flip UV Y for glTF (v=0 at top of branch_leaves.png)
    const uv = geo.getAttribute('uv');
    for (let u = 0; u < uv.count; u++) {
      uv.setY(u, 1 - uv.getY(u));
    }
    // Slight curved dish on each leaf card so it looks full from all angles
    const pos = geo.getAttribute('position');
    for (let k = 0; k < pos.count; k++) {
      const lx = pos.getX(k), ly = pos.getY(k);
      const dist = Math.hypot(lx, ly);
      pos.setZ(k, -dist * dist * 0.12);
    }

    // Random position inside spherical crown & full 3D orientation
    const theta = rand() * Math.PI * 2;
    const phi = Math.acos(2 * rand() - 1);
    const r = radius * (0.25 + 0.75 * Math.cbrt(rand()));
    const px = cx + r * Math.sin(phi) * Math.cos(theta);
    const py = cy + r * Math.cos(phi) * 0.75;
    const pz = cz + r * Math.sin(phi) * Math.sin(theta);

    const mesh = new THREE.Mesh(geo, MAT_PROPS.leafCard);
    mesh.position.set(px, py, pz);
    mesh.rotation.set((rand() - 0.5) * 1.6, rand() * Math.PI * 2, (rand() - 0.5) * 1.4);
    const sc = 0.78 + rand() * 0.45;
    mesh.scale.setScalar(sc);
    mesh.updateMatrix();
    geo.applyMatrix4(mesh.matrix);

    // Spherical / Custom Normals pointing outward from cluster center (Fluffy Shading)
    const nrm = geo.getAttribute('normal');
    for (let k = 0; k < pos.count; k++) {
      const nx = pos.getX(k) - cx;
      const ny = pos.getY(k) - (cy - radius * 0.25);
      const nz = pos.getZ(k) - cz;
      const len = Math.hypot(nx, ny, nz) || 1;
      nrm.setXYZ(k, nx / len, ny / len, nz / len);
    }
    cards.push(new THREE.Mesh(geo, MAT_PROPS.leafCard));
  }

  return merge(name, cards);
}

function buildTree(name, { height = 12.5, trunkR = 0.42, crownScale = 1.0, seed = 11 } = {}) {
  const barkParts = [];
  const leafParts = [];

  // Batang utama melengkung organik (CatmullRomCurve3 + TubeGeometry meruncing)
  barkParts.push(
    makeTaperedTube(
      MAT_PROPS.bark,
      [
        [0, 0, 0],
        [0.08 * crownScale, height * 0.28, -0.06 * crownScale],
        [-0.06 * crownScale, height * 0.56, 0.08 * crownScale],
        [0.05 * crownScale, height * 0.80, 0.02 * crownScale],
      ],
      trunkR,
      trunkR * 0.22,
      12,
      8,
    ),
  );

  // 4 akar banir kokoh menapak tanah (y >= 0)
  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + 0.35;
    const bx = Math.cos(ang) * trunkR * 1.15;
    const bz = Math.sin(ang) * trunkR * 1.15;
    const rootGeo = meterUVs(new THREE.CylinderGeometry(0.06, trunkR * 0.45, 2.0, 6), 0.9);
    const root = new THREE.Mesh(rootGeo, MAT_PROPS.bark);
    root.position.set(bx, 1.05, bz);
    root.rotation.z = Math.cos(ang) * 0.32;
    root.rotation.x = -Math.sin(ang) * 0.32;
    root.updateMatrix();
    rootGeo.applyMatrix4(root.matrix);
    const rPos = rootGeo.getAttribute('position');
    for (let vi = 0; vi < rPos.count; vi++) {
      if (rPos.getY(vi) < 0) rPos.setY(vi, 0);
    }
    rootGeo.computeVertexNormals();
    barkParts.push(new THREE.Mesh(rootGeo, MAT_PROPS.bark));
  }

  // 5 dahan utama melengkung organik + gugusan Leaf Cards di ujung tiap dahan
  const branchSpecs = [
    { ang: 0.25, len: 3.1 * crownScale, y0: height * 0.52, y1: height * 0.74 },
    { ang: 1.55, len: 2.9 * crownScale, y0: height * 0.56, y1: height * 0.78 },
    { ang: 2.85, len: 3.2 * crownScale, y0: height * 0.54, y1: height * 0.75 },
    { ang: 4.10, len: 2.8 * crownScale, y0: height * 0.58, y1: height * 0.80 },
    { ang: 5.30, len: 2.7 * crownScale, y0: height * 0.60, y1: height * 0.82 },
  ];

  branchSpecs.forEach((b, idx) => {
    const ca = Math.cos(b.ang), sa = Math.sin(b.ang);
    const midX = ca * b.len * 0.48, midZ = sa * b.len * 0.48, midY = (b.y0 + b.y1) * 0.5 + 0.35;
    const tipX = ca * b.len * 0.92, tipZ = sa * b.len * 0.92, tipY = b.y1;

    barkParts.push(
      makeTaperedTube(
        MAT_PROPS.bark,
        [[0, b.y0, 0], [midX, midY, midZ], [tipX, tipY, tipZ]],
        trunkR * 0.34,
        trunkR * 0.08,
        8,
        6,
      ),
    );

    // Leaf cards cluster at branch tip
    leafParts.push(
      makeLeafCluster(`leaf_b_${idx}`, [tipX, tipY + 0.2, tipZ], 1.55 * crownScale, 14, {
        seed: seed + idx * 31,
        cardSize: 2.15 * crownScale,
      }),
    );
  });

  // Mahkota puncak atas
  leafParts.push(
    makeLeafCluster('leaf_top_main', [0, height * 0.88, 0], 1.85 * crownScale, 18, {
      seed: seed + 501,
      cardSize: 2.35 * crownScale,
    }),
  );

  const mergedBark = merge(`${name}_batang`, barkParts);
  const mergedLeaf = merge(`${name}_daun`, leafParts);

  return group(
    name,
    anchor('anchor_ground', 0, 0, 0),
    mergedBark,
    mergedLeaf,
    collider(`col_${name}`, -trunkR * 1.2, 0, -trunkR * 1.2, trunkR * 1.2, 4.5, trunkR * 1.2),
  );
}

// ---------------------------------------------------------------------------
// 3. Semak / Rumpun Tanaman Tropis
// ---------------------------------------------------------------------------
function buildSemak() {
  const clusters = [];
  const specs = [
    { x: 0, y: 0.42, z: 0, r: 0.65, sx: 1.3, sy: 0.85, sz: 1.25, seed: 301 },
    { x: 0.55, y: 0.34, z: 0.28, r: 0.50, sx: 1.2, sy: 0.8, sz: 1.1, seed: 302 },
    { x: -0.48, y: 0.36, z: -0.25, r: 0.52, sx: 1.2, sy: 0.82, sz: 1.15, seed: 303 },
    { x: 0.15, y: 0.30, z: -0.48, r: 0.44, sx: 1.15, sy: 0.78, sz: 1.15, seed: 304 },
  ];
  specs.forEach((s, i) => {
    const m = makeOrganicSphere(`semak_${i}`, MAT_PROPS.foliageLight, s.r, {
      sx: s.sx, sy: s.sy, sz: s.sz, detail: 1, jitter: 0.24, seed: s.seed, tile: 0.9,
    });
    m.geometry.computeBoundingBox();
    const minY = m.geometry.boundingBox.min.y;
    m.position.set(s.x, Math.max(s.y, -minY), s.z);
    clusters.push(m);
  });
  return group('semak', anchor('anchor_ground', 0, 0, 0), merge('semak_daun', clusters));
}

// ---------------------------------------------------------------------------
// 4. Batu Sungai Alam
// ---------------------------------------------------------------------------
function buildBatuAlam() {
  const rocks = [];
  const specs = [
    { x: 0, y: 0.22, z: 0, r: 0.58, sx: 1.35, sy: 0.68, sz: 1.10, seed: 401 },
    { x: 0.62, y: 0.16, z: 0.25, r: 0.38, sx: 1.2, sy: 0.62, sz: 1.0, seed: 402 },
    { x: -0.48, y: 0.14, z: 0.32, r: 0.34, sx: 1.15, sy: 0.6, sz: 1.2, seed: 403 },
  ];
  specs.forEach((s, i) => {
    const r = makeOrganicSphere(`batu_${i}`, MAT_PROPS.stone, s.r, {
      sx: s.sx, sy: s.sy, sz: s.sz, detail: 1, jitter: 0.18, seed: s.seed, tile: 1.0,
    });
    r.geometry.computeBoundingBox();
    const minY = r.geometry.boundingBox.min.y;
    r.position.set(s.x, Math.max(s.y, -minY), s.z);
    rocks.push(r);
  });
  return group(
    'batu_alam',
    anchor('anchor_ground', 0, 0, 0),
    merge('batu_alam_mesh', rocks),
    collider('col_batu', -0.75, 0, -0.55, 0.85, 0.55, 0.65),
  );
}

// ---------------------------------------------------------------------------
// 5. Jalur Batu Pijakan Rapi & Simetris (menuju kaki tangga depan, z = 0..10.2 lokal)
// ---------------------------------------------------------------------------
function buildJalurBatu() {
  const stones = [];
  const stoneW = 1.16;
  const stoneD = 0.52;
  const stepZ = 0.85;
  for (let i = 0; i < 12; i++) {
    const z = i * stepZ;
    const s = boxFromMin(
      `pijakan_${i}`,
      MAT_PROPS.stone,
      -stoneW / 2,
      0.0,
      z - stoneD / 2,
      stoneW / 2,
      0.045,
      z + stoneD / 2,
      0.8,
    );
    stones.push(s);
  }
  return group('jalur_batu', anchor('anchor_ground', 0, 0, 0), merge('jalur_batu_mesh', stones));
}

// ---------------------------------------------------------------------------
// 6. Plang Nama "Lamin Pamung Tawai" (halaman depan)
// ---------------------------------------------------------------------------
function buildPlang() {
  const parts = [];

  // Dua tiang penyangga kayu ulin (tinggi 2.3 m)
  parts.push(boxFromMin('plang_tiang_kiri', MAT_PROPS.signWood, -1.25, 0.0, -0.07, -1.11, 2.25, 0.07, 0.8));
  parts.push(boxFromMin('plang_tiang_kanan', MAT_PROPS.signWood, 1.11, 0.0, -0.07, 1.25, 2.25, 0.07, 0.8));
  // Palang atas & bawah
  parts.push(boxFromMin('plang_balok_atas', MAT_PROPS.signWood, -1.32, 1.98, -0.08, 1.32, 2.10, 0.08, 0.8));
  parts.push(boxFromMin('plang_balok_bawah', MAT_PROPS.signWood, -1.20, 0.96, -0.06, 1.20, 1.06, 0.06, 0.8));

  // Papan nama utama: atur UV eksplisit untuk glTF (v=0 di atas gambar) agar teks tidak terbalik
  const boardW = 2.22, boardH = 0.92;
  const boardGeo = new THREE.BoxGeometry(boardW, boardH, 0.06);
  const bPos = boardGeo.getAttribute('position');
  const bNrm = boardGeo.getAttribute('normal');
  const bUv = boardGeo.getAttribute('uv');
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i), y = bPos.getY(i), nz = bNrm.getZ(i);
    if (nz > 0.5) {
      bUv.setXY(i, (x + boardW / 2) / boardW, (boardH / 2 - y) / boardH);
    } else if (nz < -0.5) {
      bUv.setXY(i, (boardW / 2 - x) / boardW, (boardH / 2 - y) / boardH);
    } else {
      bUv.setXY(i, 0.02, 0.02);
    }
  }
  const board = new THREE.Mesh(boardGeo, MAT_PROPS.signBoard);
  board.name = 'plang_papan_nama';
  board.position.set(0, 1.52, 0);
  parts.push(board);

  // Atap sirap pelindung mini di atas plang (dua kemiringan)
  const slopeF = boxFromMin('plang_atap_depan', MAT_PROPS.signRoof, -1.42, 2.22, 0.0, 1.42, 2.28, 0.42, 0.8);
  slopeF.rotation.x = 0.35;
  slopeF.position.set(0, 2.24, 0.18);
  const slopeB = boxFromMin('plang_atap_belakang', MAT_PROPS.signRoof, -1.42, 2.22, -0.42, 1.42, 2.28, 0.0, 0.8);
  slopeB.rotation.x = -0.35;
  slopeB.position.set(0, 2.24, -0.18);
  parts.push(slopeF, slopeB);

  return group(
    'plang',
    anchor('anchor_ground', 0, 0, 0),
    ...parts,
    collider('col_plang', -1.35, 0, -0.35, 1.35, 2.40, 0.35),
  );
}

// ---------------------------------------------------------------------------
// 0. Tanah Halaman (80 x 60 m, top at y = 0, tiled 2.5 m grass + normal map)
// ---------------------------------------------------------------------------
function buildTanah() {
  const slab = boxFromMin('tanah_slab', MAT_PROPS.tanah, -40, -0.1, -30, 40, 0, 30, 2.5);
  return group(
    'tanah',
    anchor('anchor_house', 0, 0, 0),
    slab,
    collider('col_tanah', -40, -0.1, -30, 40, 0, 30),
  );
}

emit('tanah', buildTanah());
emit('patung', buildPatung());
emit('pohon_tinggi', buildTree('pohon_tinggi', { height: 13.0, trunkR: 0.44, crownScale: 1.05, seed: 11 }));
emit('pohon_sedang', buildTree('pohon_sedang', { height: 8.5, trunkR: 0.30, crownScale: 0.78, seed: 47 }));
emit('semak', buildSemak());
emit('batu_alam', buildBatuAlam());
emit('jalur_batu', buildJalurBatu());
emit('plang', buildPlang());

// ---------------------------------------------------------------------------
// 7. Petak Taman Tropis (bedengan berbingkai kayu/batu, tanah gembur, roset & bunga)
// ---------------------------------------------------------------------------
function makeRosetteBlades(mat, cx, cy, cz, { count = 12, len = 0.55, width = 0.14, tilt = 0.7, seed = 700 } = {}) {
  const blades = [];
  const rand = seededNoise(seed);
  for (let i = 0; i < count; i++) {
    const ring = i < count / 2 ? 0 : 1;
    const ang = (i / (count / 2)) * Math.PI * 2 + ring * 0.45 + (rand() - 0.5) * 0.15;
    const bLen = len * (ring === 0 ? 1.0 : 0.74);
    const bTilt = tilt * (ring === 0 ? 1.05 : 0.68);
    const geo = meterUVs(new THREE.ConeGeometry(width, bLen, 4), 0.5);
    geo.scale(1.0, 1.0, 0.25);
    const m = new THREE.Mesh(geo, mat);
    m.rotation.order = 'YXZ';
    m.rotation.y = -ang;
    m.rotation.z = -bTilt;
    m.position.set(
      cx + Math.cos(ang) * (bLen * 0.35 * Math.sin(bTilt)),
      cy + bLen * 0.42 * Math.cos(bTilt) + 0.08,
      cz + Math.sin(ang) * (bLen * 0.35 * Math.sin(bTilt)),
    );
    blades.push(m);
  }
  return blades;
}

function buildTamanPetak() {
  const frames = [];
  // Bingkai pembatas persegi panjang (2.8 x 1.6 m, tinggi 0.14 m)
  frames.push(boxFromMin('bingkai_depan', MAT_PROPS.signWood, -1.40, 0.0, 0.72, 1.40, 0.14, 0.82, 0.8));
  frames.push(boxFromMin('bingkai_belakang', MAT_PROPS.signWood, -1.40, 0.0, -0.82, 1.40, 0.14, -0.72, 0.8));
  frames.push(boxFromMin('bingkai_kiri', MAT_PROPS.signWood, -1.40, 0.0, -0.72, -1.30, 0.14, 0.72, 0.8));
  frames.push(boxFromMin('bingkai_kanan', MAT_PROPS.signWood, 1.30, 0.0, -0.72, 1.40, 0.14, 0.72, 0.8));

  // Tanah gembur di dalam petak (y = 0..0.11)
  const soil = boxFromMin('tanah_petak', MAT_PROPS.soil, -1.30, 0.0, -0.72, 1.30, 0.11, 0.72, 0.9);

  // Tanaman hias roset di sisi kiri & kanan + rumpun bunga warna-warni di tengah
  const palmBlades = [
    ...makeRosetteBlades(MAT_PROPS.palmLeaf, -0.78, 0.10, 0.05, { count: 12, len: 0.58, width: 0.14, tilt: 0.78, seed: 711 }),
    ...makeRosetteBlades(MAT_PROPS.palmLeaf, 0.82, 0.10, -0.05, { count: 10, len: 0.48, width: 0.12, tilt: 0.72, seed: 712 }),
  ];

  const flowerClusters = [];
  const fSpecs = [
    { x: 0.0, y: 0.34, z: 0.0, r: 0.44, sx: 1.3, sy: 0.85, sz: 1.2, seed: 721 },
    { x: -0.35, y: 0.28, z: 0.28, r: 0.32, sx: 1.2, sy: 0.8, sz: 1.1, seed: 722 },
    { x: 0.40, y: 0.30, z: 0.25, r: 0.35, sx: 1.2, sy: 0.82, sz: 1.15, seed: 723 },
    { x: 0.15, y: 0.28, z: -0.32, r: 0.34, sx: 1.15, sy: 0.8, sz: 1.15, seed: 724 },
  ];
  fSpecs.forEach((s, i) => {
    const f = makeOrganicSphere(`bunga_petak_${i}`, MAT_PROPS.flowerBush, s.r, {
      sx: s.sx, sy: s.sy, sz: s.sz, detail: 1, jitter: 0.22, seed: s.seed, tile: 0.8,
    });
    f.geometry.computeBoundingBox();
    f.position.set(s.x, Math.max(s.y, 0.10 - f.geometry.boundingBox.min.y), s.z);
    flowerClusters.push(f);
  });

  return group(
    'taman_petak',
    anchor('anchor_ground', 0, 0, 0),
    merge('bingkai_taman', frames),
    soil,
    merge('roset_taman', palmBlades),
    merge('bunga_taman', flowerClusters),
  );
}

// ---------------------------------------------------------------------------
// 8. Pot Tanaman Hias Bundar (seperti pot putih berdaun roset di foto referensi)
// ---------------------------------------------------------------------------
function buildPotTanaman() {
  const potGeo = meterUVs(new THREE.CylinderGeometry(0.36, 0.28, 0.48, 14), 0.7);
  const pot = new THREE.Mesh(potGeo, MAT_PROPS.potStone);
  pot.name = 'pot_badan';
  pot.position.set(0, 0.24, 0);

  const rimGeo = meterUVs(new THREE.CylinderGeometry(0.39, 0.39, 0.06, 14), 0.7);
  const rim = new THREE.Mesh(rimGeo, MAT_PROPS.potStone);
  rim.name = 'pot_bibir';
  rim.position.set(0, 0.48, 0);

  const soilGeo = meterUVs(new THREE.CylinderGeometry(0.34, 0.34, 0.04, 14), 0.6);
  const soil = new THREE.Mesh(soilGeo, MAT_PROPS.soil);
  soil.name = 'pot_tanah';
  soil.position.set(0, 0.47, 0);

  const blades = makeRosetteBlades(MAT_PROPS.palmLeaf, 0, 0.46, 0, {
    count: 14, len: 0.72, width: 0.14, tilt: 0.75, seed: 808,
  });

  return group(
    'pot_tanaman',
    anchor('anchor_ground', 0, 0, 0),
    merge('pot_wadah', [pot, rim]),
    soil,
    merge('pot_agave', blades),
    collider('col_pot', -0.40, 0, -0.40, 0.40, 0.95, 0.40),
  );
}

// ---------------------------------------------------------------------------
// 9. Semak Berbunga Tropis
// ---------------------------------------------------------------------------
function buildBungaSemak() {
  const clusters = [];
  const specs = [
    { x: 0, y: 0.38, z: 0, r: 0.56, sx: 1.25, sy: 0.84, sz: 1.2, seed: 851 },
    { x: 0.46, y: 0.30, z: 0.22, r: 0.42, sx: 1.2, sy: 0.8, sz: 1.1, seed: 852 },
    { x: -0.42, y: 0.32, z: -0.20, r: 0.44, sx: 1.2, sy: 0.8, sz: 1.15, seed: 853 },
  ];
  specs.forEach((s, i) => {
    const f = makeOrganicSphere(`bunga_s_${i}`, MAT_PROPS.flowerBush, s.r, {
      sx: s.sx, sy: s.sy, sz: s.sz, detail: 1, jitter: 0.22, seed: s.seed, tile: 0.8,
    });
    f.geometry.computeBoundingBox();
    f.position.set(s.x, Math.max(s.y, -f.geometry.boundingBox.min.y), s.z);
    clusters.push(f);
  });
  return group('bunga_semak', anchor('anchor_ground', 0, 0, 0), merge('bunga_semak_mesh', clusters));
}

// ---------------------------------------------------------------------------
// 10. Pohon Palem / Pinang Tropis (batang ramping beruas + pelepah melengkung)
// ---------------------------------------------------------------------------
function buildPalem() {
  const trunkGeo = meterUVs(new THREE.CylinderGeometry(0.11, 0.18, 6.4, 8), 0.9);
  const trunk = new THREE.Mesh(trunkGeo, MAT_PROPS.bark);
  trunk.name = 'palem_batang';
  trunk.position.set(0, 3.2, 0);

  const fronds = [];
  const frondCount = 10;
  for (let i = 0; i < frondCount; i++) {
    const ang = (i / frondCount) * Math.PI * 2;
    const frondLen = 2.6;
    const fGeo = meterUVs(new THREE.ConeGeometry(0.46, frondLen, 5), 0.9);
    fGeo.scale(1.0, 1.0, 0.18);
    const f = new THREE.Mesh(fGeo, MAT_PROPS.palmLeaf);
    f.rotation.order = 'YXZ';
    f.rotation.y = -ang;
    f.rotation.z = -1.12;
    f.position.set(Math.cos(ang) * 1.15, 6.25, Math.sin(ang) * 1.15);
    fronds.push(f);
  }
  // Pucuk atas
  const topGeo = meterUVs(new THREE.ConeGeometry(0.35, 1.5, 6), 0.8);
  const top = new THREE.Mesh(topGeo, MAT_PROPS.palmLeaf);
  top.position.set(0, 6.9, 0);
  fronds.push(top);

  return group(
    'palem',
    anchor('anchor_ground', 0, 0, 0),
    trunk,
    merge('palem_pelepah', fronds),
    collider('col_palem', -0.25, 0, -0.25, 0.25, 4.0, 0.25),
  );
}

// ---------------------------------------------------------------------------
// 11. Bangku Kayu Ulin Taman Depan
// ---------------------------------------------------------------------------
function buildBangkuTaman() {
  const parts = [];
  parts.push(boxFromMin('bangku_kaki_kiri', MAT_PROPS.signWood, -0.78, 0.0, -0.22, -0.66, 0.42, 0.22, 0.6));
  parts.push(boxFromMin('bangku_kaki_kanan', MAT_PROPS.signWood, 0.66, 0.0, -0.22, 0.78, 0.42, 0.22, 0.6));
  parts.push(boxFromMin('bangku_dudukan', MAT_PROPS.blontang, -0.88, 0.42, -0.25, 0.88, 0.49, 0.25, 0.8));
  parts.push(boxFromMin('bangku_sandaran_kiri', MAT_PROPS.signWood, -0.76, 0.49, -0.24, -0.68, 0.88, -0.17, 0.6));
  parts.push(boxFromMin('bangku_sandaran_kanan', MAT_PROPS.signWood, 0.68, 0.49, -0.24, 0.76, 0.88, -0.17, 0.6));
  parts.push(boxFromMin('bangku_papan_sandaran', MAT_PROPS.blontang, -0.84, 0.64, -0.19, 0.84, 0.85, -0.13, 0.8));

  return group(
    'bangku_taman',
    anchor('anchor_ground', 0, 0, 0),
    ...parts,
    collider('col_bangku', -0.88, 0, -0.26, 0.88, 0.88, 0.26),
  );
}

emit('taman_petak', buildTamanPetak());
emit('pot_tanaman', buildPotTanaman());
emit('bunga_semak', buildBungaSemak());
emit('palem', buildPalem());
emit('bangku_taman', buildBangkuTaman());

// ---------------------------------------------------------------------------
// 12. Sepeda Onthel Kuno (ornamen klasik halaman depan, orientasi memanjang sumbu X)
// ---------------------------------------------------------------------------
function makeTubeBetween(mat, p0, p1, radius, segs = 6) {
  const v0 = new THREE.Vector3(...p0);
  const v1 = new THREE.Vector3(...p1);
  const dir = v1.clone().sub(v0);
  const len = dir.length();
  const geo = meterUVs(new THREE.CylinderGeometry(radius, radius, len, segs), 0.5);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(v0).add(v1).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

function buildSepedaKuno() {
  const tires = [];
  const frames = [];
  const chromes = [];
  const leathers = [];

  const wheelR = 0.34;
  // Dua roda (belakang di x = -0.54, depan di x = +0.54)
  for (const wx of [-0.54, 0.54]) {
    const tireGeo = meterUVs(new THREE.TorusGeometry(wheelR, 0.032, 8, 20), 0.5);
    const tire = new THREE.Mesh(tireGeo, MAT_PROPS.bikeTire);
    tire.position.set(wx, wheelR + 0.032, 0);
    tires.push(tire);

    const rimGeo = meterUVs(new THREE.TorusGeometry(wheelR - 0.025, 0.015, 6, 20), 0.5);
    const rim = new THREE.Mesh(rimGeo, MAT_PROPS.bikeChrome);
    rim.position.set(wx, wheelR + 0.032, 0);
    chromes.push(rim);

    // Hub & 6 jari-jari silang
    const hub = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.025, 0.025, 0.1, 8), 0.2), MAT_PROPS.bikeChrome);
    hub.rotation.x = Math.PI / 2;
    hub.position.set(wx, wheelR + 0.032, 0);
    chromes.push(hub);

    for (let s = 0; s < 6; s++) {
      const ang = (s / 6) * Math.PI;
      const dx = Math.cos(ang) * (wheelR - 0.03);
      const dy = Math.sin(ang) * (wheelR - 0.03);
      chromes.push(makeTubeBetween(MAT_PROPS.bikeChrome, [wx - dx, wheelR + 0.032 - dy, 0], [wx + dx, wheelR + 0.032 + dy, 0], 0.005, 4));
    }
  }

  const wy = wheelR + 0.032; // ~0.372
  const bb = [-0.08, wy - 0.05, 0]; // bottom bracket
  const seatTop = [-0.22, wy + 0.44, 0];
  const headTop = [0.34, wy + 0.48, 0];
  const headBot = [0.39, wy + 0.34, 0];
  const rearAxle = [-0.54, wy, 0];
  const frontAxle = [0.54, wy, 0];

  // Rangka segitiga klasik onthel
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, bb, seatTop, 0.02));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, seatTop, headTop, 0.018));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, bb, headBot, 0.02));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, headBot, headTop, 0.022));
  // Rear triangle
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, bb, [rearAxle[0], rearAxle[1], 0.04], 0.014));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, bb, [rearAxle[0], rearAxle[1], -0.04], 0.014));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, seatTop, [rearAxle[0], rearAxle[1], 0.04], 0.014));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, seatTop, [rearAxle[0], rearAxle[1], -0.04], 0.014));
  // Front fork
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, headBot, [frontAxle[0], frontAxle[1], 0.04], 0.014));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, headBot, [frontAxle[0], frontAxle[1], -0.04], 0.014));
  // Boncengan belakang & standar
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, [-0.25, wy + 0.36, 0.05], [-0.62, wy + 0.36, 0.05], 0.012));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, [-0.25, wy + 0.36, -0.05], [-0.62, wy + 0.36, -0.05], 0.012));
  frames.push(makeTubeBetween(MAT_PROPS.bikeFrame, [-0.62, wy + 0.36, 0.05], [-0.62, wy + 0.36, -0.05], 0.012));
  chromes.push(makeTubeBetween(MAT_PROPS.bikeChrome, [-0.48, wy, -0.05], [-0.52, 0.02, -0.14], 0.01));

  // Stang klasik melengkung + tiang stang + lampu antik
  const stemTop = [0.31, wy + 0.63, 0];
  chromes.push(makeTubeBetween(MAT_PROPS.bikeChrome, headTop, stemTop, 0.014));
  chromes.push(makeTubeBetween(MAT_PROPS.bikeChrome, stemTop, [0.26, wy + 0.65, 0.22], 0.013));
  chromes.push(makeTubeBetween(MAT_PROPS.bikeChrome, stemTop, [0.26, wy + 0.65, -0.22], 0.013));
  leathers.push(makeTubeBetween(MAT_PROPS.bikeLeather, [0.26, wy + 0.65, 0.16], [0.20, wy + 0.64, 0.24], 0.017));
  leathers.push(makeTubeBetween(MAT_PROPS.bikeLeather, [0.26, wy + 0.65, -0.16], [0.20, wy + 0.64, -0.24], 0.017));

  // Lampu bulat antik depan
  const lamp = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.04, 0.03, 0.08, 10), 0.2), MAT_PROPS.bikeChrome);
  lamp.rotation.z = Math.PI / 2;
  lamp.position.set(0.42, wy + 0.52, 0);
  chromes.push(lamp);

  // Sadel kulit cokelat klasik
  chromes.push(makeTubeBetween(MAT_PROPS.bikeChrome, seatTop, [-0.24, wy + 0.52, 0], 0.014));
  const sadel = new THREE.Mesh(meterUVs(new THREE.BoxGeometry(0.24, 0.05, 0.16), 0.3), MAT_PROPS.bikeLeather);
  sadel.position.set(-0.25, wy + 0.54, 0);
  leathers.push(sadel);

  // Keranjang depan rotan berisi bunga hias
  const basket = boxFromMin('keranjang', MAT_PROPS.blontang, 0.42, wy + 0.38, -0.14, 0.64, wy + 0.56, 0.14, 0.4);
  const flower = makeOrganicSphere('bunga_keranjang', MAT_PROPS.flowerBush, 0.12, {
    sx: 1.0, sy: 0.75, sz: 1.1, detail: 1, jitter: 0.2, seed: 912, tile: 0.5,
  });
  flower.position.set(0.53, wy + 0.58, 0);

  return group(
    'sepeda_kuno',
    anchor('anchor_ground', 0, 0, 0),
    merge('sepeda_ban', tires),
    merge('sepeda_rangka', frames),
    merge('sepeda_krom', chromes),
    merge('sepeda_kulit', leathers),
    basket,
    flower,
    collider('col_sepeda', -0.90, 0, -0.26, 0.90, 1.08, 0.26),
  );
}

// ---------------------------------------------------------------------------
// 13. Air Mancur Taman Bertingkat (kolam batu, air biru, pancuran air)
// ---------------------------------------------------------------------------
function buildAirMancur() {
  const stones = [];
  const jets = [];

  // Dinding kolam bundar (12 segmen batu)
  const poolR = 1.65;
  const segs = 16;
  for (let i = 0; i < segs; i++) {
    const ang = (i / segs) * Math.PI * 2;
    const x = Math.cos(ang) * poolR;
    const z = Math.sin(ang) * poolR;
    const blockGeo = meterUVs(new THREE.BoxGeometry(0.72, 0.36, 0.30), 0.7);
    const b = new THREE.Mesh(blockGeo, MAT_PROPS.stone);
    b.position.set(x, 0.18, z);
    b.rotation.y = -ang + Math.PI / 2;
    stones.push(b);
  }

  // Pilar batu bertingkat di tengah kolam
  const colBase = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.44, 0.55, 0.55, 14), 0.7), MAT_PROPS.stone);
  colBase.position.set(0, 0.275, 0);
  const bowl1 = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.88, 0.35, 0.24, 16), 0.8), MAT_PROPS.stone);
  bowl1.position.set(0, 0.65, 0);
  const colMid = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.20, 0.24, 0.60, 12), 0.6), MAT_PROPS.stone);
  colMid.position.set(0, 1.05, 0);
  const bowl2 = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.46, 0.18, 0.18, 14), 0.6), MAT_PROPS.stone);
  bowl2.position.set(0, 1.40, 0);
  const finial = new THREE.Mesh(meterUVs(new THREE.SphereGeometry(0.14, 12, 10), 0.4), MAT_PROPS.stone);
  finial.position.set(0, 1.60, 0);
  stones.push(colBase, bowl1, colMid, bowl2, finial);

  // Permukaan air kolam
  const waterGeo = meterUVs(new THREE.CylinderGeometry(poolR - 0.12, poolR - 0.12, 0.04, 24), 1.6);
  const water = new THREE.Mesh(waterGeo, MAT_PROPS.waterPool);
  water.name = 'kolam_air';
  water.position.set(0, 0.25, 0);

  // Air di mangkuk atas
  const upperWater = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.82, 0.82, 0.03, 18), 0.8), MAT_PROPS.waterPool);
  upperWater.name = 'mangkuk_air';
  upperWater.position.set(0, 0.75, 0);

  // 8 pancuran air melengkung dari puncak menara batu ke mangkuk & kolam
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * Math.PI * 2;
    const ca = Math.cos(ang), sa = Math.sin(ang);
    // Pancuran atas ke mangkuk tengah
    jets.push(makeTubeBetween(MAT_PROPS.waterJet, [ca * 0.08, 1.72, sa * 0.08], [ca * 0.36, 1.88, sa * 0.36], 0.016, 5));
    jets.push(makeTubeBetween(MAT_PROPS.waterJet, [ca * 0.36, 1.88, sa * 0.36], [ca * 0.65, 0.77, sa * 0.65], 0.018, 5));
    // Pancuran bawah dari mangkuk ke kolam
    jets.push(makeTubeBetween(MAT_PROPS.waterJet, [ca * 0.78, 0.74, sa * 0.78], [ca * 1.25, 0.27, sa * 1.25], 0.018, 5));
  }

  return group(
    'air_mancur',
    anchor('anchor_ground', 0, 0, 0),
    merge('air_mancur_batu', stones),
    water,
    upperWater,
    merge('air_mancur_pancuran', jets),
    collider('col_air_mancur', -1.78, 0, -1.78, 1.78, 1.8, 1.78),
  );
}

// ---------------------------------------------------------------------------
// 14. Ruang Santai Keluarga Melingkar (alas batu bundar, meja tengah, 5 bangku)
// ---------------------------------------------------------------------------
function buildRuangSantai() {
  const woods = [];
  const tops = [];

  // Pelataran bundar tipis (radius 2.75 m, tinggi 0.035 m)
  const patioGeo = meterUVs(new THREE.CylinderGeometry(2.75, 2.80, 0.035, 24), 1.4);
  const patio = new THREE.Mesh(patioGeo, MAT_PROPS.stone);
  patio.name = 'pelataran_santai';
  patio.position.set(0, 0.0175, 0);

  // Meja bundar kayu ulin di tengah
  const tableLeg = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.14, 0.28, 0.56, 12), 0.7), MAT_PROPS.signWood);
  tableLeg.position.set(0, 0.315, 0);
  woods.push(tableLeg);
  const tableTop = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.76, 0.76, 0.06, 20), 0.8), MAT_PROPS.blontang);
  tableTop.position.set(0, 0.62, 0);
  tops.push(tableTop);

  // Hiasan pot kecil & teko di tengah meja
  const centerpiece = new THREE.Mesh(meterUVs(new THREE.CylinderGeometry(0.14, 0.11, 0.18, 10), 0.4), MAT_PROPS.potStone);
  centerpiece.name = 'vas_meja';
  centerpiece.position.set(0, 0.74, 0);

  // 5 bangku kayu melingkar menghadap meja bundar (radius 1.78 m)
  const benchCount = 5;
  const benchR = 1.78;
  for (let i = 0; i < benchCount; i++) {
    const ang = (i / benchCount) * Math.PI * 2 + 0.3;
    const bx = Math.cos(ang) * benchR;
    const bz = Math.sin(ang) * benchR;
    const rotY = -ang + Math.PI / 2;

    const addPart = (mesh, lx, ly, lz) => {
      const p = new THREE.Vector3(lx, ly, lz).applyAxisAngle(new THREE.Vector3(0, 1, 0), rotY);
      mesh.position.set(bx + p.x, 0.035 + p.y, bz + p.z);
      mesh.rotation.y = rotY;
      return mesh;
    };

    const legL = addPart(new THREE.Mesh(meterUVs(new THREE.BoxGeometry(0.10, 0.38, 0.40), 0.5), MAT_PROPS.signWood), -0.52, 0.19, 0);
    const legR = addPart(new THREE.Mesh(meterUVs(new THREE.BoxGeometry(0.10, 0.38, 0.40), 0.5), MAT_PROPS.signWood), 0.52, 0.19, 0);
    const seat = addPart(new THREE.Mesh(meterUVs(new THREE.BoxGeometry(1.32, 0.06, 0.44), 0.7), MAT_PROPS.blontang), 0, 0.41, 0);
    const backL = addPart(new THREE.Mesh(meterUVs(new THREE.BoxGeometry(0.08, 0.38, 0.07), 0.4), MAT_PROPS.signWood), -0.52, 0.62, -0.18);
    const backR = addPart(new THREE.Mesh(meterUVs(new THREE.BoxGeometry(0.08, 0.38, 0.07), 0.4), MAT_PROPS.signWood), 0.52, 0.62, -0.18);
    const backBoard = addPart(new THREE.Mesh(meterUVs(new THREE.BoxGeometry(1.26, 0.20, 0.06), 0.7), MAT_PROPS.blontang), 0, 0.70, -0.18);
    woods.push(legL, legR, backL, backR);
    tops.push(seat, backBoard);
  }

  return group(
    'ruang_santai',
    anchor('anchor_ground', 0, 0, 0),
    patio,
    merge('ruang_santai_kayu', woods),
    merge('ruang_santai_atas', tops),
    centerpiece,
    collider('col_meja_santai', -0.78, 0, -0.78, 0.78, 0.85, 0.78),
  );
}

emit('sepeda_kuno', buildSepedaKuno());
emit('air_mancur', buildAirMancur());
emit('ruang_santai', buildRuangSantai());
