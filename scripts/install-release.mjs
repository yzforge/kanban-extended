import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

import { checkVersions, digests, files, json, verifySubjects } from './artifacts.mjs';
import { checkTarget, install } from './installation.mjs';

const repo = 'yzforge/kanban-extended';
const output = (cmd, ...args) =>
  execFileSync(cmd, args, {
    encoding: 'utf8',
    timeout: 120000,
    maxBuffer: 8 * 1024 * 1024,
  }).trim();
const git = (...args) => output('git', ...args);
const gh = (...args) => output('gh', ...args, '--repo', repo);
const commit = git('rev-parse', 'HEAD');
const version = json('manifest.json').version;
const ref = 'refs/tags/' + version;
const target =
  process.env.OBSIDIAN_PLUGIN_DIR || git('config', '--local', '--get', 'kanbanExtended.pluginDir');
const previous = JSON.parse(git('show', 'HEAD^:manifest.json')).version;
const expected = JSON.parse(git('show', 'HEAD:release-checksums.json'));
checkVersions(version);
checkTarget(target, previous, version);
assert.equal(git('rev-parse', ref + '^{commit}'), commit);
assert.equal(git('ls-remote', '--exit-code', '--refs', 'origin', ref), commit + '\t' + ref);
assert.deepEqual(digests(), expected, 'Rebuild the tagged version before retrying installation.');

async function waitForRelease() {
  const end = Date.now() + 15 * 60_000;
  let status;
  while (Date.now() < end) {
    const runs = JSON.parse(
      gh(
        'run',
        'list',
        '--workflow',
        'release.yml',
        '--commit',
        commit,
        '--json',
        'headBranch,status,conclusion,url'
      )
    );
    const run = runs.find((r) => r.headBranch === version);
    if (run && status !== run.status) {
      status = run.status;
      console.log(run.url, status);
    }
    if (run?.status === 'completed') {
      assert.equal(run.conclusion, 'success', 'Release workflow did not succeed: ' + run.url);
      return;
    }
    await sleep(10000);
  }
  throw new Error('Release timed out. Check Actions, then retry npm run release:install.');
}

await waitForRelease();
const release = JSON.parse(
  gh('release', 'view', version, '--json', 'tagName,isDraft,isPrerelease,assets,url')
);
assert.equal(release.tagName, version);
assert.ok(!release.isDraft && !release.isPrerelease);
for (const file of files) {
  const asset = release.assets.find((a) => a.name === file);
  assert.equal(asset?.state, 'uploaded');
  assert.equal(asset.digest, 'sha256:' + expected[file], 'Wrong digest for ' + file);
}
const source = mkdtempSync(join(tmpdir(), 'kanban-release-'));
try {
  gh(
    'release',
    'download',
    version,
    '--dir',
    source,
    ...files.flatMap((name) => ['--pattern', name])
  );
  assert.deepEqual(digests(source), expected);
  const attestations = JSON.parse(
    gh(
      'attestation',
      'verify',
      join(source, 'main.js'),
      '--source-ref',
      ref,
      '--source-digest',
      commit,
      '--signer-workflow',
      repo + '/.github/workflows/release.yml',
      '--format',
      'json'
    )
  );
  verifySubjects(attestations, expected);
  assert.equal(git('rev-parse', 'HEAD'), commit);
  install({
    target,
    source,
    backupRoot: git('rev-parse', '--absolute-git-dir'),
    previous,
    version,
    expected,
  });
  console.log('Verified and installed', release.url);
} finally {
  rmSync(source, { recursive: true, force: true });
}
