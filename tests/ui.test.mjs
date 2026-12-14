// Viewer UI logic that does not need a browser: the visitor settings (defaults, parsing, migration, the quality plan),
// the unified info items (hotspots + collection pieces), the marker visibility rule, aiming and the card placement.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Box3, Vector3 } from 'three';
import {
  DEFAULTS, SCHEMA, SETTINGS_KEY, applyChange, loadSettings, migrate, parseSettings, qualityPlan, sanitizeValue, saveSettings, serializeSettings,
} from '../src/ui/settings.js';
import { MARKER, aimTarget, buildItems, findItem, firstSentences, markerState, placeCard } from '../src/ui/items.js';

const root = path.resolve(import.meta.dirname, '..');
const koleksi = JSON.parse(fs.readFileSync(path.join(root, 'public/data/koleksi.json'), 'utf8'));

// ---- settings ----
test('settings: defaults are complete and valid against the schema', () => {
  assert.deepEqual(Object.keys(DEFAULTS), Object.keys(SCHEMA));
  for (const [k, v] of Object.entries(DEFAULTS)) assert.equal(sanitizeValue(k, v), v, k);
  assert.equal(DEFAULTS.quality, 'auto');
  assert.equal(DEFAULTS.markers, 'always');
  assert.equal(DEFAULTS.infoStyle, 'card');
  assert.equal(DEFAULTS.developer, false);
});

test('settings: parsing never throws and falls back to the defaults', () => {
  for (const raw of [null, undefined, '', 'not json', '[]', '42', '"x"', '{', 'null']) assert.deepEqual(parseSettings(raw), DEFAULTS, String(raw));
  const s = parseSettings(JSON.stringify({ v: 1, quality: 'ultra', fov: 'wide', markers: 'near', sensitivity: 99, extra: 1, invertY: 'yes' }));
  assert.equal(s.quality, 'auto', 'unknown enum value → default');
  assert.equal(s.fov, 60, 'not a number → default');
  assert.equal(s.markers, 'near', 'a valid value is kept');
  assert.equal(s.sensitivity, 3, 'clamped to the maximum');
  assert.equal(s.invertY, false, 'not a boolean → default');
  assert.ok(!('extra' in s), 'unknown keys are dropped');
});

test('settings: numbers are clamped and rounded to their step', () => {
  assert.equal(sanitizeValue('fov', 10), 60);
  assert.equal(sanitizeValue('fov', 120), 90);
  assert.equal(sanitizeValue('fov', 74.6), 75);
  assert.equal(sanitizeValue('fov', '80'), 80, 'a numeric string (from an <input>)');
  assert.equal(sanitizeValue('sensitivity', 1.234), 1.2);
  assert.equal(sanitizeValue('sensitivity', 0), 0.2);
  assert.equal(sanitizeValue('headBob', 'false'), false);
  assert.equal(sanitizeValue('nope', 1), undefined);
});

test('settings: v0 data is migrated', () => {
  assert.deepEqual(migrate({ markers: false, quality: 'rendah' }), { markers: 'off', quality: 'low' });
  const s = parseSettings('{"markers":true,"quality":"tinggi","fov":70}');
  assert.equal(s.markers, 'always');
  assert.equal(s.quality, 'high');
  assert.equal(s.fov, 70);
});

test('settings: save / load round trip, and a broken storage does not throw', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, String(v)) };
  assert.deepEqual(loadSettings(storage), DEFAULTS, 'empty storage → defaults');
  const s = { ...DEFAULTS, quality: 'low', fov: 80, textSize: 'l', developer: true };
  assert.equal(saveSettings(storage, s), true);
  assert.equal(JSON.parse(mem.get(SETTINGS_KEY)).v, 1, 'stored with a version');
  assert.deepEqual(loadSettings(storage), s);
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadSettings(broken), DEFAULTS);
  assert.equal(saveSettings(broken, s), false);
  assert.deepEqual(loadSettings(null), DEFAULTS);
  assert.deepEqual(parseSettings(serializeSettings(s)), s);
});

