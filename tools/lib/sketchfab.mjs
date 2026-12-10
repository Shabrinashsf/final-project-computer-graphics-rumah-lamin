// [RINGKASAN] Pembaca model Sketchfab (geometri Draco, tekstur webp) menjadi mesh Three.js ringan dalam satuan meter:
// transform node dipanggang, ukuran diatur lewat tinggi, segitiga disederhanakan (MeshoptSimplifier), tekstur dikonversi ke JPEG.
// Catatan teknis (Inggris) di bawah.
// Reads a model downloaded from Sketchfab (Draco-compressed geometry, webp textures, nodes with
// rotations and scales) and turns it into a light, textured THREE mesh in our units:
//   - the node transforms are baked in, the size is set by `height` (metres), the model stands on y = 0,
//     is centred in x, and its back is at z = 0 (the front faces +z)
//   - the triangles are reduced with meshoptimizer (positions, normals and UVs kept) to `triangles`
//   - the base colour and normal textures are converted to JPEG in public/textures/<area>/
// Used by tools/generate/hiasan.mjs.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';
import * as THREE from 'three';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRDracoMeshCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import { dequantize } from '@gltf-transform/functions';
import { MeshoptDecoder } from 'meshoptimizer';
import draco3d from 'draco3d';
import { MeshoptSimplifier } from 'meshoptimizer';

const TEXTURES = path.resolve(import.meta.dirname, '../../public/textures');

function toJpeg(bytes, out, { quality = 85, maxSize = 1024, subsampling = 2 } = {}) {
  const tmp = path.join(os.tmpdir(), `sfab-${process.pid}-${Math.random().toString(36).slice(2)}.webp`);
  fs.writeFileSync(tmp, bytes);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const code = 'import sys\nfrom PIL import Image\nim=Image.open(sys.argv[1]).convert("RGB")\nim.thumbnail((int(sys.argv[4]),)*2)\nim.save(sys.argv[2],quality=int(sys.argv[3]),subsampling=int(sys.argv[5]))';
  const r = spawnSync('python3', ['-c', code, tmp, out, String(quality), String(maxSize), String(subsampling)], { stdio: 'inherit' });
  fs.rmSync(tmp, { force: true });
  if (r.status !== 0) throw new Error(`could not convert a texture to ${out} (Pillow needed)`);
}

// file: the raw GLB. Returns { parts: [{ geometry, texture, normal, mr, color }], width, depth }: one part per material
// (a textured part has its textures written to public/textures/<area>/<name>[_<n>].jpg, <name>_n, <name>_mr).
export async function loadSketchfabParts(file, { height, triangles, area = 'interior', name, textureSize = 1024, maps = ['base', 'normal', 'mr'], errorFactor = 0.01, permissive = false }) {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions([KHRDracoMeshCompression, EXTTextureWebP])
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule() });
  const doc = await io.read(file);
  const materials = doc.getRoot().listMaterials();

  const groups = materials.map(() => ({ P: [], N: [], U: [], I: [], base: 0 }));
  const v = new THREE.Vector3();
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    const m4 = new THREE.Matrix4().fromArray(node.getWorldMatrix());
    const nm = new THREE.Matrix3().getNormalMatrix(m4);
    for (const prim of mesh.listPrimitives()) {
      if (prim.getMode() !== 4 || !prim.getAttribute('POSITION') || !prim.getIndices()) continue;   // edges, points: not surfaces
      const g = groups[Math.max(0, materials.indexOf(prim.getMaterial()))];
      const pos = prim.getAttribute('POSITION').getArray();
      const nA = prim.getAttribute('NORMAL'), nor = nA ? nA.getArray() : new Float32Array(pos.length);
      if (!nA) g.noNormals = true;                                     // computed from the triangles below
      const uvA = prim.getAttribute('TEXCOORD_0'), uv = uvA ? uvA.getArray() : new Float32Array((pos.length / 3) * 2);
      for (let i = 0; i < pos.length; i += 3) { v.set(pos[i], pos[i + 1], pos[i + 2]).applyMatrix4(m4); g.P.push(v.x, v.y, v.z); }
      for (let i = 0; i < nor.length; i += 3) { v.set(nor[i], nor[i + 1], nor[i + 2]).applyMatrix3(nm).normalize(); g.N.push(v.x, v.y, v.z); }
      for (let i = 0; i < uv.length; i++) g.U.push(uv[i]);
      for (const i of prim.getIndices().getArray()) g.I.push(g.base + i);
      g.base += pos.length / 3;
    }
  }
  const bb = new THREE.Box3();
  for (const g of groups) if (g.P.length) bb.union(new THREE.Box3().setFromArray(g.P));
  const k = height / (bb.max.y - bb.min.y);
  const cx = (bb.min.x + bb.max.x) / 2;
  const total = groups.reduce((n, g) => n + g.I.length / 3, 0);
  const used = groups.map((g, mi) => ({ g, mi })).filter(({ g }) => g.I.length);

  const parts = used.map(({ g, mi }) => {
    const pos = new Float32Array(g.P.length);
    for (let i = 0; i < g.P.length; i += 3) {
      pos[i] = (g.P[i] - cx) * k; pos[i + 1] = (g.P[i + 1] - bb.min.y) * k; pos[i + 2] = (g.P[i + 2] - bb.min.z) * k;
    }
    const nor = Float32Array.from(g.N), uv = Float32Array.from(g.U);
    let idx = Uint32Array.from(g.I);
    const target = triangles && Math.max(150, Math.round(triangles * (idx.length / 3) / total));
    if (target && idx.length / 3 > target) {
      const attr = new Float32Array((pos.length / 3) * 5);
      for (let i = 0; i < pos.length / 3; i++) { attr.set(nor.subarray(3 * i, 3 * i + 3), 5 * i); attr[5 * i + 3] = uv[2 * i]; attr[5 * i + 4] = uv[2 * i + 1]; }
      [idx] = MeshoptSimplifier.simplifyWithAttributes(idx, pos, 3, attr, 5, [1, 1, 1, 2, 2], null, target * 3, errorFactor * height, permissive ? ['ErrorAbsolute', 'Permissive'] : ['ErrorAbsolute']);
    }
    const remap = new Int32Array(pos.length / 3).fill(-1);
    let n = 0;
    for (const i of idx) if (remap[i] < 0) remap[i] = n++;
    const P2 = new Float32Array(n * 3), N2 = new Float32Array(n * 3), U2 = new Float32Array(n * 2);
    remap.forEach((r, i) => { if (r < 0) return; P2.set(pos.subarray(3 * i, 3 * i + 3), 3 * r); N2.set(nor.subarray(3 * i, 3 * i + 3), 3 * r); U2.set(uv.subarray(2 * i, 2 * i + 2), 2 * r); });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(P2, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(N2, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
    geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(idx, (i) => remap[i]), 1));
    if (g.noNormals) geometry.computeVertexNormals();                   // a model without normals (SketchUp exports)

    const mat = materials[mi], stem = used.length === 1 ? name : `${name}_${mi}`;
    const out = { geometry, color: mat.getBaseColorFactor().slice(0, 3) };
    const tex = (t, suffix, o) => { if (!t) return undefined; toJpeg(t.getImage(), path.join(TEXTURES, area, `${stem}${suffix}.jpg`), { maxSize: textureSize, ...o }); return `${area}/${stem}${suffix}.jpg`; };
    // maps: which textures to keep (a piece of furniture looks the same without its normal / roughness maps, and costs less)
    out.texture = maps.includes('base') ? tex(mat.getBaseColorTexture(), '') : undefined;
    out.normal = maps.includes('normal') ? tex(mat.getNormalTexture(), '_n', { quality: 88, subsampling: 0 }) : undefined;
    out.mr = maps.includes('mr') ? tex(mat.getMetallicRoughnessTexture(), '_mr', { quality: 88, subsampling: 0 }) : undefined;
    return out;
  });
  return { parts, width: (bb.max.x - bb.min.x) * k, depth: (bb.max.z - bb.min.z) * k };
}

