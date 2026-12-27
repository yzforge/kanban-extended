import assert from 'node:assert/strict';
import test from 'node:test';

import {
  extractCleanInlineEditText,
  hasBodyImage,
  mergeCleanInlineEditText,
  mergeInlineDraft,
  nextListMarker,
  normalizeBodyForRender,
  parseBodySubtasks,
  shouldContinueListOnEnter,
  summarizeCardBody,
  toggleBodyCheckbox,
} from './cardBody.ts';

test('parseBodySubtasks counts nested and mixed list checkboxes while skipping code fences', () => {
  const body = [
    '- [ ] Prepare the materials',
    '  - [x] Collect reference links',
    '* [X] Review the documentation',
    '> + [ ] Follow up with team',
    '```markdown',
    '- [ ] Not a real checkbox inside fence',
    '- [x] Also ignored',
    '```',
    '~~~',
    '- [ ] Ignored tilde fence',
    '~~~',
    '- [x] Complete the first draft',
  ].join('\n');

  assert.deepEqual(parseBodySubtasks(body), { total: 5, completed: 3 });
});

test('toggleBodyCheckbox toggles exact body checkbox while preserving line 1 metadata and indentation', () => {
  const raw = [
    '[[docs/Release|Release 1.5]] #P0 @{2026-12-28..2026-12-31} #backend ^blk123',
    '  - [ ] Prepare the materials',
    '  - [ ] Review the documentation',
    '    - [x] Sub-item done',
    '  ![[project-image.png]]',
    '  Some additional notes.',
  ].join('\n');

  const afterFirst = toggleBodyCheckbox(raw, 0, 'x');
  assert.equal(
    afterFirst,
    [
      '[[docs/Release|Release 1.5]] #P0 @{2026-12-28..2026-12-31} #backend ^blk123',
      '  - [x] Prepare the materials',
      '  - [ ] Review the documentation',
      '    - [x] Sub-item done',
      '  ![[project-image.png]]',
      '  Some additional notes.',
    ].join('\n')
  );

  // Uncheck nested checkbox (index 2)
  const afterThird = toggleBodyCheckbox(afterFirst, 2, 'x');
  assert.equal(
    afterThird,
    [
      '[[docs/Release|Release 1.5]] #P0 @{2026-12-28..2026-12-31} #backend ^blk123',
      '  - [x] Prepare the materials',
      '  - [ ] Review the documentation',
      '    - [ ] Sub-item done',
      '  ![[project-image.png]]',
      '  Some additional notes.',
    ].join('\n')
  );
});

test('toggleBodyCheckbox ignores checkboxes inside fenced code blocks', () => {
  const raw = [
    'Task with code sample',
    '```md',
    '- [ ] Fake checkbox',
    '```',
    '- [ ] Real checkbox 0',
    '- [ ] Real checkbox 1',
  ].join('\n');

  const updated = toggleBodyCheckbox(raw, 0, 'x');
  assert.equal(
    updated,
    [
      'Task with code sample',
      '```md',
      '- [ ] Fake checkbox',
      '```',
      '- [x] Real checkbox 0',
      '- [ ] Real checkbox 1',
    ].join('\n')
  );
});

test('toggleBodyCheckbox returns original string for out-of-range index or single-line task', () => {
  assert.equal(toggleBodyCheckbox('Single line task #P1', 0), 'Single line task #P1');
  const multi = 'Task\n- [ ] Only one';
  assert.equal(toggleBodyCheckbox(multi, 3), multi);
  assert.equal(toggleBodyCheckbox(multi, -1), multi);
});

test('normalizeBodyForRender strips uniform leading spaces/tabs while keeping relative nesting', () => {
  const twoSpace = [
    '  - [ ] Parent',
    '    - [ ] Child',
    '',
    '  ![[shot.png]]',
    '  Notes here',
  ].join('\n');

  assert.equal(
    normalizeBodyForRender(twoSpace),
    ['- [ ] Parent', '  - [ ] Child', '', '![[shot.png]]', 'Notes here'].join('\n')
  );

  const fourSpace = ['    ![[diagram.png]]', '    Notes paragraph'].join('\n');
  assert.equal(normalizeBodyForRender(fourSpace), '![[diagram.png]]\nNotes paragraph');

  const alreadyFlat = ['- [ ] Top', '  - [ ] Nested'].join('\n');
  assert.equal(normalizeBodyForRender(alreadyFlat), alreadyFlat);
});

