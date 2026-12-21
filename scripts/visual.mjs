// Always use the project's pinned headless shell and disposable browser contexts.
// Never open the inspector, a system browser, or the HTML report after a failure.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { constants, setPriority } from 'node:os';

const cli = createRequire(import.meta.url).resolve('@playwright/test/cli');
const env = { ...process.env, PLAYWRIGHT_HTML_OPEN: 'never', PLAYWRIGHT_SKIP_BROWSER_GC: '1' };
delete env.PWDEBUG;
delete env.PLAYWRIGHT_HTML_OUTPUT_DIR;
delete env.PLAYWRIGHT_HTML_REPORT;
delete env.PW_TEST_CONNECT_WS_ENDPOINT;
delete env.PW_TEST_REUSE_CONTEXT;
if (!process.env.CI) setPriority(0, constants.priority.PRIORITY_BELOW_NORMAL);

function run(...args) {
  const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit', env });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run('install', 'chromium', '--only-shell');
run('test', '--config=playwright.config.mjs');
