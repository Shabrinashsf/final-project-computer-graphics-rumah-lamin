// Integration tests: the parts in parts/<area>/ must satisfy docs/contract.md,
// assemble without errors, and be walkable. Run `npm run gen` first if GLBs are stale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Box3, Vector3 } from 'three';
import { readGLB } from '../tools/lib/glb-reader.mjs';
import { solveAssembly } from '../src/assembly/solve.js';
import { checkAssembly } from '../src/assembly/check.js';
import { createPlayerState, stepPlayer } from '../src/walk/collision.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../src/assembly/manifest.json', import.meta.url)));
const parts = {};
for (const [name, c] of Object.entries(manifest.components)) {
  parts[name] = readGLB(new URL(`../parts/${c.src}`, import.meta.url));
}
const anchorsBy = Object.fromEntries(Object.entries(parts).map(([k, p]) => [k, p.anchors]));
const solved = solveAssembly(manifest, anchorsBy);
const byId = Object.fromEntries(solved.instances.map((i) => [i.id, i]));

const EPS = 1e-4;
const pos = (m) => new Vector3().setFromMatrixPosition(m);
const near = (a, b, msg, tol = EPS) => assert.ok(Math.abs(a - b) < tol, `${msg}: ${a} != ${b}`);

// World bounds of an instance's visible meshes (optionally filtered by mesh-name prefix).
function bounds(id, prefix = '') {
  const inst = byId[id];
  const out = new Box3();
  for (const m of parts[inst.component].meshes) {
    if (m.name.startsWith('col_') || !m.name.startsWith(prefix)) continue;
    out.union(new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(inst.matrix.clone().multiply(m.matrix)));
  }
  return out;
}

// ---- Contract section 4: anchors per component (local coordinates) ----
const REQUIRED = {
  tanah: { anchor_house: [0, 0, 0] },
  lantai: {
    anchor_base: [0, -1.8, 0], anchor_dinding: [0, 0, 0], anchor_pagar: [0, 0, 7], anchor_interior: [0, 0, 0],
    anchor_tangga_kiri: [-13.75, 0, 7], anchor_tangga_kanan: [13.75, 0, 7],
  },
  tiang: { anchor_ground: [0, 0, 0], anchor_top: [0, 1.6, 0] },
  tiang_ukir: { anchor_ground: [0, 0, 0], anchor_top: [0, 1.6, 0] },
  dinding_luar: { anchor_base: [0, 0, 0], anchor_rangka: [0, 3.0, 0] },
  dinding_dalam: { anchor_base: [0, 0, 0] },
  tiang_dalam: { anchor_base: [0, 0, 0] },
  rangka: {
    anchor_base: [0, 0, 0], anchor_atap: [0, 0.2, 0], anchor_atap_atang: [0, 0.2, -12.5],
    anchor_atap_usei_kiri: [-11.425, 0.2, 0.1], anchor_atap_usei_tengah: [0, 0.7, 0.1], anchor_atap_usei_kanan: [11.425, 0.2, 0.1],
  },
  pagar: { anchor_base: [0, 0, 0] },
  tiang_usei: { anchor_base: [0, 0, 0] },
  tangga: {
    anchor_top: [0, 0, 0], anchor_ground: [0, -1.8, 2.28],
    anchor_patung_kiri: [-1.8, -1.8, 1.9], anchor_patung_kanan: [1.8, -1.8, 1.9],
  },
  atap: { anchor_base: [0, 0, 0] },
  atap_atang: { anchor_base: [0, 0, 0] },
  atap_usei_sisi: { anchor_base: [0, 0, 0] },
  atap_usei_tengah: { anchor_base: [0, 0, 0] },
  patung: { anchor_ground: [0, 0, 0] },
};

for (const [comp, anchors] of Object.entries(REQUIRED)) {
  test(`contract: ${comp} has required anchors at contract positions`, () => {
    for (const [name, xyz] of Object.entries(anchors)) {
      const m = parts[comp].anchors[name];
      assert.ok(m, `${comp} missing ${name}`);
      const p = pos(m);
      near(p.x, xyz[0], `${comp}.${name}.x`);
      near(p.y, xyz[1], `${comp}.${name}.y`);
      near(p.z, xyz[2], `${comp}.${name}.z`);
    }
  });
}

