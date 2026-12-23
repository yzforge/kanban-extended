import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DEFAULT_PRESET_TAGS,
  DEFAULT_PRESET_TAGS_EN,
  SIMPLE_PRIORITY_LEVELS_EN,
  SIMPLE_PRIORITY_LEVELS_ZH,
  addTagToRawTitle,
  attachCanvasLinkToTaskRawTitle,
  buildDefaultProjectNoteContent,
  buildDefaultTaskNoteContent,
  computeBoardProgress,
  extractDateRangeFromRawTitle,
  extractOrdinaryTagsFromRawTitle,
  extractPriorityFromRawTitle,
  extractStandaloneNoteLinkTarget,
  findCompletedLaneIndex,
  findReopenLaneIndex,
  formatCardTitleForDisplay,
  formatDateBadgeText,
  formatDateRangeToken,
  getDateUrgency,
  getDefaultPresetTags,
  getDefaultPriorityLevels,
  getPriorityToneClass,
  getSemanticStatusTone,
  getSemanticTagTone,
  isCompletedLane,
  isPriorityTag,
  isValidIsoDate,
  linkProjectNoteContent,
  linkTaskTitleInRawTitle,
  matchesProgress,
  mergeBoardAndPresetTags,
  normalizeOrdinaryTag,
  normalizePriority,
  parseDateRangeString,
  parsePresetTagsInput,
  readTaskFields,
  removeTagFromRawTitle,
  sanitizePriorityConfig,
  sanitizeProjectNoteFileName,
  sanitizeTaskNoteFileName,
  scheduleRange,
  scheduleOptions,
  taskBody,
  setDateRangeInRawTitle,
  setPriorityInRawTitle,
  setTagsInRawTitle,
  stripAllMetadataForDisplay,
  stripStructuredMetadataFromFirstLine,
  unlinkProjectNoteContent,
  unlinkTaskTitleInRawTitle,
  updateTaskRawTitle,
} from './taskMetadata.ts';

describe('priority parsing & normalization', () => {
  it('recognizes P0-P3 case-insensitively and rejects non-priority tags', () => {
    assert.equal(normalizePriority('#P0'), 'P0');
    assert.equal(normalizePriority('#p1'), 'P1');
    assert.equal(normalizePriority('p2'), 'P2');
    assert.equal(normalizePriority('#P3'), 'P3');
    assert.equal(normalizePriority('#P4'), null);
    assert.equal(normalizePriority('#P01'), null);
    assert.equal(normalizePriority('#前端'), null);
    assert.equal(isPriorityTag('#p0'), true);
    assert.equal(isPriorityTag('#Bug'), false);
  });

  it('ignores #P0 inside inline code and wikilinks', () => {
    const raw = '修复 `#P0` 在 [[设计文档#P1]] 中的渲染问题 #p2 #前端';
    assert.equal(extractPriorityFromRawTitle(raw), 'P2');
  });

  it('replaces priority in-place, enforces uniqueness, and removes cleanly', () => {
    const raw = '修复深色模式下按钮样式错位 #p2 @{2026-12-20} #UI';
    assert.equal(
      setPriorityInRawTitle(raw, 'P0'),
      '修复深色模式下按钮样式错位 #P0 @{2026-12-20} #UI'
    );
    assert.equal(
      setPriorityInRawTitle(raw, null),
      '修复深色模式下按钮样式错位 @{2026-12-20} #UI'
    );

    const dupes = '任务 #p1 #P2 @{2026-12-20}';
    assert.equal(setPriorityInRawTitle(dupes, 'P0'), '任务 #P0 @{2026-12-20}');
  });

  it('adds priority to untagged task and preserves wikilinks, code, tags, block-id, and sublists', () => {
    const raw =
      '实现 [[登录鉴权]] 与 `JWT` 校验 #后端 ^block-123\n- [ ] 单元测试\n- [ ] 文档更新';
    const updated = setPriorityInRawTitle(raw, 'P0');
    assert.equal(
      updated,
      '实现 [[登录鉴权]] 与 `JWT` 校验 #P0 #后端 ^block-123\n- [ ] 单元测试\n- [ ] 文档更新'
    );
  });
});

