import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Box3, Vector3 } from 'three';
import {
  PERSPECTIVES, RIG, createTpp, fppEye, groundBelow, nextPerspective, rayBox, stepSpectator, stepTpp, tppTarget, viewDir,
} from '../src/walk/camera-rig.js';
import { createGait, stepGait } from '../src/walk/gait.js';

const box = (x0, y0, z0, x1, y1, z1) => new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));
const floor = () => box(-50, -1, -50, 50, 0, 50);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('V cycles FPP -> TPP -> Spectator -> FPP', () => {
  assert.deepEqual(PERSPECTIVES, ['fpp', 'tpp', 'spectator']);
  assert.equal(nextPerspective('fpp'), 'tpp');
  assert.equal(nextPerspective('tpp'), 'spectator');
  assert.equal(nextPerspective('spectator'), 'fpp');
});

test('view direction matches the camera convention (yaw 0 looks down -Z)', () => {
  const d = viewDir(0, 0);
  assert.ok(Math.abs(d.z + 1) < 1e-12 && Math.abs(d.x) < 1e-12);
  const e = viewDir(Math.PI / 2, 0);
  assert.ok(Math.abs(e.x + 1) < 1e-12);
});

test('rayBox: hit distance, miss, and a ray starting inside is ignored', () => {
  const b = box(-1, 0, -5, 1, 3, -4);
  assert.ok(Math.abs(rayBox({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, b) - 4) < 1e-12);
  assert.equal(rayBox({ x: 5, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, b), Infinity);
  assert.equal(rayBox({ x: 0, y: 1, z: -4.5 }, { x: 0, y: 0, z: -1 }, b), Infinity);
  assert.equal(rayBox({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: -1 }, b, 3), Infinity, 'beyond maxT');
});

test('TPP: behind and above the shoulder in the open; pulled in front of a wall', () => {
  const pivot = { x: 0, y: RIG.pivot, z: 0 };
  const open = tppTarget(pivot, 0, -0.2, [floor()]);
  assert.equal(open.free, open.length, 'nothing in the way');
  assert.ok(open.want.z > 2.5 && open.want.y > pivot.y && open.want.x > 0.2, 'behind (+Z when looking -Z), above, to the right');

  // a wall right behind the character: the camera stays on the character's side of it
  const wall = box(-5, 0, 1.0, 5, 4, 1.3);
  const t = stepTpp(createTpp(), pivot, 0, -0.2, [floor(), wall], 1 / 60);
  assert.ok(t.z < 1.0 - 0.1, `camera z ${t.z.toFixed(3)} in front of the wall face at z = 1`);
  assert.ok(dist(t, pivot) >= RIG.minDistance - 1e-9);
});

test('TPP: never through the roof / never under the deck', () => {
  const pivot = { x: 0, y: 3 + RIG.pivot, z: 0 };
  const deck = box(-10, 2.8, -10, 10, 3, 10);
  const roof = box(-10, 5, -10, 10, 5.3, 10);
  for (const pitch of [RIG.pitchMin, RIG.pitchMax]) {
    const c = stepTpp(createTpp(), pivot, 0.7, pitch, [floor(), deck, roof], 1 / 60);
    assert.ok(c.y > 3 + 0.15 && c.y < 5 - 0.1, `pitch ${pitch}: camera y ${c.y.toFixed(3)} between deck (3) and roof (5)`);
  }
});

test('TPP: pulled in at once, eases back out, follows the character smoothly', () => {
  const s = createTpp();
  const pivot = { x: 0, y: RIG.pivot, z: 0 };
  const wall = box(-5, 0, 1.0, 5, 4, 1.3);
  stepTpp(s, pivot, 0, 0, [floor()], 1 / 60);
  const full = s.dist;
  stepTpp(s, pivot, 0, 0, [floor(), wall], 1 / 60);
  assert.ok(s.dist < 1, 'pulled in on the first frame');
  stepTpp(s, pivot, 0, 0, [floor()], 1 / 60);
  assert.ok(s.dist < full - 0.5, 'does not jump back out');
  for (let i = 0; i < 120; i++) stepTpp(s, pivot, 0, 0, [floor()], 1 / 60);
  assert.ok(Math.abs(s.dist - full) < 0.01, 'back out after a while');
  // the character moves 0.1 m: the pivot lags a little, then catches up
  stepTpp(s, { ...pivot, x: 0.1 }, 0, 0, [floor()], 1 / 60);
  assert.ok(s.pivot.x > 0 && s.pivot.x < 0.1);
});

test('FPP: eye height at rest is exactly feet + eye (no jitter); bounded bob while walking', () => {
  const g = createGait();
  for (let i = 0; i < 60; i++) stepGait(g, { dx: 0, dz: 0, y: 0, vy: 0, onGround: true }, 1 / 60);
  const rest = [];
  for (let i = 0; i < 60; i++) {
    stepGait(g, { dx: 0, dz: 0, y: 0, vy: 0, onGround: true }, 1 / 60);
    rest.push(fppEye({ x: 1, y: 0, z: 2 }, g, 0.3));
  }
  for (const e of rest) assert.deepEqual([e.x, e.y, e.z], [1, RIG.eye, 2]);
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < 180; i++) {
    stepGait(g, { dx: 0, dz: 3 / 60, y: 0, vy: 0, onGround: true }, 1 / 60);
    if (i < 60) continue;
    const e = fppEye({ x: 0, y: 0, z: 0 }, g, 0);
    lo = Math.min(lo, e.y); hi = Math.max(hi, e.y);
  }
  assert.ok(hi - lo > 0.01 && hi - lo < 0.04, `walking bob ${(hi - lo).toFixed(3)} m`);
});

test('spectator flies along the view, up / down, faster with Shift, without collision', () => {
  const p0 = { x: 0, y: 2, z: 0 };
  const a = stepSpectator(p0, { forward: 1, right: 0, up: 0, fast: false }, 0, 0, 1);
  assert.ok(Math.abs(a.z + RIG.flySpeed) < 1e-9);
  const b = stepSpectator(p0, { forward: 0, right: 0, up: 1, fast: true }, 0, 0, 1);
  assert.ok(Math.abs(b.y - 2 - RIG.flySpeed * RIG.flyFast) < 1e-9);
  const c = stepSpectator(p0, { forward: 1, right: 0, up: 0, fast: false }, 0, -Math.PI / 2, 1);
  assert.ok(c.y < 2 - RIG.flySpeed + 1e-6, 'looking straight down flies down (through anything)');
});

test('groundBelow finds the highest top under a point', () => {
  const cs = [floor(), box(-1, 0, -1, 1, 3, 1)];
  assert.equal(groundBelow(cs, 0, 0, 5), 3);
  assert.equal(groundBelow(cs, 0, 0, 2), 0);
  assert.equal(groundBelow(cs, 99, 0, 5), -Infinity);
});
