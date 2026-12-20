// Scope the maintainer's pinned Node to this checkout. CI and fresh clones use .nvmrc.
import { strict as assert } from 'node:assert';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';

const version = readFileSync('.nvmrc', 'utf8').trim();
const { engines, packageManager } = JSON.parse(readFileSync('package.json'));
const local = resolve('.git', 'toolchains', 'node-' + version, 'bin');
const bin = existsSync(join(local, 'node')) ? local : dirname(process.execPath);
process.env.PATH = bin + delimiter + process.env.PATH;
const actual = (cmd) => execFileSync(cmd, ['--version'], { encoding: 'utf8' }).trim();
assert.equal(version, engines.node);
assert.equal(packageManager, 'npm@' + engines.npm);
assert.equal(actual('node'), 'v' + version, 'Select the Node version in .nvmrc first.');
assert.equal(actual('npm'), engines.npm, 'Use npm ' + engines.npm);
const [cmd, ...args] = process.argv.slice(2);
assert.ok(cmd === 'node' || cmd === 'npm');
const result = spawnSync(cmd, args, { stdio: 'inherit' });
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
