// Hanging lantern lights. Every lampu instance carries an `anchor_cahaya` node at the centre of
// its glowing core (the lantern itself always glows: emissive material). The real lights are
// shared: in a forward renderer every point light costs every pixel, so the 18 lanterns are
// merged into 8 lights, one per room half, each at the centroid of its lanterns with their
// summed intensity:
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
import { PointLight } from 'three';

export const LAMP = {
  color: 0xffb35c,        // warm, oil-lamp-like
  intensity: 50,          // candela per lantern at night (physically based, decay 2): a warm lantern (60 was already bright with 8 lights; 85 and 120 too much)
  dayIntensity: 5,       // by day the lanterns only add a faint warm glow
  distance: 12,           // m, a merged light fades to 0 here (the room half it serves)
  decay: 2,
  shadowMap: 512,
  // Zones whose lights cast shadows (when "Lamp shadows" is on). All of them keep each room's light from leaking
  // through the walls into the next. ?shadowzones=tilong,amin picks some (each shadow light costs frame time).
  shadowZones: ['tilong', 'amin', 'atang', 'usei'],   // every room (the governor drops lamp shadows if the frames get slow)
  glow: 4,                // emissive strength of the lantern core when lit
  merge: true,            // false (?merge=0): one light per lantern, the old behaviour (for benchmark comparisons)
};

// Which room half a lantern is in (world position).
export function zoneOf(p) {
  const side = p.x < 0 ? 'kiri' : 'kanan';
  if (p.z < -10) return { zone: 'atang', key: 'atang' };
  if (p.z > 0) return { zone: 'usei', key: Math.abs(p.x) < 1 ? 'usei_tengah' : `usei_${side}` };   // the lantern under the middle tie beam is its own light
  if (Math.abs(p.x) < 7) return { zone: 'tilong', key: `tilong_${side}` };
  return { zone: 'amin', key: `amin_${side}` };
}

export function createLampLights(scene, positions) {
  const groups = new Map();
  for (const { position } of positions) {
    const z = zoneOf(position);
    const { zone } = z;
    const key = LAMP.merge ? z.key : `${z.key}_${groups.size}`;
    if (!groups.has(key)) groups.set(key, { zone, key, sum: position.clone().multiplyScalar(0), n: 0 });
    const g = groups.get(key);
    g.sum.add(position);
    g.n++;
  }
  return [...groups.values()].map(({ zone, key, sum, n }) => {
    const l = new PointLight(LAMP.color, LAMP.intensity * n, LAMP.distance, LAMP.decay);
    l.name = `cahaya_${key}`;
    l.position.copy(sum.multiplyScalar(1 / n));
    l.userData = { zone, n };
    l.shadow.mapSize.set(LAMP.shadowMap, LAMP.shadowMap);
    l.shadow.camera.near = 0.05;
    l.shadow.camera.far = LAMP.distance;
    l.shadow.bias = -0.002;
    l.shadow.normalBias = 0.02;
    l.shadow.autoUpdate = false;   // static scene: render the shadow map on demand
    scene.add(l);
    return l;
  });
}

// on: lamps lit; shadows: the shadow zones cast shadows; night: full strength; cores: the lanterns' glowing core meshes
export function setLamps(lights, cores, { on, shadows, night }) {
  for (const l of lights) {
    l.visible = on;
    l.intensity = l.userData.n * (night ? LAMP.intensity : LAMP.dayIntensity);
    l.castShadow = on && shadows && LAMP.shadowZones.includes(l.userData.zone);
    l.shadow.needsUpdate = true;
  }
  for (const m of cores) m.material.emissiveIntensity = on ? LAMP.glow : 0;
}

// Re-render the static shadow maps (after the visible geometry or the lights changed).
export function refreshShadows(lights) {
  for (const l of lights) if (l.shadow) l.shadow.needsUpdate = true;
}

export const shadowCount = (lights) => lights.filter((l) => l.castShadow).length;
