// [RINGKASAN] PEMBUNGKUS untuk membuat atap sirap: menjalankan roof_tiles.py (sirap 3D bertumpuk), lalu memasang ornamen,
// lalu merakit area atap saja. Atap = ribuan sirap kayu ulin berbentuk ExtrudeGeometry dengan empat variasi warna.
// Catatan teknis (Inggris) di bawah.
// Cross-platform wrapper: generate roof source parts, attach approved ornaments to those
// source parts (solid openwork 3D ornaments), then rebuild only the assembled roof area from the current manifest anchors.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const script = 'tools/generate/roof_tiles.py';
const attempts = process.platform === 'win32'
  ? [['py', ['-3', script]], ['python', [script]]]
  : [['python3', [script]], ['python', [script]]];

let generated = false;
let lastError;
for (const [command, args] of attempts) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (!result.error && result.status === 0) {
    generated = true;
    break;
  }
  lastError = result.error ?? new Error(`${command} exited with status ${result.status}`);
  if (result.error && result.error.code !== 'ENOENT') break;
}

if (!generated) {
  console.error(`Could not run ${script}. Install Python 3 and Shapely 2.1+ (see requirements_roof.txt).`, lastError?.message ?? '');
  process.exit(1);
}

// Integrate ornaments into the source roof parts before assembly. This keeps
// `buildModels()` and the roof-only build byte-for-byte consistent.
const ornaments = spawnSync(process.execPath, ['tools/generate/roof_ornaments_3d.mjs'], { stdio: 'inherit' });
if (ornaments.error || ornaments.status !== 0) {
  console.error('Could not integrate 3D roof ornaments into source parts.', ornaments.error?.message ?? `exit status ${ornaments.status}`);
  process.exit(ornaments.status ?? 1);
}

// Reassemble only the roof area using current manifest anchors. Other team-owned
// area models remain untouched.
const build = spawnSync(process.execPath, ['tools/build-roof-model.mjs'], { stdio: 'inherit' });
if (build.error || build.status !== 0) {
  console.error('Could not rebuild public/model/atap.glb.', build.error?.message ?? `exit status ${build.status}`);
  process.exit(build.status ?? 1);
}
