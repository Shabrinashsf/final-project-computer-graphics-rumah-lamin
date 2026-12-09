// Viewer performance logic that does not need a browser: the frame-time governor and the lamp lights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Vector3 } from 'three';
import { createGovernor } from '../src/viewer/perf.js';
import { Object3D } from 'three';
import { LAMP, zoneOf, createLampLights, updateLamps, setLamps, shadowCount } from '../src/viewer/lamps.js';
import { POOL, rankLamps, createPool, stepPool } from '../src/viewer/lamp-pool.js';
import { readModel } from '../tools/lib/glb-reader.mjs';

// ---- governor ----
const feed = (g, ms, frames) => { let hit = null; for (let i = 0; i < frames; i++) hit = g.tick(ms) ?? hit; return hit; };
const makeSteps = (log) => [
  { name: 'shadows', applicable: () => true, apply: () => log.push('shadows') },
  { name: 'res1', applicable: () => false, apply: () => log.push('res1') },        // not applicable (already 1x)
  { name: 'res075', applicable: () => true, apply: () => log.push('res075') },
];

test('governor: fast frames never change anything', () => {
  const log = [];
  const g = createGovernor(makeSteps(log));
  feed(g, 16, 2000);
  assert.deepEqual(log, []);
});

test('governor: ignores the start-up frames and one-off hitches', () => {
  const log = [];
  const g = createGovernor(makeSteps(log), { warmup: 100, window: 30 });
  feed(g, 500, 99);                       // warm-up: shader compilation, slow but ignored
  assert.deepEqual(log, []);
  for (let i = 0; i < 60; i++) g.tick(i % 10 === 0 ? 400 : 16);   // hitches above 250 ms are dropped
  assert.deepEqual(log, []);
});

test('governor: slow frames step the quality down one step per window, skipping steps that do not apply', () => {
  const log = [];
  const g = createGovernor(makeSteps(log), { warmup: 10, window: 30 });
  const first = feed(g, 60, 40);          // warm-up 10 + one window of 30
  assert.deepEqual(first, { step: 'shadows', avg: 60 });
  feed(g, 60, 30);
  assert.deepEqual(log, ['shadows', 'res075'], 'res1 is skipped, res075 follows');
  feed(g, 60, 300);
  assert.deepEqual(log, ['shadows', 'res075'], 'no steps left, nothing else happens');
});

test('governor: reset restarts the warm-up', () => {
  const log = [];
  const g = createGovernor(makeSteps(log), { warmup: 50, window: 10 });
  feed(g, 60, 50);
  g.reset();
  feed(g, 60, 40);
  assert.deepEqual(log, []);
});

// ---- lamp lights ----
const model = readModel(path.resolve(import.meta.dirname, '../public/model/interior.glb'));
const lanterns = model.filter((i) => i.id.startsWith('lampu_')).map((i) => ({
  id: i.id,
  position: new Vector3().setFromMatrixPosition(i.matrix.clone().multiply(i.anchors.anchor_cahaya)),
}));
const sceneStub = () => ({ added: [], add(l) { this.added.push(l); } });

// the lamp modes: 'pool' (default), 'lantern' (?pool=0) and 'merged' (?merge=1)
const withMode = (mode, fn) => {
  const old = [LAMP.merge, LAMP.pool];
  LAMP.merge = mode === 'merged'; LAMP.pool = mode === 'pool';
  try { fn(); } finally { [LAMP.merge, LAMP.pool] = old; }
};