test('contract: lantai has 84 pillar anchors (13 x 6 main grid + 3 x 2 atang) at y = -0.2', () => {
  const isPillar = (n) => n.startsWith('anchor_tiang_') || n.startsWith('anchor_ukir_');
  const pillars = Object.entries(parts.lantai.anchors).filter(([n]) => isPillar(n)).map(([, m]) => pos(m));
  assert.equal(pillars.length, 84);
  for (const p of pillars) near(p.y, -0.2, 'pillar anchor y');
  const main = pillars.filter((p) => p.z >= -10 - EPS);
  assert.equal(main.length, 78);
  assert.equal(new Set(main.map((p) => p.x.toFixed(2))).size, 13);
  assert.deepEqual([...new Set(main.map((p) => p.z.toFixed(2)))].map(Number).sort((a, b) => a - b), [-10, -5, 0, 2.5, 5, 6.7]);
  const atang = pillars.filter((p) => p.z < -10 - EPS);
  assert.deepEqual([...new Set(atang.map((p) => p.x.toFixed(2)))].map(Number).sort((a, b) => a - b), [-2.5, 0, 2.5]);
  assert.deepEqual([...new Set(atang.map((p) => p.z.toFixed(2)))].map(Number).sort((a, b) => a - b), [-15, -12.5]);
});

test('contract: the front row (z 6.7) is carved (anchor_ukir_*), every other pillar is plain', () => {
  for (const [n, m] of Object.entries(parts.lantai.anchors)) {
    if (n.startsWith('anchor_ukir_')) near(pos(m).z, 6.7, `${n} z`);
    if (n.startsWith('anchor_tiang_')) assert.ok(pos(m).z < 6.7 - EPS, `${n} is on the front row`);
  }
  assert.equal(Object.keys(parts.lantai.anchors).filter((n) => n.startsWith('anchor_ukir_')).length, 13);
});

test('contract: walkable components have col_ colliders', () => {
  for (const comp of ['tanah', 'lantai', 'tiang', 'tiang_ukir', 'dinding_luar', 'dinding_dalam', 'tiang_dalam', 'pagar', 'tiang_usei', 'tangga']) {
    assert.ok(parts[comp].meshes.some((m) => m.name.startsWith('col_')), `${comp} has no col_ mesh`);
  }
});

// ---- Assembly ----
test('assembly: solves 103 instances (15 + 84 pillars + 4 statues) without errors', () => {
  assert.deepEqual(solved.errors, []);
  assert.equal(solved.instances.length, 103);
  assert.equal(solved.instances.filter((i) => i.component === 'tiang').length, 71);
  assert.equal(solved.instances.filter((i) => i.component === 'tiang_ukir').length, 13);
});

test('assembly: check passes (ground contact + no overlaps > 1 cm)', () => {
  const r = checkAssembly({ instances: solved.instances, parts, manifest });
  assert.deepEqual(r.groundErrors, []);
  assert.deepEqual(r.overlaps, []);
  assert.ok(r.ok);
});

// ---- Contract section 5: key world dimensions ----
test('world: deck slab y 1.6..1.8, x ±15.25, z -15.2..7.0', () => {
  const b = bounds('lantai');
  near(b.min.y, 1.6, 'deck bottom'); near(b.max.y, 1.8, 'deck top');
  near(b.min.x, -15.25, 'deck -x'); near(b.max.x, 15.25, 'deck +x');
  near(b.min.z, -15.2, 'deck back (atang)'); near(b.max.z, 7.0, 'deck front');
});

test('world: every pillar spans ground (0) to deck bottom (1.6)', () => {
  for (const inst of solved.instances.filter((i) => i.component === 'tiang' || i.component === 'tiang_ukir')) {
    const b = bounds(inst.id);
    near(b.min.y, 0, `${inst.id} bottom`);
    near(b.max.y, 1.6, `${inst.id} top`);
  }
});

test('world: walls sit on the deck, top at 4.8 (3 m walls), inside x ±15.1 / z -15.06..0.1 (frames included)', () => {
  const b = bounds('dinding_luar', 'dinding_');
  near(b.min.y, 1.8, 'wall base'); near(b.max.y, 4.8, 'wall top');
  assert.ok(b.min.x >= -15.1 - EPS && b.max.x <= 15.1 + EPS, `wall x ${b.min.x}..${b.max.x}`);
  assert.ok(b.min.z >= -15.06 - EPS && b.max.z <= 0.1 + EPS, `wall z ${b.min.z}..${b.max.z}`);
});

