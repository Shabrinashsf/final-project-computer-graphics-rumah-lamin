# Component Contract — Rumah Lamin

The house is split into four areas (eksterior, interior, atap, props), one per team member.
The app loads one GLB per area from `public/model/`. Those models are built from smaller
**parts** in `parts/<area>/`, snapped together by **anchors** as described in
`src/assembly/manifest.json`. Anyone can replace a part (for example, swap a placeholder for
a real model made in Blender) as long as it follows this contract.

## 1. Units and axes

| Rule | Value |
|---|---|
| Unit | 1 unit = 1 metre |
| Up | +Y |
| Front of house | +Z (the stairs and veranda face +Z) |
| Long axis | X (house spans x = -15.25 … +15.25) |
| Ground level | world y = 0 |
| Floor top (house deck) | world y = 1.8 |
| Floor plan | [design/denah-rumah-lamin.png](design/denah-rumah-lamin.png): 30 × 22 m (usei 30 × 7, tilong 8 × 10 ×2, dalam amin 14 × 10, atang 5 × 5) |

Blender users: export glTF with "+Y Up" enabled (the default).

## 2. Team split and files

The app loads **one model per area**. Each area has its own folders:

| Name | Area | Model the app loads | Parts (sources) | Textures | Hotspots |
|---|---|---|---|---|---|
| Shab | Interior & app foundation | `public/model/interior.glb` | `parts/interior/` | `public/textures/interior/` | `public/data/hotspot-interior.json` |
| Ican | Exterior & kolong | `public/model/eksterior.glb` | `parts/eksterior/` | `public/textures/eksterior/` | `public/data/hotspot-eksterior.json` |
| Aqil | Roof & ornaments | `public/model/atap.glb` | `parts/atap/` | `public/textures/atap/` | `public/data/hotspot-atap.json` |
| Najib | Statues, props & environment | `public/model/props.glb` | `parts/props/` | `public/textures/props/` | `public/data/hotspot-props.json` (+ `public/audio/`) |

Parts per area (`src/assembly/manifest.json`):

