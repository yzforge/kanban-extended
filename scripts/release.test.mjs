import { strict as assert } from 'node:assert';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { digests, files, verifySubjects } from './artifacts.mjs';
import { install } from './installation.mjs';

function fixture(t) {
  const root = fs.mkdtempSync(join(tmpdir(), 'release-test-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const target = join(root, 'plugins', 'kanban-extended');
  const source = join(root, 'download');
  const previous = '1.0.0';
  const version = '1.0.1';
  for (const [dir, v] of [
    [target, previous],
    [source, version],
  ]) {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      join(dir, 'manifest.json'),
      JSON.stringify({ id: 'kanban-extended', version: v })
    );
    for (const name of ['main.js', 'styles.css']) fs.writeFileSync(join(dir, name), name + v);
  }
  fs.writeFileSync(join(target, 'data.json'), '{}');
  return { target, source, previous, version, backupRoot: root, expected: digests(source) };
}

test('deploy only verified runtime files, keep a backup and skip a repeat install', (t) => {
  const args = fixture(t);
  const before = digests(args.target);
  install(args);
  install(args);
  const backups = fs.readdirSync(args.backupRoot).filter((path) => path.startsWith('backup-'));
  assert.equal(backups.length, 1);
  assert.deepEqual(digests(join(args.backupRoot, backups[0])), before);
  assert.deepEqual(digests(args.target), args.expected);
  assert.equal(fs.readFileSync(join(args.target, 'data.json'), 'utf8'), '{}');
});

test('reject changed bytes before touching an installation', (t) => {
  const args = fixture(t);
  const before = digests(args.target);
  fs.appendFileSync(join(args.source, 'main.js'), 'changed');
  assert.throws(() => install(args), /differs/);
  assert.deepEqual(digests(args.target), before);
});

test('reject an unexpected installed version', (t) => {
  const args = fixture(t);
  const before = digests(args.target);
  assert.throws(() => install({ ...args, previous: '0.0.1' }), /installed version/);
  assert.deepEqual(digests(args.target), before);
});

test('restore the old program on a partial replacement failure', (t) => {
  const args = fixture(t);
  const before = digests(args.target);
  const rename = fs.renameSync;
  t.mock.method(fs, 'renameSync', (from, to) => {
    if (to === join(args.target, 'styles.css')) throw new Error('simulated write failure');
    rename(from, to);
  });
  assert.throws(() => install(args), /simulated write failure/);
  assert.deepEqual(digests(args.target), before);
  assert.equal(fs.readFileSync(join(args.target, 'data.json'), 'utf8'), '{}');
});

test('require verified provenance for every asset, including matching digest and filename', (t) => {
  const { expected } = fixture(t);
  const subjects = files.map((name) => ({ name, digest: { sha256: expected[name] } }));
  const attest = (subject) => [{ verificationResult: { statement: { subject } } }];
  verifySubjects(attest(subjects), expected);
  assert.throws(() => verifySubjects(attest(subjects.slice(1)), expected), /main.js/);
  subjects[1].digest.sha256 = expected['main.js'];
  assert.throws(() => verifySubjects(attest(subjects), expected), /styles.css/);
});