describe('date & date-range parsing and serialization', () => {
  it('validates ISO dates strictly', () => {
    assert.equal(isValidIsoDate('2026-12-14'), true);
    assert.equal(isValidIsoDate('2026-02-29'), false);
    assert.equal(isValidIsoDate('2024-02-29'), true);
    assert.equal(isValidIsoDate('2026-13-01'), false);
    assert.equal(isValidIsoDate('invalid'), false);
  });

  it('parses single dueDate and start..due ranges', () => {
    assert.deepEqual(parseDateRangeString('2026-12-20'), {
      startDateStr: null,
      dueDateStr: '2026-12-20',
    });
    assert.deepEqual(parseDateRangeString('2026-12-17..2026-12-21'), {
      startDateStr: '2026-12-17',
      dueDateStr: '2026-12-21',
    });
    // Auto-swaps inverted dates safely
    assert.deepEqual(parseDateRangeString('2026-12-21..2026-12-17'), {
      startDateStr: '2026-12-17',
      dueDateStr: '2026-12-21',
    });
  });

  it('formats single dueDate concisely without redundant range duplication', () => {
    assert.equal(formatDateRangeToken(null, '2026-12-16'), '@{2026-12-16}');
    assert.equal(formatDateRangeToken('2026-12-16', '2026-12-16'), '@{2026-12-16}');
    assert.equal(formatDateRangeToken('2026-12-13', '2026-12-16'), '@{2026-12-13..2026-12-16}');
    assert.equal(formatDateRangeToken('2026-12-16', '2026-12-13'), '@{2026-12-13..2026-12-16}');
    assert.equal(formatDateRangeToken(null, null), '');
  });

  it('updates and removes dates in-place without losing other markdown content', () => {
    const raw = '实现 Markdown 与 PDF 导出功能 #P1 @{2026-12-17..2026-12-21} #导出';
    assert.deepEqual(extractDateRangeFromRawTitle(raw), {
      startDateStr: '2026-12-17',
      dueDateStr: '2026-12-21',
    });

    assert.equal(
      setDateRangeInRawTitle(raw, null, '2026-12-25'),
      '实现 Markdown 与 PDF 导出功能 #P1 @{2026-12-25} #导出'
    );

    assert.equal(
      setDateRangeInRawTitle(raw, null, null),
      '实现 Markdown 与 PDF 导出功能 #P1 #导出'
    );

    const noDate = '补充 README 启动说明';
    assert.equal(
      setDateRangeInRawTitle(noDate, '2026-12-15', '2026-12-18'),
      '补充 README 启动说明 @{2026-12-15..2026-12-18}'
    );
  });

  it('handles Chinese titles, symbols, inline code, links, and sublists in updateTaskRawTitle', () => {
    const raw =
      '修复「暗黑模式」(v1.5+) & `css` 变量 [[主题规范]] #P2 @{2026-12-20} #UI ^id9\n- [ ] 验证浅色\n- [ ] 验证深色';

    const editable = stripStructuredMetadataFromFirstLine(raw);
    assert.equal(editable, '修复「暗黑模式」(v1.5+) & `css` 变量 [[主题规范]] #UI');

    const updated = updateTaskRawTitle(raw, {
      priority: 'P0',
      startDateStr: '2026-12-14',
      dueDateStr: '2026-12-18',
    });
    assert.equal(
      updated,
      '修复「暗黑模式」(v1.5+) & `css` 变量 [[主题规范]] #P0 @{2026-12-14..2026-12-18} #UI ^id9\n- [ ] 验证浅色\n- [ ] 验证深色'
    );
  });

  it('round-trips editing titleFirstLine + priority + dates cleanly without dropping sublists or tags', () => {
    const raw = '实现用户登录与权限校验 #P0 @{2026-12-13..2026-12-16} #后端\n\t- [ ] 补齐刷新 token';
    const next = updateTaskRawTitle(raw, {
      titleFirstLine: '实现 OAuth 登录与 RBAC 校验 #后端 #安全',
      priority: 'P1',
      startDateStr: null,
      dueDateStr: '2026-12-19',
    });
    assert.equal(
      next,
      '实现 OAuth 登录与 RBAC 校验 #P1 @{2026-12-19} #后端 #安全\n\t- [ ] 补齐刷新 token'
    );
  });

  it('handles untagged plain task with no priority and no date', () => {
    const raw = '补充 README 启动说明';
    assert.equal(extractPriorityFromRawTitle(raw), null);
    assert.deepEqual(extractDateRangeFromRawTitle(raw), {
      startDateStr: null,
      dueDateStr: null,
    });
    assert.equal(updateTaskRawTitle(raw, { priority: null, startDateStr: null, dueDateStr: null }), raw);
  });
});