test('hasBodyImage and summarizeCardBody detect embeds and summarize cleanly', () => {
  const withImgAndTasks = [
    '- [ ] Prepare the materials',
    '- [x] Draft spec',
    '![[Pasted image 20261225183325.png]]',
  ].join('\n');

  assert.equal(hasBodyImage(withImgAndTasks), true);
  assert.deepEqual(summarizeCardBody(withImgAndTasks, 'en'), {
    subtasks: { total: 2, completed: 1 },
    hasImage: true,
    previewLine: 'Prepare the materials',
  });

  const onlyImg = '![[cover.png|400]]';
  assert.equal(hasBodyImage(onlyImg), true);
  assert.deepEqual(summarizeCardBody(onlyImg, 'zh'), {
    subtasks: { total: 0, completed: 0 },
    hasImage: true,
    previewLine: '[图片]',
  });

  const fencedImg = '```\n![[not-an-image.png]]\n```\nPlain text';
  assert.equal(hasBodyImage(fencedImg), false);
});

test('extractCleanInlineEditText and mergeCleanInlineEditText keep metadata, detail note, canvas, and blockId lossless', () => {
  const raw = [
    '[[docs/D13.md|D13 训练执行器]] [[docs/D13.canvas|导图]] #P0 @{2026-12-31} #部署 #后端 ^blk9',
    '- [ ] 步骤 1',
    '![[shot.png]]',
  ].join('\n');

  const clean = extractCleanInlineEditText(raw);
  assert.equal(clean, 'D13 训练执行器\n- [ ] 步骤 1\n![[shot.png]]');

  // Editing only the body keeps line 1 byte-for-byte identical
  const bodyEdited = mergeCleanInlineEditText(
    raw,
    'D13 训练执行器\n- [x] 步骤 1\n- [ ] 步骤 2\n![[shot.png]]'
  );
  assert.equal(
    bodyEdited,
    [
      '[[docs/D13.md|D13 训练执行器]] [[docs/D13.canvas|导图]] #P0 @{2026-12-31} #部署 #后端 ^blk9',
      '- [x] 步骤 1',
      '- [ ] 步骤 2',
      '![[shot.png]]',
    ].join('\n')
  );

  // Renaming the title updates the detail-note alias while preserving target, canvas, priority, date, tags, block-id
  const renamed = mergeCleanInlineEditText(raw, 'D13 调度核心开发\n- [ ] 步骤 1');
  assert.equal(
    renamed,
    '[[docs/D13.md|D13 调度核心开发]] [[docs/D13.canvas|导图]] #P0 @{2026-12-31} #部署 #后端 ^blk9\n- [ ] 步骤 1'
  );

  // Typing new inline metadata on line 1 merges cleanly
  const withTyped = mergeCleanInlineEditText(
    'Simple task #P2 #docs',
    'Simple task updated #P0 #urgent\n- [ ] Check'
  );
  assert.equal(withTyped, 'Simple task updated #P0 #docs #urgent\n- [ ] Check');
});

test('shouldContinueListOnEnter distinguishes non-empty list lines from empty markers and plain titles', () => {
  assert.equal(shouldContinueListOnEnter('- [ ] Prepare the materials'), true);
  assert.equal(shouldContinueListOnEnter('  - [x] Done item'), true);
  assert.equal(shouldContinueListOnEnter('- bullet text'), true);
  assert.equal(shouldContinueListOnEnter('1. numbered item'), true);
  assert.equal(shouldContinueListOnEnter('- [ ] '), false);
  assert.equal(shouldContinueListOnEnter('- '), false);
  assert.equal(shouldContinueListOnEnter('Plain task title'), false);
  assert.equal(nextListMarker('  > 009) [x] done'), '  > 010) [ ] ');
  assert.equal(nextListMarker('  - [ ]   '), null);
  assert.equal(nextListMarker('  + a'), '  + ');
});

test('map rendered tasks to source lines, ignoring code and comments, including ordered lists', () => {
  const body = [
    'Notes',
    '',
    '    - [ ] sample',
    '',
    '<!--',
    '- [ ] hidden',
    '-->',
    '',
    '1. [ ] real <!-- marker -->',
    '   - [x] nested',
    '',
    '> - [ ] quote',
  ].join('\r\n');
  const raw = 'Title ^parent\r\n' + body;
  assert.deepEqual(parseBodySubtasks(body), { total: 3, completed: 1 });
  assert.equal(toggleBodyCheckbox(raw, 0), raw.replace('[ ] real', '[x] real'));
  assert.equal(toggleBodyCheckbox(raw, 1), raw.replace('[x] nested', '[ ] nested'));
  assert.equal(toggleBodyCheckbox(raw, 2), raw.replace('[ ] quote', '[x] quote'));
});