// One-material models: { geometry, width, depth, texture, normal }
export async function loadSketchfab(file, opts) {
  const r = await loadSketchfabParts(file, opts);
  return { geometry: r.parts[0].geometry, width: r.width, depth: r.depth, texture: r.parts[0].texture, normal: r.parts[0].normal };
}

// A GLB the plain readers (tools/lib/motif-trace.mjs, glb-merge.mjs) can read. When `file` is compressed (Draco or
// meshopt geometry, quantized attributes, WebP textures) it is decoded into a temporary plain copy (float
// attributes, PNG/JPEG textures), otherwise `file` itself is returned.
const PACKED = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_mesh_quantization', 'EXT_texture_webp'];
export async function plainGLB(file) {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder });
  const doc = await io.read(file);
  const packed = doc.getRoot().listExtensionsUsed().filter((e) => PACKED.includes(e.extensionName));
  if (!packed.length) return file;
  for (const t of doc.getRoot().listTextures()) {            // WebP -> PNG (lossless from here on)
    if (t.getMimeType() !== 'image/webp') continue;
    const tmp = path.join(os.tmpdir(), `px-${process.pid}-${Math.random().toString(36).slice(2)}`);
    fs.writeFileSync(`${tmp}.webp`, t.getImage());
    const r = spawnSync('python3', ['-c', 'import sys\nfrom PIL import Image\nImage.open(sys.argv[1]).save(sys.argv[2])', `${tmp}.webp`, `${tmp}.png`], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error(`could not decode a WebP texture of ${file} (Pillow needed)`);
    t.setImage(fs.readFileSync(`${tmp}.png`)).setMimeType('image/png');
    fs.rmSync(`${tmp}.webp`, { force: true }); fs.rmSync(`${tmp}.png`, { force: true });
  }
  if (packed.some((e) => e.extensionName === 'KHR_mesh_quantization')) await doc.transform(dequantize());
  packed.forEach((e) => e.dispose());
  // one copy per source file, overwritten on the next build (a per-process name filled /tmp with a copy of every part per build)
  const dir = path.join(os.tmpdir(), 'rumah-lamin-plain');
  fs.mkdirSync(dir, { recursive: true });
  const out = path.join(dir, path.resolve(file).replace(/[^A-Za-z0-9._-]+/g, '_'));
  fs.writeFileSync(out, await io.writeBinary(doc));
  return out;
}