test('settings: choosing "Tinggi" turns the lamp shadows on; the quality plan', () => {
  const off = { ...DEFAULTS, lampShadows: false };
  assert.equal(applyChange(off, 'quality', 'high').lampShadows, true);
  assert.equal(applyChange(off, 'quality', 'low').lampShadows, false, 'the choice itself stays; low only overrides it in the plan');
  assert.equal(applyChange(off, 'fov', 200).fov, 90);
  assert.equal(applyChange(off, 'bogus', 1), off);
  assert.deepEqual(qualityPlan({ ...DEFAULTS }, 2), { governor: true, lampShadows: true, lampPool: false, pixelRatio: 1 });
  assert.equal(qualityPlan({ ...DEFAULTS, quality: 'high' }, 2).pixelRatio, 1.5);
  assert.deepEqual(qualityPlan({ ...DEFAULTS, quality: 'high', lampShadows: true }, 1), { governor: false, lampShadows: true, lampPool: false, pixelRatio: 1 });
  const low1 = qualityPlan({ ...DEFAULTS, quality: 'low' }, 1);
  assert.equal(low1.governor, false);
  assert.equal(low1.lampShadows, false);
  assert.equal(low1.pixelRatio, 0.75);
  assert.equal(qualityPlan({ ...DEFAULTS, quality: 'low' }, 2).pixelRatio, 1);
  assert.equal(qualityPlan({ ...DEFAULTS, quality: 'low' }, NaN).pixelRatio, 0.75);
});

// ---- items ----
test('items: first sentences', () => {
  assert.equal(firstSentences('Satu. Dua! Tiga? Empat.', 2), 'Satu. Dua!');
  assert.equal(firstSentences('  Tanpa titik di akhir ', 2), 'Tanpa titik di akhir');
  assert.equal(firstSentences('', 2), '');
  assert.equal(firstSentences(null, 2), '');
  assert.equal(firstSentences('Ukuran 2.5 m. Lagi.', 1), 'Ukuran 2.5 m.', 'a decimal point is not a sentence end');
  const long = firstSentences('kata '.repeat(100) + '.', 1, 50);
  assert.ok(long.length <= 51 && long.endsWith('…'), long);
});

test('items: hotspots and collection pieces become one list', () => {
  const hotspots = [
    { id: 'ruang-bersama', title: 'Ruang bersama', description: 'Satu. Dua. Tiga. Empat.', position: [0, 3.2, -5], area: 'interior' },
    { id: 'rusak', title: 'Tanpa posisi', position: [1, 2], area: 'interior' },
  ];
  const targets = [
    { id: 'tameng_dinding_01', key: 'tameng', box: new Box3(new Vector3(-1, 0, -2), new Vector3(1, 2, 0)) },
    { id: 'hilang_01', key: 'tidak_ada', box: new Box3(new Vector3(), new Vector3(1, 1, 1)) },
  ];
  const items = buildItems({ hotspots, targets, koleksi });
  assert.deepEqual(items.map((i) => i.id), ['hotspot:ruang-bersama', 'koleksi:tameng_dinding_01'], 'invalid entries are skipped');
  const [h, k] = items;
  assert.equal(h.kind, 'hotspot');
  assert.equal(h.chip, 'Interior');
  assert.equal(h.summary, 'Satu. Dua. Tiga.');
  assert.deepEqual(h.anchor, { x: 0, y: 3.2, z: -5 });
  assert.equal(h.box, null);
  assert.equal(h.full.ringkasan, 'Satu. Dua. Tiga. Empat.', 'the full panel gets the whole description');
  assert.equal(k.kind, 'koleksi');
  assert.equal(k.title, koleksi.items.tameng.judul);
  assert.equal(k.chip, koleksi.items.tameng.kategori);
  assert.equal(k.origin, koleksi.items.tameng.asal);
  assert.equal(k.full, koleksi.items.tameng, 'the full panel is the existing koleksi entry');
  assert.ok(k.summary.length > 20 && koleksi.items.tameng.ringkasan.startsWith(k.summary.replace(/…$/, '')));
  assert.deepEqual(k.anchor, { x: 0, y: 2, z: -1 }, 'the top centre of the box');
  assert.deepEqual(k.box, { min: { x: -1, y: 0, z: -2 }, max: { x: 1, y: 2, z: 0 } });
  assert.equal(findItem(items, 'tameng_dinding_01'), k, 'found by its instance id');
  assert.equal(findItem(items, 'hotspot:ruang-bersama'), h);
  assert.equal(findItem(items, 'nope'), null);
});

test('items: every collection entry yields a summary', () => {
  for (const [key, entry] of Object.entries(koleksi.items)) {
    const [it] = buildItems({ targets: [{ id: key, key, box: new Box3(new Vector3(), new Vector3(1, 1, 1)) }], koleksi });
    assert.ok(it.summary.length > 10 && it.summary.length <= 241, `${key}: ${it.summary}`);
    assert.equal(it.title, entry.judul);
  }
});

