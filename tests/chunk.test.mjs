import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BufferAttribute, BufferGeometry, Group, Mesh, MeshStandardMaterial } from 'three';
import { chunkBigMeshes, CHUNK, CHUNK_MIN_TRIANGLES } from '../src/viewer/chunk.js';

// a flat strip of quads, 3 CHUNK wide, with more triangles than the limit
function strip(n) {
  const pos = [], idx = [];
  for (let i = 0; i < n; i++) {
    const x = (i / n) * 3 * CHUNK, d = (3 * CHUNK) / n, b = pos.length / 3;
    pos.push(x, 0, 0, x + d, 0, 0, x + d, 0, 1, x, 0, 1);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(new BufferAttribute(new Uint32Array(idx), 1));
  return g;
}

test('chunk: a big mesh becomes cells that share its vertex buffer and hold every triangle once', () => {
  const root = new Group();
  const mat = new MeshStandardMaterial();
  const geo = strip(CHUNK_MIN_TRIANGLES);
  const total = geo.index.count / 3;
  const m = new Mesh(geo, mat);
  m.userData.castShadow = false;
  root.add(m);
  const small = new Mesh(strip(10), mat);
  root.add(small);
  const r = chunkBigMeshes(root);
  assert.equal(r.meshes, 1);
  const cells = root.children.filter((c) => c.userData.bigMesh);
  assert.equal(cells.length, r.chunks);
  assert.ok(cells.length >= 3);
  assert.ok(root.children.includes(small));
  assert.equal(cells.reduce((s, c) => s + c.geometry.index.count / 3, 0), total);
  for (const c of cells) {
    assert.equal(c.geometry.attributes.position, geo.attributes.position);
    assert.equal(c.userData.castShadow, false);
    assert.ok(c.geometry.boundingBox.max.x - c.geometry.boundingBox.min.x <= CHUNK + 1);
  }
});
