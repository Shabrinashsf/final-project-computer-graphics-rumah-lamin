// Procedural gait for the walk-mode character: walking, running, idle, jumping and landing.
// Pure: numbers in, numbers out (no scene objects), so it runs and is tested in Node.
//
// Frame: the character's root, origin on the ground under the body, +Y up, +Z the way the body faces,
// +X the character's LEFT. Angles are three.js Euler angles (radians) for the rig in character.js:
//   hips / shoulders: order 'ZXY' (rz = swing the limb sideways, rx = swing it fore/aft),
//   rx > 0 swings a hanging limb BACKWARDS (a leg forward has rx < 0), knees bend with rx > 0,
//   elbows bend with rx < 0, rz > 0 moves a hanging limb towards +X (outwards for the left side).
//
// How the feet stay planted: the gait phase advances with the distance actually travelled
// (phase += distance / cycleLength), and during stance a foot's contact point moves backwards in the
// root frame by exactly the stance distance (stance fraction * cycle length) while the phase covers the
// stance fraction, so in the world it does not move. The legs are then solved with two-bone IK towards
// those foot targets, and the pelvis is lowered whenever a planted foot would otherwise be out of reach,
// so the IK never has to let a planted foot slip.

export const BODY = {
  thigh: 0.41, shin: 0.40,      // hip -> knee -> ankle (m)
  ankleH: 0.075,                // ankle joint above the sole
  ballFwd: 0.13, heelBack: 0.05, // ball of the foot / heel, ahead of / behind the ankle
  hipHalf: 0.09,                // hip joints either side of the pelvis centre
  hipStand: 0.88,               // hip-joint height standing relaxed (legs straight = 0.885)
  spine: 0.09, chest: 0.17, shoulderY: 0.27, shoulderHalf: 0.185, neck: 0.30, head: 0.08,
  upperArm: 0.28, forearm: 0.25,
};
const LEG = BODY.thigh + BODY.shin;
const REACH = LEG - 0.004;     // a planted leg is never pulled straighter than this

// Walk at PLAYER.walk (3 m/s, a brisk walk) and run at PLAYER.run (6 m/s). Values in between blend.
export const GAIT = {
  walk: {
    speed: 3, cycle: 1.66, stance: 0.52, center: 0.0, toeUp: 0.14, heelLift: 1.0, rollStart: 0.42,
    lift: 0.075, tangent: 0.55, hip: 0.868, bob: 0.012, sway: 0.022, footX: 0.095,
    lean: 0.05, twist: 0.13, arm: 0.36, armOut: 0.07, elbow: 0.28, elbowSwing: 0.35, kick: 0,
  },
  run: {
    speed: 6, cycle: 3.1, stance: 0.28, center: 0.0, toeUp: 0.04, heelLift: 1.0, rollStart: 0.3,
    lift: 0.26, tangent: 0.6, hip: 0.85, bob: -0.025, sway: 0.01, footX: 0.065,
    lean: 0.17, twist: 0.2, arm: 0.62, armOut: 0.12, elbow: 1.45, elbowSwing: 0.2, kick: 0.2,
  },
  idle: { footX: 0.105, footZ: [0.02, -0.03], hip: 0.88, breath: 4, shift: 6 },  // s: breathing, weight shift
  speedTau: 0.12,              // s, smoothing of the measured speed (blends idle <-> walk <-> run)
  runFrom: 3.6, runTo: 5.4,    // m/s, the walk -> run blend
  moveFrom: 0.05, moveTo: 1.2, // m/s, the idle -> walk blend
  turnRate: 11,                // 1/s, how fast the body turns towards its target heading
  maxTurn: 10,                 // rad/s
  jumpWindup: 0.08,            // s of crouch before take-off (0: jump at once)
  stepTau: 0.045,              // s, smoothing of the visual height after a step up/down
  landTime: 0.45,              // s, landing recovery
};

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const wrap = (a) => { a %= 2 * Math.PI; if (a > Math.PI) a -= 2 * Math.PI; if (a < -Math.PI) a += 2 * Math.PI; return a; };
const frac = (x) => x - Math.floor(x);

