// Viewer performance logic that does not need a browser: the frame-time governor and the lamp lights.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { Vector3 } from 'three';
import { createGovernor } from '../src/viewer/perf.js';
import { LAMP, zoneOf, createLampLights, setLamps, shadowCount } from '../src/viewer/lamps.js';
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

test('lamps: 17 lanterns are merged into 7 lights, one per room half', () => {
  assert.equal(lanterns.length, 17);
  const scene = sceneStub();
  const lights = createLampLights(scene, lanterns);
  assert.equal(lights.length, 7);
  assert.deepEqual(lights.map((l) => l.name).sort(), ['cahaya_amin_kanan', 'cahaya_amin_kiri', 'cahaya_atang', 'cahaya_tilong_kanan', 'cahaya_tilong_kiri', 'cahaya_usei_kanan', 'cahaya_usei_kiri']);
  assert.equal(scene.added.length, 7);
  const n = (name) => lights.find((l) => l.name === name).userData.n;
  assert.deepEqual([n('cahaya_tilong_kiri'), n('cahaya_tilong_kanan'), n('cahaya_amin_kiri'), n('cahaya_amin_kanan'), n('cahaya_usei_kiri'), n('cahaya_usei_kanan'), n('cahaya_atang')], [2, 2, 2, 2, 4, 4, 1]);
});

test('lamps: each merged light sits at the centroid of its lanterns, inside its own room', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  const at = (name) => lights.find((l) => l.name === name).position;
  assert.ok(Math.abs(at('cahaya_tilong_kiri').x + 2.5) < 0.05 && Math.abs(at('cahaya_tilong_kanan').x - 2.5) < 0.05, 'tilong lights over the posts at x ±2.5');
  assert.ok(Math.abs(at('cahaya_amin_kiri').x + 11) < 0.05 && Math.abs(at('cahaya_amin_kanan').x - 11) < 0.05, 'amin lights over the posts at x ±11');
  for (const l of lights) assert.equal(zoneOf(l.position).zone, l.userData.zone, `${l.name} stays in its zone`);
  assert.ok(at('cahaya_atang').z < -10, 'atang light in the atang');
});

test('lamps: night is 10x brighter than day, summed over the lanterns of a light', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  setLamps(lights, [], { on: true, shadows: true, night: true });
  assert.equal(lights.find((l) => l.name === 'cahaya_usei_kiri').intensity, 4 * LAMP.intensity);
  setLamps(lights, [], { on: true, shadows: true, night: false });
  assert.equal(lights.find((l) => l.name === 'cahaya_usei_kiri').intensity, 4 * LAMP.dayIntensity);
  assert.ok(LAMP.intensity / LAMP.dayIntensity >= 5);
});

test('lamps: by default only the two tilong lights cast shadows, and only when shadows are on', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  setLamps(lights, [], { on: true, shadows: true, night: true });
  assert.equal(shadowCount(lights), 2);
  assert.ok(lights.filter((l) => l.castShadow).every((l) => l.userData.zone === 'tilong'));
  setLamps(lights, [], { on: true, shadows: false, night: true });
  assert.equal(shadowCount(lights), 0);
  setLamps(lights, [], { on: false, shadows: true, night: true });
  assert.ok(lights.every((l) => !l.visible && !l.castShadow));
});

test('lamps: shadow maps are static (rendered on demand), not every frame', () => {
  const lights = createLampLights(sceneStub(), lanterns);
  for (const l of lights) assert.equal(l.shadow.autoUpdate, false);
});