test('lamps: by default (all tiers but the pool) every lantern has its own light, a child of its anchor_cahaya node, so it follows the lantern', () => withMode('lantern', () => {
  const nodes = lanterns.map((l) => { const o = new Object3D(); o.position.copy(l.position); return o; });
  const scene = sceneStub();
  const lights = createLampLights(scene, lanterns.map((l, i) => ({ ...l, node: nodes[i] })));
  assert.equal(lights.length, 18);
  assert.equal(scene.added.length, 0, 'bound lights are not added to the scene, they hang in their lantern');
  lights.forEach((l, i) => { assert.equal(l.parent, nodes[i]); assert.equal(l.position.length(), 0, 'in the lantern'); });
  // move a lantern: its light goes with it
  nodes[3].position.x += 2; nodes[3].updateMatrixWorld(true);
  assert.ok(Math.abs(lights[3].getWorldPosition(new Vector3()).x - nodes[3].position.x) < 1e-9);
  assert.ok(lights.every((l) => l.userData.n === 1 && l.distance === LAMP.distanceSingle));
  // without a node the light is put at the lantern's position
  const plain = createLampLights(sceneStub(), lanterns);
  plain.forEach((l, i) => assert.ok(l.position.distanceTo(lanterns[i].position) < 1e-9));
  // shadows: every lantern of a closed room (tilong 4, amin 4, atang 1), none in the open usei; LAMP.allShadows = false: the first of each room half (5)
  setLamps(lights, [], { on: true, shadows: true, night: true });
  assert.equal(shadowCount(lights), 9);
  assert.ok(lights.filter((l) => l.castShadow).every((l) => l.userData.zone !== 'usei'));
  LAMP.allShadows = false;
  try {
    const few = createLampLights(sceneStub(), lanterns);
    setLamps(few, [], { on: true, shadows: true, night: true });
    assert.equal(shadowCount(few), 5);
  } finally { LAMP.allShadows = true; }
  assert.equal(lights[0].intensity, LAMP.intensity);
}));

test('lamps: 18 lanterns are merged into 8 lights (?merge=1), one per room half', () => withMode('merged', () => {
  assert.equal(lanterns.length, 18);
  const scene = sceneStub();
  const lights = createLampLights(scene, lanterns);
  assert.equal(lights.length, 8);
  assert.deepEqual(lights.map((l) => l.name).sort(), ['cahaya_amin_kanan', 'cahaya_amin_kiri', 'cahaya_atang', 'cahaya_tilong_kanan', 'cahaya_tilong_kiri', 'cahaya_usei_kanan', 'cahaya_usei_kiri', 'cahaya_usei_tengah']);
  assert.equal(scene.added.length, 8);
  const n = (name) => lights.find((l) => l.name === name).userData.n;
  assert.deepEqual([n('cahaya_tilong_kiri'), n('cahaya_tilong_kanan'), n('cahaya_amin_kiri'), n('cahaya_amin_kanan'), n('cahaya_usei_kiri'), n('cahaya_usei_kanan'), n('cahaya_atang'), n('cahaya_usei_tengah')], [2, 2, 2, 2, 4, 4, 1, 1]);
}));

test('lamps: each merged light sits at the centroid of its lanterns, inside its own room', () => withMode('merged', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  const at = (name) => lights.find((l) => l.name === name).position;
  assert.ok(Math.abs(at('cahaya_tilong_kiri').x + 2.5) < 0.05 && Math.abs(at('cahaya_tilong_kanan').x - 2.5) < 0.05, 'tilong lights over the posts at x ±2.5');
  assert.ok(Math.abs(at('cahaya_usei_tengah').x) < 0.05, 'the middle usei light hangs at x 0');
  assert.ok(Math.abs(at('cahaya_amin_kiri').x + 11) < 0.05 && Math.abs(at('cahaya_amin_kanan').x - 11) < 0.05, 'amin lights over the posts at x ±11');
  for (const l of lights) assert.equal(zoneOf(l.position).zone, l.userData.zone, `${l.name} stays in its zone`);
  assert.ok(at('cahaya_atang').z < -10, 'atang light in the atang');
}));

test('lamps: night is 10x brighter than day, summed over the lanterns of a light', () => withMode('merged', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  setLamps(lights, [], { on: true, shadows: true, night: true });
  assert.equal(lights.find((l) => l.name === 'cahaya_usei_kiri').intensity, 4 * LAMP.intensity);
  setLamps(lights, [], { on: true, shadows: true, night: false });
  assert.equal(lights.find((l) => l.name === 'cahaya_usei_kiri').intensity, 4 * LAMP.dayIntensity);
  assert.ok(LAMP.intensity / LAMP.dayIntensity >= 5);
}));