describe('urgency, badge formatting & board progress stats', () => {
  it('classifies overdue, due-soon (<=2d), normal, and completed accurately', () => {
    assert.equal(getDateUrgency('2026-12-13', false, '2026-12-14'), 'overdue');
    assert.equal(getDateUrgency('2026-12-14', false, '2026-12-14'), 'due-soon');
    assert.equal(getDateUrgency('2026-12-16', false, '2026-12-14'), 'due-soon');
    assert.equal(getDateUrgency('2026-12-17', false, '2026-12-14'), 'normal');
    assert.equal(getDateUrgency('2026-12-10', true, '2026-12-14'), 'completed');
    assert.equal(getDateUrgency(null, false, '2026-12-14'), 'none');
  });

  it('formats date badge text cleanly', () => {
    assert.equal(formatDateBadgeText('2026-12-13', '2026-12-16', 2026), '12-13 → 12-16');
    assert.equal(formatDateBadgeText(null, '2026-12-20', 2026), '截止 12-20');
    assert.equal(formatDateBadgeText(null, null, 2026), null);
  });

  it('computes board progress summary correctly', () => {
    const stats = computeBoardProgress(
      [
        { checked: true, dueDateStr: '2026-12-10' },
        { checked: true, dueDateStr: '2026-12-12' },
        { checked: false, dueDateStr: '2026-12-13' }, // overdue
        { checked: false, dueDateStr: '2026-12-16' }, // due-soon (2 days)
        { checked: false, dueDateStr: '2026-12-21' }, // normal
        { checked: false, dueDateStr: null }, // unscheduled
      ],
      '2026-12-14'
    );
    assert.deepEqual(stats, {
      total: 6,
      completed: 2,
      percent: 33,
      dueSoon: 1,
      overdue: 1,
    });
  });
});

describe('ordinary tag manipulation & clean display text', () => {
  it('normalizes tags and rejects priority tags', () => {
    assert.equal(normalizeOrdinaryTag('前端'), '#前端');
    assert.equal(normalizeOrdinaryTag(' #Bug '), '#Bug');
    assert.equal(normalizeOrdinaryTag('#P0'), null);
    assert.equal(normalizeOrdinaryTag('p2'), null);
    assert.equal(normalizeOrdinaryTag('   '), null);
  });

  it('adds, removes, and replaces tags losslessly while preserving code, links, block-id, and sublists', () => {
    const raw =
      '联调 [[项目架构说明]] 中的 `#假标签` 鉴权模块 #P0 @{2026-12-15} #前端 ^blk1\n\t- [ ] 单元测试';

    assert.deepEqual(extractOrdinaryTagsFromRawTitle(raw), ['#前端']);
    assert.equal(
      addTagToRawTitle(raw, '后端'),
      '联调 [[项目架构说明]] 中的 `#假标签` 鉴权模块 #P0 @{2026-12-15} #前端 #后端 ^blk1\n\t- [ ] 单元测试'
    );
    assert.equal(
      removeTagFromRawTitle(raw, '#前端'),
      '联调 [[项目架构说明]] 中的 `#假标签` 鉴权模块 #P0 @{2026-12-15} ^blk1\n\t- [ ] 单元测试'
    );
    assert.equal(
      setTagsInRawTitle(raw, ['#后端', 'Bug']),
      '联调 [[项目架构说明]] 中的 `#假标签` 鉴权模块 #P0 @{2026-12-15} #后端 #Bug ^blk1\n\t- [ ] 单元测试'
    );
  });

  it('strips metadata, tags, links, and backticks cleanly for timeline display', () => {
    const raw = '联调 [[项目架构说明]] 中的 `auth` 鉴权模块 #P0 @{2026-12-15} #前端 #Bug ^x1';
    assert.equal(stripAllMetadataForDisplay(raw), '联调 项目架构说明 中的 auth 鉴权模块');
  });

  it('classifies semantic engineering tag tones and merges preset tags cleanly', () => {
    assert.equal(getSemanticTagTone('#后端'), 'backend');
    assert.equal(getSemanticTagTone('#Bug'), 'bug');
    assert.equal(getSemanticTagTone('#文档'), 'docs');
    assert.equal(getSemanticTagTone('#优化'), 'arch');
    assert.equal(getSemanticTagTone('#部署'), 'ops');
    assert.equal(getSemanticTagTone('#前端'), 'frontend');
    assert.equal(getSemanticTagTone('#自定义'), 'default');

    assert.deepEqual(parsePresetTagsInput('后端, 文档，Bug #P0 前端'), [
      '#后端',
      '#文档',
      '#Bug',
      '#前端',
    ]);

    const merged = mergeBoardAndPresetTags(['#自定义', '#后端'], DEFAULT_PRESET_TAGS);
    assert.equal(merged[0], '#后端');
    assert.deepEqual(DEFAULT_PRESET_TAGS, ['#后端', '#Bug', '#文档', '#优化', '#部署', '#前端']);
    assert.ok(merged.includes('#文档'));
    assert.ok(merged.includes('#自定义'));
    assert.equal(merged.filter((t) => t === '#后端').length, 1);
  });
});

