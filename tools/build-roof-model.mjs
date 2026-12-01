// Rebuild only public/model/atap.glb from the current component GLBs and manifest anchors.
// This avoids relying on transforms copied from a potentially stale runtime model.
import fs from 'node:fs';
import path from 'node:path';
import { readGLB } from './lib/glb-reader.mjs';
import { mergeGLBs } from './lib/glb-merge.mjs';
import { compressGLB } from './lib/glb-compress.mjs';
import { plainGLB } from './lib/sketchfab.mjs';
import { solveAssembly } from '../src/assembly/solve.js';

const ROOT = path.resolve(import.meta.dirname, '..');
const PARTS = path.join(ROOT, 'parts');
const MODEL = path.join(ROOT, 'public/model/atap.glb');
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/assembly/manifest.json'), 'utf8'));
const areaOf = (src) => src.split('/')[0];

const anchorsBy = {};
for (const [name, component] of Object.entries(manifest.components)) {
  anchorsBy[name] = readGLB(path.join(PARTS, component.src)).anchors;
}

const { instances, errors } = solveAssembly(manifest, anchorsBy);
if (errors.length) {
  throw new Error(`Assembly errors while building roof:\n  ${errors.join('\n  ')}`);
}

const roofParts = {};   // the parts may be compressed: decoded to temporary plain copies
for (const c of Object.values(manifest.components)) if (areaOf(c.src) === 'atap') roofParts[c.src] = await plainGLB(path.join(PARTS, c.src));
const roofInstances = instances
  .filter((instance) => areaOf(manifest.components[instance.component].src) === 'atap')
  .map((instance) => ({
    id: instance.id,
    file: roofParts[manifest.components[instance.component].src],
    matrix: instance.matrix.toArray(),
    extras: {
      component: instance.component,
      placeholder: Boolean(manifest.components[instance.component].placeholder),
    },
  }));

const result = mergeGLBs(MODEL, roofInstances, 'rumah-lamin build-models (atap)');
const c = await compressGLB(MODEL);
console.log(`public/model/atap.glb: ${result.instances} instances, ${result.meshes} meshes, ${c.after.toLocaleString()} bytes (Draco + WebP, was ${c.before.toLocaleString()})`);