// ---- markers ----
test('markers: the visibility rule by setting, mode and distance', () => {
  const vis = (o) => markerState({ kind: 'koleksi', mode: 'fpp', markers: 'always', info: true, ...o }).visible;
  assert.equal(vis({ dist: 5 }), true);
  assert.equal(vis({ dist: 5, info: false }), false, 'the Info toggle hides every marker');
  assert.equal(vis({ dist: 5, markers: 'off' }), false);
  assert.equal(vis({ dist: 5, behind: true }), false);
  assert.equal(vis({ dist: 5, occluded: true }), false, 'a piece behind a wall has no pin');
  assert.equal(vis({ dist: MARKER.koleksiFar.walk + 1 }), false, 'pieces are indoor: no pin from far away');
  assert.equal(vis({ dist: MARKER.koleksiFar.walk + 1, mode: 'orbit' }), true, 'orbit looks from further away');
  assert.equal(vis({ dist: 11, markers: 'near' }), true);
  assert.equal(vis({ dist: 13, markers: 'near' }), false, '"Hanya yang dekat": within 12 m');
  assert.equal(vis({ dist: NaN }), false);
  const hs = (o) => markerState({ kind: 'hotspot', mode: 'orbit', markers: 'always', ...o });
  assert.equal(hs({ dist: 300 }).visible, true, 'hotspots show at any distance');
  assert.equal(hs({ dist: 13, markers: 'near' }).visible, false);
  const hidden = hs({ dist: 5, occluded: true });
  assert.ok(hidden.visible && hidden.opacity < 0.5 && !hidden.label, 'a hotspot behind a wall is dimmed');
});

test('markers: fade and shrink towards the edge of the range', () => {
  const at = (dist) => markerState({ kind: 'koleksi', mode: 'fpp', markers: 'near', dist });
  assert.equal(at(2).opacity, 1);
  assert.equal(at(2).scale, 1);
  assert.ok(at(11).opacity < 0.5 && at(11).opacity > 0);
  assert.ok(at(11).scale < 1 && at(11).scale >= MARKER.minScale);
  assert.ok(at(9).opacity > at(11).opacity, 'monotonic');
});

// ---- aiming ----
test('aim: the nearest piece hit within reach, or a hotspot close to the view direction', () => {
  const items = [
    { id: 'a', box: { d: 2 }, anchor: { x: 0, y: 0, z: -2 } },
    { id: 'b', box: { d: 1.5 }, anchor: { x: 0, y: 0, z: -1.5 } },
    { id: 'h', box: null, anchor: { x: 0, y: 0, z: -1 } },
    { id: 'off', box: null, anchor: { x: 1, y: 0, z: -1 } },
  ];
  const hit = (it) => it.box.d;
  const eye = { x: 0, y: 0, z: 0 }, fwd = { x: 0, y: 0, z: -1 };
  assert.equal(aimTarget(items, eye, fwd, 3.5, hit).id, 'h', 'the hotspot straight ahead is nearest');
  assert.equal(aimTarget(items.slice(0, 2), eye, fwd, 3.5, hit).id, 'b');
  assert.equal(aimTarget(items.slice(0, 2), eye, fwd, 1, hit), null, 'beyond reach');
  assert.equal(aimTarget([items[3]], eye, fwd, 3.5, hit), null, 'a hotspot 45° off the view is not aimed at');
});

// ---- the card ----
test('card: beside the anchor, flipped at the right edge, clamped, clear of the crosshair', () => {
  const base = { cw: 300, ch: 180, vw: 1280, vh: 720 };
  const r = placeCard({ ...base, ax: 300, ay: 300 });
  assert.ok(r.x > 300, 'to the right of the anchor');
  assert.ok(r.leader && r.leader.x1 === 300 && r.leader.x2 === r.x, 'the leader runs from the anchor to the card edge');
  const l = placeCard({ ...base, ax: 1200, ay: 300 });
  assert.ok(l.x + base.cw < 1200, 'no room on the right: the left side');
  assert.equal(l.leader.x2, l.x + base.cw);
  const low = placeCard({ ...base, ax: 600, ay: 715 });
  assert.ok(low.y + base.ch <= 720 - 12, 'clamped to the viewport');
  const docked = placeCard({ ...base, ax: null, ay: null });
  assert.equal(docked.leader, null);
  assert.ok(docked.x + base.cw <= 1280 && docked.y >= 0);
  // walk mode: an anchor right next to the crosshair must not put the card over it
  const w = placeCard({ ...base, ax: 620, ay: 350, walk: true });
  const overCentre = w.x < 640 + 70 && w.x + base.cw > 640 - 70 && w.y < 360 + 70 && w.y + base.ch > 360 - 70;
  assert.equal(overCentre, false);
  const narrow = placeCard({ cw: 300, ch: 180, vw: 360, vh: 640, ax: 180, ay: 320 });
  assert.ok(narrow.x >= 12 && narrow.x + 300 <= 360 - 12 + 1e-9 || narrow.x === 12, 'a narrow window keeps it on screen');
});