export function blendParams(runW) {
  const o = {};
  for (const k of Object.keys(GAIT.walk)) o[k] = lerp(GAIT.walk[k], GAIT.run[k], runW);
  return o;
}
export const runWeight = (speed) => smooth(GAIT.runFrom, GAIT.runTo, speed);
export const moveWeight = (speed) => smooth(GAIT.moveFrom, GAIT.moveTo, speed);

// Distance covered by one full gait cycle (two steps). Longer strides at higher speed.
export function cycleLength(speed, runW = runWeight(speed)) {
  const w = GAIT.walk.cycle * clamp(Math.sqrt(Math.max(speed, 1e-3) / GAIT.walk.speed), 0.5, 1.12);
  const r = GAIT.run.cycle * clamp(Math.sqrt(Math.max(speed, 1e-3) / GAIT.run.speed), 0.75, 1.1);
  return lerp(w, r, runW);
}

// ------------------------------------------------------------------------------------------- state
export function createGait({ yaw = 0 } = {}) {
  return {
    phase: 0, travel: 0, t: 0, speed: 0, runW: 0, moveW: 0,
    yaw, yawRate: 0, moveYaw: yaw,
    jump: 'ground', jt: 0, takeoff: false, fired: false, fireJump: false, landAmt: 0, vy: 0, airW: 0,
    yOff: 0, lastY: null, wasGround: true,
  };
}

// Advance the gait by one frame from the player's actual motion.
// m: { dx, dz (horizontal displacement this frame), y (feet height), vy, onGround,
//      wantJump (jump key held), face (heading to turn the body towards, radians; null = keep) }
// Sets g.fireJump: pass it to the physics as the jump input on the next step (after the wind-up crouch).
export function stepGait(g, m, dt) {
  g.t += dt;
  const dist = Math.hypot(m.dx ?? 0, m.dz ?? 0);
  const v = dt > 0 ? dist / dt : 0;
  g.speed += (v - g.speed) * (1 - Math.exp(-dt / GAIT.speedTau));
  if (g.speed < 1e-3) g.speed = 0;
  g.runW = runWeight(g.speed);
  g.moveW = moveWeight(g.speed);
  // steps follow the distance travelled; only while the speed is still catching up with a sudden change
  // (Shift pressed) the cadence is capped, so the legs do not flail for those few frames
  const L = cycleLength(g.speed, g.runW);
  g.phase = frac(g.phase + Math.min(dist, Math.max(g.speed, 0.5) * dt * 1.2) / L);
  g.travel += dist;
  if (dist > 1e-5) g.moveYaw = Math.atan2(m.dx, m.dz);

  // heading: turn smoothly (never snap) towards the requested direction
  if (m.face != null && Number.isFinite(m.face)) {
    const diff = wrap(m.face - g.yaw);
    const step = clamp(diff * (1 - Math.exp(-dt * GAIT.turnRate)), -GAIT.maxTurn * dt, GAIT.maxTurn * dt);
    g.yaw = wrap(g.yaw + step);
    g.yawRate += ((dt > 0 ? step / dt : 0) - g.yawRate) * (1 - Math.exp(-dt / 0.08));
  } else g.yawRate *= Math.exp(-dt / 0.08);

  // jump: ground -> crouch (wind-up) -> [fire] -> air -> land -> ground
  g.fireJump = false;
  const onGround = !!m.onGround;
  switch (g.jump) {
    case 'ground':
      if (!onGround) enterAir(g, false);
      else if (m.wantJump) startCrouch(g);
      break;
    case 'crouch':
      g.jt += dt;
      if (!onGround) enterAir(g, g.fired);
      else if (g.fired) { if (g.jt > GAIT.jumpWindup + 0.1) g.jump = 'ground'; } // the physics did not jump
      else if (g.jt >= GAIT.jumpWindup) { g.fireJump = true; g.fired = true; }
      break;
    case 'air':
      g.jt += dt;
      if (onGround) { g.jump = 'land'; g.jt = 0; g.landAmt = clamp((-g.vy - 1.5) / 12, 0.12, 1); }
      break;
    case 'land':
      g.jt += dt;
      if (!onGround) enterAir(g, false);
      else if (m.wantJump) startCrouch(g);
      else if (g.jt >= GAIT.landTime) g.jump = 'ground';
      break;
  }
  g.vy = m.vy ?? 0;
  const airT = g.jump === 'air' ? 1 : 0;
  g.airW += (airT - g.airW) * (1 - Math.exp(-dt / (airT ? 0.035 : 0.05)));

  // visual height: the collision snaps the feet up/down a step in one frame; let the body follow smoothly
  const y = m.y ?? 0;
  if (g.lastY !== null && onGround && g.wasGround && Math.abs(y - g.lastY) > 0.005) g.yOff = clamp(g.yOff - (y - g.lastY), -0.5, 0.5);
  g.yOff *= Math.exp(-dt / GAIT.stepTau);
  if (Math.abs(g.yOff) < 1e-4) g.yOff = 0;
  g.lastY = y;
  g.wasGround = onGround;
  return g;
}
function startCrouch(g) {
  g.jt = 0; g.fired = false;
  if (GAIT.jumpWindup > 0) g.jump = 'crouch';
  else { g.jump = 'crouch'; g.fireJump = true; g.fired = true; }
}
function enterAir(g, takeoff) { g.jump = 'air'; g.jt = 0; g.takeoff = takeoff; g.fired = false; }

