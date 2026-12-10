# Rumah Lamin — Computer Graphics Final Project

A Three.js scene of a Dayak Rumah Lamin (long house on stilts). The house is built from
separate parts that snap together at named anchor points, so each team member can work on
their own area and check that it fits.

## Getting started

```bash
npm install
npm run dev        # open the viewer
```

In the viewer: drag to orbit, press **F** to walk (click to lock the mouse, WASD to move,
Shift to run, Space to jump, **L** or the Flashlight button for a flashlight to test lighting
and look for gaps in the structure). The panel toggles placeholders, colliders and anchors and
shows the assembly check.

While walking, **V** (or the FPP / TPP / Spectator buttons) switches the perspective:

| Perspective | View | Keys |
| --- | --- | --- |
| FPP (first person) | the walker's eyes, with a small head bob in step with the gait | WASD, Shift run, Space jump, L flashlight, E info |
| TPP (third person) | behind and above the right shoulder; the mouse orbits the camera around the character, which turns towards where it walks; the camera moves in front of walls and roofs | same as FPP |
| Spectator | a free camera without collision; the character stays where it was | WASD fly, Space / E up, Q / Ctrl down, Shift faster |

The character (`src/walk/character.js`) is a 1.72 m man made of spheres and capsules on a joint
hierarchy, animated procedurally by `src/walk/gait.js` (walk, run, idle, jump and landing; the feet
stay planted because the steps follow the distance actually travelled). Debug URL options for
screenshots: `?walk=fpp|tpp|spectator`, `?at=x,y,z`, `?view=yaw,pitch` (degrees),
`?pose=idle|walk,<phase>|run,<phase>|jump,<s>|fall,<s>|land,<s>|crouch,<s>`, `?face=deg`, `?fly=x,y,z`
(documented in `src/viewer/url-options.js`).

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the viewer (Vite) |
| `npm run build` | Production build into `dist/` |
| `npm run gen` | Regenerate all generated parts, then rebuild the area models |
| `npm run gen:eksterior` / `gen:interior` / `gen:placeholder` | Regenerate one group of parts |
| `npm run build:models` | Snap the parts together and write `public/model/<area>.glb` |
| `npm run check` | Check the area models: ground contact and overlaps |
| `npm test` | Unit and integration tests |

After changing anything in `parts/` or `tools/generate/`, run `npm run gen` (or
`npm run build:models`) and commit the updated `public/model/` files; `npm test` fails if
they are stale.

## Team split

| Member | Area |
|---|---|
| Shab | Interior & app foundation |
| Ican | Exterior & kolong |
| Aqil | Roof & ornaments |
| Najib | Statues, props & environment |

The rules every part must follow (units, axes, anchor names, dimensions) are in
[docs/contract.md](docs/contract.md).

## Where is the code?

**[docs/peta-kode.md](docs/peta-kode.md)** (in Indonesian) maps every graphics concept (camera, lights, shadows,
tone mapping, instancing, collision, animation, ...) and every asset to the file that implements it, and lists
which file to change for common edits.

## Folder structure

```
docs/
  contract.md              component contract: the rules for every part
  design/                  design reference (photos of the real Lamin)
parts/<area>/              source parts per area, snapped together by anchors
public/
  model/<area>.glb         assembled area models the app loads (generated)
  textures/<area>/         textures, grouped by area
  data/hotspot-<area>.json hotspot text per area
  audio/                   sound (props area)
resource/
  eksterior.glb            exterior model the current parts were taken from
  original/                first-iteration blockout models (old layout, reference only)
src/
  main.js, state.js, style.css  entry point (wiring, key map, render loop) and shared flags
  viewer/                  stage (renderer, camera, lights), loader, assemble, lamps, environment, quality, options
  walk/                    walk mode: walk-mode.js (glue), collision, gait, character, camera-rig, flashlight
  assembly/                manifest, anchor solver, assembly check (shared with Node)
  ui/                      HTML interface over the 3D view: info cards, HUD, settings, mini-map, touch
tests/                     node:test suites
tools/
  generate/                part generators (eksterior, interior, placeholders)
  lib/                     GLB writer/reader/merge and geometry helpers
  build-models.mjs         parts -> public/model/<area>.glb
  check.mjs                assembly check CLI
```
