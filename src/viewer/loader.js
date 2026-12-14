// URUTAN MEMUAT RUMAH: dari mengunduh model sampai frame pertama siap digambar.
//
//   1. assemble()         unduh public/model/<area>.glb (GLTFLoader + Draco), rakit jadi satu scene (assemble.js)
//   2. scene.add          rumah dimasukkan ke scene; mesh transparan tidak melempar bayangan
//   3. colliders, atap    kotak tabrakan untuk berjalan; kotak atap untuk menyembunyikan penanda info
//   4. koleksi, hotspot   data info benda pamer dan ruangan (public/data/*.json)
//   5. lampu              satu PointLight per lampion (lamps.js)
//   6. opsi awal          lampu, bayangan, dan malam ditentukan SEBELUM frame pertama
//   7. kompilasi shader   renderer.compileAsync, paralel (jika tidak: macet beberapa detik di frame awal)
//   8. frame pemanasan    satu frame tersembunyi dengan frustum culling mati: semua mesh dan tekstur terunggah
//                         ke GPU dan semua peta bayangan statis digambar SEKARANG, bukan saat pengunjung menoleh
//   9. siap               state.ready = true; layar loading hilang
//
// Opsi URL yang dibaca di sini: ?noroof ?walk ?koleksi=<id> ?info=<id> ?hover=<id> (lihat url-options.js).
import { Box3, Matrix4, MeshDepthMaterial, RGBADepthPacking } from 'three';
import { assemble } from './assemble.js';
import { skipLanternLights } from './environment.js';
import { makeAnchorHelpers, makeColliderHelpers, preparePlaceholderMaterials } from './debug.js';
import { runCheck } from './report.js';
import { loadHotspots, makeHotspotMarkers } from './hotspots.js';
import { loadKoleksi, makeTargets } from './koleksi.js';
import { createLampLights, setLamps, updateLamps } from './lamps.js';
import { house } from './house.js';
import { DEBUG, params } from './url-options.js';
import { makeBlockedTest } from '../ui/info.js';
import { buildItems } from '../ui/items.js';
import { state, redraw } from '../state.js';

// Atap bukan collider. Tiap atap didekati dengan kotak dunianya: garis pandang yang memotong ketinggian terendah
// kotak (tepi atap) di dalam denahnya dianggap menembus atap. Murah (beberapa perbandingan) dan cukup untuk
// mencegah penanda dan sorotan benda di dalam rumah tampak menembus atap saat orbit dari atas.
function roofBlocked(a, b) {
  for (const { group, box } of house.roofs) {
    if (!group.visible) continue;
    const eave = box.min.y;
    if ((a.y - eave) * (b.y - eave) >= 0) continue;   // kedua ujung di atas, atau keduanya di bawah tepi atap
    const t = (eave - a.y) / (b.y - a.y);
    const x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (x > box.min.x && x < box.max.x && z > box.min.z && z < box.max.z) return true;
  }
  return false;
}

// OPTIMASI: benda yang seluruhnya di luar denah rumah (pohon, semak, taman, air mancur, sepeda, ...) tak terjangkau
// cahaya lentera di dalam rumah, jadi materialnya memakai shader tanpa lampu titik (environment.js, skipLanternLights).
// Material yang juga dipakai benda di dalam / dekat rumah tidak diubah, agar cahaya lentera di sana tetap benar.
const NEAR_HOUSE = new Box3().set({ x: -17, y: -5, z: -17 }, { x: 17, y: 20, z: 9.5 });   // denah + tangga + sedikit margin
// Benda berulang (mis. 6 pohon) adalah satu InstancedMesh yang kotaknya membentang ke seluruh halaman, jadi tiap
// salinan (instance) diperiksa sendiri-sendiri.
const _inst = new Matrix4();
function nearHouse(o, box) {
  if (!o.isInstancedMesh) return box.setFromObject(o).intersectsBox(NEAR_HOUSE);
  if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
  for (let i = 0; i < o.count; i++) {
    o.getMatrixAt(i, _inst);
    if (box.copy(o.geometry.boundingBox).applyMatrix4(_inst.premultiply(o.matrixWorld)).intersectsBox(NEAR_HOUSE)) return true;
  }
  return false;
}
function outdoorSkipsLanterns(root) {
  root.updateMatrixWorld(true);
  const outside = new Set(), near = new Set(), box = new Box3();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const set = nearHouse(o, box) ? near : outside;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) set.add(m);
  });
  let n = 0;
  for (const m of outside) if (!near.has(m) && m.isMeshStandardMaterial) { skipLanternLights(m); m.needsUpdate = true; n++; }
  return n;   // jumlah material yang tidak lagi menghitung lentera (house.outdoorMaterials)
}

