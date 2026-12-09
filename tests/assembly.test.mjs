// Integration tests: the parts in parts/<area>/ must satisfy docs/contract.md,
// assemble without errors, and be walkable. Run `npm run gen` first if GLBs are stale.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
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
  tiang_penyangga: { anchor_base: [0, 0, 0], anchor_top: [0, 3.0, 0] },
  rangka: {
    anchor_base: [0, 0, 0], anchor_atap: [0, 0.2, 0], anchor_atap_atang: [0, 0.2, -12.5],
    anchor_atap_usei_kiri: [-11.425, 0.2, 0.1], anchor_atap_usei_tengah: [0, 0.7, 0.1], anchor_atap_usei_kanan: [11.425, 0.2, 0.1],
  },
  pagar: { anchor_base: [0, 0, 0] },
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

test('contract: lantai has 73 pillar anchors (13 x 5 main grid + 3 x 2 atang + 2 under the amin posts) at y = -0.2', () => {
  const isPillar = (n) => n.startsWith('anchor_tiang_') || n.startsWith('anchor_ukir_');
  const all = Object.entries(parts.lantai.anchors).filter(([n]) => isPillar(n)).map(([, m]) => pos(m));
  assert.equal(all.length, 73);
  for (const p of all) near(p.y, -0.2, 'pillar anchor y');
  const amin = all.filter((p) => Math.abs(Math.abs(p.x) - 11) < EPS);
  assert.equal(amin.length, 2, 'one extra pillar under each amin post');
  for (const p of amin) near(p.z, -5, 'amin pillar z');
  const pillars = all.filter((p) => Math.abs(Math.abs(p.x) - 11) > EPS);
  const main = pillars.filter((p) => p.z >= -10 - EPS);
  assert.equal(main.length, 65);
  assert.equal(new Set(main.map((p) => p.x.toFixed(2))).size, 13);
  assert.deepEqual([...new Set(main.map((p) => p.z.toFixed(2)))].map(Number).sort((a, b) => a - b), [-10, -5, 0, 3.35, 6.7], 'usei rows 0, 3.35, 6.7 (evenly spaced)');
  const atang = pillars.filter((p) => p.z < -10 - EPS);
  assert.deepEqual([...new Set(atang.map((p) => p.x.toFixed(2)))].map(Number).sort((a, b) => a - b), [-2.5, 0, 2.5]);
  assert.deepEqual([...new Set(atang.map((p) => p.z.toFixed(2)))].map(Number).sort((a, b) => a - b), [-15, -12.5]);
});

test('contract: edge pillars are carved figures per side (anchor_ukir_<side>_NN), inside pillars plain (anchor_tiang_NN)', () => {
  const byName = (re) => Object.entries(parts.lantai.anchors).filter(([n]) => re.test(n)).map(([n, m]) => ({ n, p: pos(m) }));
  const depan = byName(/^anchor_ukir_depan_/), belakang = byName(/^anchor_ukir_belakang_/);
  const kiri = byName(/^anchor_ukir_kiri_/), kanan = byName(/^anchor_ukir_kanan_/), polos = byName(/^anchor_tiang_/);
  assert.deepEqual([depan.length, belakang.length, kiri.length, kanan.length, polos.length], [13, 15, 4, 4, 37]);
  for (const { n, p } of depan) near(p.z, 6.7, `${n} z`);
  for (const { n, p } of belakang) assert.ok(near2(p.z, -10) || near2(p.z, -15), `${n} not on a back row (z ${p.z})`);
  for (const { n, p } of belakang) assert.ok(!(near2(p.z, -10) && near2(p.x, 0)), `${n} stands under the atang doorway`);
  for (const { n, p } of kiri) assert.ok(near2(p.x, -15) || (near2(p.x, -2.5) && p.z < -10), `${n} not on a left side (x ${p.x})`);
  for (const { n, p } of kanan) assert.ok(near2(p.x, 15) || (near2(p.x, 2.5) && p.z < -10), `${n} not on a right side (x ${p.x})`);
  // no plain pillar on the outline of the deck
  for (const { n, p } of polos) {
    const onEdge = near2(p.z, 6.7) || near2(p.x, -15) || near2(p.x, 15) || (near2(p.z, -10) && !near2(p.x, 0)) || near2(p.z, -15) || ((near2(p.x, -2.5) || near2(p.x, 2.5)) && p.z < -10);
    assert.ok(!onEdge, `${n} (${p.x}, ${p.z}) is on the outline but plain`);
  }
});
const near2 = (a, b) => Math.abs(a - b) < 1e-6;

test('world: each carved pillar faces out of its side of the house (front +z, back -z, left -x, right +x)', () => {
  const want = { tiang_depan: [0, 0, 1], tiang_belakang: [0, 0, -1], tiang_kiri: [-1, 0, 0], tiang_kanan: [1, 0, 0] };
  for (const inst of solved.instances.filter((i) => i.component === 'tiang_ukir')) {
    const side = inst.id.replace(/_\d+$/, '');
    const f = new Vector3(0, 0, 1).transformDirection(inst.matrix);   // the figure's face is local +z
    const w = want[side];
    assert.ok(w, `unexpected carved pillar id ${inst.id}`);
    assert.ok(f.distanceTo(new Vector3(...w)) < 1e-6, `${inst.id} faces (${f.x.toFixed(2)}, ${f.z.toFixed(2)}), expected ${w}`);
  }
});

test('contract: walkable components have col_ colliders', () => {
  for (const comp of ['tanah', 'lantai', 'tiang', 'tiang_ukir', 'dinding_luar', 'dinding_dalam', 'tiang_penyangga', 'pagar', 'tangga']) {
    assert.ok(parts[comp].meshes.some((m) => m.name.startsWith('col_')), `${comp} has no col_ mesh`);
  }
});

// ---- Assembly ----
test('assembly: solves 218 instances (13 + 73 pillars + 16 support posts + 18 lamps + 27 benches + 67 furniture + 4 statues) without errors', () => {
  assert.deepEqual(solved.errors, []);
  assert.equal(solved.instances.length, 218);
  assert.equal(solved.instances.filter((i) => i.component === 'lampu').length, 18);
  assert.equal(solved.instances.filter((i) => i.component === 'tiang_penyangga').length, 16);
  assert.equal(solved.instances.filter((i) => i.component === 'tiang').length, 37, 'plain pillars inside');
  assert.equal(solved.instances.filter((i) => i.component === 'tiang_ukir').length, 36, 'carved figures on the outline');
});

