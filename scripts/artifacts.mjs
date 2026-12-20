import { strict as assert } from 'node:assert';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const files = ['main.js', 'styles.css', 'manifest.json'];
export const json = (file) => JSON.parse(readFileSync(file, 'utf8'));

export function checkVersions(version) {
  const pkg = json('package.json');
  const manifest = json('manifest.json');
  const lock = json('package-lock.json');
  assert.equal(manifest.id, 'kanban-extended');
  assert.equal(pkg.name, manifest.id);
  assert.equal(manifest.version, version);
  assert.equal(pkg.version, version);
  assert.equal(json('versions.json')[version], manifest.minAppVersion);
  for (const root of [lock, lock.packages['']]) {
    assert.equal(root.name, pkg.name);
    assert.equal(root.version, version);
  }
  for (const [name, dependency] of Object.entries(lock.packages)) {
    if (!name) continue;
    assert.ok(
      dependency.resolved?.startsWith('https://registry.npmjs.org/') && dependency.integrity,
      'Missing registry URL or integrity in package lock: ' + name
    );
  }
  assert.equal(process.versions.node, pkg.engines.node);
}

export function digests(dir = '.') {
  const result = {};
  for (const file of files) {
    const path = join(dir, file);
    assert.ok(lstatSync(path).isFile(), file);
    const data = readFileSync(path);
    assert.ok(data.length, file);
    result[file] = createHash('sha256').update(data).digest('hex');
  }
  return result;
}

export function verifySubjects(attestations, expected) {
  // The CLI has already verified each signature, repository, workflow, source ref and SHA.
  const subjects = attestations.flatMap((a) => a.verificationResult.statement.subject);
  for (const name of files) {
    assert.ok(
      subjects.some((s) => s.name === name && s.digest.sha256 === expected[name]),
      'Missing build provenance for ' + name
    );
  }
}
