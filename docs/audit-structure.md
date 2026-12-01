# Structural audit — exterior and structure

Date: 2026-11-29. Scope: everything that carries or meets something else (deck, pillars, walls,
posts, railing, stairs, roof frame, roofs). Nothing in this log has been fixed yet.

How it was found: the built models in `public/model/` were measured (world bounding boxes of every
visible mesh), parts that should line up were compared (pillar grid vs posts, walls, frame and roof
extents), every visible mesh was checked for something under it, and the overlaps hidden by
`allowOverlap` were listed. Renders from the previous fixes were used to confirm.

Already fixed before this audit (for reference): roofs crossing in front of the front wall, stair
handrails hanging, railing not held by the usei posts (commits `5a24c4f`, `e17b36c`).

Result of the automated pass: no visible mesh is floating (every one rests on another part or on
the ground), and `npm run check` reports no overlaps. The findings below are alignment and
support problems that a bounding-box check cannot see.

## Findings

Severity: **High** = structurally wrong and visible, **Medium** = wrong but hard to notice or
cosmetic at a joint, **Low** = polish or a placeholder that will be replaced.

| # | Severity | Area (owner) | Finding | Evidence | Likely fix |
|---|---|---|---|---|---|
| S1 | ✅ Fixed | Exterior (Ican) | The 13 usei posts do not stand over the deck pillars below them. The posts and the railing are on z 6.7, the front pillar row is on z 6.8. | `tiang_usei` posts: max offset to the nearest deck pillar 0.100 m; front pillars (`anchor_ukir_*`) at z 6.8 | Move the front pillar row to z 6.7 (or the usei post line to 6.8) so post, railing and pillar share one line |
| S2 | ✅ Fixed | Exterior (Ican) | Carved front pillars stick out past the deck edge. | `tiang_ukir` z 6.56 … 7.04 vs deck edge z 7.00; corner pillar x -15.24 vs deck edge -15.20 (4 cm each) | Follows from S1; moving the row to 6.7 fixes the front. Corner pillars: shrink the pedestal or widen the deck by 5 cm |
| S3 | High | Roof frame (Shab) + roofs (Aqil) | The main roof skin runs 0.8 m past the gable walls, but the last rafters stop at the walls. The purlins reach only 0.1 m past the walls and the ridge beam 0.3 m, so about 0.5–0.7 m of shingles at each gable end has nothing under it. | roof `atap_gable_sirap` x ±15.80, `atap_kayu` ±15.90; `rangka_kasau` ±15.03, `rangka_gording` ±15.30 | Add outriggers/purlin ends and a barge rafter at x ±15.8, or reduce the gable overhang to what the frame carries |
| S4 | High (deck side ✅) | Interior (Shab) + deck (Ican) | The inner walls stand at x ±7, between the pillar lines at ±5 and ±7.5. There are no floor beams under them and no beam or plate on top of them; the roof tie beams are at x ±7.5 and ±5. The wall load goes into a 0.2 m slab with nothing under it, and the wall top is not tied to the frame. | `dinding_dalam` centre x ±7.00; pillar x … -7.5, -5 …; tie beams every 2.5 m from x -15 | Either move the inner walls to x ±7.5 (tilong 7.5 m instead of the plan's 8 m) or add a floor beam on x ±7 and a top plate. Keep the floor plan (8 m tilong): beam + plate is the plan-true option |
| S5 | Medium | Roofs (Aqil) | The usei roof gable ends sit 0.45 m back from the main roof gable ends, so the side view shows two different overhangs. | usei kiri/kanan x to ±15.35 (skin) vs main ±15.80 | Give both the same gable overhang, or make the step deliberate (one value in the contract) |
| S6 | Medium | Roofs (Aqil) | The usei kiri/kanan roofs run 0.3 m under the raised tengah roof. Their inner gable end (motif triangle) shows under the tengah from the veranda. | kiri x -15.35 … -7.50, tengah x -7.80 … 7.80 | Stop kiri/kanan at x ±7.8 with no gable triangle on the inner end, or close the step with a vertical board under the tengah eave |
| S7 | Medium | Usei roof frame (Shab) | The usei frame has rafters only up to x ±15.03, while the usei roof skin reaches ±15.35 … ±15.45 (same problem as S3, smaller). | `rangka_usei_kasau` ±15.03 vs `atap_usei_sisi_kayu` ±15.45 | Same fix as S3 |
| S8 | Medium | Roofs (Aqil) | The main roof's back fascia board (lisplang) runs straight through the atang junction. It is hidden inside the atang roof but still exists as a board across the valley. | `atap_lisplang` z -10.13 spans x ±15.83, atang roof x ±3.2 | Split the back fascia at x ±3.2 |
| S9 | ✅ Fixed | Deck / kolong (Ican) | The deck is one 0.2 m slab sitting directly on the pillar tops. There are no main beams (gelagar) on the pillar rows and no joists, which is what the walls, posts and stairs would bear on. | `lantai_slab` y 1.6 … 1.8; nothing between pillars (top 1.6) and the slab | Kolong structure task (already on the to-do list): beams on the pillar rows, joists across, slab on top. Fixes the support side of S1/S4 |
| S10 | ✅ Fixed | Exterior (Ican) | Doorways are open holes: the door frames exist, but there are no door leaves. (The pamen matai window has since been removed.) | `dinding_depan_kusen` only on the outside; no door meshes | Door leaves (open position) and an inside window frame |
| S11 | Low | Exterior (Ican) | The deck runs 0.3 m past the railing at the front (z 6.7 … 7.0) and 0.25 m at the sides (x ±15 … ±15.25). It is a narrow ledge outside the railing that nobody can walk on. | railing on z 6.7 / x ±15, deck edge z 7.0 / x ±15.2 | Fine as an eave drip ledge; the front ledge also covers the carved pillars (to z 6.94) |
| S12 | Low | Props (Najib) | The statue placeholders follow the stairs to the corners. The outer statue of each stair stands beyond the house corner (x ±15.55). | `patung_tangga_kiri_kiri` x -15.90 … -15.20 | Decide statue positions when the real statues arrive (anchors on the stairs make this a one-line change) |
| S13 | Low | Stairs (Ican) | The stair log feet are set 0.22 m into the ground, which is allowed and tested. The carved pillars on both sides are 0.22 m from the stair handrails. | `tangga_kayu` y -0.22; pillars at x -15 / -12.5, handrails at -14.48 / -13.02 | No action. Note: if the carved pillars get wider, keep at least 0.1 m clearance |

## Fixed

- **S1** (was High): the front pillar row moved from z 6.8 to z 6.7, the usei post line. Every usei
  post and the railing now stand directly over a pillar. The generator refuses to build if the two
  lines drift apart again, and a test checks it.
- **S2** (was High): with the row on z 6.7 the carved pillars end at z 6.94, inside the deck edge
  (7.0). The deck is 5 cm wider each side (x ±15.25) so the carved corner pillars (radius 0.243) stay
  under it. A test checks that no pillar sticks out past the deck.

- **S9** (was Medium): the deck is a timber floor inside the same 0.2 m (floor top 1.8, pillar tops 1.6, nothing
  else moved): a main beam (gelagar, 0.16 wide, y 1.6 … 1.72) on each of the 7 pillar rows, joists across them every
  0.5 m (y 1.72 … 1.77), floor boards (y 1.77 … 1.8) and a 4 cm rim board round the edge. The ground under the deck
  gets a soft transparent shade decal (`kolong_bayangan`). Tests check that every pillar carries a beam.
- **S4, deck side**: a doubled joist (0.16 wide) runs under each inner wall line x = ±7 over the full depth. Still
  open: the top plate on the inner walls (Shab, roof frame).
- **S10** (was Low): the two front doors and the atang doorway have plank door leaves standing open 100° inward,
  each with a thin collider that leaves about 0.8 m of the doorway free (walk tests through both front doors and
  into the atang). There are no windows any more, so no window frame is needed.

## Not problems (checked)

- Every visible mesh rests on another part or the ground (no floating parts).
- Plain pillars span ground (0) to deck underside (1.6); outer walls, inner walls, interior posts
  and usei posts span deck (1.8) to wall top (4.8); the frame starts at 4.8.
- Support posts (`tiang_penyangga`, one asset: 2 in the tilong, 1 in the middle of each dalam amin, 4 in the middle of the usei, 8 on the usei front row) stand exactly on deck pillars (x ±11 got its own pillar). The front row replaced `tiang_usei`. (Deck pillars: carved figures only on the outline, plain posts inside.)
- Roofs meet at the walls: main eaves on the wall lines, usei/main valley at z 0.1, tengah lands
  on the main roof, atang runs into the main back slope.
- Railing: held by the usei posts, newel posts at the stair openings, side railings from the
  front wall to the corner posts. Stair handrails start in the newels and end on foot posts.
- Roof-vs-frame overlaps reported by the bounding-box scan (up to 3 m) are expected: a sloped
  roof's box always encloses the frame under it. That pair is in `allowOverlap` for that reason.

## Suggested order

1. ~~S1 + S2~~ done.
2. ~~S9 kolong beams~~ done; S4 deck side (doubled joist under the inner walls) done, plate on top with Shab.
3. S3 + S7 frame overhangs (Shab) together with S5/S6/S8 roof trims (Aqil).
4. ~~S10 doors~~ done; S11/S12/S13 as polish.
