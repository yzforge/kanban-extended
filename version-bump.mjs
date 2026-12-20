import { strict as assert } from 'node:assert';
import { readFileSync, writeFileSync } from 'node:fs';

const read = (path) => JSON.parse(readFileSync(path));
const pkg = read('package.json');
const manifest = read('manifest.json');
const versions = read('versions.json');
const lock = read('package-lock.json');
const version = process.argv[2] || pkg.version;
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.equal(lock.name, pkg.name);
pkg.version = manifest.version = lock.version = lock.packages[''].version = version;
versions[version] = manifest.minAppVersion;
for (const [path, data, indent] of [
  ['package.json', pkg, 2],
  ['package-lock.json', lock, 2],
  ['manifest.json', manifest, '\t'],
  ['versions.json', versions, '\t'],
])
  writeFileSync(path, JSON.stringify(data, null, indent) + '\n');