// ?env=0 (pengukuran): sembunyikan lingkungan tambahan (taman, pohon, rumput 3D, gunung, hutan jauh) untuk
// membandingkan kelancaran dengan versi tanpa lingkungan itu di perangkat yang sama.
// (awalan nama mesh dari tools/generate/props.mjs; tidak ada bagian rumah yang namanya berawalan sama)
const ENV_PARTS = ['pohon_', 'palem', 'semak', 'bunga', 'batu', 'jalur_batu', 'plang', 'taman', 'tanah_petak', 'bingkai_taman', 'pot_',
  'roset', 'keranjang', 'vas_meja', 'bangku', 'sepeda', 'air_mancur', 'kolam_air', 'mangkuk_air', 'pelataran_santai', 'ruang_santai',
  'cincin_', 'alas_', 'tiang_inti', 'pegunungan_kalimantan', 'hutan_jauh'];
function hideNajibEnvironment(root, env) {
  env.grass.visible = false;
  const match = (o) => { for (let a = o; a; a = a.parent) for (const n of [a.name, a.userData?.component]) if (n && ENV_PARTS.some((p) => n.startsWith(p))) return true; return false; };
  for (const r of [root, env.grass.parent]) r?.traverse((o) => { if (o.isMesh && match(o)) o.visible = false; });
}

