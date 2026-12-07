// The hover / aim highlight: a glowing outline of a piece's world box (its 12 edges, additive) plus a faint fill.
// Cheap: two line draws and one box, no post-processing. A second, dimmer copy of the edges ignores depth, so the
// outline still reads where the piece itself hides the far edges.
import {
  AdditiveBlending, BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial,
} from 'three';

const GOLD = 0xffcf6b;

export function createHighlight() {
  const group = new Group();
  group.name = 'ui-highlight';
  group.visible = false;
  const unit = new BoxGeometry(1, 1, 1);
  const edgesGeo = new EdgesGeometry(unit);
  const common = { color: GOLD, transparent: true, blending: AdditiveBlending, depthWrite: false, fog: false, toneMapped: false };
  const front = new LineSegments(edgesGeo, new LineBasicMaterial({ ...common, opacity: 0.95 }));
  const xray = new LineSegments(edgesGeo, new LineBasicMaterial({ ...common, opacity: 0.22, depthTest: false }));
  const fill = new Mesh(unit, new MeshBasicMaterial({ ...common, opacity: 0.07 }));
  front.renderOrder = 21; xray.renderOrder = 20; fill.renderOrder = 19;
  for (const o of [front, xray, fill]) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; }
  group.add(fill, xray, front);
  let current = null;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    object: group,
    // box: { min, max } (plain or Box3) or null to hide. Returns true when something changed.
    show(box) {
      if (box === current) return false;
      current = box;
      group.visible = !!box;
      if (box) {
        const pad = 0.04;
        group.position.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.min.z + box.max.z) / 2);
        group.scale.set(box.max.x - box.min.x + pad, box.max.y - box.min.y + pad, box.max.z - box.min.z + pad);
        group.updateMatrixWorld(true);
      }
      return true;
    },
    // a slow breathing of the outline; only called while the viewer renders anyway (walking), so it costs no extra frames
    pulse(nowMs) {
      if (!group.visible || reduced) return;
      const k = 0.5 + 0.5 * Math.sin(nowMs / 260);
      front.material.opacity = 0.7 + 0.3 * k;
      fill.material.opacity = 0.05 + 0.05 * k;
    },
    get visible() { return group.visible; },
  };
}
