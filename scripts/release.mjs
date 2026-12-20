import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { copyFileSync, lstatSync, mkdtempSync, readFileSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: 'inherit' });
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const json = (file) => JSON.parse(readFileSync(file, 'utf8'));
const { id, version, minAppVersion } = json('manifest.json');
const ref = 'refs/tags/' + version;
const files = ['main.js', 'styles.css', 'manifest.json'];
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

function checkTarget() {
  assert.equal(id, 'kanban-extended');
  assert.equal(basename(resolve(target)), id);
  assert.equal(basename(dirname(resolve(target))), 'plugins');
  assert.ok(lstatSync(target).isDirectory());
  for (const f of files) assert.ok(lstatSync(join(target, f)).isFile());
  const installed = json(join(target, 'manifest.json'));
  assert.equal(installed.id, id);
  assert.ok(
    [previous.version, version].includes(installed.version),
    'Verify the installed version first.'
  );
  return installed.version;
}

const tree = checkWorkspace();
const previous = JSON.parse(git('show', 'HEAD:manifest.json'));
assert.match(version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.equal(json('package.json').version, version);
assert.equal(json('versions.json')[version], minAppVersion);
assert.equal(previous.id, id);
assert.ok(
  version.localeCompare(previous.version, 'en', { numeric: true }) > 0,
  'Bump version first.'
);
checkTarget();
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

run('npm', 'test');
for (const task of ['typecheck', 'lint', 'build']) run('npm', 'run', task);
run(process.execPath, '--check', 'main.js');
run(process.execPath, 'scripts/check-release.mjs');
assert.equal(checkWorkspace(), tree);

const installed = checkTarget();
const backup = mkdtempSync(
  join(git('rev-parse', '--absolute-git-dir'), 'backup-' + installed + '-')
);
for (const f of files) copyFileSync(join(target, f), join(backup, f));
console.log('Backup:', backup);
try {
  execFileSync(process.execPath, ['scripts/deploy.mjs'], {
    stdio: 'inherit',
    env: { ...process.env, OBSIDIAN_PLUGIN_DIR: target },
  });
  for (const f of files) assert.ok(readFileSync(f).equals(readFileSync(join(target, f))), f);
} catch (err) {
  for (const f of files) copyFileSync(join(backup, f), join(target, f));
  throw err;
}

assert.equal(checkWorkspace(), tree);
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
console.log(
  'Pushed',
  commit,
  version,
  '— check the Release Kanban Extended workflow and its three assets.'
);
