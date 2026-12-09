// The lantern light pool: a few real lights (POOL.size, constant, so the shaders never change) that are moved to the
// lanterns nearest to the visitor. Pure logic, no three.js: tested in Node (tests/perf.test.mjs).
//
// The `shadows` first slots are the shadow-casting lights: they hold the nearest lanterns. The other slots hold the next
// nearest. A lantern that falls out of range fades its light out (POOL.fade seconds), the slot then moves to a nearer
// lantern and fades in; a lantern keeps its slot while it stays inside the range plus a margin of one rank, so walking
// along the border between two lanterns does not make the lights flicker between them.
//
// A lantern of another room (zone) counts POOL.zonePenalty metres further away: its light would only come through a wall.
// A lantern further than POOL.reach (its light's radius plus how far the visitor sees into the lit part) is not used at
// all: a slot with no lantern in reach stays dark.

export const POOL = { size: 4, shadows: 2, fade: 0.35, zonePenalty: 10, reach: 10, moved: 0.05 };

// lamps: [{ x, y, z, zone }]; focus: { x, y, z, zone? }. Returns the indices of the lamps in reach, nearest first.
export function rankLamps(lamps, focus, { zonePenalty = POOL.zonePenalty, reach = POOL.reach } = {}) {
  const dist = lamps.map((l) => Math.hypot(l.x - focus.x, l.y - focus.y, l.z - focus.z));
  const score = dist.map((d, i) => d + (focus.zone && lamps[i].zone !== focus.zone ? zonePenalty : 0));
  return lamps.map((_, i) => i).filter((i) => dist[i] <= reach).sort((a, b) => score[a] - score[b] || a - b);
}

export function createPool(size = POOL.size, shadows = POOL.shadows) {
  return { size, shadows, slots: Array.from({ length: size }, (_, i) => ({ lamp: -1, w: 0, shadow: i < shadows, moved: false })) };
}

// Advance the pool by dt seconds towards the given ranking. Returns true while anything changes (a fade, a move):
// the viewer renders on demand and must draw those frames.
export function stepPool(pool, ranking, dt, fade = POOL.fade) {
  const rank = new Map(ranking.map((lamp, r) => [lamp, r]));
  const { size, shadows } = pool;
  let changing = false;
  for (const s of pool.slots) s.moved = false;
  const held = () => new Set(pool.slots.filter((s) => s.lamp >= 0).map((s) => s.lamp));
  for (const s of pool.slots) {
    const r = s.lamp >= 0 ? rank.get(s.lamp) : -1;
    // keep it while it is in this slot's range (the range plus one rank of margin; a shadow slot only holds the nearest ones)
    const keep = s.lamp >= 0 && (s.shadow ? r < shadows + 1 : r >= shadows && r < size + 1);
    if (s.lamp >= 0 && !keep) {                       // fade out, then free the slot
      s.w = Math.max(0, s.w - dt / fade);
      changing = true;
      if (s.w > 0) continue;
      s.lamp = -1;                                     // dark now: it may be given a new lantern in this same step
    }
    if (s.lamp < 0) {                                  // free: take the nearest lamp of its range that no slot holds
      const taken = held();
      const range = s.shadow ? [0, shadows] : [shadows, size];
      const pick = ranking.slice(range[0], range[1]).find((l) => !taken.has(l));
      if (pick === undefined) continue;
      s.lamp = pick; s.w = 0; s.moved = true;
      changing = true;
      continue;                                        // it lights up from the next step, so it never shows at the old brightness in the new place
    }
    if (s.w < 1) { s.w = Math.min(1, s.w + dt / fade); changing = true; }   // fade in
  }
  return changing;
}
