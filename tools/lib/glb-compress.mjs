// [RINGKASAN] Kompresi akhir model area untuk ukuran unduhan: geometri Draco, tekstur WebP.
// Catatan teknis (Inggris) di bawah.
// Final compression of a built area model (public/model/<area>.glb), for download size:
//   - geometry: Draco (KHR_draco_mesh_compression), positions quantized to 16 bit, normals 10, UVs 12
//   - textures: re-encoded as WebP (EXT_texture_webp), through Pillow
// The viewer decodes both while loading (src/viewer/assemble.js: DRACOLoader with the decoder in
// public/data/draco/, GLTFLoader reads WebP itself). The part files in parts/ stay uncompressed: the merge
// (glb-merge.mjs) cannot read compressed input. Never edit public/model by hand: npm run build:models
// writes it again.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, KHRDracoMeshCompression, EXTTextureWebP } from '@gltf-transform/extensions';
import draco3d from 'draco3d';

const WEBP_QUALITY = 88;

function toWebP(bytes) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'webp-'));
  try {
    const src = path.join(dir, 'in'), out = path.join(dir, 'out.webp');
    fs.writeFileSync(src, bytes);
    const code = 'import sys\nfrom PIL import Image\nIm=Image.open(sys.argv[1])\nIm.save(sys.argv[2],"WEBP",quality=int(sys.argv[3]),method=6)';
    const r = spawnSync('python3', ['-c', code, src, out, String(WEBP_QUALITY)], { stdio: 'inherit' });
    if (r.status !== 0) throw new Error('could not convert a texture to WebP (Pillow needed)');
    return fs.readFileSync(out);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

export async function compressGLB(file, { textures = true } = {}) {
  const before = fs.statSync(file).size;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    'draco3d.decoder': await draco3d.createDecoderModule(),
    'draco3d.encoder': await draco3d.createEncoderModule(),
  });
  const doc = await io.read(file);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === 'KHR_draco_mesh_compression')) return { before, after: before };
  if (textures) {
    const webp = doc.createExtension(EXTTextureWebP).setRequired(true);
    void webp;
    for (const t of doc.getRoot().listTextures()) {
      if (t.getMimeType() === 'image/webp') continue;
      t.setImage(toWebP(t.getImage())).setMimeType('image/webp');
    }
  }
  doc.createExtension(KHRDracoMeshCompression).setRequired(true).setEncoderOptions({
    method: KHRDracoMeshCompression.EncoderMethod.EDGEBREAKER,
    encodeSpeed: 3, decodeSpeed: 5,
    quantizePosition: 16, quantizeNormal: 10, quantizeTexcoord: 12,
  });
  const bytes = await io.writeBinary(doc);
  fs.writeFileSync(file, bytes);
  return { before, after: bytes.length };
}