// A gait state frozen in a given pose (debug URL ?pose=..., screenshots, tests).
export function gaitPreset(kind, x = 0) {
  const g = createGait();
  g.t = kind === 'idle' ? x : 0;
  if (kind === 'walk' || kind === 'run') {
    g.speed = kind === 'walk' ? GAIT.walk.speed : GAIT.run.speed;
    g.runW = runWeight(g.speed); g.moveW = moveWeight(g.speed); g.phase = frac(x);
  } else if (kind === 'jump' || kind === 'fall') {
    g.jump = 'air'; g.jt = x; g.takeoff = kind === 'jump'; g.airW = 1; g.vy = 6.5 - 22 * x;
  } else if (kind === 'land') {
    g.jump = 'land'; g.jt = x; g.landAmt = 0.7;
  } else if (kind === 'crouch') {
    g.jump = 'crouch'; g.jt = x; g.fired = true;
  }
  return g;
}

// ------------------------------------------------------------------------------------------- feet
const rotX = (a, y, z) => ({ y: y * Math.cos(a) - z * Math.sin(a), z: y * Math.sin(a) + z * Math.cos(a) });

// Ankle target for a planted foot, s in [0, 1] through the stance. The contact point (the heel while the
// toes are still up, then the ball of the foot) moves back linearly with s: world-fixed.
function stanceFoot(s, P, L) {
  const S = P.stance * L;
  const ball = P.center + S / 2 - s * S;               // ball of the foot when flat
  const phi = -P.toeUp * (1 - smooth(0, 0.18, s)) + P.heelLift * smooth(P.rollStart, 1, s);
  let o, pivotZ;
  if (phi < 0) { pivotZ = ball - BODY.ballFwd - BODY.heelBack; o = rotX(phi, -BODY.ankleH, -BODY.heelBack); }
  else { pivotZ = ball; o = rotX(phi, -BODY.ankleH, BODY.ballFwd); }
  return { y: -o.y, z: pivotZ - o.z, phi, contactZ: pivotZ, contact: true };
}
// Swing: from lift-off to the next heel strike, a Hermite curve that leaves and arrives moving backwards
// (relative to the body) roughly as fast as a planted foot does, so lift-off and touch-down are soft.
function swingFoot(u, P, L) {
  const a = stanceFoot(1, P, L), b = stanceFoot(0, P, L);
  const m = -L * (1 - P.stance) * P.tangent;
  const u2 = u * u, u3 = u2 * u;
  const z = (2 * u3 - 3 * u2 + 1) * a.z + (u3 - 2 * u2 + u) * m + (-2 * u3 + 3 * u2) * b.z + (u3 - u2) * m
    - P.kick * Math.sin(Math.PI * u) * (1 - u) * (1 - u);
  const early = u + 0.3 * u * (1 - u);                  // the lift peaks a little before mid-swing
  const y = lerp(a.y, b.y, u) + P.lift * Math.sin(Math.PI * early) + P.kick * 1.03 * Math.sin(Math.PI * u) * (1 - u);
  const phi = lerp(a.phi, b.phi, smooth(0, 1, u)) + 0.25 * P.kick * Math.sin(Math.PI * u);
  // just after lift-off and just before touch-down the swing foot still / already holds the pelvis down
  return { y, z, phi, contact: false, hold: Math.max(1 - smooth(0, 0.3, u), smooth(0.7, 1, u)) };
}
function gaitFoot(q, P, L) {
  return q < P.stance ? stanceFoot(q / P.stance, P, L) : swingFoot((q - P.stance) / (1 - P.stance), P, L);
}

