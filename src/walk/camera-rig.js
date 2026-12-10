// KAMERA SAAT BERJALAN: orang pertama (fpp), orang ketiga (tpp), dan spectator yang terbang bebas.
//   fpp        kamera di mata karakter, dengan goyangan kepala kecil mengikuti langkah (gait.js)
//   tpp        kamera di belakang dan atas bahu kanan, mengitari karakter mengikuti mouse;
//              kamera maju bila ada dinding atau atap di antaranya (uji sinar terhadap kotak tabrakan)
//   spectator  kamera bebas tanpa tabrakan; karakter tetap di tempatnya
// Matematika murni pada objek {x, y, z} dan daftar AABB collider (hanya .min/.max dibaca): tanpa scene, bisa diuji di Node.
// Arah pandang (yaw, pitch) milik kamera sendiri (mouse look lewat pointer lock).
import { headBob } from './gait.js';

export const PERSPECTIVES = ['fpp', 'tpp', 'spectator'];
export const PERSPECTIVE_LABEL = { fpp: 'First person', tpp: 'Third person', spectator: 'Spectator' };
export const nextPerspective = (p) => PERSPECTIVES[(PERSPECTIVES.indexOf(p) + 1) % PERSPECTIVES.length];

export const RIG = {
  eye: 1.6,           // = PLAYER.eye
  pivot: 1.55,        // TPP: the point the camera orbits, above the feet (head / shoulder height)
  distance: 3.2,      // TPP: camera distance behind the pivot
  shoulder: 0.42,     // TPP: camera offset to the right (over the right shoulder)
  lift: 0.18,         // TPP: and up
  margin: 0.22,       // TPP: kept free between the camera and a collider in the way
  minDistance: 0.3,
  follow: 0.06,       // s, TPP: smoothing of the pivot (follows the character)
  outTau: 0.3,        // s, TPP: easing back out after being pulled in (pulling in is instant)
  pitchMin: -1.2, pitchMax: 0.7,   // TPP: look down / up limits (rad)
  flySpeed: 5, flyFast: 3,         // spectator: m/s, Shift multiplier
};

// Unit view direction for a camera yaw/pitch (three.js 'YXZ' Euler, looking down -Z at yaw 0).
export function viewDir(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}

// Entry distance of a ray into an AABB (slab test); Infinity when missed, behind, or starting inside.
export function rayBox(o, d, b, maxT = Infinity) {
  let t0 = 0, t1 = maxT;
  for (const k of ['x', 'y', 'z']) {
    if (Math.abs(d[k]) < 1e-12) { if (o[k] < b.min[k] || o[k] > b.max[k]) return Infinity; continue; }
    let ta = (b.min[k] - o[k]) / d[k], tb = (b.max[k] - o[k]) / d[k];
    if (ta > tb) [ta, tb] = [tb, ta];
    if (ta > t0) t0 = ta;
    if (tb < t1) t1 = tb;
    if (t0 > t1) return Infinity;
  }
  const inside = ['x', 'y', 'z'].every((k) => o[k] > b.min[k] && o[k] < b.max[k]);
  return inside ? Infinity : t0;
}

// Highest collider top under (x, z) that is not above maxY (-Infinity when none).
export function groundBelow(colliders, x, z, maxY) {
  let best = -Infinity;
  for (const b of colliders) {
    if (b.max.y > maxY || b.max.y <= best) continue;
    if (x >= b.min.x && x <= b.max.x && z >= b.min.z && z <= b.max.z) best = b.max.y;
  }
  return best;
}

// Where the third-person camera wants to be for this pivot and view, and how far along the line from the
// pivot it may go before a collider is in the way. Returns { want: {x,y,z}, length, free }.
export function tppTarget(pivot, yaw, pitch, colliders) {
  const f = viewDir(yaw, pitch);
  const right = { x: Math.cos(yaw), y: 0, z: -Math.sin(yaw) };
  const want = {
    x: pivot.x - f.x * RIG.distance + right.x * RIG.shoulder,
    y: pivot.y - f.y * RIG.distance + RIG.lift,
    z: pivot.z - f.z * RIG.distance + right.z * RIG.shoulder,
  };
  const dx = want.x - pivot.x, dy = want.y - pivot.y, dz = want.z - pivot.z;
  const length = Math.hypot(dx, dy, dz);
  const d = { x: dx / length, y: dy / length, z: dz / length };
  let hit = Infinity;
  for (const b of colliders) hit = Math.min(hit, rayBox(pivot, d, b, length + RIG.margin));
  let free = Math.max(RIG.minDistance, Math.min(length, hit - RIG.margin));
  // never below the ground / deck under the camera
  for (let i = 0; i < 8; i++) {
    const p = at(pivot, d, free);
    const g = groundBelow(colliders, p.x, p.z, pivot.y);
    if (g === -Infinity || p.y >= g + 0.2 || free <= RIG.minDistance) break;
    free = Math.max(RIG.minDistance, free * 0.8);
  }
  return { want, dir: d, length, free };
}
const at = (o, d, t) => ({ x: o.x + d.x * t, y: o.y + d.y * t, z: o.z + d.z * t });

// Smoothed third-person camera. state: from createTpp(); returns the camera position {x,y,z}.
export function createTpp() { return { pivot: null, dist: null }; }
export function stepTpp(state, pivotTarget, yaw, pitch, colliders, dt) {
  if (!state.pivot) state.pivot = { ...pivotTarget };
  else {
    const k = 1 - Math.exp(-dt / RIG.follow);
    for (const c of ['x', 'y', 'z']) state.pivot[c] += (pivotTarget[c] - state.pivot[c]) * k;
  }
  const t = tppTarget(state.pivot, yaw, pitch, colliders);
  if (state.dist === null || t.free < state.dist) state.dist = t.free;          // pull in at once
  else state.dist += (t.free - state.dist) * (1 - Math.exp(-dt / RIG.outTau));  // ease back out
  return at(state.pivot, t.dir, state.dist);
}

// First-person eye: the player's feet + eye height + the smoothed step height + the gait's head bob.
// right: the camera's right vector {x, z} for the small sideways sway. bob: head-bob strength (0 = off, the
// visitor setting "Guncangan kepala"); the step smoothing (gait.yOff) stays either way.
export function fppEye(feet, gait, yaw, bob = 1) {
  const h = headBob(gait), b = { x: h.x * bob, y: h.y * bob };
  const rx = Math.cos(yaw), rz = -Math.sin(yaw);
  return { x: feet.x + rx * b.x, y: feet.y + RIG.eye + gait.yOff + b.y, z: feet.z + rz * b.x };
}

// Spectator: free flight along the view direction, no collision. input: { forward, right, up, fast }.
export function stepSpectator(pos, input, yaw, pitch, dt) {
  const f = viewDir(yaw, pitch);
  const r = { x: Math.cos(yaw), z: -Math.sin(yaw) };
  let mx = f.x * input.forward + r.x * input.right;
  let my = f.y * input.forward + input.up;
  let mz = f.z * input.forward + r.z * input.right;
  const len = Math.hypot(mx, my, mz);
  if (len > 1) { mx /= len; my /= len; mz /= len; }
  const s = RIG.flySpeed * (input.fast ? RIG.flyFast : 1) * dt;
  return { x: pos.x + mx * s, y: pos.y + my * s, z: pos.z + mz * s };
}