test('world: inner walls (dinding_dalam) stand at x = ±7, inside the outer walls', () => {
  const b = bounds('dinding_dalam');
  near(b.min.y, 1.8, 'inner wall base'); near(b.max.y, 4.8, 'inner wall top');
  assert.ok(Math.abs(b.min.x + 7.05) < 0.01 && Math.abs(b.max.x - 7.05) < 0.01, `inner walls x ${b.min.x}..${b.max.x}`); // + motif panels 4 mm off the core
  assert.ok(b.min.z >= -9.94 - EPS && b.max.z <= -0.06 + EPS, `inner wall z ${b.min.z}..${b.max.z}`);
});

test('world: usei railing stays low on the deck edge; round usei posts reach the frame', () => {
  const b = bounds('pagar');
  near(b.min.y, 1.8, 'pagar base');
  assert.ok(b.max.y <= 1.8 + 1.15, `railing too high: ${b.max.y}`);
  assert.ok(b.max.z <= 7.0 + EPS, `pagar front ${b.max.z}`);
  const t = bounds('tiang_usei');
  near(t.min.y, 1.8, 'usei posts on the deck'); near(t.max.y, 4.8, 'usei posts reach the frame');
  assert.ok(t.max.z <= 7.0 + EPS && t.min.z >= 6.5, `usei posts z ${t.min.z}..${t.max.z}`);
});

test('world: each stair runs from deck top (1.8) at z 7 down to the ground', () => {
  for (const id of ['tangga_kiri', 'tangga_kanan']) {
    const treads = bounds(id, 'tangga_treads');
    assert.ok(treads.max.y <= 1.8 + EPS, `${id} treads above deck: ${treads.max.y}`);
    assert.ok(treads.min.y >= -EPS, `${id} treads below ground: ${treads.min.y}`);
    assert.ok(treads.min.z >= 7.0 - EPS, `${id} treads intrude into deck: ${treads.min.z}`);
    near(pos(byId[id].matrix).y, 1.8, `${id} top anchor`);
  }
  near(pos(byId.tangga_kiri.matrix).x, -13.75, 'left stair x (front corner)');
  near(pos(byId.tangga_kanan.matrix).x, 13.75, 'right stair x (front corner)');
  for (const id of ['tangga_kiri', 'tangga_kanan']) {
    const b = bounds(id, 'tangga_treads');
    near(b.max.x - b.min.x, 1.3, `${id} width`);
    near(b.max.z - 7, 2.28, `${id} length`);
  }
});

test('world: roof frame sits on the wall tops and the interior posts carry it', () => {
  const r = bounds('rangka');
  near(r.min.y, 4.8, 'frame base');
  assert.ok(r.max.y <= 8.0 + EPS, `frame above main roof apex: ${r.max.y}`);
  const t = bounds('tiang_dalam', 'tiang_dalam_');
  near(t.min.y, 1.8, 'posts on the floor'); near(t.max.y, 4.8, 'posts reach the tie beams');
});

test('world: roofs start at their supports; usei roofs are "_ - _"', () => {
  near(bounds('atap').min.y, 5.0, 'main roof base');
  near(bounds('atap_atang').min.y, 5.0, 'atang roof base');
  for (const id of ['atap_usei_kiri', 'atap_usei_kanan']) {
    const u = bounds(id);
    near(u.min.y, 5.0, `${id} base, same level as the main roof`);
    assert.ok(u.min.z >= 0.1 - EPS, `${id} cuts the front wall: ${u.min.z}`);
  }
  const t = bounds('atap_usei_tengah', 'atap_usei_tengah_gable');
  // tengah is 0.5 m higher at the front; its back slope runs on at the same pitch until it lands on
  // the main roof (rafter lines meet 0.44 m behind the front wall, world y ≈ 5.259)
  near(t.min.y, 5.0 + (3.0 / 5.1) * 0.44, 'tengah back slope lands on the main roof', 0.01);
  near(bounds('atap_usei_tengah', 'atap_usei_tengah_gable_sirap').max.z, 7.5, 'tengah front eave like kiri/kanan', 0.15);
  near(t.min.x, -7.8, 'tengah -x'); near(t.max.x, 7.8, 'tengah +x');
  near(bounds('atap_usei_kiri', 'atap_usei_sisi_gable').max.x, -7.5, 'kiri ends where tengah starts');
  near(bounds('atap_usei_kanan', 'atap_usei_sisi_gable').min.x, 7.5, 'kanan starts where tengah ends');
});

