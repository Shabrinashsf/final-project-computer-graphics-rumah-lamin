// Hanging lantern lights. Every lampu instance carries an `anchor_cahaya` node at the centre of
// its glowing core (the lantern itself always glows: emissive material).
//
// Default: one light per lantern (18), each a CHILD of its lantern's `anchor_cahaya` node, so the light sits exactly in
// the lantern and follows it wherever the lantern (its instance) is moved. Every lantern of a closed room (tilong, amin,
// atang) casts shadows (9 static maps: they keep the rooms apart and show the furniture's shadows), the open usei's
// do not. Lighting and shadows are the same wherever the visitor is, near or far: nothing is switched on or off by distance.
//
// The cheaper tier (LAMP.pool, `?pool=1`, quality "Rendah", and what the governor switches to when frames get slow): a POOL of
// 4 real lights, 2 of them casting shadows, moved to the lanterns nearest to the visitor (lamp-pool.js; each light sits at
// its lantern's anchor_cahaya node and follows it if it is moved). The lanterns far from the visitor are not lit then.
// `updateLamps` moves the pool every frame.
//
// `?merge=1` (LAMP.merge = true) is the cheaper old behaviour: in a forward renderer every point light
// costs every pixel, so the 18 lanterns are merged into 8 lights, one per room half, each at the
// centroid of its lanterns with their summed intensity (it does not sit in a lantern; the node binding is lost):
//
//   tilong kiri / kanan   2 lanterns each (the posts at x ±2.5)
//   amin kiri / kanan     2 lanterns each (the posts at x ±11)
//   usei kiri / kanan     4 lanterns each (the posts)
//   usei tengah           1 lantern (under the raised middle tie beam)
//   atang                 1 lantern
//
// A point-light shadow is six extra depth renders and, per pixel, five more texture reads, so the lights
// that cast shadows are those of `LAMP.shadowZones` (all rooms by default). The house does not move, so
// those shadow maps are rendered once and again only when something changes (`refreshShadows`), not every
// frame; the governor (perf.js) turns lamp shadows off when the frames get slow.
import { PointLight, Vector3 } from 'three';
import { POOL, createPool, rankLamps, stepPool } from './lamp-pool.js';

export const LAMP = {
  color: 0xffb35c,        // warm, oil-lamp-like
  intensity: 38,          // candela per lantern at night (physically based, decay 2); one light per lantern, so 50 was too bright
  dayIntensity: 5,       // by day the lanterns only add a faint warm glow
  distance: 12,           // m, a merged light fades to 0 here (the room half it serves)
  distanceSingle: 7,      // m, the light of a single lantern fades to 0 here (it only serves its own part of the room; less leaks through a partition wall)
  decay: 2,
  shadowMap: 512,
  // Zones whose lights cast shadows (when "Lamp shadows" is on). All of them keep each room's light from leaking
  // through the walls into the next. ?shadowzones=tilong,amin picks some (each shadow light costs frame time).
  shadowZones: ['tilong', 'amin', 'atang'],   // the closed rooms (5 lights); the usei is open air, its 3 lights cast none
  glow: 4,                // emissive strength of the lantern core when lit
  pool: false,            // true (?pool=1, quality "Rendah", or the governor when frames are slow): 4 lights near the visitor, see lamp-pool.js
  allShadows: true,       // one light per lantern: every lantern of a closed room casts shadows (9 maps); false: the first lantern of each room half only (5)
  merge: false,           // true (?merge=1): the lanterns of a room half share one light at their centroid (cheaper, but not in the lanterns)
};

// Which room half a lantern is in (world position).
export function zoneOf(p) {
  const side = p.x < 0 ? 'kiri' : 'kanan';
  if (p.z < -10) return { zone: 'atang', key: 'atang' };
  if (p.z > 0) return { zone: 'usei', key: Math.abs(p.x) < 1 ? 'usei_tengah' : `usei_${side}` };   // the lantern under the middle tie beam is its own light
  if (Math.abs(p.x) < 7) return { zone: 'tilong', key: `tilong_${side}` };
  return { zone: 'amin', key: `amin_${side}` };
}