test('lamps: by default the closed rooms cast lamp shadows (not the open usei), and only when shadows are on', () => withMode('merged', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  setLamps(lights, [], { on: true, shadows: true, night: true });
  assert.equal(shadowCount(lights), 5);
  assert.ok(lights.filter((l) => l.castShadow).every((l) => l.userData.zone !== 'usei'));
  setLamps(lights, [], { on: true, shadows: false, night: true });
  assert.equal(shadowCount(lights), 0);
  setLamps(lights, [], { on: false, shadows: true, night: true });
  assert.ok(lights.every((l) => !l.visible && !l.castShadow));
}));

// ---- the lantern light pool (lamp-pool.js, lamps.js) ----
const poolLamps = lanterns.map((l) => ({ x: l.position.x, y: l.position.y, z: l.position.z, zone: zoneOf(l.position).zone }));
const settle = (pool, ranking) => { stepPool(pool, ranking, 10); stepPool(pool, ranking, 10); };   // one step gives the free slots their lanterns, the next lights them
const eye = (x, z, y = 3.4) => ({ x, y, z, zone: zoneOf({ x, y, z }).zone });

test('pool: the lights are the 4 lanterns nearest to the visitor, the 2 nearest cast shadows, and no lantern holds two lights', () => {
  const pool = createPool();
  const ranking = rankLamps(poolLamps, eye(2.5, -5));
  settle(pool, ranking);
  const lamps = pool.slots.map((s) => s.lamp);
  assert.equal(new Set(lamps).size, 4);
  assert.deepEqual([...lamps].sort((a, b) => a - b), [...ranking.slice(0, 4)].sort((a, b) => a - b), 'the 4 nearest');
  assert.deepEqual(pool.slots.slice(0, 2).map((s) => s.lamp).sort(), [...ranking.slice(0, 2)].sort(), 'the shadow slots hold the 2 nearest');
  assert.ok(pool.slots.every((s) => s.w === 1));
});

test('pool: a lantern of another room does not count as near (its light would come through a wall)', () => {
  // standing in the amin right (x 11) beside the partition: the tilong lanterns at x 2.5 are nearer than the far amin one but a room away
  const ranking = rankLamps(poolLamps, eye(8, -5));
  const zones = ranking.slice(0, 2).map((i) => poolLamps[i].zone);
  assert.deepEqual(zones, ['amin', 'amin'], 'the two nearest are the lanterns of the room it stands in');
});

test('pool: a light fades out before it moves to another lantern, then fades in; nothing jumps', () => {
  const pool = createPool();
  settle(pool, rankLamps(poolLamps, eye(-11, -5)));
  const before = pool.slots.map((s) => s.lamp);
  const far = rankLamps(poolLamps, eye(11, -5));
  const seen = [];
  for (let t = 0; t < 3; t += 1 / 60) {
    stepPool(pool, far, 1 / 60);
    for (const s of pool.slots) { if (s.moved) seen.push(s.w); }
    assert.ok(pool.slots.every((s) => s.w >= 0 && s.w <= 1));
    assert.equal(new Set(pool.slots.filter((s) => s.lamp >= 0).map((s) => s.lamp)).size, pool.slots.filter((s) => s.lamp >= 0).length, 'no lantern twice');
  }
  assert.ok(seen.length && seen.every((w) => w === 0), 'a slot only moves while its light is off');
  const after = pool.slots.map((s) => s.lamp);
  assert.notDeepEqual(after, before);
  assert.deepEqual([...after].sort((a, b) => a - b), [...far.slice(0, 4)].sort((a, b) => a - b), 'settled on the 4 nearest of the new place');
  assert.ok(pool.slots.every((s) => s.w === 1));
});

