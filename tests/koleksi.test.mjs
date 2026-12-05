// Collection info: every piece on display has an entry in public/data/koleksi.json, and the picking finds the nearest piece within reach.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Box3, Matrix4, Ray, Vector3 } from 'three';
import { itemKey, makeTargets, pick } from '../src/viewer/koleksi.js';
import { KOLEKSI_PARTS } from '../tools/generate/koleksi.mjs';

const root = path.resolve(import.meta.dirname, '..');
const data = JSON.parse(fs.readFileSync(path.join(root, 'public/data/koleksi.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'src/assembly/manifest.json'), 'utf8'));

test('koleksi: every piece of the collection in the manifest has an info entry with the fields the panel shows', () => {
  const components = Object.keys(manifest.components).filter((c) => KOLEKSI_PARTS.includes(c));
  assert.ok(components.length >= 10, 'the collection parts are in the manifest');
  for (const c of components) {
    const item = data.items[itemKey(data, c)];
    assert.ok(item, `${c} has an entry (or an alias to one)`);
    for (const f of ['judul', 'kategori', 'asal', 'ringkasan', 'fungsi', 'makna', 'penempatan']) assert.equal(typeof item[f], 'string', `${c}.${f}`);
    for (const f of ['bagian', 'fakta', 'sumber']) assert.ok(Array.isArray(item[f]), `${c}.${f} is a list`);
    for (const s of item.sumber) { assert.equal(typeof s.judul, 'string'); if (s.url) assert.match(s.url, /^https:\/\//, `${c}: source links are https`); }
    assert.equal(typeof item.draft, 'boolean', `${c}.draft`);
    if (!item.draft) assert.ok(item.sumber.length > 0, `${c}: a finished entry names its sources`);
  }
  for (const [from, to] of Object.entries(data.alias)) assert.ok(data.items[to], `alias ${from} -> ${to} exists`);
});

test('koleksi: the tameng entry carries the poster text (size, wood, three motifs)', () => {
  const t = data.items.tameng;
  assert.equal(t.fakta.find((f) => f.label === 'Ukuran').isi, '30 cm × 77 cm');
  assert.equal(t.bagian.length, 3);
  assert.equal(t.draft, false);
});

test('koleksi: picking returns the nearest piece the ray hits, and nothing beyond reach', () => {
  const mesh = { name: 'm', matrix: new Matrix4(), min: [-0.5, 0, -0.5], max: [0.5, 1, 0.5] };
  const instances = [
    { id: 'gucci_tengah_01', component: 'gucci', matrix: new Matrix4().makeTranslation(0, 0, -2) },
    { id: 'gucci_tengah_02', component: 'gucci', matrix: new Matrix4().makeTranslation(0, 0, -5) },
    { id: 'meja', component: 'display_table', matrix: new Matrix4() },
  ];
  const parts = { gucci_tengah_01: { meshes: [mesh] }, gucci_tengah_02: { meshes: [mesh] }, meja: { meshes: [mesh] } };
  const targets = makeTargets(instances, parts, data);
  assert.deepEqual(targets.map((t) => t.id), ['gucci_tengah_01', 'gucci_tengah_02'], 'only pieces with info are targets');
  assert.ok(targets[0].box instanceof Box3);
  const ray = new Ray(new Vector3(0, 0.5, 0), new Vector3(0, 0, -1));
  assert.equal(pick(ray, targets).id, 'gucci_tengah_01', 'the nearest one');
  assert.equal(pick(ray, targets, 1.0), null, 'beyond reach (the first box starts 1.47 m away)');
  assert.equal(pick(new Ray(new Vector3(0, 0.5, 0), new Vector3(0, 0, 1)), targets), null, 'looking away');
});
