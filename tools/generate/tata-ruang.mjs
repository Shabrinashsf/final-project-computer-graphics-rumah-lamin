// [RINGKASAN] DENAH PERABOT dua tilong: tiap benda jadi anchor di lantai (x, z, y, putaran); manifest menempelkan bagian ke anchor itu.
// Mengubah letak perabot = mengubah angka di tabel file ini lalu `npm run gen:interior`.
// Catatan teknis (Inggris) di bawah.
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

// The middle room (the "dalam amin", x ±7), a small museum. Display tables (0.74 x 0.43 m, 0.85 m high), 1.24 m apart (a 0.5 m gap):
// one row of 3 centred between the two support posts (x ±2.5, z -5), and 4 against the front wall (the wall to the usei), two either side of
// the middle, moved in from the doors at x ±6.25 (x 5.82 … 6.68) so they are not jammed against them. Not mirrored: `lantai.anchor_<part>_tengah_NN`.
export const TABLE_TOP = 0.853;                     // the table top (0.711 m raw x 1.2), where the pieces stand
export const WALL_Y = 1.6;                          // the middle of the hung pieces
// The back wall of the dalam amin (the wall to the atang, z -10, with the atang doorway at x 0): on each side of the doorway a set of mandau (nearest the door),
// hudoq mask and paddle, the left and right sets mirroring each other about x 0.
const BACK_X = { mandau: 1.6, topeng_hudoq: 2.8, paddle: 4.0 };              // distance from the doorway
const BACK_Y = { paddle: 0.72, topeng_hudoq: 1.32, mandau: 1.1 };             // the bottom of each piece: all between the two pattern bands (y 0.6 … 2.4)
const BACK_Z = -9.92;                                                          // just in front of the wall (its middle-room face is at -9.94)
const BACK_HANGINGS = [-1, 1].flatMap((side) => ['mandau', 'topeng_hudoq', 'paddle'].map((name) => {
  // the mandau leans its top towards the door; from the middle room (facing -z) the right-hand variant leans right: the set at x < 0 is on the right of the door
  const part = name === 'mandau' ? (side < 0 ? 'mandau_kiri' : 'mandau_kanan') : name;
  return { part, x: side * BACK_X[name], y: BACK_Y[name], z: BACK_Z, yaw: 0 };
}));

export const TATA_TENGAH = [
  // the tables
  ...[-1.24, 0, 1.24].map((x) => ({ part: 'display_table', x, z: -5, yaw: 0 })),
  ...[-4.14, -2.9, 2.9, 4.14].map((x) => ({ part: 'display_table', x, z: -0.37, yaw: 180 })),
  // wall tables: the left pair (x increasing) jar, engge; the right pair the same, mirrored (engge, jar)
  ...[[-4.14, 'gucci'], [-2.9, 'engge'], [2.9, 'engge'], [4.14, 'gucci']].map(([x, part]) => ({ part, x, y: TABLE_TOP, z: -0.37, yaw: 180 })),
  // centre tables: free placement (here: ambinan, the carved skull, the tattoo set as one display)
  { part: 'ambinan', x: -1.24, y: TABLE_TOP, z: -5, yaw: 0 },
  { part: 'skull', x: 0, y: TABLE_TOP, z: -5, yaw: 0 },
  { part: 'set_tato', x: 1.24, y: TABLE_TOP, z: -5, yaw: 0 },
  // the wall between the two pairs of tables: a shield at each end, the hudoq mask in the middle, a mandau either side of it (mirror images)
  { part: 'tameng_dinding', x: -2.0, y: WALL_Y - 0.6, z: -0.13, yaw: 180 },
  { part: 'mandau_kiri', x: -1.0, y: WALL_Y - 0.5, z: -0.13, yaw: 180 },
  { part: 'topeng_hudoq', x: 0, y: WALL_Y - 0.28, z: -0.13, yaw: 180 },
  { part: 'mandau_kanan', x: 1.0, y: WALL_Y - 0.5, z: -0.13, yaw: 180 },
  { part: 'tameng_dinding', x: 2.0, y: WALL_Y - 0.6, z: -0.13, yaw: 180 },
  // the back corners: a gong in each; on the partition wall (x ±7) beside each gong a sapek hangs, face to the room, the neck towards the gong's corner
  ...[-5.95, 5.95].map((x) => ({ part: 'gong', x, z: -9.5, yaw: 0 })),
  { part: 'sapek_kanan', x: 6.93, y: 1.35, z: -7.4, yaw: -90 },
  { part: 'sapek_kiri', x: -6.93, y: 1.35, z: -7.4, yaw: 90 },
  // a shield on each partition wall, in front of the tilong doorway's wall segment on the usei side
  ...[[6.93, -90], [-6.93, 90]].map(([x, yaw]) => ({ part: 'tameng_dinding', x, y: WALL_Y - 0.6, z: -2.4, yaw })),
  // the back wall (to the atang): paddle, hudoq mask and mandau on each side of the doorway
  ...BACK_HANGINGS,
];

// The usei side of the front wall (the "outer" usei wall): a gong at each side of the middle piece, in the pattern tile between the door (its edge at x 5.82) and
// the shield at x ±1.94: the middle of that tile, x ±3.88, 1.1 m from the door and 0.8 m from the shield, standing against the wall,
// and two sapeks lying on the floor in front of the middle of the wall (between the two middle shields, x ±1.94), end to end, necks outwards, 1 m out from the wall:
// a person (shoulders 0.6 m) can walk between the wall and the sapeks. Anchors `anchor_<part>_usei_NN`.
export const TATA_USEI = [
  ...[-3.88, 3.88].map((x) => ({ part: 'gong', x, z: 0.62, yaw: 0 })),
  { part: 'sapek_rebah', x: -1.0, z: 1.05, yaw: 0 },
  { part: 'sapek_rebah', x: 1.0, z: 1.05, yaw: 180 },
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
  for (const it of TATA_TENGAH) {
    const key = `${it.part}_tengah`;
    const n = (count[key] = (count[key] ?? 0) + 1);
    out.push(anchor(`anchor_${it.part}_tengah_${String(n).padStart(2, '0')}`, it.x, it.y ?? 0, it.z, it.yaw));
  }
  for (const it of TATA_USEI) {
    const key = `${it.part}_usei`;
    const n = (count[key] = (count[key] ?? 0) + 1);
    out.push(anchor(`anchor_${it.part}_usei_${String(n).padStart(2, '0')}`, it.x, it.y ?? 0, it.z, it.yaw));
  }
  return out;
}