test('assembly: check passes (ground contact + no overlaps > 1 cm)', () => {
  const r = checkAssembly({ instances: solved.instances, parts, manifest });
  assert.deepEqual(r.groundErrors, []);
  assert.deepEqual(r.overlaps, []);
  assert.ok(r.ok);
});

// ---- Contract section 5: key world dimensions ----
test('world: deck (beams, joists, boards, rim) y 1.6..1.8, x ±15.25, z -15.2..7.0', () => {
  const b = bounds('lantai', 'lantai_');   // the deck itself, not the ground shade (kolong_bayangan)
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
  assert.ok(Math.abs(b.min.x + 7.0625) < 0.005 && Math.abs(b.max.x - 7.0625) < 0.005, `inner walls x ${b.min.x}..${b.max.x}`); // + the border bands (ground 6 mm, inlay 4 mm) on the core
  assert.ok(b.min.z >= -9.94 - EPS && b.max.z <= -0.06 + EPS, `inner wall z ${b.min.z}..${b.max.z}`);
});

test('world: usei railing stays low on the deck edge; the front support posts reach the frame', () => {
  const b = bounds('pagar');
  near(b.min.y, 1.8, 'pagar base');
  near(b.max.y, 1.8 + 1.3 + 0.06, 'railing (1.3 m, +20 %) with its post caps');
  assert.ok(b.max.z <= 7.0 + EPS, `pagar front ${b.max.z}`);
  for (const p of solved.instances.filter((i) => i.id.startsWith('tiang_penyangga_depan_'))) {
    const t = bounds(p.id, 'tiang_penyangga_batang');
    near(t.min.y, 1.8 + 1.19, `${p.id} shaft rises out of its carved foot`); near(t.max.y, 4.8, `${p.id} reaches the frame`);
    near((t.min.z + t.max.z) / 2, 6.7, `${p.id} on the usei post line`);
  }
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
  const r = bounds('rangka', 'rangka_');   // frame members only (not the atang lamp cord)
  near(r.min.y, 4.8, 'frame base');
  assert.ok(r.max.y <= 8.0 + EPS, `frame above main roof apex: ${r.max.y}`);
});

test('world: one support post asset: 2 in the tilong, 1 in each amin, 4 + 8 in the usei, each on a deck pillar', () => {
  const posts = solved.instances.filter((i) => i.component === 'tiang_penyangga');
  const xs = (prefix) => posts.filter((i) => i.id.startsWith(prefix)).map((i) => +pos(i.matrix).x.toFixed(2)).sort((a, b) => a - b);
  assert.deepEqual(xs('tiang_penyangga_dalam_'), [-11, -2.5, 2.5, 11]);
  assert.deepEqual(xs('tiang_penyangga_usei_'), [-12.5, -5, 5, 12.5]);
  assert.deepEqual(xs('tiang_penyangga_depan_'), [-15, -12.5, -7.5, -2.5, 2.5, 7.5, 12.5, 15]);
  const pillars = solved.instances.filter((i) => i.component === 'tiang' || i.component === 'tiang_ukir').map((i) => pos(i.matrix));
  for (const p of posts) {
    const b = bounds(p.id);
    near(b.min.y, 1.8, `${p.id} on the floor`); near(b.max.y, 4.8, `${p.id} reaches the tie beams`);
    const at = pos(p.matrix);
    const zone = p.id.includes('_depan_') ? [6.6, 6.8] : p.id.includes('_usei_') ? [0.1, 6.6] : [-9.9, -0.1];
    assert.ok(at.z > zone[0] && at.z < zone[1] && Math.abs(at.x) <= 15 + EPS, `${p.id} outside its room: ${at.x}, ${at.z}`);
    assert.ok(pillars.some((q) => Math.hypot(q.x - at.x, q.z - at.z) < 1e-3), `${p.id} not over a deck pillar`);
  }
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

// z where a player walking towards -z along x (radius 0.3) first meets the shape colliders of an instance (the highest max.z among the boxes in its lane)
const laneStop = (id, prefix, x) => Math.max(...colliderBoxes(id, prefix).map((c) => c.box).filter((b) => b.max.x > x - 0.3 && b.min.x < x + 0.3 && b.max.y > 1.8 + 0.35).map((b) => b.max.z)) + 0.3;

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
  // the gong in the back corner (x -5.95) stands in the way: the player stops at its collider
  near(s.position.z, laneStop('gong_tengah_01', 'col_gong', -6.25), 'stopped at the gong in the back corner');
});

test('walk: back opening (x 0) leads into the atang annex', () => {
  const { s } = walk({ x: 0, y: 1.8, z: -6.5 }, { forward: 1 }, 6);   // behind the display tables (they stand between the posts at z -4.4 … -5.6)
  near(s.position.y, 1.8, 'floor height');
  near(s.position.z, -14.94 + 0.3, 'stopped at atang back wall');
});

test('walk: front wall blocks at the pamen matai window (x 0, sill 0.6 m)', () => {
  const { s } = walk({ x: 0, y: 1.8, z: 0.7 }, { forward: 1 }, 2);   // behind the two lying sapeks (they stand between x ±0.2 … ±1.8 at z ≈ 1)
  near(s.position.z, 0.06 + 0.3, 'stopped at front wall');
});

test('walk: the gongs and the lying sapeks block the way (a lying sapek is too low to step onto, so its collider is at least 0.4 m)', () => {
  const g = walk({ x: -3.88, y: 1.8, z: 3 }, { forward: 1 }, 3);
  near(g.s.position.z, laneStop('gong_usei_01', 'col_gong', -3.88), 'stopped at the usei gong');
  near(g.s.position.y, 1.8, 'did not climb the gong');
  const sp = walk({ x: -1.0, y: 1.8, z: 3 }, { forward: 1 }, 3);
  assert.ok(sp.s.position.z > 1.0, `blocked by the sapek (z ${sp.s.position.z})`);
  near(sp.s.position.y, 1.8, 'did not climb the sapek');
});