// Two-bone leg IK. hip, ankle: {x, y, z} in the root frame; footPitch: the sole's pitch (> 0 heel up).
export function solveLeg(hip, ankle, footPitch) {
  const A = BODY.thigh, B = BODY.shin;
  const dx = ankle.x - hip.x, dy = ankle.y - hip.y, dz = ankle.z - hip.z;
  const rz = Math.atan2(dx, -dy);
  const vy = -dx * Math.sin(rz) + dy * Math.cos(rz);
  const d = clamp(Math.hypot(vy, dz), 0.2, A + B - 1e-6);
  const th = Math.atan2(-dz, -vy);
  const alpha = Math.acos(clamp((A * A + d * d - B * B) / (2 * A * d), -1, 1));
  const hipRx = th - alpha;
  const kneeRx = Math.PI - Math.acos(clamp((A * A + B * B - d * d) / (2 * A * B), -1, 1));
  return { hip: { rx: hipRx, rz }, knee: { rx: kneeRx }, ankle: { rx: footPitch - hipRx - kneeRx } };
}

// Forward kinematics of a posed leg (mirrors the rig): ankle, ball and heel in the root frame.
export function legFK(pose, side) {
  const hip = { x: pose.pelvis.x + (side === 'L' ? BODY.hipHalf : -BODY.hipHalf), y: pose.pelvis.y, z: pose.pelvis.z };
  const h = pose['hip' + side], k = pose['knee' + side], a = pose['ankle' + side];
  const rz = h.rz, cz = Math.cos(rz), sz = Math.sin(rz);
  const seg = (ang, y, z) => { const r = rotX(ang, y, z); return { x: -r.y * sz, y: r.y * cz, z: r.z }; };
  const t = seg(h.rx, -BODY.thigh, 0), s = seg(h.rx + k.rx, -BODY.shin, 0);
  const ankle = { x: hip.x + t.x + s.x, y: hip.y + t.y + s.y, z: hip.z + t.z + s.z };
  const fp = h.rx + k.rx + a.rx;
  const add = (o) => ({ x: ankle.x + o.x, y: ankle.y + o.y, z: ankle.z + o.z });
  return { ankle, ball: add(seg(fp, -BODY.ankleH, BODY.ballFwd)), heel: add(seg(fp, -BODY.ankleH, -BODY.heelBack)), pitch: fp };
}