// ---- Walkability on the real colliders ----
const colliders = [];
for (const inst of solved.instances) {
  for (const m of parts[inst.component].meshes) {
    if (!m.name.startsWith('col_')) continue;
    colliders.push(new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(inst.matrix.clone().multiply(m.matrix)));
  }
}

function walk(start, input, seconds) {
  let s = createPlayerState(start);
  let maxY = s.position.y;
  for (let n = 0; n < seconds * 60; n++) {
    s = stepPlayer(s, { forward: 0, right: 0, jump: false, run: false, yaw: 0, ...input }, colliders, 1 / 60);
    maxY = Math.max(maxY, s.position.y);
  }
  return { s, maxY };
}

test('walk: each staircase climbs from the ground onto the deck', () => {
  for (const x of [-13.75, 13.75]) {
    const { s } = walk({ x, y: 0, z: 12 }, { forward: 1 }, 3.2);
    near(s.position.y, 1.8, `stair x=${x} height`);
    assert.ok(s.position.z < 7.0, `stair x=${x} reached deck (z=${s.position.z})`);
  }
});

test('walk: from the usei through the left door into the dalam amin, to the back wall', () => {
  const { s } = walk({ x: -6.25, y: 1.8, z: 5 }, { forward: 1 }, 6);
  near(s.position.y, 1.8, 'floor height');
  near(s.position.z, -9.94 + 0.3, 'stopped at back wall inner face + radius');
});

test('walk: back opening (x 0) leads into the atang annex', () => {
  const { s } = walk({ x: 0, y: 1.8, z: -5 }, { forward: 1 }, 6);
  near(s.position.y, 1.8, 'floor height');
  near(s.position.z, -14.94 + 0.3, 'stopped at atang back wall');
});

test('walk: front wall blocks at the pamen matai window (x 0, sill 0.6 m)', () => {
  const { s } = walk({ x: 0, y: 1.8, z: 4 }, { forward: 1 }, 2);
  near(s.position.z, 0.06 + 0.3, 'stopped at front wall');
});

test('walk: front wall blocks where there is no door', () => {
  const { s } = walk({ x: -10, y: 1.8, z: 4 }, { forward: 1 }, 2);
  near(s.position.z, 0.06 + 0.3, 'stopped at front wall');
});

test('walk: veranda railing stops the player walking off the deck', () => {
  const { s } = walk({ x: -10, y: 1.8, z: 3 }, { forward: -1 }, 2);
  near(s.position.y, 1.8, 'still on deck');
  assert.ok(s.position.z < 7.0, `fell off deck (z=${s.position.z})`);
});

test('world: statue placeholders stand on the ground beside both stairs', () => {
  for (const [stair, x] of [['tangga_kiri', -13.75], ['tangga_kanan', 13.75]]) {
    for (const [side, dx] of [['kiri', -1.8], ['kanan', 1.8]]) {
      const b = bounds(`patung_${stair}_${side}`);
      near(b.min.y, 0, `${stair} ${side} base`);
      near((b.min.x + b.max.x) / 2, x + dx, `${stair} ${side} x`);
      near((b.min.z + b.max.z) / 2, 7 + 1.9, `${stair} ${side} z`);
    }
  }
});

// ---- Joints: railing on the usei posts, stair handrails into the railing's newel posts ----
const colliderBoxes = (id, prefix) => {
  const inst = byId[id];
  return parts[inst.component].meshes
    .filter((m) => m.name.startsWith(prefix))
    .map((m) => ({ name: m.name, box: new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(inst.matrix.clone().multiply(m.matrix)) }));
};

test('joint: front railing stands on the deck, on the usei post line (z 6.7), between the posts', () => {
  const b = bounds('pagar', 'pagar_kayu');
  near(b.min.y, 1.8, 'railing on the deck (no gap)');
  near((b.min.z + b.max.z) / 2, 6.7, 'railing centred on the usei post line');
  const rails = colliderBoxes('pagar', 'col_pagar_');
  const posts = colliderBoxes('tiang_usei', 'col_tiang_usei_').map((p) => p.box);
  for (const { name, box } of rails) {
    for (const end of [box.min.x, box.max.x]) {
      const touchesPost = posts.some((p) => Math.abs(end - p.min.x) < 0.01 || Math.abs(end - p.max.x) < 0.01);
      const touchesNewel = colliderBoxes('pagar', 'col_newel_').some(({ box: n }) => Math.abs(end - n.min.x) < 0.01 || Math.abs(end - n.max.x) < 0.01);
      assert.ok(touchesPost || touchesNewel, `${name} end x=${end.toFixed(3)} is not held by a post or newel`);
    }
  }
});

