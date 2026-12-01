// Cross-platform wrapper for the optional Shapely-based 3x3 non-overlap prototype.
import { spawnSync } from 'node:child_process';
import process from 'node:process';

const script = 'tools/generate/roof_shingle_overlap_safe_test.py';
const attempts = process.platform === 'win32'
  ? [['py', ['-3', script]], ['python', [script]]]
  : [['python3', [script]], ['python', [script]]];

let lastError;
for (const [command, args] of attempts) {
  const result = spawnSync(command, args, { stdio: 'inherit' });
  if (!result.error && result.status === 0) process.exit(0);
  lastError = result.error ?? new Error(`${command} exited with status ${result.status}`);
  if (result.error && result.error.code !== 'ENOENT') break;
}
console.error(`Could not run ${script}. Install Python 3 and the optional requirements in requirements_roof_overlap_test.txt.`, lastError?.message ?? '');
process.exit(1);