describe('status tones & task detail note helpers', () => {
  it('classifies status tones and completed lanes accurately', () => {
    assert.equal(getSemanticStatusTone('想法'), 'idea');
    assert.equal(getSemanticStatusTone('待办'), 'todo');
    assert.equal(getSemanticStatusTone('进行中'), 'doing');
    assert.equal(getSemanticStatusTone('待验证'), 'verify');
    assert.equal(getSemanticStatusTone('阻塞'), 'blocked');
    assert.equal(getSemanticStatusTone('已完成'), 'done');
    assert.equal(isCompletedLane('已完成'), true);
    assert.equal(isCompletedLane('进行中', false), false);
    assert.equal(isCompletedLane('自定义完成列', true), true);
  });

  it('sanitizes task title into clean filename without metadata or illegal chars', () => {
    assert.equal(
      sanitizeTaskNoteFileName('实现 HTTP/gRPC 登录:权限?校验 #P0 @{2026-12-13..2026-12-16} #后端'),
      '实现 HTTP gRPC 登录 权限 校验'
    );
    assert.equal(sanitizeTaskNoteFileName(''), '未命名任务');
  });

  it('links task title losslessly while keeping priority, dates, tags, block-id, and sublists', () => {
    const raw =
      '实现用户登录与权限校验接口 #P0 @{2026-12-13..2026-12-16} #后端 #优化 ^blk9\n\t- [ ] 子项';
    const linked = linkTaskTitleInRawTitle(
      raw,
      '[[tasks/实现用户登录与权限校验接口|实现用户登录与权限校验接口]]'
    );
    assert.equal(
      linked,
      '[[tasks/实现用户登录与权限校验接口|实现用户登录与权限校验接口]] #P0 @{2026-12-13..2026-12-16} #后端 #优化 ^blk9\n\t- [ ] 子项'
    );
  });

  it('builds clean default note content with frontmatter properties only', () => {
    const md = buildDefaultTaskNoteContent({
      title: '实现用户登录与权限校验接口',
      boardBasename: '开发需求',
      status: '进行中',
      priority: 'P0',
      startDateStr: '2026-12-13',
      dueDateStr: '2026-12-16',
      tags: ['#后端'],
    });
    assert.ok(md.includes('source: "[[开发需求]]"'));
    assert.ok(md.includes('status: 进行中'));
    assert.ok(md.includes('priority: P0'));
    assert.ok(md.includes('start: 2026-12-13'));
    assert.ok(md.includes('due: 2026-12-16'));
    assert.ok(md.includes('  - 后端'));
    assert.ok(!md.includes('## 背景与目标'));
    assert.ok(md.endsWith('---\n'));
  });

  it('supports English locale outputs for badges, preset tags, and task notes', () => {
    assert.equal(formatDateBadgeText(null, '2026-12-20', 2026, 'en'), 'Due 12-20');
    assert.equal(sanitizeTaskNoteFileName('', '@', 'en'), 'Untitled Task');
    assert.deepEqual(getDefaultPresetTags('en'), DEFAULT_PRESET_TAGS_EN);
    const mdEn = buildDefaultTaskNoteContent({
      title: 'Implement auth middleware',
      boardBasename: 'roadmap',
      boardLink: 'projects/roadmap|roadmap',
      status: 'In Progress',
      priority: 'P0',
      locale: 'en',
    });
    assert.ok(mdEn.includes('source: "[[projects/roadmap|roadmap]]"'));
    assert.ok(mdEn.includes('status: In Progress'));
    assert.ok(!mdEn.includes('## Background & Goals'));
  });

  it('unlinks standalone task detail wikilink/mdlink losslessly without touching inline prose links', () => {
    const wikiLinked =
      '[[tasks/D02 训练循环、超参与 Loss 曲线实测|D02 训练循环、超参与 Loss 曲线实测]] #P1 @{2026-12-16} #调研 ^blk1\n\t- [ ] sub';
    assert.equal(
      unlinkTaskTitleInRawTitle(wikiLinked),
      'D02 训练循环、超参与 Loss 曲线实测 #P1 @{2026-12-16} #调研 ^blk1\n\t- [ ] sub'
    );

    const mdLinked = '[Implement auth](tasks/Implement%20auth.md) #P0 @{2026-12-15} #backend';
    assert.equal(unlinkTaskTitleInRawTitle(mdLinked), 'Implement auth #P0 @{2026-12-15} #backend');

    const proseWithInlineLink = '联调 [[项目架构说明]] 中的 `auth` 模块 #P1 @{2026-12-18}';
    assert.equal(unlinkTaskTitleInRawTitle(proseWithInlineLink), proseWithInlineLink);
  });

  it('finds completed and reopen lane indices accurately for bidirectional checkbox sync', () => {
    const zhLanes = [
      { title: '想法' },
      { title: '待办' },
      { title: '进行中' },
      { title: '已完成' },
    ];
    assert.equal(findCompletedLaneIndex(zhLanes), 3);
    assert.equal(findReopenLaneIndex(zhLanes, 3), 2);

    const enNoDoing = [{ title: 'Backlog' }, { title: 'Todo' }, { title: 'Done' }];
    assert.equal(findCompletedLaneIndex(enNoDoing), 2);
    assert.equal(findReopenLaneIndex(enNoDoing, 2), 1);
  });

  it('supports customizable priority schemes (Chinese 3-level, English 3-level, and custom N-level)', () => {
    // Chinese 3-level: 高 / 中 / 低
    const zhTask = '优化向量检索延迟 #高 @{2026-12-20} #后端';
    assert.equal(
      extractPriorityFromRawTitle(zhTask, '@', SIMPLE_PRIORITY_LEVELS_ZH),
      '高'
    );
    assert.deepEqual(
      extractOrdinaryTagsFromRawTitle(zhTask, '@', SIMPLE_PRIORITY_LEVELS_ZH),
      ['#后端']
    );
    assert.equal(
      setPriorityInRawTitle(zhTask, '低', '@', SIMPLE_PRIORITY_LEVELS_ZH),
      '优化向量检索延迟 #低 @{2026-12-20} #后端'
    );
    assert.equal(getPriorityToneClass('高', SIMPLE_PRIORITY_LEVELS_ZH), 'kp-tone-red');
    assert.equal(getPriorityToneClass('低', SIMPLE_PRIORITY_LEVELS_ZH), 'kp-tone-blue');

    // English 3-level case-insensitive normalization
    const enTask = 'Ship v1.1 release #medium #docs';
    assert.equal(
      extractPriorityFromRawTitle(enTask, '@', SIMPLE_PRIORITY_LEVELS_EN),
      'Medium'
    );
    assert.equal(
      setPriorityInRawTitle(enTask, 'High', '@', SIMPLE_PRIORITY_LEVELS_EN),
      'Ship v1.1 release #High #docs'
    );

    // Config sanitizer deduplicates, trims #, and enforces valid colors
    const custom = sanitizePriorityConfig([
      { id: '#S', label: 'Top', color: 'purple' },
      { id: 's', label: 'Duplicate', color: 'red' },
      { id: 'A', label: 'Second', color: 'green' },
      { id: '   ', label: 'Empty', color: 'blue' },
    ]);
    assert.equal(custom.length, 2);
    assert.deepEqual(custom[0], { id: 'S', label: 'Top', color: 'purple' });
    assert.deepEqual(custom[1], { id: 'A', label: 'Second', color: 'green' });
  });

  it('links, extracts, unlinks, and creates frontmatter for project note detail pages', () => {
    const rawNote = '封装镜像让缓存自动落到 `/tmp`：需要贴架构图\n补充说明行';
    assert.equal(
      sanitizeProjectNoteFileName(rawNote),
      '封装镜像让缓存自动落到 tmp：需要贴架构图'
    );

    const linked = linkProjectNoteContent(
      rawNote,
      '[[notes/封装镜像让缓存自动落到 tmp：需要贴架构图|封装镜像让缓存自动落到 `/tmp`：需要贴架构图]]'
    );
    assert.equal(
      extractStandaloneNoteLinkTarget(linked),
      'notes/封装镜像让缓存自动落到 tmp：需要贴架构图'
    );
    assert.equal(unlinkProjectNoteContent(linked), rawNote);

    // Inline link inside prose should NOT be treated as a standalone detail link
    const inlineNote = '参考 [[架构图]] 梳理权限方案';
    assert.equal(extractStandaloneNoteLinkTarget(inlineNote), null);
    assert.equal(unlinkProjectNoteContent(inlineNote), inlineNote);

    const fm = buildDefaultProjectNoteContent({
      boardBasename: 'board',
      boardLink: '10-阶段项目/gpustack/board|board',
    });
    assert.equal(fm, '---\nsource: "[[10-阶段项目/gpustack/board|board]]"\n---\n');

    // Coexistence with trailing .canvas link
    const withCanvas = '数据集方案 [[notes/数据集方案.canvas|导图]]\n- 自己上传';
    assert.equal(sanitizeProjectNoteFileName(withCanvas), '数据集方案');
    assert.equal(extractStandaloneNoteLinkTarget(withCanvas), null);

    assert.equal(formatCardTitleForDisplay('[[manual.pdf|Manual]]'), '[[manual.pdf|Manual]]');
    assert.equal(formatCardTitleForDisplay('[Manual](manual.pdf)'), '[Manual](manual.pdf)');
    const linkedWithCanvas = linkProjectNoteContent(withCanvas, '[[notes/数据集方案|数据集方案]]');
    assert.equal(
      linkedWithCanvas,
      '[[notes/数据集方案|数据集方案]] [[notes/数据集方案.canvas|导图]]\n- 自己上传'
    );
    assert.equal(extractStandaloneNoteLinkTarget(linkedWithCanvas), 'notes/数据集方案');
    assert.equal(unlinkProjectNoteContent(linkedWithCanvas), withCanvas);

    // Clean card display helper strips trailing .canvas link & optionally unwraps standalone .md link
    assert.equal(
      formatCardTitleForDisplay(linkedWithCanvas),
      '数据集方案\n- 自己上传'
    );
    assert.equal(
      formatCardTitleForDisplay(withCanvas),
      '数据集方案\n- 自己上传'
    );
    assert.equal(
      formatCardTitleForDisplay('联调 [[架构说明]] 模块 [[docs/架构.canvas|导图]]'),
      '联调 [[架构说明]] 模块'
    );
  });
});

