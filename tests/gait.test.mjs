import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BODY, GAIT, createGait, cycleLength, gaitPose, gaitPreset, headBob, legFK, moveWeight, runWeight, stepGait,
} from '../src/walk/gait.js';

const dt = 1 / 60;
const walkAt = (g, v, frames, extra = {}) => {
  for (let i = 0; i < frames; i++) stepGait(g, { dx: 0, dz: v * dt, y: 0, vy: 0, onGround: true, ...extra }, dt);
  return g;
};
const poseDiff = (a, b) => {
  let d = 0;
  for (const k of Object.keys(a)) {
    if (k === 'feet') continue;
    for (const c of ['x', 'y', 'z', 'rx', 'ry', 'rz']) if (a[k][c] !== undefined) d = Math.max(d, Math.abs(a[k][c] - b[k][c]));
  }
  return d;
};

for (const [name, v] of [['walk', GAIT.walk.speed], ['run', GAIT.run.speed], ['slow walk', 1.5]]) {
  test(`${name} (${v} m/s): a planted foot does not slide (forward kinematics of the posed leg)`, () => {
    const g = walkAt(createGait({ yaw: 0 }), v, 120);     // settle the smoothed speed
    let stances = 0, worst = 0, last = null;
    for (let i = 0; i < 360; i++) {
      walkAt(g, v, 1);
      const pose = gaitPose(g);
      for (const side of ['L', 'R']) {
        const f = pose.feet[side];
        const fk = legFK(pose, side);
        // the IK reaches the target, so the posed leg really puts the foot where the gait wants it
        assert.ok(Math.hypot(fk.ankle.y - f.y, fk.ankle.z - f.z) < 0.012 || !f.contact, `IK miss ${side} frame ${i}`);
        if (!f.contact) { if (last?.[side]) stances++; last = { ...last, [side]: null }; continue; }
        // contact point in the world along the walking direction (heel while the toes are up, then the ball)
        const pivot = f.phi < 0 ? 'heel' : 'ball';
        const z = g.travel + fk[pivot].z;
        const prev = last?.[side];
        if (prev && prev.pivot === pivot) worst = Math.max(worst, Math.abs(z - prev.z));
        last = { ...last, [side]: { z, pivot } };
      }
    }
    assert.ok(stances >= 4, `stances seen: ${stances}`);
    assert.ok(worst < 0.01, `planted foot moved ${worst.toFixed(4)} m in one frame`);
  });
}

test('over a whole stance the contact point stays within 2 cm (walk and run)', () => {
  for (const v of [GAIT.walk.speed, GAIT.run.speed]) {
    const g = walkAt(createGait(), v, 120);
    let seg = null, worst = 0, n = 0;
    for (let i = 0; i < 300; i++) {
      walkAt(g, v, 1);
      const pose = gaitPose(g), f = pose.feet.L;
      if (f.contact && f.phi >= 0) {
        const z = g.travel + legFK(pose, 'L').ball.z;
        seg = seg ? [Math.min(seg[0], z), Math.max(seg[1], z)] : [z, z];
      } else if (seg) { worst = Math.max(worst, seg[1] - seg[0]); seg = null; n++; }
    }
    assert.ok(n >= 2, `stances ${n}`);
    assert.ok(worst < 0.02, `${v} m/s: ball moved ${worst.toFixed(4)} m during a stance`);
  }
});

test('the phase advances in proportion to the distance travelled, stride grows with speed', () => {
  for (const v of [1.5, 3, 6]) {
    const g = walkAt(createGait(), v, 120);
    const L = cycleLength(g.speed, g.runW);
    const p0 = g.phase, d0 = g.travel;
    walkAt(g, v, 7);
    const dPhase = ((g.phase - p0) % 1 + 1) % 1;
    assert.ok(Math.abs(dPhase - (g.travel - d0) / L) < 1e-6, `${v} m/s`);
  }
  assert.ok(cycleLength(6) > cycleLength(3) && cycleLength(3) > cycleLength(1.5));
  // standing still (walking into a wall): no stepping at all
  const g = walkAt(createGait(), 3, 60);
  walkAt(g, 0, 120);
  const p = g.phase;
  walkAt(g, 0, 60);
  assert.equal(g.phase, p);
  assert.equal(g.moveW, 0);
});

test('idle: the pose is periodic (breathing), feet planted, no drift', () => {
  const g = createGait();
  walkAt(g, 0, 30);
  const a = gaitPose(g);
  const period = 12;                                   // a common multiple of both rhythms
  assert.equal(period % GAIT.idle.breath + period % GAIT.idle.shift, 0);
  walkAt(g, 0, Math.round(period / dt));
  const b = gaitPose(g);
  assert.ok(poseDiff(a, b) < 1e-3, `drift ${poseDiff(a, b)}`);
  for (let i = 0; i < 600; i++) {
    walkAt(g, 0, 1);
    const p = gaitPose(g);
    for (const s of ['L', 'R']) {
      const fk = legFK(p, s);
      assert.ok(Math.abs(fk.ball.y) < 0.01 && Math.abs(fk.heel.y) < 0.01, 'both feet flat on the ground');
    }
    assert.ok(Math.abs(p.pelvis.x) < 0.02 && Math.abs(p.pelvis.y - GAIT.idle.hip) < 0.01, 'only a little weight shift / breathing');
  }
});

