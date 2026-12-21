import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';

import { checkVersions, digests, json } from './artifacts.mjs';

const version = process.env.RELEASE_TAG ?? json('manifest.json').version;
checkVersions(version);
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
run('npm', 'run', 'setup');
run('npm', 'test');
for (const task of ['typecheck', 'lint', 'build:plugin']) run('npm', 'run', task);
run(process.execPath, '--check', 'main.js');
run(process.execPath, 'scripts/check-release.mjs');
const output = digests();
console.log('SHA-256', output);
if (process.argv.includes('--verify')) {
  assert.ok(process.env.RELEASE_TAG, 'Missing release tag');
  assert.deepEqual(
    output,
    json('release-checksums.json'),
    'Build differs from the reviewed release.'
  );
}
