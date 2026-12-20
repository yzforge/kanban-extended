import { strict as assert } from 'node:assert';
import fs, { copyFileSync, lstatSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

import { digests, files, json } from './artifacts.mjs';

export function checkTarget(target, previous, next) {
  assert.equal(basename(resolve(target)), 'kanban-extended');
  assert.equal(basename(dirname(resolve(target))), 'plugins');
  assert.ok(lstatSync(target).isDirectory());
  for (const name of files) assert.ok(lstatSync(join(target, name)).isFile());
  const installed = json(join(target, 'manifest.json'));
  assert.equal(installed.id, 'kanban-extended');
  assert.ok([previous, next].includes(installed.version), 'Check the installed version.');
  return installed.version;
}

export function install({ target, source, backupRoot, previous, version, expected }) {
  assert.deepEqual(digests(source), expected, 'Release differs from the local build');
  const manifest = json(join(source, 'manifest.json'));
  assert.equal(manifest.id, 'kanban-extended');
  assert.equal(manifest.version, version);
  const current = checkTarget(target, previous, version);
  const before = digests(target);
  if (files.every((name) => before[name] === expected[name])) return;
  const backup = mkdtempSync(join(backupRoot, 'backup-' + current + '-'));
  for (const name of files) copyFileSync(join(target, name), join(backup, name));
  assert.deepEqual(digests(backup), before);
  console.log('Backup:', backup);
  // Stage on the same volume. Publish the manifest last, after both runtime files.
  const staging = mkdtempSync(join(target, '.install-'));
  const changed = [];
  try {
    for (const name of files) copyFileSync(join(source, name), join(staging, name));
    assert.deepEqual(digests(staging), expected);
    assert.deepEqual(digests(target), before, 'Installed files changed during verification.');
    for (const name of files) {
      if (before[name] === expected[name]) continue;
      fs.renameSync(join(staging, name), join(target, name));
      changed.push(name);
    }
    assert.deepEqual(digests(target), expected);
  } catch (error) {
    for (const name of changed.reverse()) copyFileSync(join(backup, name), join(target, name));
    throw error;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
