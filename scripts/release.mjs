import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

import { checkVersions, digests, json } from './artifacts.mjs';
import { checkTarget } from './installation.mjs';

const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const { version } = json('manifest.json');
const ref = 'refs/tags/' + version;
const parent = git('rev-parse', 'HEAD');
const target =
  process.env.OBSIDIAN_PLUGIN_DIR || git('config', '--local', '--get', 'kanbanExtended.pluginDir');

function checkWorkspace() {
  assert.equal(git('branch', '--show-current'), 'main');
  assert.equal(git('diff', '--name-only'), '', 'Stage the intended edits before publishing.');
  assert.equal(
    git('ls-files', '--others', '--exclude-standard'),
    '',
    'Review untracked files first.'
  );
  assert.ok(git('diff', '--cached', '--name-only'), 'Nothing staged for release.');
  git('diff', '--cached', '--check');
  assert.equal(git('rev-parse', 'HEAD'), parent);
  return git('write-tree');
}

const initialTree = checkWorkspace();
const previous = JSON.parse(git('show', 'HEAD:manifest.json'));
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
checkVersions(version);
assert.equal(previous.id, 'kanban-extended');
assert.ok(
  version.localeCompare(previous.version, 'en', { numeric: true }) > 0,
  'Bump version first.'
);
checkTarget(target, previous.version, version);
execFileSync('gh', ['api', 'repos/yzforge/kanban-extended', '--silent']);
execFileSync('gh', ['attestation', 'verify', '--help']);
assert.match(
  git('remote', 'get-url', '--push', 'origin'),
  /^(https:\/\/github\.com\/|git@github\.com:)yzforge\/kanban-extended(\.git)?$/
);
const remote = git('ls-remote', '--refs', '--exit-code', 'origin', 'refs/heads/main', ref);
assert.equal(remote, parent + '\trefs/heads/main', 'Remote main changed or tag already exists.');
const old = git('for-each-ref', '--format=%(objectname)', ref);
const archived = 'refs/tags/upstream/' + version;
if (old) {
  assert.equal(
    JSON.parse(git('show', ref + ':manifest.json')).id,
    'obsidian-kanban',
    'Existing tag is not from the original Kanban plugin.'
  );
  const saved = git('for-each-ref', '--format=%(objectname)', archived);
  assert.ok(!saved || saved === old, 'Conflicting local upstream archive.');
}

run(process.execPath, 'scripts/build-release.mjs');
assert.equal(checkWorkspace(), initialTree);
writeFileSync('release-checksums.json', JSON.stringify(digests(), null, 2) + '\n');
git('add', '--', 'release-checksums.json');
const tree = checkWorkspace();
run('git', 'commit', '-m', process.argv[2] || 'Release Kanban Extended ' + version);
const commit = git('rev-parse', 'HEAD');
assert.equal(git('rev-parse', 'HEAD^{tree}'), tree);
if (old && !git('for-each-ref', '--format=%(objectname)', archived)) {
  git('update-ref', archived, old, '');
}
git('update-ref', ref, commit, old);
run(
  'git',
  'push',
  '--atomic',
  '--no-follow-tags',
  'origin',
  'refs/heads/main:refs/heads/main',
  ref + ':' + ref
);
console.log('Pushed', commit, version);
run(process.execPath, 'scripts/install-release.mjs');