export function createLampLights(scene, positions, focus = { x: 0, y: 3, z: -3 }) {
  const make = (zone, key, n, distance) => {
    const l = new PointLight(LAMP.color, LAMP.intensity * n, distance, LAMP.decay);
    l.name = `cahaya_${key}`;
    l.userData = { zone, n, primary: true };
    l.shadow.mapSize.set(LAMP.shadowMap, LAMP.shadowMap);
    l.shadow.camera.near = 0.05;
    l.shadow.camera.far = distance;
    l.shadow.bias = -0.002;
    l.shadow.normalBias = 0.02;
    l.shadow.autoUpdate = false;   // static scene: render the shadow map on demand
    return l;
  };
  if (!LAMP.merge && LAMP.pool) {
    const lamps = positions.map(({ position, node }) => ({ position, node, zone: zoneOf(position).zone, x: position.x, y: position.y, z: position.z }));
    const pool = createPool(POOL.size, POOL.shadows);
    const lights = pool.slots.map((slot, i) => {
      const l = make('pool', `pool_${i + 1}`, 1, LAMP.distanceSingle);
      l.userData = { zone: 'pool', n: 1, primary: slot.shadow, pool: true, slot, base: LAMP.intensity };
      scene.add(l);
      return l;
    });
    lights.pool = { pool, lamps, focus: null, tmp: new Vector3() };
    updateLamps(lights, focus, 10, true);   // settled at once: no fade in at start-up (one step assigns the lanterns, the next lights them)
    updateLamps(lights, focus, 10, true);
    return lights;
  }
  if (!LAMP.merge) {
    // one light per lantern, bound to the lantern's anchor_cahaya node (position 0,0,0 in it) when there is one
    const seen = new Map();
    return positions.map(({ position, node }, i) => {
      const { zone, key } = zoneOf(position);
      const k = seen.get(key) ?? 0;
      seen.set(key, k + 1);
      const l = make(zone, `${key}_${String(k + 1).padStart(2, '0')}`, 1, LAMP.distanceSingle);
      l.userData.primary = LAMP.allShadows || k === 0;   // every lantern of a closed room casts shadows (LAMP.shadowZones), or the first of a room half only
      if (node) { node.add(l); l.userData.bound = node; } else { l.position.copy(position); scene.add(l); }
      return l;
    });
  }
  const groups = new Map();
  for (const { position } of positions) {
    const z = zoneOf(position);
    const { zone } = z;
    if (!groups.has(z.key)) groups.set(z.key, { zone, key: z.key, sum: position.clone().multiplyScalar(0), n: 0 });
    const g = groups.get(z.key);
    g.sum.add(position);
    g.n++;
  }
  return [...groups.values()].map(({ zone, key, sum, n }) => {
    const l = make(zone, key, n, LAMP.distance);
    l.position.copy(sum.multiplyScalar(1 / n));
    scene.add(l);
    return l;
  });
}

// Move the pool to the lanterns nearest to `focus` ({ x, y, z }: the visitor's eye while walking, the orbit target in orbit
// mode) and fade the lights. Returns true while a fade or a move is under way (the viewer must draw those frames).
// Does nothing for the other lamp modes. `force` skips the "the focus has not moved" shortcut.
export function updateLamps(lights, focus, dt, force = false) {
  const lp = lights.pool;
  if (!lp) return false;
  const moved = !lp.focus || Math.hypot(focus.x - lp.focus.x, focus.y - lp.focus.y, focus.z - lp.focus.z) > POOL.moved;
  const fading = lp.pool.slots.some((s) => s.lamp < 0 || s.w < 1);   // a fade under way, or a free slot waiting for a lantern
  if (!force && !moved && !fading) return false;
  if (moved || force) {
    lp.focus = { x: focus.x, y: focus.y, z: focus.z };
    lp.ranking = rankLamps(lp.lamps, { ...focus, zone: zoneOf(focus).zone });
  }
  const changing = stepPool(lp.pool, lp.ranking, dt);
  lights.forEach((l, i) => {
    const s = lp.pool.slots[i];
    if (s.lamp >= 0) {
      const lamp = lp.lamps[s.lamp];
      if (lamp.node) lamp.node.getWorldPosition(lp.tmp); else lp.tmp.copy(lamp.position);
      l.position.copy(lp.tmp);
    }
    l.userData.w = s.w;
    l.intensity = l.userData.base * s.w;
    if (s.moved && l.shadow) l.shadow.needsUpdate = true;   // the static shadow map is drawn again from the new lantern
  });
  return changing;
}

// Take the lights out of the scene (or out of their lantern nodes) and free their shadow maps.
export function disposeLampLights(lights) {
  for (const l of lights) { l.removeFromParent(); l.shadow?.map?.dispose(); l.dispose?.(); }
}

// on: lamps lit; shadows: the shadow zones cast shadows; night: full strength; cores: the lanterns' glowing core meshes
export function setLamps(lights, cores, { on, shadows, night }) {
  for (const l of lights) {
    l.visible = on;
    const base = night ? LAMP.intensity : LAMP.dayIntensity;
    l.userData.base = base;
    l.intensity = l.userData.pool ? base * (l.userData.w ?? 1) : l.userData.n * base;
    l.castShadow = on && shadows && l.userData.primary && (l.userData.pool || LAMP.shadowZones.includes(l.userData.zone));
    l.shadow.needsUpdate = true;
  }
  for (const m of cores) m.material.emissiveIntensity = on ? LAMP.glow : 0;
}

// Re-render the static shadow maps (after the visible geometry or the lights changed).
export function refreshShadows(lights) {
  for (const l of lights) if (l.shadow) l.shadow.needsUpdate = true;
}

export const shadowCount = (lights) => lights.filter((l) => l.castShadow).length;