// deps: stage, orbit, info, walk, loading ({set, done}), options ({applyOptions}), audio
export async function loadHouse({ stage, orbit, info, walk, loading, options, audio }) {
  const { renderer, scene, camera, env } = stage;
  const checkEl = document.getElementById('check');
  const t0 = performance.now();
  let asm;

  // 1. Unduh dan rakit model
  loading.set(0.02, 'Mengunduh model…');
  try {
    asm = await assemble((f) => loading.set(0.02 + 0.5 * f, 'Mengunduh model…'));
  } catch (e) {
    loading.done();
    checkEl.textContent = '';
    const d = document.createElement('div');
    d.className = 'err';
    d.textContent = 'Assembly failed: ' + (e?.message ?? e);
    checkEl.appendChild(d);
    console.error(e);
    return;
  }
  const tModels = performance.now() - t0;
  loading.set(0.55, 'Merakit rumah…');
  await env.ready;   // koefisien light probe langit (dibaca dari GPU) harus sudah masuk sebelum frame pertama

  // 2. Permukaan transparan (alpha BLEND), mis. bayangan lembut di tanah bawah rumah, tidak melempar bayangan:
  //    peta bayangan akan menganggapnya padat. (Potongan alpha-test tetap melempar, lubangnya dihormati.)
  const enhancedMats = new WeakSet();
  asm.root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    if (mats.some((m) => m.transparent)) o.castShadow = false;
    for (const m of mats) {
      if (m.name === 'Daun_Ranting' && m.map) {
        o.customDepthMaterial = new MeshDepthMaterial({
          depthPacking: RGBADepthPacking,
          map: m.map,
          alphaTest: m.alphaTest || 0.5,
        });
        if (!enhancedMats.has(m)) {
          enhancedMats.add(m);
          m.onBeforeCompile = (shader) => {
            shader.uniforms.uTime = env.timeUniform;
            shader.vertexShader = `
              uniform float uTime;
              ${shader.vertexShader}
            `.replace(
              '#include <begin_vertex>',
              `
              #include <begin_vertex>
              vec4 wPosLeaf = modelMatrix * vec4(transformed, 1.0);
              float sway = sin(uTime * 1.4 + wPosLeaf.x * 0.4 + wPosLeaf.z * 0.4) * 0.04;
              float flutter = sin(uTime * 5.2 + wPosLeaf.x * 3.1 + wPosLeaf.y * 2.7 + wPosLeaf.z * 2.9) * 0.025;
              transformed.x += sway + flutter;
              transformed.y += flutter * 0.5;
              `,
            );
            shader.fragmentShader = shader.fragmentShader.replace(
              '#include <emissivemap_fragment>',
              `
              #include <emissivemap_fragment>
              totalEmissiveRadiance += diffuseColor.rgb * vec3(0.08, 0.14, 0.03);
              `,
            );
          };
          m.needsUpdate = true;
        }
      }
    }
  });
  house.outdoorMaterials = outdoorSkipsLanterns(asm.root);
  if (params.get('env') === '0') hideNajibEnvironment(asm.root, env);   // ?env=0: bandingkan tanpa lingkungan taman
  scene.add(asm.root);
  audio?.attachToSape(asm.instanceGroups);

  // 3. Tabrakan dan atap
  house.colliders = asm.colliders;
  const colliderBlocked = makeBlockedTest(house.colliders);
  house.roofs = asm.instanceGroups.filter((g) => g.name.startsWith('atap')).map((group) => ({ group, box: new Box3().setFromObject(group) }))
    .filter((r) => !r.box.isEmpty());
  house.blocked = (a, b) => colliderBlocked(a, b) || roofBlocked(a, b);

  // 4. Data info: benda pamer (koleksi.json) dan hotspot ruangan
  loading.set(0.62, 'Menata ruangan…');
  const koleksiData = await loadKoleksi(import.meta.env.BASE_URL);
  const koleksiTargets = [...makeTargets(asm.instances, asm.parts, koleksiData), ...asm.decor.filter((t) => koleksiData.items?.[t.key])];   // benda pamer + mandau dan hudoq di atas pintu

  // 5. Lampu: satu cahaya per lampion
  house.lampLights = createLampLights(scene, asm.lamps, orbit.target);
  house.lampCores = asm.lampCores;
  house.lanternCount = asm.lamps.length;
  house.lampPositions = asm.lamps;

  house.placeholderGroups = asm.instanceGroups.filter((g) => g.userData.placeholder);
  // ?noroof menyembunyikan atap, untuk melihat ke dalam ruangan dari atas
  if (params.has('noroof')) for (const g of asm.instanceGroups) if (g.name.startsWith('atap')) g.visible = false;
  house.highlightEntries = preparePlaceholderMaterials(asm.instanceGroups);
  house.helpers = {
    colliders: makeColliderHelpers(asm.colliders),
    anchors: makeAnchorHelpers(asm.instanceGroups, asm.parts),
  };
  scene.add(house.helpers.colliders, house.helpers.anchors);
  const hs = await loadHotspots(asm.manifest.areas);
  asm.loadErrors.push(...hs.errors);
  house.hotspotGroup = makeHotspotMarkers(hs.hotspots);
  scene.add(house.hotspotGroup);
  info.setItems(buildItems({ hotspots: hs.hotspots, targets: koleksiTargets, koleksi: koleksiData }));
  walk.prepareForWarmup();
  runCheck(asm, checkEl);
  window.__ready = true;
  const lampLine = document.createElement('div');
  lampLine.className = 'dim';
  lampLine.id = 'lamp-info';
  checkEl.appendChild(lampLine);

  // 6. Opsi awal: lampu, bayangan, dan malam ditentukan SEBELUM frame pertama (mengubahnya nanti = kompilasi ulang semua material)
  options.applyOptions();

  // 7. Kompilasi semua shader sekarang, paralel (KHR_parallel_shader_compile), bukan saat beberapa frame pertama:
  //    dengan 8 lampu pembayang, program tiap material besar dan mengompilasinya satu-satu di dalam loop membuat halaman macet berdetik-detik.
  const prep = document.createElement('div');
  prep.className = 'dim'; prep.textContent = 'Preparing lights and shaders...';
  checkEl.appendChild(prep);
  loading.set(0.72, 'Menyiapkan cahaya dan bayangan…');
  const t1 = performance.now();
  try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('shader precompile failed', e); }
  // Juga varian untuk keadaan siang/malam yang sebaliknya: bayangan lampion hanya ada di malam hari, dan jumlah peta
  // bayangan adalah bagian dari program shader. Tiap material menyimpan kedua programnya, jadi menekan Malam nanti
  // hanya berganti program, tanpa kompilasi ulang yang membuat gambar tersendat.
  if (house.lampLights.length) {
    const night = document.getElementById('opt-night').checked;
    setLamps(house.lampLights, house.lampCores, { on: document.getElementById('opt-lamps').checked, shadows: document.getElementById('opt-lamp-shadows').checked, night: !night });
    try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('shader precompile failed', e); }
    options.applyOptions();
  }

  // 8. Satu frame pemanasan tersembunyi dengan frustum culling mati: tiap mesh dan tekstur terunggah ke GPU dan tiap peta
  //    bayangan statis (matahari, dan enam sisi tiap lampu) digambar SEKARANG, di balik tulisan "Preparing".
  loading.set(0.9, 'Hampir siap…');
  await new Promise((r) => requestAnimationFrame(r));   // biarkan baris HUD tergambar dulu
  const culled = [];
  scene.traverse((o) => { if (o.isMesh) { culled.push([o, o.frustumCulled]); o.frustumCulled = false; } });
  renderer.render(scene, camera);
  renderer.getContext().finish();
  for (const [o, f] of culled) o.frustumCulled = f;
  // Frame pemanasan menggambar karakter dan bayangan bulatnya; gambar frame pertama yang sebenarnya langsung
  // (dalam satu task, jadi browser tak pernah menampilkan frame pemanasan).
  walk.hideBody();
  renderer.render(scene, camera);
  const t2 = performance.now();
  prep.remove();

  // 9. Siap
  state.ready = true;
  redraw();
  loading.done();
  if (DEBUG.walk) {
    state.perspective = DEBUG.walk; walk.setMode(true);
    for (let i = 0; i < 2; i++) updateLamps(house.lampLights, walk.lampFocus(), 10, true);   // mulai berjalan: kolam lampu langsung di pengunjung, tanpa fade
  }
  // Opsi debug info (demo, screenshot):
  //   ?koleksi=<id instance>  buka panel lengkap benda itu    ?info=<id>  buka kartunya (id instance atau hotspot)
  //   ?hover=<id>             sorot seolah mouse berhenti di atasnya (orbit)
  if (params.get('koleksi')) info.openById(params.get('koleksi'), { full: true });
  if (params.get('info')) info.openById(params.get('info'));
  if (params.get('hover')) info.hoverById(params.get('hover'));
  // Ke mana waktu start-up pergi (tampil di HUD): memuat model, kompilasi shader, dan frame pertama
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const first = performance.now() - t2;
    const el = document.createElement('div');
    el.className = 'dim'; el.id = 'startup-info';
    el.textContent = `Start-up: models ${(tModels / 1000).toFixed(1)} s, shaders + warm-up ${((t2 - t1) / 1000).toFixed(1)} s, first frame after ${(first / 1000).toFixed(1)} s`;
    checkEl.appendChild(el);
    console.info(el.textContent);
  }));
}