test('pool: a small step does not change the lights (hysteresis); standing still costs no frames', () => {
  const pool = createPool();
  settle(pool, rankLamps(poolLamps, eye(2.5, -5)));
  const lamps = pool.slots.map((s) => s.lamp);
  for (let x = 2.5; x < 3.1; x += 0.05) stepPool(pool, rankLamps(poolLamps, eye(x, -5)), 1 / 60);
  assert.deepEqual(pool.slots.map((s) => s.lamp), lamps, 'the same lanterns after a 0.6 m step');
  assert.equal(stepPool(pool, rankLamps(poolLamps, eye(3.1, -5)), 1 / 60), false, 'nothing is changing');
});

test('pool: createLampLights makes 4 lights (2 with shadows) that sit in their lanterns, constant in number, and follow a moved lantern', () => withMode('pool', () => {
  const scene = sceneStub();
  const lights = createLampLights(scene, lanterns, { x: 2.5, y: 3.4, z: -5 });
  assert.equal(lights.length, POOL.size);
  assert.equal(scene.added.length, POOL.size);
  setLamps(lights, [], { on: true, shadows: true, night: true });
  assert.equal(shadowCount(lights), POOL.shadows);
  for (const l of lights) {
    assert.equal(l.intensity, LAMP.intensity, 'settled at full strength at start-up');
    assert.ok(lanterns.some((n) => n.position.distanceTo(l.position) < 1e-9), 'each light is in a lantern');
  }
  // walk to the other side: the lights end up in the lanterns there, the count never changes
  let changing = true, frames = 0;
  while (changing && frames++ < 600) changing = updateLamps(lights, { x: -11, y: 3.4, z: -5 }, 1 / 60);
  assert.ok(!changing);
  assert.equal(lights.length, POOL.size);
  assert.ok(lights.every((l) => l.position.x < 0), 'all four on the left side');
  assert.ok(lights.filter((l) => l.position.x < -10 && l.position.z === -5).length === 2, 'the two lanterns of the amin it stands in are lit');
  // night 38, day 5: the pool keeps the fade factor
  setLamps(lights, [], { on: true, shadows: true, night: false });
  assert.ok(lights.every((l) => Math.abs(l.intensity - LAMP.dayIntensity) < 1e-9));
}));

test('pool: a light follows its lantern when the lantern node is moved', () => withMode('pool', () => {
  const nodes = lanterns.map((l) => { const o = new Object3D(); o.position.copy(l.position); return o; });
  const lights = createLampLights(sceneStub(), lanterns.map((l, i) => ({ ...l, node: nodes[i] })), { x: 2.5, y: 3.4, z: -5 });
  const at = lights[0].position.clone();
  const node = nodes.find((n) => n.position.distanceTo(at) < 1e-9);
  node.position.x += 0.5; node.updateMatrixWorld(true);
  updateLamps(lights, { x: 2.5, y: 3.4, z: -5 }, 1 / 60, true);
  assert.ok(Math.abs(lights[0].position.x - (at.x + 0.5)) < 1e-9, 'the light moved with its lantern');
}));

test('pool: a lantern out of reach is never used, and a slot with none in reach stays dark', () => {
  const far = { x: 100, y: 3.4, z: 100, zone: 'usei' };
  assert.deepEqual(rankLamps(poolLamps, far), []);
  const pool = createPool();
  settle(pool, rankLamps(poolLamps, eye(2.5, -5)));
  for (let i = 0; i < 100; i++) stepPool(pool, rankLamps(poolLamps, far), 1 / 60);
  assert.ok(pool.slots.every((s) => s.lamp === -1 && s.w === 0), 'everything faded out');
});

test('lamps: the default tier is one light per lantern with nothing switched by distance; the pool is the cheaper tier', () => {
  assert.equal(LAMP.pool, false);
  assert.equal(LAMP.merge, false);
  const lights = createLampLights(sceneStub(), lanterns);
  assert.equal(lights.length, 18);
  assert.equal(lights.pool, undefined, 'no pool: no light is moved or faded by the visitor\'s position');
  assert.equal(updateLamps(lights, { x: 100, y: 3, z: 100 }, 1 / 60), false);
  assert.ok(lights.every((l) => l.intensity === LAMP.intensity));
});