test('summary and checkbox count use the same visible lines', () => {
  const body = '~~~md\n- [x] sample\n![[sample.png]]\n~~~\n\n- [ ] Actual';
  assert.deepEqual(summarizeCardBody(body), {
    subtasks: { total: 1, completed: 0 },
    hasImage: false,
    previewLine: 'Actual',
  });
});

test('a new link must never silently detach a hidden detail note', () => {
  for (const raw of ['[[docs/Spec|Spec]] #P1', '[Spec](docs/Spec.md) #P1']) {
    for (const link of ['[[Other]]', '[Other](other.md)']) {
      assert.equal(mergeCleanInlineEditText(raw, 'Spec see ' + link), raw);
    }
  }
});

test('inline editing preserves CRLF, including a renamed title', () => {
  const raw = 'Spec #P1\r\n- [ ] Step\r\n  detail';
  assert.equal(
    mergeCleanInlineEditText(raw, 'Spec\n- [x] Step\n  detail'),
    raw.replace('[ ]', '[x]')
  );
  assert.deepEqual(mergeInlineDraft(raw, raw, 'Spec\n- [x] Step\n  detail'), {
    raw: raw.replace('[ ]', '[x]'),
  });
  assert.equal(
    mergeCleanInlineEditText(raw, 'Plan\n- [ ] Step\n  detail'),
    raw.replace('Spec', 'Plan')
  );
});

test('independent edits merge, conflicting edits keep the draft open', () => {
  const base = 'Old #P1\n- [ ] Child';
  const checked = 'Old #P1\n- [x] Child';
  assert.deepEqual(mergeInlineDraft(base, checked, 'New\n- [ ] Child'), {
    raw: 'New #P1\n- [x] Child',
  });
  assert.deepEqual(mergeInlineDraft(base, 'New #P0\n- [ ] Child', 'Old\nDraft'), {
    raw: 'New #P0\nDraft',
  });
  assert.deepEqual(mergeInlineDraft(base, checked, 'Old\nDraft'), { error: 'conflict' });
  assert.deepEqual(mergeInlineDraft(base, 'Other #P1', 'New\n- [ ] Child'), { error: 'conflict' });
  const link = '[[docs/Spec|Title]] #P1';
  assert.deepEqual(mergeInlineDraft(link, link, 'Title [[Other]]'), { error: 'link' });
  assert.deepEqual(mergeInlineDraft(base, base, '\nBody'), { error: 'empty' });
});

test('explicit priority and date edits compare against both versions of the hidden fields', () => {
  const base = 'Review #P1 @{2026-12-20}';
  const live = 'Review #P0 @{2026-12-22}';
  for (const draft of [
    'Review #P2',
    'Review @{2026-12-23}',
    'Plan #P2',
    'Plan @{2026-12-22..2026-12-23}',
  ]) {
    assert.deepEqual(mergeInlineDraft(base, live, draft), { error: 'conflict' });
  }
  assert.deepEqual(mergeInlineDraft(base, live, 'Review #P0 @{2026-12-22}'), { raw: live });
  assert.deepEqual(mergeInlineDraft(base, live, 'Plan'), { raw: 'Plan #P0 @{2026-12-22}' });
  assert.deepEqual(mergeInlineDraft(base, 'Renamed #P1 @{2026-12-22}', 'Review #P2'), {
    raw: 'Renamed #P2 @{2026-12-22}',
  });
  assert.deepEqual(
    mergeInlineDraft('A !{2026-12-20}', 'A !{2026-12-22}', 'A !{2026-12-23}', { trigger: '!' }),
    { error: 'conflict' }
  );
});

test('comment detection ignores literal and escaped percent signs', () => {
  for (const example of [
    'text ' + String.fromCharCode(96) + '%%' + String.fromCharCode(96),
    '\\%%',
    '%\\%',
  ]) {
    const body = example + '\n- [ ] Real\n\n%%\n- [ ] Hidden\n%%\n\n- [x] Done';
    assert.deepEqual(parseBodySubtasks(body), { total: 2, completed: 1 });
    assert.equal(
      toggleBodyCheckbox('Title\n' + body, 0),
      'Title\n' + body.replace('[ ] Real', '[x] Real')
    );
  }
});