describe('view and editor consistency', () => {
  it('recognizes whole completion labels and respects explicitly marked lanes', () => {
    for (const lane of ['未完成', '待完成', 'Not done', 'Undone', '未上线', 'Not closed']) {
      assert.equal(isCompletedLane(lane), false, lane);
    }
    for (const lane of ['✅ 已完成', ' Done ', 'Completed', '已上线']) {
      assert.equal(isCompletedLane(lane), true, lane);
    }
    assert.equal(isCompletedLane('交付', true), true);
  });

  it('keeps typed metadata separate from code, block IDs and subitems', () => {
    const raw = '整理反馈 `#P3` #P1 #前端 @{2026-12-21} ^ab\n- [ ] 子任务 #P2';
    const fields = readTaskFields(raw, '@', getDefaultPriorityLevels());
    assert.equal(fields.priority, 'P1');
    assert.equal(fields.startDateStr, null);
    assert.equal(fields.dueDateStr, '2026-12-21');
    assert.deepEqual(fields.tags, ['#前端']);
    assert.equal(updateTaskRawTitle(raw, { priority: 'P0' }), raw.replace('#P1', '#P0'));
  });

  it('filters through the inclusive two-day deadline and excludes completed tasks', () => {
    const today = '2026-12-31';
    assert.equal(matchesProgress('due-soon', false, today, today), true);
    assert.equal(matchesProgress('due-soon', false, '2027-01-02', today), true);
    assert.equal(matchesProgress('due-soon', false, '2027-01-03', today), false);
    assert.equal(matchesProgress('overdue', false, '2026-12-30', today), true);
    assert.equal(matchesProgress('overdue', true, '2026-12-30', today), false);
    assert.equal(matchesProgress('done', true, null, today), true);
    assert.equal(matchesProgress('open', false, null, today), true);
  });

  it('uses Monday to Sunday even across years and avoids single-day ranges', () => {
    assert.deepEqual(scheduleRange('2026-12-27', 'next'), {
      startDateStr: '2026-12-28', dueDateStr: '2027-01-03',
    });
    assert.deepEqual(scheduleRange('2026-12-27', 'week'), {
      startDateStr: null, dueDateStr: '2026-12-27',
    });
    assert.equal(scheduleRange('2026-12-31', 'tomorrow').dueDateStr, '2027-01-01');
  });
});

