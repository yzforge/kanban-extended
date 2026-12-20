import assert from 'node:assert/strict';
import { it } from 'node:test';

import { boardName } from './boardName.ts';

it('uses a single Markdown extension and preserves the chosen title', () => {
  assert.equal(boardName('  项目 1.3.MD  '), '项目 1.3');
  assert.equal(boardName('Board A'), 'Board A');
});

it('keeps folder paths, hidden files and blank names out of the title field', () => {
  for (const name of [
    ' ',
    '.md',
    '..',
    '.obsidian',
    '../one',
    'one/two',
    'a\\b',
    'a:b',
    'title.',
  ]) {
    assert.equal(boardName(name), null);
  }
});