// ------------------------------------------------------------------------------------------- pose
export function gaitPose(g) {
  const P = blendParams(g.runW);
  const L = cycleLength(g.speed, g.runW);
  const p = g.phase, m = g.moveW;
  const I = GAIT.idle;
  const breath = Math.sin((2 * Math.PI * g.t) / I.breath);
  const shift = Math.sin((2 * Math.PI * g.t) / I.shift);

  // feet: idle stance <-> gait, then <-> the air pose
  const feet = {};
  const sides = [['L', 1, p], ['R', -1, frac(p + 0.5)]];
  const k = airTuck(g);
  for (const [side, sgn, q] of sides) {
    const gf = gaitFoot(q, P, L);
    const idleZ = I.footZ[side === 'L' ? 0 : 1];
    let f = {
      x: sgn * lerp(I.footX, P.footX, m),
      y: lerp(BODY.ankleH, gf.y, m),
      z: lerp(idleZ, gf.z, m),
      phi: lerp(0, gf.phi, m),
      contact: m < 0.5 ? true : gf.contact,
      contactZ: gf.contact ? gf.contactZ : null,
      // how much this foot holds the pelvis down (planted 1, swinging 0, about to touch down in between)
      w: lerp(1, gf.contact ? 1 : gf.hold, m),
    };
    if (g.airW > 0) {
      const air = {
        // one knee comes up in front, the other leg trails a little
        y: BODY.ankleH + k.tuck * (side === 'L' ? 0.25 : 0.17),
        z: (side === 'L' ? 0.06 : -0.15) * k.tuck - 0.04 * k.extend,
        phi: 0.6 * k.extend + (side === 'L' ? 0.1 : 0.4) * k.tuck,
        x: sgn * 0.1,
      };
      f = {
        x: lerp(f.x, air.x, g.airW), y: lerp(f.y, air.y, g.airW), z: lerp(f.z, air.z, g.airW), phi: lerp(f.phi, air.phi, g.airW),
        contact: g.airW < 0.5 && f.contact, contactZ: f.contactZ, w: f.w * (1 - g.airW),
      };
    }
    feet[side] = f;
  }
  // turning: lay the steps along the travel direction (within limits), so planted feet do not skid
  const delta = clamp(wrap(g.moveYaw - g.yaw), -0.7, 0.7) * m;
  if (delta) for (const f of Object.values(feet)) {
    const c = Math.cos(delta), s = Math.sin(delta), x = f.x, z = f.z;
    f.x = x * c + z * s; f.z = -x * s + z * c;
  }

  // pelvis: height bob (twice per cycle) and side sway; lowered so no planted foot is out of reach
  const bobPh = Math.cos(4 * Math.PI * (p - P.stance / 2));
  const sway = Math.cos(2 * Math.PI * (p - P.stance / 2));
  let x = lerp(0.012 * shift, P.sway * sway, m);
  let H = lerp(I.hip + 0.002 * breath, P.hip + P.bob * bobPh, m);
  H = lerp(H, 0.885 - 0.03 * k.tuck, g.airW);
  const comp = compression(g);
  H -= comp;
  // (weighted, so the pelvis never jumps when a foot changes between planted and swinging)
  for (const [side, sgn] of sides) {
    const f = feet[side];
    const dx = f.x - (x + sgn * BODY.hipHalf);
    const limit = f.y + Math.sqrt(Math.max(0, REACH * REACH - dx * dx - f.z * f.z));
    if (H > limit) H -= f.w * (H - limit);
  }

  const pose = { pelvis: { x, y: H, z: 0 }, feet };
  for (const [side, sgn] of sides) {
    const f = feet[side];
    const hip = { x: x + sgn * BODY.hipHalf, y: H, z: 0 };
    let t = f;
    if (!f.contact) {
      // a swinging foot out of reach is lifted (the knee bends) rather than the leg snapping straight
      let dx = f.x - hip.x, dz = f.z;
      const h2 = dx * dx + dz * dz, max2 = (REACH * 0.98) ** 2;
      if (h2 > max2) { const k = Math.sqrt(max2 / h2); dx *= k; dz *= k; }
      const minY = H - Math.sqrt(REACH * REACH - dx * dx - dz * dz);
      if (f.y < minY || h2 > max2) t = { x: hip.x + dx, y: Math.max(f.y, minY), z: dz };
    }
    const r = solveLeg(hip, t, f.phi);
    pose['hip' + side] = r.hip; pose['knee' + side] = r.knee; pose['ankle' + side] = r.ankle;
  }

  // upper body
  const lean = P.lean * m + comp * 3 + (g.jump === 'crouch' ? 0.3 * crouchAmt(g) : 0) + g.airW * 0.08 * k.tuck;
  const turnLean = -clamp(g.yawRate * g.speed * 0.02, -0.12, 0.12);
  const twist = P.twist * Math.cos(2 * Math.PI * p) * m;
  pose.spine = { rx: lean * 0.45, ry: twist * 0.4, rz: turnLean * 0.5 - x * 0.8 };
  pose.chest = { rx: lean * 0.55 + 0.012 * breath * (1 - m), ry: twist * 0.6, rz: turnLean * 0.5 + x * 0.8 };
  pose.neck = { rx: -lean * 0.45, ry: -twist * 0.5 };
  pose.head = { rx: -lean * 0.35, ry: -twist * 0.4 };

  // arms counter-swing the legs (left arm forward while the right leg is forward)
  const swing = Math.cos(2 * Math.PI * p);
  for (const [side, sgn] of sides) {
    const s = sgn * P.arm * swing * m;                 // > 0: back
    let rx = lerp(0.03, s, m), rz = sgn * lerp(0.07 + 0.004 * breath, P.armOut, m);
    let elbow = -lerp(0.12, P.elbow + P.elbowSwing * Math.max(0, -s / P.arm), m);
    if (g.jump === 'crouch') { const c = crouchAmt(g); rx += 0.5 * c; elbow -= 0.3 * c; }
    if (g.airW > 0) {
      const airRx = -0.9 * k.extend - 0.35 * k.tuck, airRz = sgn * (0.25 + 0.2 * k.tuck);
      rx = lerp(rx, airRx, g.airW); rz = lerp(rz, airRz, g.airW); elbow = lerp(elbow, -0.6, g.airW);
    }
    if (comp) { rx -= comp * 4; rz += sgn * comp * 1.5; elbow -= comp * 3; }
    pose['shoulder' + side] = { rx, rz };
    pose['elbow' + side] = { rx: elbow };
  }
  return pose;
}

