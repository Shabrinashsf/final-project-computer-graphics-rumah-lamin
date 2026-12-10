// Which room of the house a world position is in, for the room name chip while walking. The names are the visitor's:
// the middle (x -7..7) is the dalam amin, the sides (x ±7..15) the tilong, the veranda in front the usei, the back annex the atang.
// (The lamp code names its zones the other way round: lamps.js zoneOf, left alone.) null: outside the house.
export function roomAt(x, z) {
  if (Math.abs(x) > 15.2 || z > 7.2 || z < -15.2) return null;
  if (z > 0) return 'Usei';
  if (z < -10) return Math.abs(x) <= 2.7 ? 'Atang' : null;
  return Math.abs(x) < 7 ? 'Dalam amin' : 'Tilong';
}

// The floor plan for the mini-map: each room's rectangle in world metres (x right, z towards the front of the house), with its
// label. Matches roomAt() above (the two tilong are separate rectangles here).
export const ROOM_RECTS = [
  { id: 'usei', label: 'Usei', x0: -15, x1: 15, z0: 0, z1: 7 },
  { id: 'tilong-kiri', label: 'Tilong', x0: -15, x1: -7, z0: -10, z1: 0 },
  { id: 'dalam-amin', label: 'Dalam amin', x0: -7, x1: 7, z0: -10, z1: 0 },
  { id: 'tilong-kanan', label: 'Tilong', x0: 7, x1: 15, z0: -10, z1: 0 },
  { id: 'atang', label: 'Atang', x0: -2.6, x1: 2.6, z0: -15.1, z1: -10 },
];
export const roomRectAt = (x, z) => ROOM_RECTS.find((r) => x >= r.x0 && x < r.x1 && z >= r.z0 && z < r.z1) ?? null;
