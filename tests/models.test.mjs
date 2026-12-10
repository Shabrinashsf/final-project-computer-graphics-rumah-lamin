// The area models in public/model/ are built from parts/ and must stay in sync and pass the check.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Box3, Vector3 } from 'three';
import { buildModels, loadManifest, MODEL_DIR, areaOf, COMPRESS_ABOVE } from '../tools/build-models.mjs';
import { compressGLB } from '../tools/lib/glb-compress.mjs';
import { readModel } from '../tools/lib/glb-reader.mjs';
import { checkAssembly } from '../src/assembly/check.js';

const manifest = loadManifest();
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'models-'));
const built = await buildModels(tmp, manifest);
// the big areas are shipped meshopt-compressed (npm run build:models does the same)
for (const [area, r] of Object.entries(built)) if (r.bytes > COMPRESS_ABOVE) await compressGLB(path.join(tmp, `${area}.glb`));

const EXPECTED = {
  eksterior: ['lantai', 'dinding_luar', 'pagar', 'tangga_kiri', 'tangga_kanan'],
  interior: ['dinding_dalam', 'rangka', 'tiang_penyangga_dalam_01', 'tiang_penyangga_usei_01', 'tiang_penyangga_depan_01'],
  atap: ['atap', 'atap_atang', 'atap_usei_kiri', 'atap_usei_tengah', 'atap_usei_kanan'],
  props: [
    'tanah', 'patung_tangga_kiri_kiri', 'patung_tangga_kiri_kanan',
    'patung_tangga_kanan_kiri', 'patung_tangga_kanan_kanan',
    'plang_depan', 'jalur_batu_kiri', 'jalur_batu_kanan',
    'air_mancur_taman', 'ruang_santai_keluarga', 'sepeda_kuno_kiri', 'sepeda_kuno_kanan',
    'taman_kiri_1', 'taman_kanan_1', 'pot_mancur_01', 'bangku_taman_kiri',
    'palem_01', 'pohon_t_01', 'pohon_s_01', 'semak_01', 'batu_01',
  ],
};

test('models: one model per area, matching the team split', () => {
  assert.deepEqual(manifest.areas, ['eksterior', 'interior', 'atap', 'props']);
  for (const c of Object.values(manifest.components)) assert.ok(manifest.areas.includes(areaOf(c.src)), c.src);
});

for (const area of Object.keys(EXPECTED)) {
  test(`models: ${area}.glb holds the expected instances`, () => {
    const ids = readModel(path.join(tmp, `${area}.glb`)).map((i) => i.id);
    for (const id of EXPECTED[area]) assert.ok(ids.includes(id), `${area} missing ${id}`);
    if (area === 'eksterior') {
      assert.equal(ids.filter((i) => /^tiang_\d+$/.test(i)).length, 37);
      for (const [side, n] of Object.entries({ depan: 13, belakang: 15, kiri: 4, kanan: 4 })) {
        assert.equal(ids.filter((i) => new RegExp(`^tiang_${side}_\\d+$`).test(i)).length, n, `tiang_${side}`);
      }
    }
  });

  test(`models: public/model/${area}.glb is up to date (run npm run build:models)`, () => {
    const committed = path.join(MODEL_DIR, `${area}.glb`);
    assert.ok(fs.existsSync(committed), `${committed} missing`);
    assert.ok(fs.readFileSync(committed).equals(fs.readFileSync(path.join(tmp, `${area}.glb`))), `${area}.glb is stale`);
  });
}

test('models: all areas together pass the assembly check', () => {
  const instances = [];
  const parts = {};
  for (const area of manifest.areas) {
    for (const i of readModel(path.join(tmp, `${area}.glb`))) {
      parts[i.id] = i;
      instances.push({ id: i.id, component: i.id, matrix: i.matrix });
    }
  }
  assert.equal(instances.length, 275);
  const r = checkAssembly({ instances, parts, manifest });
  assert.deepEqual(r.groundErrors, []);
  assert.deepEqual(r.overlaps, []);
});

test('hotspots: every data/hotspot-<area>.json is valid', () => {
  for (const area of manifest.areas) {
    const data = JSON.parse(fs.readFileSync(new URL(`../public/data/hotspot-${area}.json`, import.meta.url)));
    assert.equal(data.area, area);
    assert.ok(Array.isArray(data.hotspots));
    for (const h of data.hotspots) {
      assert.equal(typeof h.id, 'string');
      assert.equal(typeof h.title, 'string');
      assert.ok(Array.isArray(h.position) && h.position.length === 3 && h.position.every(Number.isFinite), `${h.id} position`);
    }
  }
});

test('models: usei front posts keep only the brackets along the railing; the corner posts only the inward one', () => {
  const file = path.join(tmp, 'interior.glb');
  const d = fs.readFileSync(file);
  const json = JSON.parse(d.subarray(20, 20 + d.readUInt32LE(12)).toString('utf8'));
  const siku = (id) => {
    const top = json.scenes[0].nodes.map((i) => json.nodes[i]).find((n) => n.name === id);
    assert.ok(top, `${id} missing`);
    return top.children.map((c) => json.nodes[c].name).filter((n) => n.startsWith('tiang_penyangga_siku_')).map((n) => n.slice(-2)).sort();
  };
  assert.deepEqual(siku('tiang_penyangga_dalam_01'), ['nx', 'nz', 'px', 'pz']);
  assert.deepEqual(siku('tiang_penyangga_usei_01'), ['nx', 'nz', 'px', 'pz']);
  for (let n = 2; n <= 7; n++) assert.deepEqual(siku(`tiang_penyangga_depan_${String(n).padStart(2, '0')}`), ['nx', 'px']);
  assert.deepEqual(siku('tiang_penyangga_depan_01'), ['px']);   // left end (x -15): only towards +x
  assert.deepEqual(siku('tiang_penyangga_depan_08'), ['nx']);   // right end (x +15): only towards -x
});

test('models: no support post bracket sticks out past the house sides (x ±15)', () => {
  for (const inst of readModel(path.join(tmp, 'interior.glb'))) {
    if (!inst.id.startsWith('tiang_penyangga_')) continue;
    for (const m of inst.meshes.filter((x) => x.name.startsWith('tiang_penyangga_siku_'))) {
      const b = new Box3(new Vector3(...m.min), new Vector3(...m.max)).applyMatrix4(inst.matrix.clone().multiply(m.matrix));
      assert.ok(b.min.x >= -15.01 && b.max.x <= 15.01, `${inst.id}/${m.name} x ${b.min.x}..${b.max.x}`);
    }
  }
});
