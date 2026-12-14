// CAHAYA LAMPION. Tiap instance `lampu` punya node `anchor_cahaya` di pusat inti pijarnya (lampionnya sendiri
// selalu menyala: material emissive). Aset lampion: tools/generate/lampu.mjs.
//
// Mode bawaan: satu PointLight per lampion (18). Tiap cahaya menjadi ANAK node anchor_cahaya lampionnya, sehingga
// letaknya tepat di lampion dan ikut bila lampion dipindah. Semua lampion di ruang tertutup (tilong, amin, atang)
// melempar bayangan (9 peta statis: menjaga cahaya tiap ruang tak bocor dan memperlihatkan bayangan perabot);
// usei yang terbuka tidak. Cahaya dan bayangan sama di mana pun pengunjung berdiri, dekat maupun jauh.
//
// Mode lebih murah (LAMP.pool, ?pool=1, kualitas "Rendah", dan langkah pertama governor saat gambar tersendat):
// KOLAM 4 cahaya nyata (2 melempar bayangan) yang dipindah ke lampion terdekat pengunjung (lamp-pool.js).
// Lampion yang jauh tidak menyala. updateLamps() menggeser kolam tiap frame.
//
// ?merge=1 (LAMP.merge): mode lama, 18 lampion digabung jadi 8 cahaya (satu per setengah ruang, di titik tengah).
//
// Konsep   PointLight fisik (decay 2), peta bayangan kubus (6 sisi per cahaya), bayangan statis:
//          digambar sekali dan diperbarui hanya bila ada perubahan (refreshShadows), bukan tiap frame.
//          Pada forward renderer tiap cahaya membebani tiap piksel, karena itu jumlahnya dibatasi.
import { PointLight, Vector3 } from 'three';
import { POOL, createPool, rankLamps, stepPool } from './lamp-pool.js';

// Pengaturan cahaya lampion (PointLight): warna hangat, intensitas (candela), jarak jangkau, peredupan (decay 2 = fisik),
// dan ukuran peta bayangan tiap cahaya.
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
  // Membuat satu PointLight beserta peta bayangannya (kubus 6 sisi, 512 px, statis: autoUpdate = false).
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
      // Cahaya dijadikan anak node anchor_cahaya: ikut bergerak bersama lampionnya.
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
// (Hanya mode kolam) tiap frame: pilih lampion terdekat pengunjung, pindahkan cahaya ke sana, dan atur fade-nya.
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
// Menyalakan/mematikan lampu, bayangan, dan menyesuaikan intensitas siang/malam.
export function setLamps(lights, cores, { on, shadows, night }) {
  for (const l of lights) {
    l.visible = on;
    const base = night ? LAMP.intensity : LAMP.dayIntensity;
    l.userData.base = base;
    l.intensity = l.userData.pool ? base * (l.userData.w ?? 1) : l.userData.n * base;
    l.castShadow = on && shadows && night && l.userData.primary &&   // bayangan lampion hanya di malam hari
      (l.userData.pool || LAMP.shadowZones.includes(l.userData.zone));
    l.shadow.needsUpdate = true;
  }
  for (const m of cores) m.material.emissiveIntensity = on ? LAMP.glow : 0;
}

// Re-render the static shadow maps (after the visible geometry or the lights changed).
export function refreshShadows(lights) {
  for (const l of lights) if (l.shadow) l.shadow.needsUpdate = true;
}

export const shadowCount = (lights) => lights.filter((l) => l.castShadow).length;