// ---- UI cleanup: label collisions, the bottom sheet, the touch stick ----
import { placeLabels, placeCard as placeCard2, SHEET_MAX_W } from '../src/ui/items.js';
import { stickVector } from '../src/ui/touch.js';

test('placeLabels: overlapping titles keep only the first by priority, then distance', () => {
  const e = (id, x, y, prio, dist) => ({ id, x, y, r: 7, w: 100, h: 20, dx: 11, want: true, prio, dist });
  const shown = placeLabels([e('far', 100, 100, 1, 9), e('near', 130, 104, 1, 3), e('piece', 400, 100, 2, 20)]);
  assert.ok(shown.has('near') && !shown.has('far'), 'the nearer of two overlapping hotspots wins');
  assert.ok(shown.has('piece'), 'a clear one stays');
  const top = placeLabels([e('a', 100, 100, 1, 1), e('b', 140, 100, 3, 50)]);
  assert.ok(top.has('b') && !top.has('a'), 'higher priority (hovered / open) beats distance');
});

test('placeLabels: a label does not cover another pin\'s dot, and unwanted labels are never shown', () => {
  const a = { id: 'a', x: 100, y: 100, r: 7, w: 100, h: 20, dx: 11, want: true, prio: 1, dist: 1 };
  const dot = { id: 'b', x: 150, y: 100, r: 7, w: 50, h: 20, dx: 11, want: false, prio: 1, dist: 2 };
  assert.equal(placeLabels([a, dot]).size, 0);
  assert.equal(placeLabels([{ ...a, want: false }]).size, 0);
  assert.ok(placeLabels([a]).has('a'));
});

test('placeCard: on a narrow screen the card is a bottom sheet with no leader line', () => {
  const r = placeCard2({ ax: 100, ay: 200, cw: 360, ch: 180, vw: 390, vh: 800 });
  assert.equal(r.sheet, true);
  assert.equal(r.leader, null);
  assert.equal(r.y, 800 - 180 - 12);
  assert.ok(r.x >= 0 && r.x + 360 <= 390);
  const wide = placeCard2({ ax: 100, ay: 200, cw: 320, ch: 180, vw: SHEET_MAX_W + 400, vh: 800 });
  assert.ok(!wide.sheet && wide.leader);
});

test('stickVector: dead zone, direction (up is forward) and full travel', () => {
  assert.deepEqual(stickVector(0, 0), { x: 0, y: 0, mag: 0 });
  assert.equal(stickVector(3, -2).x, 0, 'inside the dead zone');
  const up = stickVector(0, -46);
  assert.ok(Math.abs(up.y - 1) < 1e-9 && Math.abs(up.x) < 1e-9, 'pushed up: forward 1');
  const right = stickVector(100, 0);
  assert.ok(Math.abs(right.x - 1) < 1e-9 && right.mag === 1, 'beyond the rim is clamped');
  const half = stickVector(0, 23);
  assert.ok(half.y < 0 && half.y > -1, 'pulled down: backwards, partly');
});

import { roomAt } from '../src/ui/rooms.js';
test('roomAt: the visitor\'s names for the four rooms, and null outside the house', () => {
  assert.equal(roomAt(0, -5), 'Dalam amin');
  assert.equal(roomAt(-11, -5), 'Tilong');
  assert.equal(roomAt(11, -5), 'Tilong');
  assert.equal(roomAt(0, 3), 'Usei');
  assert.equal(roomAt(0, -12.5), 'Atang');
  assert.equal(roomAt(10, -12.5), null, 'beside the atang is outside');
  assert.equal(roomAt(0, 12), null, 'in front of the stairs');
  assert.equal(roomAt(-20, -5), null);
});

test('hotspot items carry the extra panel fields (facts, function, draft) into the full panel', () => {
  const h = JSON.parse(fs.readFileSync(new URL('../public/data/hotspot-interior.json', import.meta.url)));
  const items = buildItems({ hotspots: h.hotspots.map((x) => ({ ...x, area: 'interior' })) });
  assert.equal(items.length, 4);
  for (const it of items) {
    assert.ok(it.full.fakta?.length >= 3 && it.full.fungsi, `${it.title}: facts and function`);
    assert.equal(it.full.draft, it.srcId === 'atang' ? true : undefined, 'only the atang is still a draft');
  }
});

import { ROOM_RECTS, roomRectAt } from '../src/ui/rooms.js';
test('mini-map rooms agree with roomAt: each rectangle\'s centre is in a room of the same name', () => {
  for (const r of ROOM_RECTS) {
    const cx = (r.x0 + r.x1) / 2, cz = (r.z0 + r.z1) / 2;
    assert.equal(roomAt(cx, cz), r.label, r.id);
    assert.equal(roomRectAt(cx, cz).id, r.id);
  }
  assert.equal(roomRectAt(40, 40), null);
});
