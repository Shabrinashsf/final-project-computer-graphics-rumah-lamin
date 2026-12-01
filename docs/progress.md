# Progress

Last updated: 2026-12-01. Status per area; see [contract.md](contract.md) for the rules every
part follows.

## Overall

- 151 instances assemble with no ground-contact errors and no overlaps (`npm run check`).
- 140 tests pass (`npm test`).
- The viewer runs with orbit and walk mode, a debug panel and hotspots.

## Exterior & kolong (Ican)

Done:

- Every exterior part is generated from source (`tools/generate/eksterior*.mjs`); the floor plan
  ([design/denah-rumah-lamin.png](design/denah-rumah-lamin.png)) is applied: 3 m walls, stairs
  1.3 × 2.28 m at the two front corners, two front doors into the dalam amin.
- **Kolong**: carved figure pillars on the whole outline, plain posts inside, every pillar row
  carrying a gelagar; joists every 0.5 m (doubled under the inner walls), floor boards and a rim
  board; a soft ground shade under the house.
- **Usei**: railing on the post line, held by the support posts, with the traced Dayak motif in
  earthy pigments; log stairs whose handrails start in the railing's newel posts.
- **Doors**: plank door leaves in both front doors and the atang doorway, standing open.
- **Hotspots**: six real entries (stairs, carved pillars, kolong, usei, railing, front wall).
- **Look**: natural sky with clouds, sky ambient light, horizon haze, AgX tone mapping; deck and
  stair wood toned from orange to weathered brown.

Open structural issues: [audit-structure.md](audit-structure.md). Exterior ones left are only
polish (S11 deck ledge, S13 stair clearance). Performance: [optimization.md](optimization.md).

Next:

1. O1: the railing motif is 167 k drawn triangles: simplify the trace or bake it into a texture.
2. O2: a lighter level of detail for the 42 carved pillars beyond ~15 m.
3. Outer walls (`Kayu_Dinding`): a normal map and a lighter tone, they read almost black from outside.
4. Open question for the team: who owns the front sign (plang, reference images 1–2)?

## Interior & app foundation (Shab)

Inner walls, support posts (one `tiang_penyangga` asset, in the house and the usei), hanging lanterns with their lights (17, `lampu`) and the roof frame (rangka) are generated; the viewer,
hotspots and per-area model build are in place.

## Roof & ornaments (Aqil)

All five roofs (main, atang, three usei roofs) sit on the roof frame and now use Aqil's
textures: wooden shingles on the slopes, motif on the gable ends, lisplang boards along the
eaves and rakes, and cut-out ornaments on the ridges (centre and both ends of the main roof,
small ones on the usei roofs, one on the atang). They are still generated placeholders
(`tools/generate/placeholders.mjs`). Open for Aqil: `ornamen_kecil` has straight cut edges in
the source art (redraw to fix); final roof geometry.

## Statues, props & environment (Najib)

The ground is delivered. Four whitebox statue placeholders stand beside the two stairs
(`parts/props/patung.glb`); the real Blontang statues, environment and audio are still to come.
