// Furniture layout of the two side rooms (the "tilong", x ±7 … ±15, z 0 … -10; the doorway is in the inner wall at x ±7, z -5, the
// support post stands in the middle at x ±11, z -5). The table below is the RIGHT room (x > 0); the left room is its mirror image.
//   x, z    where the piece stands (centre of its footprint, floor of the deck)
//   y       height above the deck top when it stands on something (default 0)
//   yaw     degrees about y: the way the piece's front (+z) points. -90 faces -x (towards the doorway), 180 faces the front wall's side
// Each item becomes an anchor on the lantai (anchor_<part>_<kiri|kanan>_NN) that the manifest places the part on.
//
//   z = 0  ─ front wall ──────────────────────────────────────────────── x = 15
//   │ cabinet │   chair ▾                                 ╔ bed ═══ (head to the outer wall)
//   │ cabinet │   desk on a mat                            ╠ bed
//   door ▸ ╌╌ 1.2 m aisle ╌╌▸ post (11, -5)                ╚ bed
//   │ chest   │                                              cabinet (outer wall)
//   │ chest   │
//   │ camp beds ×2 │ bed │ bed │ bed   (heads to the back wall)
//   z = -10 ─ back wall ────────────────────────────────────────────────
// Living at the front (desk, chairs, storage by the doorway), sleeping at the back and along the outer wall: three beds head to the
// outer wall, three head to the back wall, the two camp beds beside them. The aisle from the doorway to the post stays clear.
export const TATA_RUANG = [
  ...[-0.95, -2.52, -4.09].map((z) => ({ part: 'single_bed', x: 13.75, z, yaw: -90 })),    // outer wall, feet towards the room (1.32 x 2.2 m)
  ...[10.3, 11.9, 13.5].map((x) => ({ part: 'single_bed', x, z: -8.75, yaw: 0 })),         // back wall
  ...[7.75, 8.9].map((x) => ({ part: 'camp_bed', x, z: -8.81, yaw: 0 })),                  // back wall, by the doorway wall
  ...[-1.15, -3.25].map((z) => ({ part: 'cabinet', x: 7.49, z, yaw: 90 })),               // doorway wall, front of the door (1.95 m wide)
  { part: 'cabinet', x: 14.56, z: -6.2, yaw: -90 },                                        // outer wall, between the two bed groups
  { part: 'chest', x: 7.51, z: -6.25, yaw: 90 },                                           // doorway wall, behind the door (1.2 m)
  { part: 'chest', x: 12.0, z: -0.47, yaw: 180 },                                          // front wall, beside the beds
  { part: 'mat', x: 10.2, z: -2.25, yaw: 0 },
  { part: 'table', x: 10.2, y: 0.029, z: -2.5, yaw: 0 },                                   // a desk on the mat
  { part: 'chair', x: 10.2, y: 0.029, z: -1.72, yaw: 180 },                               // one chair at the desk's drawer side, facing it
];

// anchors for both rooms; `anchor` is geom.mjs's anchor(name, x, y, z, rotYdegrees)
export function tataRuangAnchors(anchor) {
  const out = [], count = {};
  for (const side of ['kiri', 'kanan']) {
    const sx = side === 'kanan' ? 1 : -1;                       // the left room mirrors the right: x -> -x, yaw -> -yaw
    for (const it of TATA_RUANG) {
      const key = `${it.part}_${side}`;
      const n = (count[key] = (count[key] ?? 0) + 1);
      out.push(anchor(`anchor_${it.part}_${side}_${String(n).padStart(2, '0')}`, sx * it.x, it.y ?? 0, it.z, sx * it.yaw));
    }
  }
  return out;
}
