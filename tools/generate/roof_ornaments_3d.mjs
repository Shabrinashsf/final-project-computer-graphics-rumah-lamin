// [RINGKASAN] ASET: ornamen atap 3D berongga (tengah, ujung kiri/kanan, depan horizontal). Dipasang ke bagian atap sumber
// (parts/atap/atap*.glb). Ornamennya dibuat oleh roof_ornaments_3d_parts.py dari gambar motif (resource/roof/ornament_source/).
// Catatan teknis (Inggris) di bawah.
// Attach the solid openwork 3D ornaments (parts/atap/ornamen_3d_*.glb) to the roof SOURCE parts
// (parts/atap/atap.glb and parts/atap/atap_usei_tengah.glb), replacing the old 2D planes.
// Same stage and idea as roof_ornaments_2d.py: ornaments live inside the source component, so every
// build path (build:models, tools/build-roof-model.mjs) produces the same atap.glb.
//
// The parts may be compressed (Draco / WebP): they are decoded first (plainGLB) and written back as
// plain GLBs; `npm run compress:parts` (or build:models + compress) packs them again.
// Idempotent: any previous ornament (extras.lamin2DOrnament / lamin3DOrnament) is removed first,
// together with its mesh, material and textures.
//
// Placement (component-local, X width / Y up / Z depth):
//   crests: centred on the ridge line z = -5.00; the lowest point is sunk SINK into the ridge cap
//           (cap top y = RIDGE_TOP_Y); the outer edge of the end crests sits on the ridge ends x = +-15.90.
//   front panel: embedded into the front fascia board of atap_usei_tengah at (0, 0.07, 7.33).
import fs from 'node:fs';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { mergeDocuments } from '@gltf-transform/functions';
import draco3d from 'draco3d';
import { plainGLB } from '../lib/sketchfab.mjs';

const ROOT = path.resolve(import.meta.dirname, '../..');
const PARTS = path.join(ROOT, 'parts', 'atap');

const RIDGE_TOP_Y = 3.309;   // top of atap_balok_tepi_dan_bubungan along the ridge (measured on the current roof part)
const RIDGE_Z = -5.0;
const SINK = 0.03;
const RIDGE_END_X = 15.9;

const ASSETS = [
  { name: 'Ornamen_Tengah_Atap', part: 'ornamen_3d_tengah.glb', component: 'atap', seat: true,
    source: '01_Ornamen_Tengah_Atap(3).png', translation: [0, RIDGE_TOP_Y - SINK, RIDGE_Z],
    description: 'Crest tengah bubungan: papan ukir tembus 3D (7,80 m), relief dua sisi' },
  { name: 'Ornamen_Ujung_Kiri', part: 'ornamen_3d_ujung_kiri.glb', component: 'atap', seat: true, outerX: ['min', -RIDGE_END_X],
    source: '02_Ornamen_Ujung_Atap(2).png', translation: [-13.7, RIDGE_TOP_Y - SINK, RIDGE_Z],
    description: 'Crest ujung kiri: papan ukir tembus 3D, tepi luar sejajar ujung bubungan' },
  { name: 'Ornamen_Ujung_Kanan', part: 'ornamen_3d_ujung_kanan.glb', component: 'atap', seat: true, outerX: ['max', RIDGE_END_X],
    source: '02b_Ornamen_Ujung_Atap_Mirror(1).png', translation: [13.7, RIDGE_TOP_Y - SINK, RIDGE_Z],
    description: 'Crest ujung kanan: cermin crest kiri, tepi luar sejajar ujung bubungan' },
  { name: 'Ornamen_Depan_Horizontal', part: 'ornamen_3d_depan_horizontal.glb', component: 'atap_usei_tengah',
    source: 'Ornamen_Depan_Horizontal.png', translation: [0, 0.07, 7.33],
    description: 'Panel horizontal depan 15,70 m: 3 modul ukir tembus 3D (satu mesh, tiga instance)' },
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
const isOrnament = (n) => { const e = n.getExtras() ?? {}; return Boolean(e.lamin2DOrnament || e.lamin3DOrnament); };

// Dispose a node, its descendants and the resources only they used (mesh, accessors, material, textures).
function disposeTree(node) {
  for (const c of node.listChildren()) disposeTree(c);
  const mesh = node.getMesh();
  if (mesh) {
    for (const prim of mesh.listPrimitives()) {
      for (const sem of prim.listSemantics()) prim.getAttribute(sem)?.dispose();
      prim.getIndices()?.dispose();
      const mat = prim.getMaterial();
      if (mat) {
        for (const t of [mat.getBaseColorTexture(), mat.getNormalTexture(), mat.getOcclusionTexture(), mat.getEmissiveTexture(), mat.getMetallicRoughnessTexture()]) t?.dispose();
        mat.dispose();
      }
      prim.dispose();
    }
    mesh.dispose();
  }
  node.dispose();
}

function partBounds(nodes) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  const walk = (n, off) => {
    const t = n.getTranslation(); const o = [off[0] + t[0], off[1] + t[1], off[2] + t[2]];
    const mesh = n.getMesh();
    if (mesh) for (const p of mesh.listPrimitives()) {
      const a = p.getAttribute('POSITION'), mn = a.getMin([0, 0, 0]), mx = a.getMax([0, 0, 0]);
      for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], mn[i] + o[i]); hi[i] = Math.max(hi[i], mx[i] + o[i]); }
    }
    for (const c of n.listChildren()) walk(c, o);
  };
  for (const n of nodes) walk(n, [0, 0, 0]);
  return { lo, hi };
}

