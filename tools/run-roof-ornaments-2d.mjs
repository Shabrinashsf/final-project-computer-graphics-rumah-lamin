// Build the five standalone transparent 2D motifs and attach them as double-sided
// child planes to the matching roof component roots in public/model/atap.glb.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const script = 'tools/generate/roof_ornaments_2d.py';
const attempts = process.platform === 'win32'
  ? [['py', ['-3', script]], ['python', [script]]]
  : [['python3', [script]], ['python', [script]]];

let done = false;
let lastError;
for (const [command, args] of attempts) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (!result.error && result.status === 0) {
    done = true;
    break;
  }
  lastError = result.error ?? new Error(`${command} exited with status ${result.status}`);
  if (result.error && result.error.code !== 'ENOENT') break;
}
if (!done) {
  console.error(`Could not run ${script}. Install Python 3, NumPy and Pillow.`, lastError?.message ?? '');
  process.exit(1);
}