test('jump: ground -> crouch -> (take-off) -> air -> land -> ground', () => {
  const g = walkAt(createGait(), 0, 10);
  const seen = [g.jump];
  const note = () => { if (seen.at(-1) !== g.jump) seen.push(g.jump); };
  let y = 0, vy = 0, onGround = true, fired = 0, crouchLow = Infinity;
  for (let i = 0; i < 120; i++) {
    const jump = g.fireJump;                       // the physics gets the jump on the next step
    if (jump && onGround) { vy = 6.5; onGround = false; fired++; }
    if (!onGround) { vy -= 22 * dt; y += vy * dt; if (y <= 0) { y = 0; vy = 0; onGround = true; } }
    stepGait(g, { dx: 0, dz: 0, y, vy, onGround, wantJump: i < 3 }, dt);
    note();
    if (g.jump === 'crouch') crouchLow = Math.min(crouchLow, gaitPose(g).pelvis.y);
  }
  assert.ok(crouchLow < GAIT.idle.hip - 0.05, `crouches before take-off (${crouchLow})`);
  assert.deepEqual(seen, ['ground', 'crouch', 'air', 'land', 'ground']);
  assert.equal(fired, 1);
  // landing compression grows with the fall speed
  const soft = gaitPreset('land', 0.06), hard = gaitPreset('land', 0.06);
  soft.landAmt = 0.2; hard.landAmt = 1;
  assert.ok(gaitPose(hard).pelvis.y < gaitPose(soft).pelvis.y - 0.05);
  // in the air the knees are drawn up
  const air = gaitPose(gaitPreset('jump', 0.3));
  assert.ok(air.kneeL.rx > 0.8 && legFK(air, 'L').ankle.y > BODY.ankleH + 0.15);
});

test('blending idle <-> walk <-> run is continuous (no pops when the speed changes)', () => {
  // at any phase, the pose changes only a little for a small change of speed (0 .. run, both ways)
  for (const phase of [0, 0.13, 0.27, 0.41, 0.5, 0.66, 0.8, 0.93]) {
    let prev = null, worst = 0;
    for (let v = 0; v <= 6.6; v += 0.02) {
      const g = gaitPreset('walk', phase);
      g.speed = v; g.runW = runWeight(v); g.moveW = moveWeight(v);
      const p = gaitPose(g);
      if (prev) worst = Math.max(worst, poseDiff(prev, p));
      prev = p;
    }
    assert.ok(worst < 0.1, `phase ${phase}: ${worst.toFixed(3)} rad / m per 0.02 m/s`);
  }
  // in time: switching between idle, walk and run moves no joint faster than steady running does
  const steady = (v) => {
    const g = walkAt(createGait(), v, 120);
    let prev = gaitPose(g), worst = 0;
    for (let i = 0; i < 120; i++) { walkAt(g, v, 1); const p = gaitPose(g); worst = Math.max(worst, poseDiff(prev, p)); prev = p; }
    return worst;
  };
  const limit = Math.max(steady(3), steady(6)) * 1.3;
  const g = createGait();
  let prev = gaitPose(walkAt(g, 0, 10)), worst = 0;
  for (const v of [...Array(60).fill(3), ...Array(90).fill(6), ...Array(60).fill(3), ...Array(60).fill(0)]) {
    walkAt(g, v, 1);
    const p = gaitPose(g);
    worst = Math.max(worst, poseDiff(prev, p));
    prev = p;
  }
  assert.ok(worst <= limit, `largest change in one frame ${worst.toFixed(3)} (steady gait: ${(limit / 1.3).toFixed(3)})`);
  assert.equal(g.moveW, 0);
});

test('step up: the visual height follows the collision snap smoothly in ~0.1-0.15 s', () => {
  const g = walkAt(createGait(), 3, 30);
  stepGait(g, { dx: 0, dz: 0.05, y: 0.3, vy: 0, onGround: true }, dt);
  assert.ok(g.yOff < -0.15, `starts near the old height (${g.yOff})`);
  let t = dt;
  while (g.yOff < -0.015) { stepGait(g, { dx: 0, dz: 0.05, y: 0.3, vy: 0, onGround: true }, dt); t += dt; }
  assert.ok(t > 0.08 && t < 0.2, `settled after ${t.toFixed(3)} s`);
});

test('body turns smoothly towards the requested heading', () => {
  const g = createGait({ yaw: 0 });
  let prev = 0, maxStep = 0;
  for (let i = 0; i < 60; i++) {
    stepGait(g, { dx: 0, dz: 0, y: 0, onGround: true, face: Math.PI / 2 }, dt);
    maxStep = Math.max(maxStep, g.yaw - prev); prev = g.yaw;
  }
  assert.ok(Math.abs(g.yaw - Math.PI / 2) < 0.01);
  assert.ok(maxStep < GAIT.maxTurn * dt + 1e-9, 'no snapping');
});

test('first-person head bob: zero at rest, bounded and synced while moving', () => {
  const g = walkAt(createGait(), 0, 30);
  assert.deepEqual([headBob(g).x, headBob(g).y].map((v) => Math.abs(v)), [0, 0]);
  for (const [v, lim] of [[3, 0.04], [6, 0.05]]) {
    const w = walkAt(createGait(), v, 120);
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < 120; i++) { walkAt(w, v, 1); const b = headBob(w); lo = Math.min(lo, b.y); hi = Math.max(hi, b.y); assert.ok(Math.abs(b.x) < 0.01); }
    assert.ok(hi - lo > 0.01 && hi - lo <= lim, `${v} m/s: vertical bob ${(hi - lo).toFixed(3)} m`);
  }
  const slow = walkAt(createGait(), 0.8, 120);
  let s = 0;
  for (let i = 0; i < 120; i++) { walkAt(slow, 0.8, 1); s = Math.max(s, Math.abs(headBob(slow).y)); }
  assert.ok(s < 0.004, `much less when walking slowly (${s.toFixed(4)})`);
});
