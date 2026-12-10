// MEMUAT DAN MERAKIT MODEL RUMAH.
//   Apa      Mengunduh public/model/<area>.glb (eksterior, interior, atap, props), menyatukannya jadi satu scene,
//            lalu menyiapkannya untuk digambar: bayangan, kotak tabrakan, titik lampu, dan GPU instancing.
//   Aset     SEMUA aset rumah masuk lewat sini. Tiap node tingkat atas dalam GLB = satu instance bagian
//            (mis. 'tiang_depan', 'lampu_dalam_01'). Extras ({ component, placeholder }) masuk ke userData.
//            Bagian-bagian itu dibuat oleh tools/generate/*.mjs dan dirakit tools/build-models.mjs
//            menurut src/assembly/manifest.json.
//   Konsep   GLTFLoader + kompresi Draco, GPU instancing (InstancedMesh), castShadow/receiveShadow,
//            kotak tabrakan (Box3) dari mesh col_*, titik cahaya dari node anchor_cahaya.
//   Hasil    assemble() -> { root, instanceGroups, instances, parts, colliders, lamps, lampCores, decor, chunks, instanced }
import { Box3, Group, InstancedMesh, Matrix4, Vector3 } from 'three';
import { chunkBigMeshes } from './chunk.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import manifest from '../assembly/manifest.json';

// Anchors and mesh bounds of one instance, relative to the instance node.
function analyse(inst) {
  inst.updateMatrixWorld(true);
  const toLocal = new Matrix4().copy(inst.matrixWorld).invert();
  const anchors = {};
  const meshes = [];
  inst.traverse((node) => {
    if (node === inst) return;
    const m = toLocal.clone().multiply(node.matrixWorld);
    if (node.name && node.name.startsWith('anchor_')) anchors[node.name] = m;
    if (node.isMesh) {
      const g = node.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      meshes.push({ name: node.name, matrix: m, min: g.boundingBox.min.toArray(), max: g.boundingBox.max.toArray() });
    }
  });
  return { anchors, meshes };
}