test('walk: front wall blocks where there is no door', () => {
  const { s } = walk({ x: -10, y: 1.8, z: 2 }, { forward: 1 }, 2);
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

const frontPosts = () => solved.instances
  .filter((i) => i.id.startsWith('tiang_penyangga_depan_'))
  .flatMap((i) => colliderBoxes(i.id, 'col_tiang_penyangga').map((c) => ({ name: i.id, box: c.box })));

test('joint: front railing stands on the deck, on the usei post line (z 6.7), between the posts', () => {
  const b = bounds('pagar', 'pagar_kayu');
  near(b.min.y, 1.8, 'railing on the deck (no gap)');
  near((b.min.z + b.max.z) / 2, 6.7, 'railing centred on the usei post line');
  const rails = colliderBoxes('pagar', 'col_pagar_');
  const posts = frontPosts().map((p) => p.box);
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
    near(b.max.z, 6.7 - 0.11, `${tag} side railing ends at the corner usei post`);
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
    assert.ok(w.max.y <= 1.8 + 1.36 + EPS, `${id}: handrail above the newel top (${w.max.y})`);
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
  for (const { name, box } of frontPosts()) {
    const [x, z] = centre(box);
    const d = Math.min(...pillars.map((p) => Math.hypot(p.x - x, p.z - z)));
    assert.ok(d < 1e-3, `${name} at (${x}, ${z}) is ${d.toFixed(3)} m off the nearest pillar`);
  }
  const deck = bounds('lantai', 'lantai_papan');   // the floor boards: the deck outline
  for (const id of pillarIds) {
    const b = bounds(id);
    const inMain = b.max.z <= deck.max.z + EPS && b.min.z >= -10.2 - 0.3;
    if (!inMain) continue; // atang pillars sit under the atang deck
    assert.ok(b.min.x >= deck.min.x - EPS && b.max.x <= deck.max.x + EPS && b.max.z <= deck.max.z + EPS,
      `${id} sticks out past the deck edge (x ${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}, z max ${b.max.z.toFixed(3)})`);
  }
});

test('walk: the usei support posts block the player (middle row, z 3.35)', () => {
  const { s } = walk({ x: -5, y: 1.8, z: 5 }, { forward: 1 }, 2);
  near(s.position.z, 3.35 + 0.27 + 0.3, 'stopped at the umpak of the usei post');
});

test('world: the support post has a curved bracket on each of its four sides, under the beams', () => {
  const dirs = { px: [0, 1], nx: [0, -1], pz: [2, 1], nz: [2, -1] };
  for (const [tag, [k, sign]] of Object.entries(dirs)) {
    const m = parts.tiang_penyangga.meshes.find((x) => x.name === `tiang_penyangga_siku_${tag}`);
    assert.ok(m, `no bracket ${tag}`);
    const b = new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(m.matrix);
    const lo = b.min.toArray(), hi = b.max.toArray();
    const out = sign > 0 ? hi[k] : -lo[k];
    assert.ok(out >= 0.77 && out <= 0.79, `bracket ${tag} reaches ${out}`);
    assert.ok(hi[1] <= 3.0 + EPS && lo[1] >= 3.0 - 1.0, `bracket ${tag} y ${lo[1]}..${hi[1]}`);
  }
  const base = parts.tiang_penyangga.meshes.find((x) => x.name === 'tiang_penyangga_umpak');
  assert.ok(base.max[1] <= 0.42 + 0.01 && base.max[0] <= 0.271, `umpak ${base.max}`);
  const kaki = parts.tiang_penyangga.meshes.find((x) => x.name === 'tiang_penyangga_kaki');
  assert.ok(kaki.max[1] <= 1.2 + 0.01 && kaki.min[1] >= 0.41, `carved foot y ${kaki.min[1]}..${kaki.max[1]}`);
});

// ---- Hanging lamps (lampu): left and right bracket tips of the 4-bracket posts, and the atang ----
test('lamps: one under each left/right bracket tip of the tilong, dalam amin and middle usei posts', () => {
  const lamps = solved.instances.filter((i) => i.component === 'lampu');
  const onPosts = lamps.filter((l) => l.id !== 'lampu_atang' && l.id !== 'lampu_usei_tengah');
  assert.equal(onPosts.length, 16);
  for (const l of onPosts) {
    const [, group, n, side] = l.id.match(/^lampu_(dalam|usei)_(\d+)_(px|nx)$/) ?? [];
    assert.ok(group, `unexpected lamp id ${l.id}`);
    const post = byId[`tiang_penyangga_${group}_${n}`];
    const hook = pos(post.matrix.clone().multiply(parts.tiang_penyangga.anchors[`anchor_lampu_${side}`]));
    const at = pos(l.matrix);
    assert.ok(at.distanceTo(hook) < 1e-4, `${l.id} not on its bracket tip`);
    near(at.y, 4.8 - 0.26, `${l.id} hook height`);
    const b = bounds(l.id);
    assert.ok(b.min.y >= 1.8 + 2.0, `${l.id}: less than 2 m headroom (${(b.min.y - 1.8).toFixed(2)} m)`);
  }
  assert.ok(!lamps.some((l) => l.id.includes('depan')), 'no lamps on the usei front row');
});

test('lamps: one lamp hangs from the raised middle tie beam of the usei (x 0, z 3.35) at the same height', () => {
  const l = byId.lampu_usei_tengah;
  const at = pos(l.matrix);
  near(at.x, 0, 'usei lamp x'); near(at.z, 3.35, 'usei lamp z'); near(at.y, 4.8 - 0.26, 'usei lamp hook height');
  assert.ok(bounds(l.id).min.y >= 1.8 + 2.0, 'less than 2 m headroom');
});

test('lamps: the atang lamp hangs from the middle atang tie beam at the same height', () => {
  const l = byId.lampu_atang;
  const at = pos(l.matrix);
  near(at.x, 0, 'atang lamp x'); near(at.z, -12.5, 'atang lamp z'); near(at.y, 4.8 - 0.26, 'atang lamp hook height');
  const cord = bounds('rangka', 'tali_lampu_atang');
  near(cord.max.y, 4.8, 'cord hangs from the tie beam'); near(cord.min.y, 4.8 - 0.26, 'cord ends at the hook');
});

// ---- Railing motif (parts/eksterior/raw/pagar-motif.glb, traced by tools/lib/motif-trace.mjs) ----
import { traceMotif } from '../tools/lib/motif-trace.mjs';
import { plainGLB } from '../tools/lib/sketchfab.mjs';
const motifSrc = traceMotif(await plainGLB(fileURLToPath(new URL('../parts/eksterior/raw/pagar-motif.glb', import.meta.url))));   // the file may be Draco-compressed

test('motif: the traced tile keeps its four colours, the proportions and a light triangle count', () => {
  assert.deepEqual(motifSrc.parts.map((p) => p.name).sort(), ['abu', 'emas', 'hijau', 'merah']);
  assert.ok(Math.abs(motifSrc.width - 1.0) < 0.02 && Math.abs(motifSrc.height - 1.0) < 0.02, `${motifSrc.width} x ${motifSrc.height}`);
  assert.ok(motifSrc.tris > 1500 && motifSrc.tris < 8000, `${motifSrc.tris} triangles (the source has 194 861)`);
  for (const p of motifSrc.parts) {
    p.geometry.computeBoundingBox();
    assert.ok(p.geometry.boundingBox.min.y >= -1e-6 && p.geometry.boundingBox.max.y <= motifSrc.height + 1e-3, `${p.name} within the tile height`);
    assert.ok(p.geometry.boundingBox.max.z <= motifSrc.depth + 1e-6 && p.geometry.boundingBox.min.z >= -1e-6, `${p.name} within the tile depth`);
  }
  const abu = motifSrc.parts.find((p) => p.name === 'abu');
  abu.geometry.computeBoundingBox();
  assert.ok(abu.geometry.boundingBox.max.x - abu.geometry.boundingBox.min.x > 0.95, 'the grey frame runs round the whole tile');
});

test('motif: the railing is a solid wall with 64 motif tiles stuck on it, on both faces (32 per face)', () => {
  const groups = new Map();
  for (const m of parts.pagar.meshes.filter((x) => x.name.startsWith('motif_'))) {
    const k = [m.matrix.elements[12].toFixed(3), m.matrix.elements[14].toFixed(3)].join(',');
    (groups.get(k) ?? groups.set(k, []).get(k)).push(m);
  }
  assert.equal(groups.size, 64, 'one position per tile');
  for (const list of groups.values()) assert.equal(list.length, 4, 'four colours per tile');
  const inst = byId.pagar;
  for (const m of parts.pagar.meshes.filter((x) => x.name === 'motif_emas')) {
    const b = new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(inst.matrix.clone().multiply(m.matrix));
    assert.ok(b.min.y >= 1.8 + 0.09 && b.max.y <= 1.8 + 1.21, `tile y ${b.min.y - 1.8}..${b.max.y - 1.8} (wall 0.1 … 1.2)`);
  }
  // the wall behind the tiles: one board per run, 0.04 thick, 0.1 … 1.2
  const walls = parts.pagar.meshes.filter((m) => m.name === 'pagar_kayu' || m.name.startsWith('pagar_sisi_'));
  assert.ok(walls.length >= 3, 'wood meshes of the railing exist');
});

test('motif: tiles stand on the two faces of the railing wall: front line z 6.7 ± 0.02, sides x = ±15 ± 0.02', () => {
  const near = (a, b) => Math.abs(a - b) < 0.012;
  let outer = 0, inner = 0;
  for (const m of parts.pagar.meshes.filter((x) => x.name === 'motif_merah')) {
    const b = new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(byId.pagar.matrix.clone().multiply(m.matrix));
    // the tile is 2.2 cm thick and starts on a wall face: its far side is 4.2 cm from the wall's mid-plane
    const faceZ = near(b.max.z, 6.7 + 0.02 + 0.0222) ? 1 : near(b.min.z, 6.7 - 0.02 - 0.0222) ? -1 : 0;
    const faceX = [-15, 15].map((x) => (near(b.max.x, x + 0.02 + 0.0222) ? 1 : near(b.min.x, x - 0.02 - 0.0222) ? -1 : 0)).find((v) => v) ?? 0;
    assert.ok(faceZ || faceX, `tile at (${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}, ${b.min.z.toFixed(3)}..${b.max.z.toFixed(3)}) is not on a wall face`);
    (faceZ + faceX > 0 ? outer++ : inner++);
  }
  assert.equal(outer, inner, 'as many tiles on each face');
});

// ---- Benches on the usei (parts/interior/raw/bench.glb) ----
test('benches: 4 rows of 3 on each side of the usei facing its middle, one row of 3 along the front railing facing the house', () => {
  const benches = solved.instances.filter((i) => i.component === 'bench');
  assert.equal(benches.length, 27);
  const front = (i) => new Vector3(0, 0, 1).transformDirection(i.matrix);   // the direction the seat faces (the part's +z)
  const groups = { kiri: [1, 0, 0], kanan: [-1, 0, 0], tengah: [0, 0, -1] };
  for (const [side, dir] of Object.entries(groups)) {
    const list = benches.filter((i) => i.id.startsWith(`bench_${side}_`));
    assert.equal(list.length, side === 'tengah' ? 3 : 12, side);
    for (const b of list) {
      assert.ok(front(b).distanceTo(new Vector3(...dir)) < 1e-6, `${b.id} faces ${front(b).toArray().map((v) => v.toFixed(2))}`);
      near(pos(b.matrix).y, 1.8, 'bench stands on the deck top');
    }
  }
  // each side: rows at x 11.7, 10.2, 8.7, 7.2 (the first just inside the post at x 12.5, the last just inside the one at 7.5),
  // 3 benches per row pushed together (centres 1.45 m apart) around the middle post row z 3.35
  for (const sign of [-1, 1]) {
    const list = benches.filter((i) => i.id.startsWith(sign < 0 ? 'bench_kiri_' : 'bench_kanan_')).map((i) => pos(i.matrix));
    assert.deepEqual([...new Set(list.map((p) => +(p.x * sign).toFixed(2)))].sort((a, b) => b - a), [11.7, 10.2, 8.7, 7.2]);
    for (const x of [11.7, 10.2, 8.7, 7.2]) {
      const zs = list.filter((p) => Math.abs(p.x * sign - x) < 1e-6).map((p) => +p.z.toFixed(2)).sort((a, b) => a - b);
      assert.deepEqual(zs, [1.9, 3.35, 4.8]);
    }
  }
  const mid = benches.filter((i) => i.id.startsWith('bench_tengah_')).map((i) => pos(i.matrix));
  assert.equal(new Set(mid.map((p) => p.z.toFixed(2))).size, 1, 'one row');
  assert.deepEqual(mid.map((p) => +p.x.toFixed(2)).sort((a, b) => a - b), [-1.45, 0, 1.45]);
  // human proportions: a 0.6 m deep, 1.15 m high bench, 1.45 m long (3 seats of ~0.48 m)
  const b0 = bounds(benches[0].id);
  assert.ok(Math.abs((b0.max.y - b0.min.y) - 1.15) < 0.02, `bench height ${b0.max.y - b0.min.y}`);
  // every bench stays inside the usei, off the railing, the walls and the posts (the check reports overlaps)
  for (const b of benches) {
    const bb = bounds(b.id);
    assert.ok(bb.min.x > -15 + 0.04 && bb.max.x < 15 - 0.04, `${b.id} x ${bb.min.x}..${bb.max.x}`);
    assert.ok(bb.min.z > 0.2 && bb.max.z < 6.68 - 0.02, `${b.id} z ${bb.min.z}..${bb.max.z}`);
  }
});

// ---- Kolong: the deck is a timber floor (gelagar, joists, boards, rim) inside y 1.6 … 1.8 (S9, S4) ----
const TOL = 2e-3;   // the parts are Draco-quantized (16 bit over the part)
const partMeshes = (id, re) => {
  const inst = byId[id];
  return parts[inst.component].meshes.filter((m) => re.test(m.name))
    .map((m) => ({ name: m.name, box: new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(inst.matrix.clone().multiply(m.matrix)) }));
};

test('kolong: a beam (gelagar) on every pillar row sits on the pillar tops (1.6) and carries every pillar', () => {
  const beams = partMeshes('lantai', /^lantai_gelagar_/);
  assert.equal(beams.length, 7, 'rows z -15, -12.5, -10, -5, 0, 3.35, 6.7');
  for (const { name, box } of beams) {
    near(box.min.y, 1.6, `${name} bottom on the pillar tops`, TOL);
    near(box.max.y, 1.72, `${name} top`, TOL);
    assert.ok(box.max.z - box.min.z >= 0.15, `${name} width ${box.max.z - box.min.z}`);
  }
  const pillars = solved.instances.filter((i) => i.component === 'tiang' || i.component === 'tiang_ukir');
  for (const p of pillars) {
    const at = pos(p.matrix);
    near(bounds(p.id).max.y, 1.6, `${p.id} top`);
    const on = beams.find(({ box }) => Math.abs((box.min.z + box.max.z) / 2 - at.z) < TOL && box.min.x <= at.x - 0.15 && box.max.x >= at.x + 0.15);
    assert.ok(on, `no beam over pillar ${p.id} (${at.x}, ${at.z})`);
  }
});

test('kolong: joists on the beams, boards on the joists, floor top stays 1.8; rim board hides the ends', () => {
  const j = bounds('lantai', 'lantai_balok');
  near(j.min.y, 1.72, 'joists rest on the beams', TOL); near(j.max.y, 1.77, 'joist top', TOL);
  const b = bounds('lantai', 'lantai_papan');
  near(b.min.y, 1.77, 'boards on the joists', TOL); near(b.max.y, 1.8, 'floor top', TOL);
  near(b.min.x, -15.25, 'boards -x', TOL); near(b.max.x, 15.25, 'boards +x', TOL);
  near(b.min.z, -15.2, 'boards back (atang)', TOL); near(b.max.z, 7.0, 'boards front', TOL);
  const r = bounds('lantai', 'lantai_lis');
  near(r.min.y, 1.6, 'rim bottom', TOL); near(r.max.y, 1.77, 'rim under the board edge', TOL);
  near(r.min.x, -15.25, 'rim -x', TOL); near(r.max.z, 7.0, 'rim front', TOL);
  // walking still uses the two deck colliders, top at 1.8
  const cols = colliderBoxes('lantai', 'col_lantai');
  assert.equal(cols.length, 2);
  for (const { name, box } of cols) near(box.max.y, 1.8, `${name} top`);
});

test('kolong: a doubled joist under each inner wall line (x = ±7) over the full depth of the walls (S4)', () => {
  const wall = bounds('dinding_dalam');
  for (const [tag, x] of [['kiri', -7], ['kanan', 7]]) {
    const b = bounds('lantai', `lantai_balok_dinding_${tag}`);
    near((b.min.x + b.max.x) / 2, x, `${tag} joist centred under the wall`, TOL);
    assert.ok(b.max.x - b.min.x >= 0.159, `${tag} joist is doubled (${(b.max.x - b.min.x).toFixed(3)} m wide)`);
    near(b.min.y, 1.72, `${tag} joist on the beams`, TOL); near(b.max.y, 1.77, `${tag} joist under the boards`, TOL);
    assert.ok(b.min.z <= wall.min.z && b.max.z >= wall.max.z, `${tag} joist z ${b.min.z}..${b.max.z} does not cover the wall`);
  }
});

test('kolong: the ground shade lies flat under the deck, just above the ground, a little larger than the deck', () => {
  const s = bounds('lantai', 'kolong_bayangan');
  near(s.min.y, 0.01, 'shade height', TOL); near(s.max.y, 0.01, 'shade is flat', TOL);
  assert.ok(s.min.x < -15.25 && s.max.x > 15.25 && s.min.z < -15.2 && s.max.z > 7.0, 'covers the deck outline');
  assert.ok(s.min.x > -15.25 - 2 && s.max.x < 15.25 + 2 && s.min.z > -15.2 - 2 && s.max.z < 7.0 + 2, 'at most 2 m past the deck edge');
  // transparent (alphaMode BLEND) and no shadow of its own
  const d = fs.readFileSync(new URL('../parts/eksterior/lantai.glb', import.meta.url));
  const json = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString('utf8'));
  const node = json.nodes.find((n) => n.name === 'kolong_bayangan');
  assert.equal(node.extras?.castShadow, false);
  const mat = json.materials[json.meshes[node.mesh].primitives[0].material];
  assert.equal(mat.alphaMode, 'BLEND');
});

// ---- Door leaves (S10): open inward, hinged at one jamb, the doorway stays free ----
const DOORS = [
  { leaf: 'pintu_depan_kiri', jamb: -6.675, open: [-6.675, -5.825], wallZ: -0.06 },
  { leaf: 'pintu_depan_kanan', jamb: 6.675, open: [5.825, 6.675], wallZ: -0.06 },
  { leaf: 'pintu_atang', jamb: -0.425, open: [-0.425, 0.425], wallZ: -10.10 },   // on the atang side, past the frame
];

test('doors: three plank leaves stand open inward at their hinge jamb, with a collider that leaves the doorway free', () => {
  const leaves = partMeshes('dinding_luar', /^pintu_/);
  assert.equal(leaves.length, 3);
  for (const d of DOORS) {
    const leaf = leaves.find((l) => l.name === d.leaf)?.box;
    assert.ok(leaf, `missing ${d.leaf}`);
    assert.ok(leaf.min.y >= 1.8 && leaf.max.y <= 1.8 + 1.8, `${d.leaf} y ${leaf.min.y}..${leaf.max.y}`);
    assert.ok(leaf.max.y - leaf.min.y > 1.7, `${d.leaf} is a full-height leaf`);
    // open: the leaf stands across the wall (0.8 m deep along z), inside, next to its hinge jamb
    assert.ok(leaf.max.z <= d.wallZ + 1e-3 && leaf.max.z - leaf.min.z > 0.75 && leaf.max.z - leaf.min.z < 1.0, `${d.leaf} z ${leaf.min.z}..${leaf.max.z}`);
    assert.ok(Math.abs((leaf.min.x + leaf.max.x) / 2 - d.jamb) < 0.15 && leaf.max.x - leaf.min.x < 0.3, `${d.leaf} x ${leaf.min.x}..${leaf.max.x} not at the hinge`);
    const col = colliderBoxes('dinding_luar', `col_${d.leaf}`);
    assert.equal(col.length, 1, `${d.leaf} collider`);
    const c = col[0].box;
    assert.ok(c.min.x <= leaf.min.x + 1e-3 && c.max.x >= leaf.max.x - 1e-3 && c.min.z <= leaf.min.z + 1e-3 && c.max.z >= leaf.max.z - 1e-3, `${d.leaf} collider does not cover the leaf`);
    const blocked = Math.max(0, Math.min(c.max.x, d.open[1]) - Math.max(c.min.x, d.open[0]));
    assert.ok(d.open[1] - d.open[0] - blocked >= 0.78, `${d.leaf} blocks ${blocked.toFixed(3)} m of the doorway`);
  }
});

test('walk: through the right front door as well (the open leaf does not block it)', () => {
  const { s } = walk({ x: 6.25, y: 1.8, z: 5 }, { forward: 1 }, 6);
  near(s.position.y, 1.8, 'floor height');
  near(s.position.z, laneStop('gong_tengah_02', 'col_gong', 6.25), 'stopped at the gong in the back corner');
});

// ---- Furniture of the two side rooms (tools/generate/tata-ruang.mjs) ----
test('furniture: each side room has 6 single beds, 2 camp beds, 3 cabinets, 2 chests, a mat with a desk and a chair; the left room mirrors the right', () => {
  const count = (part, side) => solved.instances.filter((i) => i.component === part && i.id.startsWith(`${part}_${side}_`)).length;
  const per = { single_bed: 6, camp_bed: 2, cabinet: 3, chest: 2, mat: 1, table: 1, chair: 1 };
  for (const side of ['kiri', 'kanan']) for (const [part, n] of Object.entries(per)) assert.equal(count(part, side), n, `${part} ${side}`);
  for (const i of solved.instances.filter((j) => j.id.match(/_(kiri|kanan)_\d+$/) && j.id.match(/^(single_bed|camp_bed|cabinet|chest|mat|table|chair)_/))) {
    const m = i.id.match(/^(.*)_(kiri|kanan)_(\d+)$/);
    if (m[2] !== 'kiri') continue;
    const twin = byId[`${m[1]}_kanan_${m[3]}`];
    const a = pos(i.matrix), b = pos(twin.matrix);
    near(a.x, -b.x, `${i.id} mirrors ${twin.id} in x`); near(a.z, b.z, `${i.id} z`); near(a.y, b.y, `${i.id} y`);
  }
});

test('furniture: every piece stays inside its room, clear of the doorway aisle and the support post, and the beds have their heads to the outer wall', () => {
  const furniture = solved.instances.filter((i) => i.id.match(/^(single_bed|camp_bed|cabinet|chest|mat|table|chair)_(kiri|kanan)_\d+$/));
  for (const i of furniture) {
    const b = bounds(i.id), kanan = i.id.includes('_kanan_');
    const lo = kanan ? 7.1 : -14.9, hi = kanan ? 14.9 : -7.1;
    assert.ok(b.min.x >= lo - 0.005 && b.max.x <= hi + 0.005, `${i.id} x ${b.min.x.toFixed(2)}..${b.max.x.toFixed(2)}`);
    assert.ok(b.min.z >= -9.9 && b.max.z <= -0.1, `${i.id} z ${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)}`);
    // the 1.2 m aisle from the doorway (x ±7, z -5) to the post (x ±11, z -5): nothing taller than the mat inside it
    if (i.component !== 'mat') {
      const inAisle = b.min.x < (kanan ? 10.7 : -7.0) && b.max.x > (kanan ? 7.0 : -10.7) && b.min.z < -4.4 && b.max.z > -5.6;
      assert.ok(!inAisle, `${i.id} blocks the aisle to the post`);
    }
  }
  const front = (i) => new Vector3(0, 0, 1).transformDirection(i.matrix);
  // beds: three with the head to the outer wall (feet towards the room), three with the head to the back wall
  const beds = furniture.filter((j) => j.component === 'single_bed');
  for (const side of ['kiri', 'kanan']) {
    const mine = beds.filter((b) => b.id.includes(`_${side}_`)), sx = side === 'kanan' ? 1 : -1;
    const toRoom = mine.filter((b) => front(b).distanceTo(new Vector3(-sx, 0, 0)) < 1e-6);
    const fromBack = mine.filter((b) => front(b).distanceTo(new Vector3(0, 0, 1)) < 1e-6);
    assert.equal(toRoom.length, 3, `${side}: beds with the head to the outer wall`);
    assert.equal(fromBack.length, 3, `${side}: beds with the head to the back wall`);
    for (const b of toRoom) near(Math.abs(pos(b.matrix).x), 13.75, `${b.id} x`);
    for (const b of fromBack) near(pos(b.matrix).z, -8.75, `${b.id} z`);
  }
});

test('furniture: the chair stands at the desk, facing it', () => {
  for (const side of ['kiri', 'kanan']) {
    const chair = byId[`chair_${side}_01`], desk = byId[`table_${side}_01`];
    const toDesk = pos(desk.matrix).sub(pos(chair.matrix)).setY(0).normalize();
    const f = new Vector3(0, 0, 1).transformDirection(chair.matrix);
    assert.ok(f.distanceTo(toDesk) < 1e-6, `chair_${side}_01 faces ${f.toArray().map((v) => v.toFixed(2))}, the desk is at ${toDesk.toArray().map((v) => v.toFixed(2))}`);
  }
});

test('furniture: the middle room (dalam amin) has 7 display tables (0.74 m wide): a row of 3 centred between the posts and 2 either side of the middle of the front wall, all 1.24 m apart', () => {
  const tables = solved.instances.filter((i) => i.component === 'display_table').map((i) => ({ i, p: pos(i.matrix), b: bounds(i.id) }));
  assert.equal(tables.length, 7);
  const row = tables.filter((t) => Math.abs(t.p.z + 5) < 1e-6).sort((a, b) => a.p.x - b.p.x);
  assert.deepEqual(row.map((t) => +t.p.x.toFixed(2)), [-1.24, 0, 1.24]);
  for (const t of row) assert.ok(t.b.min.x > -2.23 && t.b.max.x < 2.23, `${t.i.id} between the posts (their plinths reach x ±2.23)`);
  const wall = tables.filter((t) => t.p.z > -1).sort((a, b) => a.p.x - b.p.x);
  assert.deepEqual(wall.map((t) => +t.p.x.toFixed(2)), [-4.14, -2.9, 2.9, 4.14]);
  const f = new Vector3(0, 0, 1).transformDirection(wall[0].i.matrix);
  assert.ok(f.distanceTo(new Vector3(0, 0, -1)) < 1e-6, 'the wall tables face the room');
  for (const t of wall) {
    assert.ok(Math.abs(t.b.min.x) < 4.6 && Math.abs(t.b.max.x) < 4.6, `${t.i.id} stays well clear of the doors at x ±6.25 (1.2 m)`);
    assert.ok(t.b.max.z <= -0.1 && t.b.max.z >= -0.2, `${t.i.id} stands against the wall (z ${t.b.max.z.toFixed(2)})`);
  }
  for (const group of [row, wall.filter((t) => t.p.x < 0), wall.filter((t) => t.p.x > 0)]) {
    for (let k = 1; k < group.length; k++) near(group[k].p.x - group[k - 1].p.x, 1.24, 'pitch');
  }
});

test('collection: pieces stand on the display tables, the wall between the two pairs of tables has the shields, mandaus (mirrored) and the hudoq mask', () => {
  const top = 0.853, at = (id) => pos(byId[id].matrix);
  const tables = solved.instances.filter((i) => i.component === 'display_table').map((i) => pos(i.matrix));
  const onTable = (id) => { const p = at(id); return tables.some((t) => Math.hypot(t.x - p.x, t.z - p.z) < 0.01) && Math.abs(p.y - (1.8 + top)) < 1e-6; };
  // wall tables: jar, engge on the left pair; the right pair the same, mirrored (engge, jar)
  for (const [id, x] of [['gucci_tengah_01', -4.14], ['engge_tengah_01', -2.9], ['engge_tengah_02', 2.9], ['gucci_tengah_02', 4.14]]) { near(at(id).x, x, `${id} x`); assert.ok(onTable(id), `${id} on its table`); }
  // the middle tables: ambinan, skull and the tattoo set (one display)
  for (const id of ['ambinan_tengah_01', 'skull_tengah_01', 'set_tato_tengah_01']) assert.ok(onTable(id), `${id} on a middle table`);
  assert.equal(new Set(['ambinan_tengah_01', 'skull_tengah_01', 'set_tato_tengah_01'].map((id) => at(id).x.toFixed(2))).size, 3, 'three different tables');
  // the set is one part: five pieces, none beyond its table top (0.74 x 0.43 m)
  const tb = bounds('set_tato_tengah_01');
  assert.ok(tb.max.x - tb.min.x < 0.74 && tb.max.z - tb.min.z < 0.43, `the tattoo set fits its table (${(tb.max.x - tb.min.x).toFixed(2)} x ${(tb.max.z - tb.min.z).toFixed(2)})`);
  // the wall between the pairs: shield, mandau, hudoq, mandau, shield, symmetric about x 0, facing the room, hung on the wall
  const xs = { tameng_dinding_tengah_01: -2.0, mandau_kiri_tengah_01: -1.0, topeng_hudoq_tengah_01: 0, mandau_kanan_tengah_01: 1.0, tameng_dinding_tengah_02: 2.0 };
  for (const [id, x] of Object.entries(xs)) {
    near(at(id).x, x, `${id} x`);
    const f = new Vector3(0, 0, 1).transformDirection(byId[id].matrix);
    assert.ok(f.distanceTo(new Vector3(0, 0, -1)) < 1e-6, `${id} faces the room`);
    const b = bounds(id);
    assert.ok(b.min.y > 1.8 + 0.7 && b.max.y < 1.8 + 2.3, `${id} hangs between the bands (y ${(b.min.y - 1.8).toFixed(2)}..${(b.max.y - 1.8).toFixed(2)})`);
  }
  // the mandaus are mirror images: the same size, the right one's x extent is the left one's mirrored
  const l = bounds('mandau_kiri_tengah_01'), r = bounds('mandau_kanan_tengah_01');
  near(l.max.x - l.min.x, r.max.x - r.min.x, 'mandau widths'); near(l.max.y - l.min.y, r.max.y - r.min.y, 'mandau heights');
});

test('collection: a gong in each back corner with a sapek hung on the partition wall beside it, and on the back wall (to the atang) a mandau, a hudoq mask and a paddle either side of the doorway, mirrored', () => {
  const gongs = ['gong_tengah_01', 'gong_tengah_02'].map((id) => pos(byId[id].matrix));
  assert.deepEqual(gongs.map((p) => +p.x.toFixed(2)), [-5.95, 5.95]); for (const p of gongs) near(p.z, -9.5, 'gong in the back corner');
  // a sapek hangs on each partition wall (x ±7, the dalam amin side) beside the gong's corner, its face to the room, horizontal, between the pattern bands
  for (const [id, sign] of [['sapek_kiri_tengah_01', -1], ['sapek_kanan_tengah_01', 1]]) {
    const p = pos(byId[id].matrix), b = bounds(id);
    near(p.x, sign * 6.93, `${id} on the wall`);
    assert.ok(new Vector3(0, 0, 1).transformDirection(byId[id].matrix).distanceTo(new Vector3(-sign, 0, 0)) < 1e-6, `${id} faces the middle room`);
    assert.ok(b.max.z - b.min.z > 1.4 && b.max.y - b.min.y < 0.5, `${id} hangs horizontally along the wall (${(b.max.z - b.min.z).toFixed(2)} m long)`);
    assert.ok(b.min.y >= 1.8 + 0.6 && b.max.y <= 1.8 + 2.4, `${id} between the pattern bands`);
    assert.ok(b.max.z < -5.9 && b.min.z > -9.0, `${id} (z ${b.min.z.toFixed(2)}..${b.max.z.toFixed(2)}) clear of the doorway and the gong`);
  }
  const back = solved.instances.filter((j) => /^(paddle|topeng_hudoq|mandau_kiri|mandau_kanan)_tengah_/.test(j.id) && Math.abs(pos(j.matrix).z + 9.92) < 1e-6);
  assert.equal(back.length, 6, 'three pieces either side of the doorway');
  const want = { mandau: 1.6, topeng_hudoq: 2.8, paddle: 4.0 };
  for (const j of back) {
    const p = pos(j.matrix), kind = j.id.startsWith('mandau') ? 'mandau' : j.id.startsWith('topeng') ? 'topeng_hudoq' : 'paddle';
    near(Math.abs(p.x), want[kind], `${j.id} distance from the atang doorway`);
    assert.ok(new Vector3(0, 0, 1).transformDirection(j.matrix).distanceTo(new Vector3(0, 0, 1)) < 1e-6, `${j.id} faces the middle room`);
    const b = bounds(j.id);
    assert.ok(b.min.y >= 1.8 + 0.6 && b.max.y <= 1.8 + 2.4, `${j.id} hangs between the pattern bands (y ${(b.min.y - 1.8).toFixed(2)}..${(b.max.y - 1.8).toFixed(2)})`);
  }
  // the two sides are mirror images: the mandau variants are opposite, the others at opposite x
  const v = (sign) => back.find((j) => j.id.startsWith('mandau') && Math.sign(pos(j.matrix).x) === sign).id.startsWith('mandau_kanan');
  assert.notEqual(v(-1), v(1));
  for (const kind of ['paddle', 'topeng_hudoq']) { const xs = back.filter((j) => j.id.startsWith(kind)).map((j) => +pos(j.matrix).x.toFixed(2)).sort((a, b) => a - b); near(xs[0], -xs[1], `${kind} mirrored about the doorway`); }
});

test('collection: the usei side of the front wall has a gong either side of the middle (between the shield and the door) and two sapeks lying on the floor in front of its middle, with room to walk behind them; the partition walls each have a shield', () => {
  const g = ['gong_usei_01', 'gong_usei_02'].map((id) => ({ id, p: pos(byId[id].matrix), b: bounds(id) }));
  assert.deepEqual(g.map((e) => +e.p.x.toFixed(2)), [-3.88, 3.88]);
  for (const e of g) {
    assert.ok(Math.abs(e.b.min.x) > 1.94 + 0.33 + 0.5 && Math.abs(e.b.max.x) < 5.82 - 1.0 || (Math.abs(e.b.max.x) > 1.94 + 0.33 + 0.5 && Math.abs(e.b.min.x) < 5.82 - 1.0), `${e.id} between the shield (x ±1.94) and the door (x ±5.82) with room either side (x ${e.b.min.x.toFixed(2)}..${e.b.max.x.toFixed(2)})`);
    assert.ok(e.b.min.z > 0.1 && e.b.max.z < 1.0, `${e.id} stands against the wall (z ${e.b.min.z.toFixed(2)}..${e.b.max.z.toFixed(2)})`);
    near(e.p.y, 1.8, `${e.id} on the deck`);
  }
  const sp = ['sapek_rebah_usei_01', 'sapek_rebah_usei_02'].map((id) => ({ id, p: pos(byId[id].matrix), b: bounds(id) }));
  assert.deepEqual(sp.map((e) => +e.p.x.toFixed(2)), [-1, 1]);
  for (const e of sp) {
    near(e.b.min.y, 1.8, `${e.id} lies on the floor`);
    assert.ok(e.b.max.y - e.b.min.y < 0.3 && e.b.max.x - e.b.min.x > 1.4, `${e.id} lies flat, end to end along the wall`);
    // the front wall's relief stands out to about z 0.22 (the shields): a person (0.6 m wide) walks between it and the sapek
    assert.ok(e.b.min.z - 0.22 >= 0.6, `${e.id} leaves ${(e.b.min.z - 0.22).toFixed(2)} m to walk between the wall and itself`);
  }
  assert.ok(sp[0].b.max.x < sp[1].b.min.x + 0.02, 'the two sapeks lie end to end');
  for (const [id, sign] of [['tameng_dinding_tengah_03', 1], ['tameng_dinding_tengah_04', -1]]) {
    near(pos(byId[id].matrix).x, sign * 6.93, `${id} on the partition wall`);
    assert.ok(new Vector3(0, 0, 1).transformDirection(byId[id].matrix).distanceTo(new Vector3(-sign, 0, 0)) < 1e-6, `${id} faces the middle room`);
  }
});

// ---- A visitor cannot climb a support post: jumping at it never leaves them standing on a ledge up the post ----
test('walk: jumping at a support post does not leave the visitor standing on its carved foot', () => {
  for (const [x0, z0, yaw] of [[-6.5, 3.35, -Math.PI / 2], [-5, 2.2, 0], [-3.5, 3.35, Math.PI / 2]]) {
    let s = createPlayerState({ x: x0, y: 1.8, z: z0 });
    let rest = 0;
    for (let n = 0; n < 300; n++) {
      const t = n / 60;
      s = stepPlayer(s, { forward: t > 0.5 && t < 1.6 ? 1 : 0, right: 0, jump: n % 40 === 10, run: false, yaw }, colliders, 1 / 60);
      if (s.onGround) rest = Math.max(rest, s.position.y - 1.8);
    }
    assert.ok(rest <= 0.43, `stood ${rest.toFixed(2)} m up the post from (${x0}, ${z0}); only its 0.42 m plinth may be stood on`);
  }
});
