# Optimization review — exterior and structure

Date: 2026-12-01. Measured on the built area models in `public/model/` (Draco + WebP), counting
every instance (what the GPU actually draws). Draw calls are already low (GPU instancing: 680
meshes in about 20 draw calls), so the remaining cost is **triangles** and **texture memory**.

## Where the triangles go

| Area | Drawn triangles | Biggest components |
|---|---|---|
| eksterior | 446 k | pagar 167 k, dinding_luar 160 k, tiang_ukir 113 k, tiang 5 k, tangga 1 k |
| atap | 394 k | atap 206 k, atap_usei_tengah 75 k, atap_usei_sisi 69 k, atap_atang 43 k |
| interior | 300 k | tiang_penyangga 209 k, lampu 44 k, dinding_dalam 24 k, bench 19 k |
| props | < 1 k | placeholders |
| **total** | **≈ 1.14 M** | |

For comparison, the whole structural shell (deck, plain pillars, stairs, frame) is under 20 k.
Almost all of the cost is decoration.

## Findings (exterior — owner Ican)

| # | Gain | Finding | Suggestion |
|---|---|---|---|
| O1 | High (≈ 165 k tris) | The railing motif (`pagar`) is traced 3D geometry: every tile is a few thousand triangles, stuck on both faces of every railing run. From the yard or the veranda it reads like a flat painted panel. | Either simplify the trace (`tools/lib/motif-trace.mjs`, larger tolerance / fewer curve segments), or bake the motif into a colour + normal map on a flat panel (2 triangles per panel face). The bake keeps the look at walking distance. |
| O2 | Medium (≈ 80 k tris) | The 42 carved figure pillars (`tiang_ukir`) are 2.7 k triangles each, but most are only seen from 10 m or more. | A second, simpler level of detail (about 600 triangles) used beyond ~15 m. With instancing this needs one extra instanced mesh per level. |
| O3 | Medium (≈ 0.6 MB download) | `dinding_luar` carries the interior wall decorations (tameng, hudoq mask, mandau). Their textures (colour + normal + metal/roughness, 1024 px each, ≈ 1.1 MB) end up in the exterior model, although they belong to the interior. | Move the decorations to an interior part (`interior` area), and use 512 px textures for the small items (mandau). |
| O4 | Small | Identical materials are repeated once per source part (`Kayu_Tiang` ×3, `Kayu_Dinding` ×3, `Kayu_Lantai` ×2, `Collider` ×6 in `eksterior.glb`). | Run gltf-transform `dedup()` in the model build (`tools/lib/glb-compress.mjs`). |
| O5 | Small | The 3D wall patterns (`pola_dinding`) on the front wall are about 5.8 k triangles per panel. | Fine for now; same bake option as O1 if the frame rate is tight. |

## Findings (structure, other owners)

| # | Owner | Gain | Finding | Suggestion |
|---|---|---|---|---|
| O6 | Aqil | High (≈ 100 k tris) | `atap_balok_tepi_dan_bubungan` (edge boards and ridge of the main roof) alone is 100 k triangles, more than the whole exterior structure. | Simplify with meshoptimizer (already a dev dependency) or rebuild the bevels with fewer segments. |
| O7 | Aqil | Medium | Each shingle colour layer of the main roof is 26 k triangles (4 layers). | Merge the four colour layers into one mesh with a vertex colour or a texture atlas; fewer triangles per shingle. |
| O8 | Shab | High (≈ 120 k tris) | The carved foot of the support post (`tiang_penyangga_kaki_ukir`) is 6.8 k triangles, drawn 18 times (123 k). | Same as O2: a simpler level of detail beyond ~15 m, or a lighter carving. |

## Already good

- GPU instancing, merged lamp lights, static shadow maps, render-on-demand and the frame governor
  (Shab) keep the per-frame overhead low.
- Draco + WebP compression: the four area models are about 5.8 MB in total instead of about 50 MB.
- The exterior structural parts themselves (deck, pillars, stairs) are cheap.

## Suggested order

1. O1: largest single saving, in the exterior.
2. O6 + O8: the other two big ones (roof and support posts), to agree with Aqil and Shab.
3. O2, O3, O4 when there is time.
