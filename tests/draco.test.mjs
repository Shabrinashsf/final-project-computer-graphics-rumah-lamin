// The viewer loads the Draco decoder from the folder named in src/viewer/assemble.js. If that folder is moved
// without the path being updated, the dev server answers with index.html instead of the .wasm and the loading
// screen hangs at 50 %: this test catches that.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('the Draco decoder folder named in assemble.js exists in public/', () => {
  const src = fs.readFileSync(path.join(ROOT, 'src/viewer/assemble.js'), 'utf8');
  const m = /setDecoderPath\(`\$\{import\.meta\.env\.BASE_URL\}([^`]+)`\)/.exec(src);
  assert.ok(m, 'setDecoderPath(...) not found in assemble.js');
  for (const f of ['draco_decoder.wasm', 'draco_wasm_wrapper.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, 'public', m[1], f)), `public/${m[1]}${f} is missing`);
  }
});
