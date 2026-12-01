import { Box3, BufferAttribute, BufferGeometry, Mesh, Sphere, Vector3 } from 'three';

// A huge mesh (the shingle roof: four colours, each spread over the whole roof) is never outside the
// camera's view, so frustum culling cannot skip any of it. Cut it into cells of CHUNK m: each cell is
// a mesh of its own with its own bounds, sharing the vertex buffers of the original (only the index
// differs), so the GPU memory stays the same and the cells out of view are not drawn.
export const CHUNK = 8, CHUNK_MIN_TRIANGLES = 20000;
export function chunkBigMeshes(root) {
  const big = [];
  root.traverse((n) => {
    if (n.isMesh && !n.isInstancedMesh && n.geometry.index && n.geometry.index.count / 3 > CHUNK_MIN_TRIANGLES) big.push(n);
  });
  let made = 0;
  for (const mesh of big) {
    const geo = mesh.geometry, pos = geo.attributes.position, index = geo.index.array;
    const cells = new Map();
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t], b = index[t + 1], c = index[t + 2];
      const cx = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3, cz = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
      const key = `${Math.floor(cx / CHUNK)},${Math.floor(cz / CHUNK)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, list = []);
      list.push(a, b, c);
    }
    if (cells.size < 2) continue;
    for (const [key, list] of cells) {
      const g = new BufferGeometry();
      for (const [name, attr] of Object.entries(geo.attributes)) g.setAttribute(name, attr);   // same buffers
      g.setIndex(new BufferAttribute(Uint32Array.from(list), 1));
      const box = new Box3();
      const v = new Vector3();
      for (const i of list) box.expandByPoint(v.fromBufferAttribute(pos, i));
      g.boundingBox = box;
      g.boundingSphere = box.getBoundingSphere(new Sphere());
      const m = new Mesh(g, mesh.material);
      m.name = `${mesh.name}_${key}`;
      m.userData = { ...mesh.userData, bigMesh: true };
      m.position.copy(mesh.position); m.quaternion.copy(mesh.quaternion); m.scale.copy(mesh.scale);
      mesh.parent.add(m);
      made++;
    }
    mesh.removeFromParent();
  }
  return { meshes: big.length, chunks: made };
}