| Area | Part | File | Made by |
|---|---|---|---|
| eksterior | lantai (timber deck: beams, joists, floor boards, rim board; the kolong ground shade; anchors) | `parts/eksterior/lantai.glb` | `npm run gen:eksterior` |
| eksterior | tiang_ukir (carved figure pillar, only on the outline of the house, ×36, each turned to face out of its side: 13 front, 15 back, 4 left, 4 right; no shadow, they stand in the deck's shadow) | `parts/eksterior/tiang_ukir.glb` | `npm run gen:eksterior` |
| eksterior | tiang (plain round pillar, inside the outline, ×37) | `parts/eksterior/tiang.glb` | `npm run gen:eksterior` |
| eksterior | dinding_luar (outer walls, door frames, three open door leaves) | `parts/eksterior/dinding_luar.glb` | `npm run gen:eksterior` |
| eksterior | pagar (usei railing: solid wall, rails, posts, 64 motif tiles stuck on both faces) | `parts/eksterior/pagar.glb` | `npm run gen:eksterior` (motif traced from `parts/eksterior/raw/pagar-motif.glb`, see below) |
| eksterior | tangga (notched-log staircase, ×2) | `parts/eksterior/tangga.glb` | `npm run gen:eksterior` |
| interior | dinding_dalam (inner walls at x = ±7) | `parts/interior/dinding_dalam.glb` | `npm run gen:interior` |
| interior | tiang_penyangga (the one carved support post, placed 16×: 2 in the tilong, 1 in each dalam amin, 4 in the middle of the usei, 8 on the usei front row; plain wood, 3D carving) | `parts/interior/tiang_penyangga.glb` | `npm run gen:interior` (shape in `tools/generate/tiang-penyangga.mjs`) |
| interior | rangka (roof frames: main, atang, usei; the atang lamp cord) | `parts/interior/rangka.glb` | `npm run gen:interior` |
| interior | lampu (hanging lantern, design B, ×17) | `parts/interior/lampu.glb` | `npm run gen:interior` (shape in `tools/generate/lampu.mjs`) |
| atap | atap (main roof) | `parts/atap/atap.glb` | textured placeholder (`npm run gen:placeholder`) |
| atap | atap_atang (rear annex roof) | `parts/atap/atap_atang.glb` | textured placeholder (`npm run gen:placeholder`) |
| atap | atap_usei_sisi (usei roof kiri / kanan, used twice) | `parts/atap/atap_usei_sisi.glb` | textured placeholder (`npm run gen:placeholder`) |
| atap | atap_usei_tengah (raised usei roof over the tilong) | `parts/atap/atap_usei_tengah.glb` | textured placeholder (`npm run gen:placeholder`) |
| props | tanah (ground) | `parts/props/tanah.glb` | delivered model |
| props | patung (Blontang statue, ×4: both sides of each stair) | `parts/props/patung.glb` | whitebox placeholder |

`npm run build:models` snaps the parts together with their anchors and writes
`public/model/<area>.glb`. Every instance becomes one top-level node, named by its id (for
example `tangga_kiri`, `tiang_07`), already in world space.

Two ways to deliver an area:

1. **As parts**: drop a GLB in `parts/<area>/`, add it to the manifest, run `npm run gen`.
   The part must keep the anchor names and stay inside the same bounding box (±5 cm).
2. **As one finished model**: export straight to `public/model/<area>.glb` (world space,
   +Y up, metres). Put each logical piece in its own top-level node; overlaps inside one
   top-level node are not checked. Remove that area's parts from the manifest, or the next
   `npm run build:models` overwrites your file.

`npm run gen` regenerates every generated part (exterior, interior, roof and statue placeholders) and then
the four models. `tanah.glb` is a delivered model and is never overwritten. The exterior
generator is split per part: `tools/generate/eksterior.mjs` (deck, walls, railing, usei posts),
`eksterior-tiang.mjs` (plain and carved pillars) and `eksterior-tangga.mjs` (stairs). `tools/legacy/exterior-v1.mjs` is the generator of the very first layout
and is kept for reference only.

### Textures

| Texture | Used on |
|---|---|
| `eksterior/motif_usei.jpg` | front wall, the side that faces the usei (veranda) |
| `interior/motif_dalam.jpg` | every wall face inside the house (tilong, amin, atang), both sides of the inner walls, post brackets |
| `eksterior/kayu_lantai.jpg` (+ `_n.jpg` normal, `_mr.jpg` roughness) | deck floor boards and rim board, stair treads, the relief on the support posts' carved feet (jati, grain along x, 0.8 m per repeat) |
| `eksterior/kayu_tiang.jpg` (+ `_mr.jpg` roughness) | deck pillars (plain and carved), deck beams and joists (UVs turned so the grain runs along the member), support posts, stair logs and railings (mahoni, vertical grain, 0.6 m per repeat) |
| `eksterior/bayangan_kolong.png` | ground shade under the deck (`kolong_bayangan`): 256 × 256 RGBA, dark brown, alpha 0.55 inside the deck fading to 0 at 1.5 m outside the edge; written by `npm run gen:eksterior` (`eksterior-kolong.mjs`), alphaMode BLEND, no shadow |
| `eksterior/kayu_dinding.jpg` | door leaves, wall cores, outside faces of side/back walls, frames, usei railing wood, carved-pillar accents (1.5 m per repeat) |
| `interior/kayu_rangka.jpg` | roof frame: plates, tie beams, trusses, purlins, rafters (1.0 m per repeat) |
| `eksterior/kayu_gelap.png`, `kayu_ulin.png` | old plain placeholders: only the roof placeholders (`atap_*_kayu`) and the unit tests still use them |
| `atap/sirap.jpg` | roof slopes (wooden shingles, rows parallel to the eave, 1.25 × 0.625 m tile) |
| `atap/motif_gelap.png` | roof gable ends |
| `eksterior/motif_pagar.png` (as `Lisplang`) | eave and rake boards of every roof (the usei railing no longer uses it: it has the 3D motif) |
| `atap/ornamen_tengah.png`, `ornamen_ujung.png`, `ornamen_kecil.png` | ridge ornaments: cut-out planes (alphaMode MASK, double-sided); the second end ornament is mirrored in its UVs |

Wood textures: the originals (colour, normal, roughness, displacement) are in `resource/textures-raw/exterior`
and `interior`. `npm run textures` (`tools/process-textures.py`, needs Pillow) turns them into the files
above: colour 1K or 512 JPG, normal and roughness 512; the jati and mahoni textures are rotated 90° so the grain
runs along x on the deck and vertically on posts, and a rotated normal map gets its red/green channels remapped.
A normal map that is almost flat (the mahoni one, std < 3) is skipped. The displacement maps are not used.
Normal maps are OpenGL (+Y). Roughness is packed into the green channel of a glTF metallic-roughness image;
the GLB writer reads `userData.normal` / `userData.mr` of a material and `userData.tile` (metres per repeat).

Cut-out textures are RGBA PNGs at most 512 px on the long side, with dark RGB under fully
transparent pixels (no white fringes). Untouched originals live in `resource/textures-raw/`.

### Roof frame (for the atap team)

The roofs rest on `rangka` (interior area). It sits on the wall tops and on the support posts
(`tiang_penyangga` in the tilong/amin, in the middle of the usei and along the front of the
usei), all at world y 4.8. Over each post row a beam runs along x (z -5 inside, z 3.35 and the
plate at z 6.7 in the usei) and tie beams run along z, so every post carries a beam cross on its
brackets (extra tie beams at x ±11 over the amin posts). Each frame is kept simple, in the
traditional gable layout: wall plates, tie beams, a kuda-kuda every 2.5 m (two principal rafters,
a king post, two struts), two purlins (gording) per slope and the ridge beam (bubungan). There are
no common rafters, collar ties or wind braces: the purlin and ridge-beam tops lie on the roof
plane and carry the roof directly.

The gable ends are closed with plank panels (tebeng, `rangka*_tebeng`, wall-plank material, 5 cm
thick, top 1 cm under the roof plane): the main roof at x ±15.12 (wall top to roof), the atang at
world z -15.12 (x ±2.6), the usei kiri/kanan at x ±15.12 from the front wall to the front post
row (the eave overhang stays open), and the raised usei tengah at x ±7.62, only the 0.5 m band
between the side roofs and the raised roof. The outer faces stand 2 cm proud of the wall plates
(outer face 15.1) so the two never share a plane (z-fighting).

The usei roof is three gables in a `_ - _` layout: kiri and kanan at the same level as the
main roof, tengah (over the tilong, x ±7.5) 0.5 m higher on short posts.

Roofs meet at the walls, never in front of them: the main roof's eaves are exactly on the front
and back wall lines (z 0.1 / -10.1), so the usei kiri/kanan back eaves (z 0.1, same height) meet
the main front eave in a valley along the wall. The raised tengah's back slope runs on at its own
pitch until it lands on the main roof (≈0.44 m behind the wall, world y ≈ 5.26). The atang roof
runs forward into the main back slope (to world z ≈ -6.1, front end buried under the main roof),
forming two valleys; its eaves meet the main back eave at z -10.1. Valleys get no fascia board.

In rangka-local coordinates (origin = front wall top centre, world (0, 4.8, 0)):

| Roof | Anchor | Underside the roof must follow |
|---|---|---|
| atap | `anchor_atap` (0, 0.2, 0) | gable along x, x ±15.8; eaves at z +0.1 and -10.1 (on the wall lines, y 0 at the anchor); ridge at z -5, 3.0 m up |
| atap_atang | `anchor_atap_atang` (0, 0.2, -12.5) | gable along z, z -3.2 … +6.4 around the anchor (runs into the main back slope); eaves at x ±3.2 from the back end to the back wall line; ridge at x 0, 2.2 m up |
| atap_usei_kiri / _kanan | `anchor_atap_usei_kiri` / `_kanan` (∓11.425, 0.2, 0.1) | gable along x, x ±3.925 around the anchor (-15.35 … -7.5 / 7.5 … 15.35); back eave at the anchor (z 0), front eave z +7.3; ridge at z +3.65, 2.0 m up |
| atap_usei_tengah | `anchor_atap_usei_tengah` (0, 0.7, 0.1) | same profile, x ±7.8; back slope extended until it lands on the main roof |

All frame members stay under those surfaces, so a roof that follows them touches the frame
without cutting it. Roof-vs-frame contact is listed in `allowOverlap` (bounding boxes of sloped
pieces always intersect).

## 2b. Hotspots

`public/data/hotspot-<area>.json`:

```json
{
  "area": "eksterior",
  "hotspots": [
    { "id": "tangga-kiri", "title": "Tangga kiri", "description": "…", "position": [-13.75, 1.2, 8.2] }
  ]
}
```

`position` is in world metres. The viewer shows each hotspot as a coloured marker (one colour
per area); click it in orbit mode to read the text.

## 3. Node naming

| Prefix | Meaning |
|---|---|
| `anchor_*` | Empty node. Its position + rotation is an attachment point. |
| `anchor_ground*` | Anchor that must end up exactly on the ground (world y = 0 ± 1 cm). Checked automatically. |
| `col_*` | Invisible collision box (axis-aligned box mesh). Hidden by the viewer, used for walking. |
| anything else | Visible mesh. |

The overlap check works on each mesh's bounding box. Never merge parts that enclose a
space (for example all four walls) into one mesh: its box would swallow everything inside
and report false overlaps. One mesh per wall, rail or panel run.

Anchors are matched by exact name. Anchor and collider names survive into the area models. A wildcard such as `anchor_tiang_*` in the manifest
creates one instance per matching anchor. An instance may list `hide`: top-level nodes of its
component that the model build leaves out (the usei front posts hide the brackets that would
point out of the house: `tiang_penyangga_siku_pz` / `_nz`, and at the corners also the outward
`_px` / `_nx`).

## 4. Anchors per component

All coordinates are in the component's own local space.

| Component | Local origin | Anchors |
|---|---|---|
| tanah | world origin | `anchor_house` (0, 0, 0) |
| lantai | floor-top centre, front wall line | `anchor_base` (0, -1.8, 0) · pillar tops at y = -0.2: 73 pillars on a grid (13 × 5 at x = -15 … 15 step 2.5, z = -10, -5, 0, 3.35 and the front row z = 6.7, so the usei has three evenly spaced rows: 0, 3.35, 6.7, plus atang 3 × 2 at x = -2.5, 0, 2.5, z = -12.5, -15; plan in `docs/design/denah-tiang-kolong.png`). Pillars on the outline get carved figures, named by side: `anchor_ukir_depan_00…12` (front row z 6.7, facing +z), `anchor_ukir_belakang_00…14` (z -10 except x 0, and the atang back z -15; facing -z), `anchor_ukir_kiri_00…03` (x -15 and the atang's x -2.5; facing -x), `anchor_ukir_kanan_00…03` (x 15 and the atang's x 2.5; facing +x). Corners belong to the front or back row. The other 35 are plain: `anchor_tiang_00…34`. The manifest turns each side's figures with `rotationY` (0 / 180 / -90 / 90); the figure's face is its local +z · `anchor_dinding` (0, 0, 0) · `anchor_pagar` (0, 0, 7) · `anchor_interior` (0, 0, 0) · `anchor_penyangga_dalam_01…04` (x = -11, ±2.5, 11, z -5) and `anchor_penyangga_usei_01…04` (x = -12.5, -5, 5, 12.5, z 3.35) and `anchor_penyangga_depan_02…07` (x = ±2.5, ±7.5, ±12.5, z 6.7) with `anchor_penyangga_ujung_kiri` / `_kanan` (x ∓15, z 6.7), on the deck top over a pillar · `anchor_tangga_kiri` (-13.75, 0, 7) · `anchor_tangga_kanan` (13.75, 0, 7) |
| tiang | bottom centre | `anchor_ground` (0, 0, 0) · `anchor_top` (0, 1.6, 0); radius ≤ 0.2 |
| tiang_ukir | bottom centre | `anchor_ground` (0, 0, 0) · `anchor_top` (0, 1.6, 0); radius ≤ 0.28, faces +Z |
| dinding_luar | base centre of the front wall (floor top) | `anchor_base` (0, 0, 0) · `anchor_rangka` (0, 3.0, 0) wall top |
| pagar | front-edge base centre | `anchor_base` (0, 0, 0) |
| tangga | top landing, front edge of deck | `anchor_top` (0, 0, 0) · `anchor_ground` (0, -1.8, 2.28) foot of stair · `anchor_patung_kiri` / `anchor_patung_kanan` (∓1.8, -1.8, 1.9) |
| rangka | front wall-top centre | `anchor_base` (0, 0, 0) · `anchor_atap` (0, 0.2, 0) · `anchor_atap_atang` (0, 0.2, -12.5) · `anchor_atap_usei_kiri` (-11.425, 0.2, 0.1) · `anchor_atap_usei_tengah` (0, 0.7, 0.1) · `anchor_atap_usei_kanan` (11.425, 0.2, 0.1) |
| atap | main roof eave line centre | `anchor_base` (0, 0, 0) |
| atap_atang | atang roof centre | `anchor_base` (0, 0, 0) |
| atap_usei_sisi / atap_usei_tengah | back eave centre | `anchor_base` (0, 0, 0) |
| patung | bottom centre | `anchor_ground` (0, 0, 0) |
| dinding_dalam | same as dinding_luar | `anchor_base` (0, 0, 0) |
| tiang_penyangga | bottom centre (deck top) | `anchor_base` (0, 0, 0) · `anchor_top` (0, 3.0, 0) |

A child is placed so that its anchor coincides exactly (position and rotation) with the
parent's anchor:

```
childWorld = parentWorld × parentAnchor × rotY(attach.rotationY) × inverse(childAnchor)
```

## 5. Key dimensions (world space)

| Part | Extent |
|---|---|
| Deck | x ±15.25 (corner carved pillars stay under it), y 1.6 … 1.8, z -10.2 … 7.0; atang deck x ±2.7, z -15.2 … -10.2. A timber floor (`tools/generate/eksterior-kolong.mjs`): main beams (`lantai_gelagar_00…06`, 0.16 wide, y 1.6 … 1.72) on all 7 pillar rows (z -15, -12.5, -10, -5, 0, 3.35, 6.7) on the pillar tops; joists (`lantai_balok`, 0.08 wide, y 1.72 … 1.77) along z every 0.5 m (x -15 … 15; the atang x -2.5 … 2.5); a doubled joist (0.16 wide) under each inner wall, x ±7 (`lantai_balok_dinding_kiri` / `_kanan`); floor boards y 1.77 … 1.8 over the whole outline (`lantai_papan`, `lantai_papan_atang`); a 4 cm rim board y 1.6 … 1.77 round the edge (`lantai_lis`). Walking uses `col_lantai` / `col_lantai_atang_0` (one box per deck area, y 1.6 … 1.8). Ground shade `kolong_bayangan`: a flat transparent plane at y 0.01, x ±16.85, z -16.8 … 8.6 |
| Pillars | 84 (71 plain + 13 carved on the front row), from y 0 to 1.6 |
| Walls (outer) | x ±15.06, y 1.8 … 4.8 (3 m high), z -10.06 … 0.1; atang x ±2.56, z -15.06 … -10.06 |
| Inner walls | `dinding_dalam` at x = ±7 (z -10 … 0, y 1.8 … 4.8), each with a 0.85 m opening at z = -5 |
| Openings | doors at x = ±6.25 in the front wall (0.85 × 1.8); the middle of the front wall (facing the usei) is closed; doorway x = 0 into the atang. No windows. Door leaves (`pintu_depan_kiri` / `_kanan`, `pintu_atang`): four vertical planks (4 / 3.4 cm), two ledges and a brace, 0.83 × 1.78 m, standing open 100° inward (-z: into the house; the atang door into the atang), hinged on the jamb nearer the inner wall (front) and on the -x jamb (atang); each has a thin collider `col_pintu_*` round the open leaf; about 0.8 m of each doorway stays free |
| Support posts | one asset (`tiang_penyangga`), plain wood, every carving modelled in 3D, after the joglo references `docs/design/referensi-umpak-joglo.png` (preview `pratinjau-tiang-penyangga.png`), y 1.8 … 4.8: umpak 0.42 m (plinth with a leaf frieze, a bulging rounded-square body, three stepped mouldings; 0.54 m wide); carved foot up to 1.2 m, level with the railing panel (sleeve 0.26 m with a pointed panel on each face: rim, central flower, stem, two tiers of paired scrolls, leaves, crown; the relief stands ~4 cm proud of the mahoni ground and is cut in the lighter jati (`Kayu_Lantai`), so it reads by colour as well as depth, day and night, and it casts shadows); straight plain square shaft 0.22 m; neck and bearing plate; four plain polished curved brackets (nodes `tiang_penyangga_siku_px/_nx/_pz/_nz`, one shared mesh turned per side; preview `pratinjau-siku.png`), 16 cm thick: a 12 cm arm under the beam, a 10 cm curved band from the shaft up to the arm with an open sliver between them, a 10 × 26 cm hanging tip with a rounded end, all edges rounded; reach 0.78 m, 0.6 m deep. Lamp hooks `anchor_lampu_px` / `_nx` at the bottom of the left and right tips (±0.73, 2.74, 0). Placed: 2 in the tilong (x ±2.5) and 1 in the middle of each dalam amin (x ±11), all at z = -5 (4 brackets); 4 in the usei at z = 3.35 (the middle row), x = -12.5, -5, 5, 12.5 (4 brackets); 8 on the usei front row at z = 6.7, x = ±15, ±12.5, ±7.5, ±2.5 (brackets along x only; the corner posts only the inward one). Every post stands over a deck pillar. The usei railing follows the post profile: bottom rail into the umpak, panel into the carved foot, top rail into the shaft |
| Lamps (lampu) | hanging lantern, design B (`docs/design/rancangan-lampu-gantung.png`): hexagonal, Ø 0.43 m, 0.56 m from hook to tassel, mahoni wood with pierced panels around a glowing emissive core (`Lampu_Cahaya`, KHR_materials_emissive_strength). 16 hang from the left/right bracket tips of the 4-bracket posts (tilong, dalam amin, middle usei row); the atang has no posts, so one hangs from a 26 cm cord under its middle tie beam (z -12.5), at the same hook height (world y 4.54). Lowest point 2.18 m above the deck. One collider box round each lantern (`col_lampu`). `anchor_cahaya` (lamp centre) is where the viewer puts a warm point light (38 cd at night, 5 cd by day, 7 m); the lamps in the tilong and dalam amin cast shadows, the usei and atang lamps do not. Lanterns themselves cast no shadow. `lampu_*`/`tiang_penyangga_*` is an allowed overlap (the lantern hangs inside the bracket's bounding box, under its open curve) |
| Roof frame | wall plates y 4.8 … 5.0; kuda-kuda every 2.5 m; two purlins per slope, no common rafters; main ridge at z -5, atang ridge along z, usei ridges at z 3.85; usei tengah frame raised 0.5 m |
| Usei (veranda) | z 0 … 7; 8 support posts (`tiang_penyangga_depan_*`) at z 6.7, x ±15, ±12.5, ±7.5, ±2.5, y 1.8 … 4.8. Railing 1.3 m high (1.08 + 20 %, rounded): bottom rail 0 … 0.1, railing wall with motif tiles 0.1 … 1.2, top rail 1.2 … 1.3, post caps to 1.36 (y up to 3.16) stands on the post line z 6.7 and runs from post to post (rail ends butt into the posts; `pagar`/`tiang_penyangga_depan_*` is an allowed overlap). Each stair bay has an opening between two newel posts at stair x ± 0.73. Side railings on x = ±15 from the front wall face (z 0.1, end post against the wall) to the corner post, with a middle post over the middle pillar row (z 3.35) |
| Stairs | 1.3 × 2.28 m (floor plan), at the front corners x = ±13.75 (midway between deck pillars), from deck edge z = 7 out to z 9.28, top at y 1.8, foot at y 0. 9 steps (rise 0.18, run 0.253). Visible geometry within x ±0.85 of the stair centre. Handrails (x ± 0.73) start inside the railing's newel posts and end on a foot post on the ground; their posts are lapped onto the log stringers. Log feet are set up to 0.25 m into the ground (allowed overlap) |
| Statues (placeholder) | 0.7 × 5.3 × 0.7, on the ground beside each stair at x = -15.55, -11.95, 11.95, 15.55, centred on z 8.9 |
| Roofs (placeholder) | atap x ±15.9, y 5.0 … 8.15, z -10.13 … 0.1; atap_atang x ±3.2, y 5.0 … 7.2, z -15.8 … -6.1 (front part under the main roof); atap_usei kiri/kanan x -15.35 … -7.5 / 7.5 … 15.35, y 5.0 … 7.1; tengah x ±7.8, y 5.26 … 7.6 (back edge on the main roof); usei z 0.1 … 7.4 |

Doorways are exactly 1.8 m high, so the walking player is 1.7 m tall (eye 1.6 m).

### Railing motif (pagar)

The usei railing is a solid wall (0.04 m thick, 0.1 … 1.2 m, dark wood) between its rails, and the carved motif is
stuck on **both faces** of it, so it shows from the stairs and from the veranda. The motif is the SketchUp model
delivered as `parts/eksterior/raw/pagar-motif.glb`: a framed 1 × 1 m tile in grey (frame and spirals), yellow,
red and green, 5 cm thick, 194 861 triangles, 17.8 MB. That is far too heavy to repeat 64 times, so
`tools/lib/motif-trace.mjs` (run by `npm run gen:eksterior`) turns it into a light asset without changing the design:
it finds the plate's thin axis itself, paints the front layer into a 1.5 mm bitmap per colour (nearer layers win),
traces and simplifies the outlines (`MOTIF.eps` = 1.5 px = 2.3 mm) and extrudes them again into a 2 cm tile, one
geometry per colour: about 3 500 triangles in all. Colours that differ by less than 0.1 are one colour; a colour
covering less than 1 cm² is dropped; the thin black layer behind the colours is dropped.

The geometry is written once in `pagar.glb`; the 64 tiles are nodes that share it (GPU-instanced in the viewer, no
shadow of their own). Each run of the railing is divided into whole tiles that fill the wall height (scale 0.99 …
1.11); a run shorter than about half a tile (the four 0.3 m runs beside the stairs) stays a plain wall. Tiles have no
back cap (it sits against the wall); `MOTIF.twoSided` keeps it for a free-standing plate.

If the tile comes out upside down set `MOTIF.flip = true` in `tools/lib/motif-trace.mjs` and run `npm run gen`
(a plate thin in z has its top at +y; one thin in y, lying flat after a SketchUp Y-up export, at -z). Replace the source
file and rerun `npm run gen` to change the motif; colours get their names from their hue (`abu`, `merah`, `hijau`,
`emas`, `putih`, `biru`).

### Viewer lighting and performance

HUD options: **Night** (dark sky, dim blue moon, exposure 1.3), **Lamps on** (lamp lights and glowing cores),
**Lamp shadows**. URL options for demos and screenshots: `?night`, `?placeholders=0`, `?lamps=0`,
`?lampshadows=0`, `?shadowzones=tilong,amin`, `?cam=x,y,z&look=x,y,z`. Lamps light at full strength (38 cd per lantern)
at night only; by day they keep a faint glow (5 cd).

Every lantern glows (emissive core) and has its **own light**: 18 point lights, each a child of its lantern's
`anchor_cahaya` node (the light sits in the lantern and follows it when the lantern is moved), 38 cd at night, 5 cd by
day, fading to 0 at 7 m. Every lantern of a closed room (tilong, amin, atang; 9 in all) casts a static shadow map, the
open usei's do not (`LAMP.allShadows`, `LAMP.shadowZones`). Lighting and shadows do not depend on where the visitor
is: nothing is switched on or off by distance. The costly part is the 9 point-light shadow maps (6 depth renders each
whenever one is redrawn, and 9 more texture reads per pixel), so if frames get slow the governor first switches to the pool below, then drops lamp shadows, then lowers the resolution.
Cheaper tier, used only when the visitor asks (quality "Rendah", `?pool=1`) or when the governor needs it: a **pool** of 4 real lights, 2 with shadows (`src/viewer/lamp-pool.js`), moved
to the lanterns nearest to the visitor (eye in first person and spectator, body in third, orbit target in orbit),
fading out / in (0.35 s) when they change lantern, with hysteresis and a constant light count so shaders are never
recompiled. The lanterns far from the visitor are then not lit (their emissive core still glows). `?merge=1` shares one
light per room half at the centroid of its lanterns (cheapest, not in a lantern). `?pool=0` forces per-lantern lights.
`?matrix=R` benchmarks the modes.
One lantern hangs under the raised middle tie beam of the usei (`anchor_lampu_usei`, x 0, z 3.35). The house is static, so the sun's and
the lamps' shadow maps are rendered once and again only when the visible geometry or the lights change; only the
walk-mode flashlight updates its shadow every frame.

Other things the viewer does to stay fast: the pixel ratio is capped at 1.5 (2x is 78 % more pixels for hardly
any gain), the sun's shadow map is 2048 (3 cm per texel over the house; 4096 would be 64 MB of video memory),
the GPU instancing of repeated meshes (pillars, posts, brackets, lanterns), and **rendering only when something
changed** (orbit camera moving or gliding, any option, a resize; always while walking). A governor
(`src/viewer/perf.js`) watches the time between rendered frames; if the average stays above 33 ms it steps down once
per window: lamp shadows off, then resolution 1x, then 0.75x, and says so in the HUD ("Auto: ..."). `?perf=off`
switches it off.

Measuring: `?bench=N` renders N frames back to back and shows the cost per frame in the HUD (the page's own loop is
stopped while it measures). `?matrix=R` measures six lamp set-ups one after the other in R rounds and reports the
median of each relative to lamps off, so a changing machine load cannot favour one of them. In a headless browser
started with `--virtual-time-budget`, `performance.now()` is fake: add `&clock=http://localhost:5180/` and run `npm run bench:clock`
(`tools/bench-clock.mjs`), a tiny server that returns the real time; its header shows a full command. In software rendering the cost is dominated by pixel work, which is what lights and shadows
add, so the ratios are a fair guide. Measured in the tilong at night (lamps off = 100 %, median of 4 rounds):
old 17 lights 148 %, **old 17 lights + 8 shadow maps 250 %**, new 7 lights 125 %, **new default (7 lights + 2 shadow
maps) 147 %**, new 7 lights + 4 shadow maps 165 %.

## 6. Verification

`npm run check` reads the four area models in `public/model/` (what the app loads) without a
browser and reports:

1. **Missing models** — an area in the manifest without `public/model/<area>.glb`.
2. **Ground contact** — every `anchor_ground*` must land at world y = 0 ± 0.01.
3. **Overlaps** — visible meshes from *different* top-level nodes whose bounding boxes
   interpenetrate by more than 0.01 m. Intentional overlaps go in `allowOverlap` in the
   manifest (patterns match top-level node names).

`npm test` also checks the parts against this contract and that `public/model/` is up to date
with `parts/`. The viewer shows the same report in its panel.

## Wall patterns (Dayak inlay)

The wall textures (`motif_usei`, `motif_dalam`) are replaced by 3D inlay; the walls themselves stay. Source GLBs (one colour, no colours
in the file) in `parts/interior/raw/`, traced by `tools/lib/motif-trace.mjs` and placed by `tools/lib/pola.mjs`
(one shared geometry per pattern; the bands are a 4 mm front-face inlay to save triangles):

- `pattern-dinding.glb` (6.56 x 4.63 m): the usei side of the front wall. Black ground (`#1A1A1A`), gold scrolls (`#FED700`) as solid relief
  (the asset's own 8.8 cm thickness, scaled with the tile), whole tiles fitted to each wall piece between the doors; the piece above a door only gets the ground.
- `pattern-top-down-dinding.glb` (0.79 x 2.71 m): turned on its side as a 0.6 m band along the top and the bottom of every inside
  wall (tilong, dalam amin, atang): black ground (`#1A1A1A`), gold pattern, gold rail (`#FED700`, 3.5 cm) on the inner edge. The middle of
  those walls is the plain wall.
- Colours and sizes: `PALET` and `POLA` in `tools/lib/pola.mjs`. Wall faces take such a pattern through `decor` in `wall()`.

## Where the source files live

Everything for a part is under `parts/<area>/`: the generated parts (`parts/<area>/<part>.glb`, kept compressed by
`npm run compress:parts`) and the files delivered by hand, such as the SketchUp / Sketchfab models the generators trace or
place (`parts/<area>/raw/`: `eksterior/raw/pagar-motif.glb`; `interior/raw/pattern-dinding.glb`,
`pattern-top-down-dinding.glb`, `tameng.glb`, `makser_hudoq.glb`, `mandau.glb`). The raw files may be Draco-compressed or not; the
generators decode them first. `compress:parts` and the build only read the `.glb` files directly in an area folder, so `raw/` is never touched.

## Benches (usei)

`parts/interior/raw/bench.glb` (Sketchfab, 714 triangles) becomes the part `interior/bench.glb` (`tools/generate/bench.mjs`): 1.8 x 0.565 m,
0.81 m high, origin at the footprint centre on the floor, the seat faces the part's +z (the backrest is at -z), one box collider.
Six benches on the deck top, anchored on the lantai (`anchor_bench_kiri_NN`, `_kanan_NN`, `_tengah_NN`, y 0 = deck top):

- along the side railings, back to the railing, facing the middle of the usei: `bench_kiri` (x -14.6, rotationY +90 faces +x) and
  `bench_kanan` (x 14.6, rotationY -90 faces -x); z 1.3 and 4.6, either side of the railing's middle post (z 3.35), clear of the stair landing;
- one row against the front railing, facing the front (+z): `bench_tengah`, two columns at x -1 and 1, z 6.26.

## Furniture of the side rooms (the "tilong")

Each side room (x ±7 … ±15, z 0 … -10; doorway in the inner wall at x ±7, z -5; support post at x ±11, z -5) is furnished from one table,
`tools/generate/tata-ruang.mjs`: `{ part, x, y?, z, yaw }` for the RIGHT room; the left room is generated as its mirror image (x -> -x, yaw -> -yaw).
Each item becomes a lantai anchor `anchor_<part>_<kiri|kanan>_NN`; the manifest places one component per kind on `lantai.anchor_<part>_*`
(a new piece of furniture: a raw model in `parts/interior/raw/`, a line in `tools/generate/perabot.mjs`, a line in `tata-ruang.mjs`, a manifest component and instance).
Parts (`tools/generate/perabot.mjs`): origin at the footprint centre on the floor, front towards +z, one box collider (none for the mat),
only a 512 px colour texture (no normal / roughness maps), the small pieces cast no shadow. Two or more copies of a part are one GPU-instanced draw.

| Part | Size (m) | Per room |
|---|---|---|
| `single_bed` | 1.32 x 2.2, 0.72 high | 6: three head to the outer wall (x 13.75, z -0.95, -2.52, -4.09), three head to the back wall (x 10.3, 11.9, 13.5, z -8.75) |
| `camp_bed` | 1.04 x 2.07 | 2, head to the back wall by the doorway wall (x 7.75, 8.9) |
| `cabinet` | 1.95 x 0.59, 2.0 high | 3: two on the doorway wall in front of the door (x 7.49, z -1.15, -3.25), one on the outer wall (x 14.56, z -6.2) |
| `chest` | 1.2 x 0.64, 0.82 high | 2: on the doorway wall behind the door (x 7.51, z -6.25), by the front wall beside the beds (x 12, z -0.47) |
| `mat` / `table` | 3.0 x 1.8 / desk 2.0 x 1.0, 0.78 high | 1 each, the desk on the mat (mat z -2.25, desk x 10.2, z -2.5), drawers towards the chair |
| `chair` | 0.56 x 0.55, 1.17 high | 1 at the desk (x 10.2, z -1.72), on the mat, facing the desk |

The aisle from the doorway to the post (z -4.4 … -5.6) and a 1.5 m walk between the beds' feet and the post stay clear (a test checks the aisle).
`?noroof` hides the roofs to look into the rooms from above. `?noload` skips the loading screen. `?touch=1` shows the touch controls on a desktop.

Touch screens (`src/ui/touch.js`, built when `pointer: coarse` or `?touch=1`): walk mode has no pointer lock; a stick (move, pushed to the rim runs), Lompat (jump, "up" for the spectator), Lari (run toggle) and a one-finger drag on the 3D view (look). The mode chip in the bar is a button (also F). The info card is a bottom sheet at 520 px wide or less (moving the stick closes it). Visitor bar buttons: Pandangan awal (orbit only, R), Bantuan (H, shows the help line again), Layar penuh (G, only where the browser allows it). While walking, the room chip (top right, `src/ui/rooms.js`) names the room, "Klik layar untuk mulai berjalan" shows until the mouse is captured, Esc opens the settings with a "Jalan dijeda" note, and a notice appears at the bottom when the quality governor lowers quality. On a phone the perspective button shows only the current one (tap = next). Pins do not show under the bar, the help line or the room chip. Hotspots can carry `fakta`, `fungsi`, `makna`, `bagian`, `penempatan`, `sumber`, `draft` (the full panel shows them like a collection piece). Mini-map (`src/ui/minimap.js`, plan in `ROOM_RECTS` of `rooms.js`, setting "Denah kecil", key M): the floor plan with the visitor's room lit and an arrow for position and heading. Room texts (usei, dalam amin, tilong, atang) are in the hotspot JSONs with sources (`sumber`); the atang text is still marked `draft` (its shared-kitchen detail comes from a source seen only in search results). Names: the visitor's "dalam amin" is the middle room and the two "tilong" the sides; the source journal calls the bedrooms "tilung" inside the "dalem amin". Keyboard flow was run over CDP (Tab order, Enter on a pin focuses the card, Esc returns focus, H, I, F, M, V). Pin titles that would overlap another title or pin are dropped (`placeLabels` in `items.js`); a pin behind a wall or roof has a dashed ring.

Loading screen: markup and critical CSS are in `index.html` (so it shows before the bundle), driven by `src/ui/loading.js` (`set(fraction, label)`, `done()`): the shield logo (`public/favicon.svg`) fills from the bottom as the stages of `load()` complete (model download 0-55 %, assembly, shaders, warm-up frame); it fades out after the first real frame, at least 0.6 s after the page opened.

The middle room (the "dalam amin") is a small museum. 7 `display_table` pieces (0.74 x 0.43 m, 0.85 m high: the raw model scaled up 20 %), all 1.24 m apart (a 0.5 m gap):
one row of 3 exactly between the two support posts (x -1.24, 0, 1.24, z -5) and 4 against the front wall (the wall to the usei, z -0.37, facing the room) in two pairs
(x -4.14, -2.9 and 2.9, 4.14: moved in from the doors at x ±6.25, 1.2 m clear). `TATA_TENGAH` in `tools/generate/tata-ruang.mjs`, anchors `anchor_<part>_tengah_NN`.

The collection (`tools/generate/koleksi.mjs`, raw models in `parts/interior/raw/display/`, photogrammetry scans of 0.5-1 M triangles simplified to 2-10 k with a 512 px colour and normal map):
- wall tables: the left pair (x increasing) `gucci` (jar) and `engge`, the right pair the same mirrored (`engge`, `gucci`);
- middle tables, free placement: `ambinan`, `skull` (carved skull) and `set_tato`, the tattoo set as ONE part (stamp board, three ink pots, needles) on one table;
- the wall between the two pairs of tables, symmetric about x 0: `tameng_dinding` (shield, 1.2 m) at x ±2.0, `mandau_kiri` / `mandau_kanan` (mirror images, leaning outwards) at x ∓1.0, `topeng_hudoq` at x 0, hung at y 1.0 … 2.2 between the two pattern bands.
- the back corners: a `gong` (1.58 x 1.74 m, on its frame) at x ±5.95, z -9.5, and on each partition wall (x ±7, the dalam amin side) beside the gong's corner a `sapek` (`sapek_kanan` / `sapek_kiri`, mirror images) hung horizontally at y 1.35, z -7.4, face to the room, the neck towards the gong;
- the back wall of the dalam amin (the wall to the atang, doorway at x 0; pieces at z -9.92 facing the room): on each side of the doorway a `mandau` (x ±1.6, the one nearest the door, leaning its top towards it),
  a `topeng_hudoq` mask (x ±2.8) and a `paddle` (x ±4.0, 1.65 m, hung upright with the blade down; its principal axes found by PCA, double-sided: the blade is a single sheet), mirrored about x 0.
- the usei side of the front wall: a `gong` on each side of the middle piece, in the pattern tile between the door (x ±5.82) and the shield (x ±1.94): x ±3.88, z 0.62, 1.1 m from the door and 0.8 m from the shield and two `sapek_rebah` lying on the floor in front of the middle of the wall
- walking: every piece standing on the floor has colliders that follow its shape (`col_<part>_NN`, up to 12 boxes made by `tools/lib/shape-collider.mjs`: the triangles are sampled into x/z columns, the heights merged into runs, equal runs merged into rectangles, so the frame of a bed, its mattress and its headboard are separate boxes and a visitor stands at the real height; `?colliders` shows them): the furniture (beds, cabinets, chests, desk, chair, display tables), the benches, the gongs, and the lying sapeks (one box at least 0.4 m high, so a visitor does not step onto them). Table-top pieces (`gucci`, `engge`, `ambinan`, `skull`, `set_tato`), wall hangings and the `mat` have none (they sit on a table or the wall, or are walked over).
  (x ±1, z 1.05, end to end, necks outwards: the second is the first turned 180°), a good metre out from the wall so a person can walk between them (`TATA_USEI`, anchors `anchor_<part>_usei_NN`);
- on each partition wall (x ±7, the dalam amin side), in front of the segment towards the usei (z -2.4), one `tameng_dinding` shield.

## Collection info panel

The pieces on display (every component in `tools/generate/koleksi.mjs`) show their info in a side panel: in orbit mode click the piece; in walk mode look at it
(the crosshair) from within 3 m, a hint "E: lihat info …" appears, press E (E or Escape closes it). The text is in `public/data/koleksi.json`: `items` by key
(`judul`, `kategori`, `asal`, `ringkasan`, `fungsi`, `makna`, `bagian: [{ nama, arti }]` under the heading `bagianJudul`, `fakta: [{ label, isi }]`, `penempatan`, `sumber: [{ judul, url? }]`, `draft`), `alias` maps several components to one entry (the two
mandau variants, the three sapek variants, the hung tameng). `draft: true` marks text still to be checked and completed (the panel says so). The texts are written from the
sources listed with each entry (rewritten, not copied); a finished entry (`draft: false`) must name its sources (a test checks it). A piece is found with a ray against its box (the part's mesh bounds times the instance matrix, `src/viewer/koleksi.js`), so GPU
instancing does not matter. `?koleksi=<instance id>` opens a panel at start (e.g. `?koleksi=tameng_dinding_tengah_01`). The mandau and the hudoq mask above each front door are part of the wall, not instances: the viewer finds them by their group names (`hudoq_<k>`, `mandau_<k>_kiri|kanan`, `assemble.js` `decor`) and gives them the `mandau` / `topeng_hudoq` entries; they have colliders that follow their shape (`pola.mjs`).

## Collection info panel

The pieces on display (every component in `tools/generate/koleksi.mjs`) show their info in a side panel: in orbit mode click the piece; in walk mode look at it
(the crosshair) from within 3 m, a hint "E: lihat info …" appears, press E (E or Escape closes it). The text is in `public/data/koleksi.json`: `items` by key
(`judul`, `kategori`, `asal`, `ringkasan`, `fungsi`, `makna`, `bagian: [{ nama, arti }]` under the heading `bagianJudul`, `fakta: [{ label, isi }]`, `penempatan`, `sumber: [{ judul, url? }]`, `draft`), `alias` maps several components to one entry (the two
mandau variants, the three sapek variants, the hung tameng). `draft: true` marks text still to be checked and completed (the panel says so). The texts are written from the
sources listed with each entry (rewritten, not copied); a finished entry (`draft: false`) must name its sources (a test checks it). A piece is found with a ray against its box (the part's mesh bounds times the instance matrix, `src/viewer/koleksi.js`), so GPU
instancing does not matter. `?koleksi=<instance id>` opens a panel at start (e.g. `?koleksi=tameng_dinding_tengah_01`). The mandau and the hudoq mask above each front door are part of the wall, not instances: the viewer finds them by their group names (`hudoq_<k>`, `mandau_<k>_kiri|kanan`, `assemble.js` `decor`) and gives them the `mandau` / `topeng_hudoq` entries; they have colliders that follow their shape (`pola.mjs`).
