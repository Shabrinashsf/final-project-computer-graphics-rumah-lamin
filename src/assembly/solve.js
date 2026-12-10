// PENYELESAI PERAKITAN BERBASIS ANCHOR. Murni: dipakai bersama oleh viewer di browser dan pemeriksa di Node.
// Tiap bagian punya titik sambung bernama (anchor_*); manifest.json menyebut anchor mana ditempel ke anchor mana,
// dan penyelesai ini menghitung matriks dunia tiap instance dari rantai tempelan itu.
//
// anchorsByComponent: { [komponen]: { [namaAnchor]: Matrix4 } }   (lokal komponen)
// manifest.instances: [{ id, component, attach?: { anchor, to: 'idInduk.namaAnchor', rotationY? },
//                        position?: [x,y,z], rotationY?, hide?: [nama node tingkat atas] }]
// `hide` diteruskan: build model menghilangkan node itu dari komponen (mis. braket tiang yang menonjol keluar rumah).
// '*' pada attach.to diperluas menjadi satu instance per anchor induk yang cocok (tiang + anchor_tiang_03 -> tiang_03).
import { MathUtils, Matrix4 } from 'three';

function rotY(deg = 0) {
  return new Matrix4().makeRotationY(MathUtils.degToRad(deg));
}

function wildcardRegex(pattern) {
  const esc = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace('*', '(.+)');
  return new RegExp(`^${esc}$`);
}

export function solveAssembly(manifest, anchorsByComponent) {
  const errors = [];
  const world = new Map(); // instanceId -> { id, component, matrix, parent, joint }
  let pending = manifest.instances.slice();

  while (pending.length) {
    const next = [];
    for (const inst of pending) {
      const anchors = anchorsByComponent[inst.component];
      if (!anchors) {
        errors.push(`${inst.id}: component "${inst.component}" not loaded`);
        continue;
      }
      if (!inst.attach) {
        const m = new Matrix4().multiply(rotY(inst.rotationY));
        if (inst.position) m.setPosition(...inst.position);
        world.set(inst.id, { id: inst.id, component: inst.component, matrix: m, parent: null, joint: null, ...(inst.hide && { hide: inst.hide }) });
        continue;
      }
      const [parentId, parentAnchorPattern] = inst.attach.to.split('.');
      const parent = world.get(parentId);
      if (!parent) {
        next.push(inst);
        continue;
      }
      const childAnchor = anchors[inst.attach.anchor];
      if (!childAnchor) {
        errors.push(`${inst.id}: own anchor "${inst.attach.anchor}" missing in ${inst.component}`);
        continue;
      }
      const parentAnchors = anchorsByComponent[parent.component];
      const targets = [];
      if (parentAnchorPattern.includes('*')) {
        const re = wildcardRegex(parentAnchorPattern);
        for (const name of Object.keys(parentAnchors).sort()) {
          const hit = name.match(re);
          if (hit) targets.push({ name, id: `${inst.id}_${hit[1]}` });
        }
        if (!targets.length) errors.push(`${inst.id}: no anchor matches "${inst.attach.to}"`);
      } else if (parentAnchors[parentAnchorPattern]) {
        targets.push({ name: parentAnchorPattern, id: inst.id });
      } else {
        errors.push(`${inst.id}: parent anchor "${inst.attach.to}" missing in ${parent.component}`);
      }
      const childInv = childAnchor.clone().invert();
      for (const t of targets) {
        const m = parent.matrix.clone()
          .multiply(parentAnchors[t.name])
          .multiply(rotY(inst.attach.rotationY))
          .multiply(childInv);
        world.set(t.id, {
          id: t.id,
          component: inst.component,
          matrix: m,
          parent: parentId,
          joint: `${inst.attach.anchor} -> ${parentId}.${t.name}`,
          ...(inst.hide && { hide: inst.hide }),
        });
      }
    }
    if (next.length === pending.length) {
      for (const inst of next) errors.push(`${inst.id}: parent "${inst.attach.to}" never resolved (cycle or missing)`);
      break;
    }
    pending = next;
  }
  return { instances: [...world.values()], errors };
}