const r4 = (x) => Math.round(x * 1e4) / 1e4;
const byComponent = {};
for (const cfg of ASSETS) (byComponent[cfg.component] ??= []).push(cfg);

for (const [component, configs] of Object.entries(byComponent)) {
  const target = path.join(PARTS, `${component}.glb`);
  if (!fs.existsSync(target)) throw new Error(`Missing source roof part ${target}. Run npm run gen:roof first.`);
  const doc = await io.read(await plainGLB(target));
  const scene = doc.getRoot().listScenes()[0];
  if (scene.listChildren().length !== 1) throw new Error(`${target} must contain exactly one component root`);
  const root = scene.listChildren()[0];

  const old = doc.getRoot().listNodes().filter(isOrnament);
  const oldRoots = old.filter((n) => !old.includes(n.getParentNode?.() ?? null));
  for (const n of oldRoots) disposeTree(n);
  if (oldRoots.length) console.log(`${component}: removed ${oldRoots.length} previous ornament node(s)`);

  for (const cfg of configs) {
    const partFile = path.join(PARTS, cfg.part);
    if (!fs.existsSync(partFile)) throw new Error(`Missing ${partFile}. Run npm run gen:roof-ornaments-3d-parts`);
    const known = new Set(doc.getRoot().listScenes());
    mergeDocuments(doc, await io.read(await plainGLB(partFile)));
    const extra = doc.getRoot().listScenes().filter((s) => !known.has(s));
    const top = extra.flatMap((s) => s.listChildren());
    for (const s of extra) { for (const c of s.listChildren()) s.removeChild(c); }

    const tr = [...cfg.translation];
    if (cfg.seat) {
      const { lo, hi } = partBounds(top);
      tr[1] = r4(RIDGE_TOP_Y - SINK - lo[1]);
      if (cfg.outerX) tr[0] = r4(cfg.outerX[1] - (cfg.outerX[0] === 'min' ? lo[0] : hi[0]));
    }
    const extras = { lamin3DOrnament: true, openwork: true, carvedBothSides: true, component, source: cfg.source, description: cfg.description };
    let node;
    if (top.length === 1 && top[0].getMesh() && top[0].listChildren().length === 0) {
      node = top[0].setName(cfg.name);
    } else {
      node = doc.createNode(cfg.name);
      for (const t of top) node.addChild(t);
    }
    node.setTranslation(tr).setExtras(extras);
    root.addChild(node);
    for (const s of extra) s.dispose();
    console.log(`${component}: + ${cfg.name} @ [${tr.join(', ')}]`);
  }
  const bufs = doc.getRoot().listBuffers();           // merging adds one buffer per ornament part: GLB allows one
  for (const a of doc.getRoot().listAccessors()) a.setBuffer(bufs[0]);
  bufs.slice(1).forEach((b) => b.dispose());
  fs.writeFileSync(target, await io.writeBinary(doc));
  console.log(`wrote ${path.relative(ROOT, target)} (${(fs.statSync(target).size / 1e6).toFixed(2)} MB, plain)`);
}
