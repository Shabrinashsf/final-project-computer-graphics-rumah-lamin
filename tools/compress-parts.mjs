// Compresses every part in parts/ in place (Draco geometry + WebP textures, tools/lib/glb-compress.mjs), keeping all
// nodes, so the anchors survive. build:models reads compressed parts (it decodes them first).
// Other compressors (gltf-transform optimize, gltf.report, ...) drop empty nodes by default, and the anchors are
// empty nodes: use this one, or switch their "prune" step off.
// Run: npm run compress:parts   (generators write plain parts again: run it after them)
import fs from 'node:fs';
import path from 'node:path';
import { compressGLB } from './lib/glb-compress.mjs';

const PARTS = path.resolve(import.meta.dirname, '../parts');
let before = 0, after = 0;
for (const dir of fs.readdirSync(PARTS)) {
  const d = path.join(PARTS, dir);
  if (!fs.statSync(d).isDirectory()) continue;
  for (const f of fs.readdirSync(d).filter((n) => n.endsWith('.glb'))) {
    const r = await compressGLB(path.join(d, f));
    before += r.before; after += r.after;
    console.log(`parts/${dir}/${f}: ${(r.before / 1e6).toFixed(2)} -> ${(r.after / 1e6).toFixed(2)} MB`);
  }
}
console.log(`parts: ${(before / 1e6).toFixed(1)} -> ${(after / 1e6).toFixed(1)} MB`);