export async function assemble(onProgress = () => {}) {
  const loader = new GLTFLoader();
  // the area models are Draco-compressed with WebP textures (tools/lib/glb-compress.mjs); the decoder is in public/data/draco/
  const draco = new DRACOLoader().setDecoderPath(`${import.meta.env.BASE_URL}data/draco/`);
  loader.setDRACOLoader(draco);
  loader.setMeshoptDecoder(MeshoptDecoder);   // (older builds of the roof were meshopt-compressed)
  const loadErrors = [];
  const root = new Group();
  root.name = 'rumah_lamin';
  const instanceGroups = [];
  const instances = [];
  const parts = {};

  const got = Object.fromEntries(manifest.areas.map((a) => [a, 0]));   // 0..1 per model file, for the loading screen
  const report = () => onProgress(Object.values(got).reduce((a, b) => a + b, 0) / manifest.areas.length);
  const scenes = await Promise.all(
    manifest.areas.map(async (area) => {
      const src = `model/${area}.glb`;
      try {
        const gltf = await loader.loadAsync(import.meta.env.BASE_URL + src, (e) => {
          if (e.lengthComputable && e.total) { got[area] = Math.min(0.95, e.loaded / e.total); report(); }
        });
        got[area] = 1; report();
        return { area, scene: gltf.scene };
      } catch (e) {
        loadErrors.push(`${area} (${src}): ${e?.message ?? e}`);
        got[area] = 1; report();
        return null;
      }
    }),
  );

  for (const s of scenes) {
    if (!s) continue;
    s.scene.name = s.area;
    root.add(s.scene);
    for (const inst of [...s.scene.children]) {
      inst.userData = { ...inst.userData, id: inst.name, area: s.area, placeholder: !!inst.userData.placeholder };
      instanceGroups.push(inst);
    }
  }
  root.updateMatrixWorld(true);

  for (const inst of instanceGroups) {
    parts[inst.name] = analyse(inst);
    // kind: the manifest component this instance is (the GLB extras); `component` stays the instance name for the report
    instances.push({ id: inst.name, component: inst.name, kind: inst.userData.component, matrix: inst.matrixWorld.clone() });
    inst.userData.component = inst.name;
  }

  // Wall decor with its own info: the mandau and the hudoq mask above each front door are groups inside the wall part
  // (`hudoq_<k>`, `mandau_<k>_kiri|kanan`), not instances. Their world boxes are read here, before the instancing below
  // takes their meshes away. Same shape as makeTargets' targets (koleksi.js): { id, key, box }.
  const decor = [];
  root.traverse((n) => {
    const m = /^(hudoq|mandau)_(\d+)(?:_(kiri|kanan))?(?:_\d+)?$/.exec(n.name);   // GLTFLoader may add a _1 to repeated names
    if (!m || n.isMesh) return;
    const box = new Box3().setFromObject(n);
    if (box.isEmpty()) return;
    let inst = n;
    while (inst.parent && inst.parent !== root) inst = inst.parent;
    decor.push({ id: `${inst.name}:${n.name}`, key: m[1] === 'hudoq' ? 'topeng_hudoq' : 'mandau', box: box.expandByScalar(0.03) });
  });

  // Atap sirap yang sangat besar dipotong jadi sel 8 m agar frustum culling bisa melewatkan yang di luar pandangan (chunk.js).
  const chunks = chunkBigMeshes(root);

  // Mesh berawalan col_ = kotak tabrakan: disembunyikan, hanya kotak dunianya yang disimpan untuk fisika jalan (walk/collision.js).
  // Mesh lain: melempar dan menerima bayangan.
  // col_* meshes: hidden, world boxes collected for walking. Everything else casts/receives shadows.
  const colliders = [];
  root.traverse((n) => {
    if (!n.isMesh) return;
    if (n.name.startsWith('col_')) {
      n.visible = false;
      n.geometry.computeBoundingBox();
      colliders.push(new Box3().copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld));
    } else {
      n.castShadow = n.userData.castShadow !== false; // a node may opt out (extras.castShadow = false)
      // The shingle roof covers most of the screen from outside: it does not receive shadows (a
      // shadow lookup per light per pixel), which nobody can see on it, only pay for.
      n.receiveShadow = !n.userData.bigMesh;
    }
  });
  // Titik cahaya lampion: node anchor_cahaya milik tiap instance lampu (aset: tools/generate/lampu.mjs), dibaca sebelum instancing.
  // lamp light points (anchor_cahaya of every lampu instance), read before instancing
  const lamps = [];
  root.traverse((n) => {
    // GLTFLoader makes repeated node names unique (anchor_cahaya, anchor_cahaya_1, …): match the prefix
    if (!/^anchor_cahaya(_\d+)?$/.test(n.name)) return;
    let inst = n;
    while (inst.parent && inst.parent.parent !== root) inst = inst.parent;
    lamps.push({ id: inst.name, position: n.getWorldPosition(new Vector3()), node: n });
  });
  // GPU instancing: salinan identik (tiang, braket, ...) digabung jadi satu draw call.
  const instanced = instanceRepeats(root);
  const lampCores = [];
  root.traverse((n) => { if (n.isMesh && n.name.startsWith('lampu_cahaya')) lampCores.push(n); });

  return { manifest, root, instanceGroups, instances, solveErrors: [], parts, colliders, loadErrors, instanced, lamps, lampCores, chunks, decor };
}

// GPU instancing: visible meshes that share one geometry and material (deck pillars, support posts,
// their brackets, …) are replaced by a single InstancedMesh, one draw call instead of one per copy.
// Placeholder instances stay separate so they can still be hidden and highlighted per instance.
const MIN_COPIES = 2;   // even a pair (the two mirrored rooms) is one draw call
function instanceRepeats(root) {
  root.updateMatrixWorld(true);
  const groups = new Map();
  root.traverse((n) => {
    if (!n.isMesh || n.isInstancedMesh || n.name.startsWith('col_') || !n.visible) return;
    for (let p = n; p; p = p.parent) if (p.userData?.placeholder) return;
    const mat = Array.isArray(n.material) ? n.material.map((m) => m.uuid).join(',') : n.material.uuid;
    const key = `${n.geometry.uuid}|${mat}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(n);
  });
  let replaced = 0, drawn = 0;
  for (const list of groups.values()) {
    if (list.length < MIN_COPIES) continue;
    const im = new InstancedMesh(list[0].geometry, list[0].material, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m.matrixWorld));
    im.instanceMatrix.needsUpdate = true;
    im.name = `${list[0].name} x${list.length}`;
    im.castShadow = list[0].castShadow;
    im.receiveShadow = list[0].receiveShadow;
    im.computeBoundingBox();
    im.computeBoundingSphere();
    for (const m of list) m.removeFromParent();
    root.add(im);
    replaced += list.length;
    drawn++;
  }
  return { replaced, drawn };
}