// Air pose: extend = legs straight and toes pointed just after take-off, tuck = knees drawn up.
function airTuck(g) {
  if (g.jump !== 'air') return { tuck: 0, extend: 0 };
  const extend = g.takeoff ? 1 - smooth(0.05, 0.2, g.jt) : 0;
  let tuck = (g.takeoff ? 1 : 0.35) * smooth(0.08, 0.3, g.jt);
  tuck *= 1 - 0.6 * smooth(-2, -7, g.vy);             // falling fast: reach down for the ground
  return { tuck, extend };
}
function crouchAmt(g) { return g.fired ? 1 : smooth(0, GAIT.jumpWindup || 1, g.jt); }
// how far the pelvis is lowered by the wind-up crouch or a landing (m)
function compression(g) {
  if (g.jump === 'crouch') return 0.09 * crouchAmt(g);
  if (g.jump === 'land') {
    const t = g.jt, up = 0.06;
    const c = t < up ? Math.sin((Math.PI / 2) * (t / up)) : Math.exp(-(t - up) / 0.12);
    return g.landAmt * 0.15 * c;
  }
  return 0;
}

// First-person head motion: { x (to the camera's right), y } in metres, synced to the steps. Zero at rest.
export function headBob(g) {
  const P = blendParams(g.runW);
  const a = smooth(0.3, 3, g.speed) * (g.jump === 'air' ? 1 - g.airW : 1);
  const amp = lerp(0.014, -0.022, g.runW) * a;      // running: lowest at mid-stance, highest in flight
  const y = amp * Math.cos(4 * Math.PI * (g.phase - P.stance / 2));
  const x = 0.006 * a * Math.cos(2 * Math.PI * (g.phase - P.stance / 2));
  return { x: -x, y: y - compression(g) * 0.7 };
}
