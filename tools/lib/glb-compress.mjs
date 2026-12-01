// Lossless EXT_meshopt_compression for a finished GLB (vertex and index buffer views only,
// images stay as they are). The vertex data is coded byte for byte, so the geometry is exactly
// the same after the viewer's MeshoptDecoder has run; the file is 2-4x smaller before gzip.
// The viewer must set `loader.setMeshoptDecoder(MeshoptDecoder)` (src/viewer/assemble.js does).
import fs from 'node:fs';
import { MeshoptEncoder } from 'meshoptimizer';

const pad4 = (n) => (n + 3) & ~3;
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const CSIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };

export async function compressGLB(file) {
  await MeshoptEncoder.ready;
  const buf = fs.readFileSync(file);
  const jsonLen = buf.readUInt32LE(12);
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
  if ((json.extensionsUsed ?? []).includes('EXT_meshopt_compression')) return { before: buf.length, after: buf.length };
  const binStart = 20 + jsonLen + 8;
  const bin = buf.subarray(binStart, binStart + buf.readUInt32LE(20 + jsonLen));

  // what each buffer view is used for
  const use = new Map();   // view -> { kind: 'vertex'|'index', count, size }
  for (const mesh of json.meshes ?? []) {
    for (const prim of mesh.primitives) {
      for (const a of Object.values(prim.attributes)) {
        const acc = json.accessors[a];
        use.set(acc.bufferView, { kind: 'vertex', count: acc.count, size: NCOMP[acc.type] * CSIZE[acc.componentType] });
      }
      if (prim.indices !== undefined) {
        const acc = json.accessors[prim.indices];
        use.set(acc.bufferView, { kind: 'index', count: acc.count, size: CSIZE[acc.componentType] });
      }
    }
  }

  const out = [];              // compressed buffer (buffer 0)
  let outSize = 0, virtualSize = 0;
  const push = (bytes) => { const off = outSize; out.push(bytes); const p = pad4(bytes.length) - bytes.length; if (p) out.push(Buffer.alloc(p)); outSize += pad4(bytes.length); return off; };
  const views = [];
  for (let i = 0; i < json.bufferViews.length; i++) {
    const bv = json.bufferViews[i];
    const src = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const u = use.get(i);
    if (!u || (u.kind === 'index' && ![2, 4].includes(u.size)) || (u.kind === 'vertex' && u.size % 4 !== 0)) {
      const off = push(Buffer.from(src));
      views.push({ buffer: 0, byteOffset: off, byteLength: bv.byteLength });
      continue;
    }
    const copy = new Uint8Array(src);
    const enc = u.kind === 'index'
      ? MeshoptEncoder.encodeIndexBuffer(copy, u.count, u.size)
      : MeshoptEncoder.encodeVertexBuffer(copy, u.count, u.size);
    const off = push(Buffer.from(enc));
    const fallbackOff = virtualSize;
    virtualSize += pad4(bv.byteLength);
    views.push({
      buffer: 1, byteOffset: fallbackOff, byteLength: bv.byteLength, ...(u.kind === 'vertex' ? { byteStride: u.size } : {}),
      ...(bv.target ? { target: bv.target } : {}),
      extensions: { EXT_meshopt_compression: {
        buffer: 0, byteOffset: off, byteLength: enc.length, byteStride: u.size, count: u.count,
        mode: u.kind === 'index' ? 'TRIANGLES' : 'ATTRIBUTES' } },
    });
  }
  // image views point at buffer 0 as before; compressed ones at the (virtual) fallback buffer 1
  json.bufferViews = views;
  json.buffers = [{ byteLength: outSize }, { byteLength: virtualSize, extensions: { EXT_meshopt_compression: { fallback: true } } }];
  json.extensionsUsed = [...new Set([...(json.extensionsUsed ?? []), 'EXT_meshopt_compression'])];
  json.extensionsRequired = [...new Set([...(json.extensionsRequired ?? []), 'EXT_meshopt_compression'])];

  const js = Buffer.from(JSON.stringify(json), 'utf8');
  const jsonPad = Buffer.alloc(pad4(js.length) - js.length, 0x20);
  const total = 12 + 8 + js.length + jsonPad.length + 8 + outSize;
  const head = Buffer.alloc(20);
  head.writeUInt32LE(0x46546c67, 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(total, 8);
  head.writeUInt32LE(js.length + jsonPad.length, 12); head.writeUInt32LE(0x4e4f534a, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(outSize, 0); binHead.writeUInt32LE(0x004e4942, 4);
  const glb = Buffer.concat([head, js, jsonPad, binHead, ...out]);
  fs.writeFileSync(file, glb);
  return { before: buf.length, after: glb.length };
}