describe('task descriptions and date previews', () => {
  it('preserves raw Markdown on edits and supports explicit clearing', () => {
    const initial = 'Title #P0 ^task\r\n    indented\r\n- child';
    assert.equal(taskBody(initial), '    indented\r\n- child');
    const updated = updateTaskRawTitle(initial, { titleFirstLine: 'Next', body: '- list\n  - child' });
    assert.equal(updated, 'Next #P0 ^task\n- list\n  - child');
    assert.equal(updateTaskRawTitle(updated, { body: '' }), 'Next #P0 ^task');
    assert.equal(updateTaskRawTitle(initial, {}), initial);
  });
  it('distinguishes a Sunday deadline from the remaining range, including year boundaries', () => {
    const week = (day: string) => {
      const option = scheduleOptions(day, 'zh').find((o) => o.preset === 'week');
      assert.ok(option);
      return option;
    };
    assert.equal(week('2026-12-20').label, '本周截止 (12/20)');
    assert.equal(week('2026-12-20').range.startDateStr, null);
    assert.equal(week('2026-12-18').label, '本周剩余 (12/18 – 12/20)');
    const next = scheduleOptions('2026-12-27', 'en').find((o) => o.preset === 'next');
    assert.ok(next);
    assert.equal(next.label, 'Next week (12/28 – 2027-01-03)');
    assert.deepEqual(next.range, scheduleRange('2026-12-27', 'next'));
  });

  it('attaches .canvas link to tasks and preserves it across title, priority, date, tag, and detail-note edits', () => {
    const base = '实现登录权限 #P0 @{2026-12-20..2026-12-25} #后端 ^blk1\n补充说明';
    const withCanvas = attachCanvasLinkToTaskRawTitle(base, '[[docs/实现登录权限.canvas|导图]]');
    assert.equal(
      withCanvas,
      '实现登录权限 [[docs/实现登录权限.canvas|导图]] #P0 @{2026-12-20..2026-12-25} #后端 ^blk1\n补充说明'
    );
    assert.equal(sanitizeTaskNoteFileName(withCanvas), '实现登录权限');

    // Linking a .md detail note keeps the .canvas link intact
    const withBoth = linkTaskTitleInRawTitle(withCanvas, '[[docs/实现登录权限.md|实现登录权限]]');
    assert.equal(
      withBoth,
      '[[docs/实现登录权限.md|实现登录权限]] [[docs/实现登录权限.canvas|导图]] #P0 @{2026-12-20..2026-12-25} #后端 ^blk1\n补充说明'
    );

    // Editing task title / priority in modal preserves the .canvas link cleanly
    const edited = updateTaskRawTitle(withCanvas, {
      titleFirstLine: '实现登录与鉴权',
      priority: 'P1',
    });
    assert.equal(
      edited,
      '实现登录与鉴权 [[docs/实现登录权限.canvas|导图]] #P1 @{2026-12-20..2026-12-25} #后端 ^blk1\n补充说明'
    );
  });
});
