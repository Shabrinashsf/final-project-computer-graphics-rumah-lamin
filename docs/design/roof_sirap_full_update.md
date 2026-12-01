# Full Roof — Overlap-Safe Ulin Shingle Update

The approved 3×3 true stacked-course construction has been applied to every slope in all production roof components. Full scalloped shingles overlap in plan and rise by 24 mm per course along the slope normal.

## Generation summary
- Total generated 3D shingle solids: 2,398.
- Source part sizes: {"atap": 14453628, "atap_atang": 3696392, "atap_usei_sisi": 3121236, "atap_usei_tengah": 5784768}.
- Standalone shingle module: `resource/roof/sirap_modul_3d.glb` (823,208 bytes).
- Each source component is exported and released before the next component is generated to limit memory use.
- Tile dimensions: 0.760 × 0.620 m nominal; scallop 0.105 m; thickness 18.0 mm.
- Course pitch along slope: 0.360 m nominal; column pitch: 0.765 m; horizontal stagger: 0.3825 m.
- Course normal rise: 24.0 mm; concealed step shim: 6.0 mm.
- Bevel: 0.0 mm; backing gap: 1.0 mm; backing base: 0.000 m.

## Slope-level validation
| Slope | Width (m) | Length (m) | Rows | Columns | Tiles | Row step (m) | Adjacent-course footprint overlap (m²) |
|---|---:|---:|---:|---:|---:|---:|---:|
| 1 | 31.600 | 5.917 | 16 | 43 | 672 | 0.347 | 10.261964 |
| 2 | 31.600 | 5.917 | 16 | 43 | 672 | 0.347 | 10.261964 |
| 3 | 9.600 | 3.883 | 11 | 14 | 154 | 0.317 | 3.396081 |
| 4 | 9.600 | 3.883 | 11 | 14 | 154 | 0.317 | 3.396081 |
| 5 | 7.850 | 4.162 | 11 | 12 | 121 | 0.345 | 2.566573 |
| 6 | 7.850 | 4.162 | 11 | 12 | 121 | 0.345 | 2.566573 |
| 7 | 15.600 | 4.162 | 11 | 22 | 231 | 0.345 | 5.097314 |
| 8 | 15.600 | 4.664 | 13 | 22 | 273 | 0.329 | 5.339352 |

- Maximum same-course footprint overlap: 0.000000000000 m².
- Cross-course overlap is prevented by polygon difference against the union of every later course whose scalloped footprint can reach the current course (not only the immediately adjacent row).
- Same-course spacing is 765 mm for 760 mm tiles, yielding a 5 mm controlled reveal.
- Backing boards are solid 10 mm slabs, with their outer faces 2 mm behind the shingle backs.
- Four approved Ulin Base Color textures and the approved material roughness are retained.
- Component roof profiles now follow the current contract eaves and anchor positions; approved ornament layouts are retained in their source component GLBs.

## Regenerate and assemble
Run `npm run gen:roof`. The wrapper generates source part GLBs, integrates approved 2D ornaments into the source components, and rebuilds only `public/model/atap.glb` using the current assembly manifest. This is the 24 mm stacked-step production version.