test('joint: side railings run from the front wall to the corner post on x = ±15', () => {
  for (const [tag, x] of [['kiri', -15], ['kanan', 15]]) {
    const b = bounds('pagar', `pagar_sisi_${tag}_kayu`);
    near((b.min.x + b.max.x) / 2, x, `${tag} side railing x`);
    near(b.min.z, 0.1, `${tag} side railing starts at the front wall face`);
    near(b.max.z, 6.7 - 0.12, `${tag} side railing ends at the corner usei post`);
    near(b.min.y, 1.8, `${tag} side railing on the deck`);
  }
});

test('joint: each stair handrail starts in a newel post of the railing and ends on a foot post on the ground', () => {
  const newels = colliderBoxes('pagar', 'col_newel_').map((n) => n.box);
  assert.equal(newels.length, 4);
  for (const [id, x] of [['tangga_kiri', -13.75], ['tangga_kanan', 13.75]]) {
    for (const nx of [x - 0.73, x + 0.73]) {
      assert.ok(newels.some((n) => Math.abs((n.min.x + n.max.x) / 2 - nx) < 1e-3 && Math.abs((n.min.z + n.max.z) / 2 - 6.7) < 1e-3),
        `${id}: no newel post at x=${nx}`);
    }
    const w = bounds(id, 'tangga_kayu');
    assert.ok(w.min.z <= 6.7 + 0.05, `${id}: handrail does not reach the newel (min z ${w.min.z})`);
    assert.ok(w.max.y <= 1.8 + 1.14 + EPS, `${id}: handrail above the newel top (${w.max.y})`);
    assert.ok(w.min.y >= -0.25, `${id}: stair logs dug in deeper than 0.25 m (${w.min.y})`); // log feet are set into the ground
  }
});

test('joint: roofs meet at the walls instead of crossing in front of them', () => {
  const main = bounds('atap', 'atap_gable_sirap');
  near(main.max.z, 0.1, 'main roof front eave on the front wall line', 0.05);
  near(main.min.z, -10.1, 'main roof back eave on the back wall line', 0.05);
  for (const id of ['atap_usei_kiri', 'atap_usei_kanan']) near(bounds(id).min.z, 0.1, `${id} starts at the front wall`, 0.01);
  const atang = bounds('atap_atang', 'atap_atang_gable_sirap');
  assert.ok(atang.max.z > -10.1, `atang roof must run into the main roof (front end z ${atang.max.z})`);
  // its front end is buried: at that z the main roof surface is above the atang ridge
  const mainY = 5.0 + 3.0 * (atang.max.z + 10.1) / 5.1;
  assert.ok(mainY >= atang.max.y - 0.25, `atang front end sticks out of the main roof (${atang.max.y} vs ${mainY})`);
});

test('joint: every usei post stands over a deck pillar, and every pillar stays under the deck', () => {
  const centre = (b) => [(b.min.x + b.max.x) / 2, (b.min.z + b.max.z) / 2];
  const pillarIds = solved.instances.filter((i) => i.component === 'tiang' || i.component === 'tiang_ukir').map((i) => i.id);
  const pillars = pillarIds.map((id) => pos(byId[id].matrix));
  for (const { name, box } of colliderBoxes('tiang_usei', 'col_tiang_usei_')) {
    const [x, z] = centre(box);
    const d = Math.min(...pillars.map((p) => Math.hypot(p.x - x, p.z - z)));
    assert.ok(d < 1e-3, `${name} at (${x}, ${z}) is ${d.toFixed(3)} m off the nearest pillar`);
  }
  const deck = bounds('lantai', 'lantai_slab');
  for (const id of pillarIds) {
    const b = bounds(id);
    const inMain = b.max.z <= deck.max.z + EPS && b.min.z >= -10.2 - 0.3;
    if (!inMain) continue; // atang pillars sit under the atang deck
    assert.ok(b.min.x >= deck.min.x - EPS && b.max.x <= deck.max.x + EPS && b.max.z <= deck.max.z + EPS,
      `${id} sticks out past the deck edge (x ${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}, z max ${b.max.z.toFixed(3)})`);
  }
});
