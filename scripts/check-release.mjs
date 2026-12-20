import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// Review newly introduced sensitive APIs in source. Dependency code is reported separately.
const files = execFileSync('git', ['ls-files', '-z', '--', 'src'], { encoding: 'utf8' }).split(
  '\0'
);
const issues = [];
for (const path of files.filter((f) => /\.tsx?$/.test(f))) {
  const lines = readFileSync(path, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    const code = line.trim();
    if (/eslint-disable/.test(code) && !/ -- \S/.test(code))
      issues.push(path + ':' + (i + 1) + ' explain suppression');
    if (/\b(innerHTML|eval|navigator)\b|new\s+Function\s*\(/.test(code)) {
      if (path === 'src/components/Item/ItemMenu.ts' && code === 'navigator.clipboard.writeText(')
        return;
      issues.push(path + ':' + (i + 1) + ' review API use');
    }
  });
}
assert.equal(issues.length, 0, issues.join('\n'));
const js = readFileSync('main.js', 'utf8');
for (const pattern of [
  /\.innerHTML\s*=/g,
  /\bnavigator\b/g,
  /\beval\s*\(/g,
  /new Function\s*\(/g,
]) {
  console.log('Bundle matches:', pattern.source, js.match(pattern)?.length || 0);
}
assert.ok(!/\beval\s*\(|new Function\s*\(/.test(js), 'Review dynamic code in bundle.');
