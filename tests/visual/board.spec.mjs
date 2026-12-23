import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

import { bundle } from './bundle.mjs';

// Fail on browser errors even if all DOM checks pass.
const test = base.extend({
  page: async ({ page }, use) => {
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.stack || e.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });
    await page.context().route('**/*', (route) => {
      errors.push('Unexpected request: ' + route.request().resourceType());
      return route.abort();
    });
    await page.clock.setFixedTime(new Date('2026-12-20T04:00:00Z'));
    await use(page);
    expect(errors, 'Unexpected browser errors or network activity').toEqual([]);
  },
});

const sample = readFileSync('tests/visual/sample.md', 'utf8');
let assets;
test.beforeAll(async () => {
  assets = await bundle();
});

async function openBoard(page, { markdown = sample, theme = 'light', lang = 'zh' } = {}) {
  await page.goto('about:blank');
  await page.setContent(
    '<!doctype html><html lang="' +
      lang +
      '"><body class="theme-' +
      theme +
      '"><div class="workspace-leaf-content" data-type="kanban"><div class="view-content"></div></div>' +
      '<div id="app"></div><div id="notice" role="status"></div></body></html>'
  );
  await page.addStyleTag({ content: assets.css });
  await page.addScriptTag({ content: assets.js });
  await page.evaluate((md) => window.mountBoard(md), markdown);
  await expect(page.getByRole('tab')).toHaveCount(5);
  await page.evaluate(() => document.fonts.ready.then(() => true));
}

async function capture(page, info, name) {
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path, animations: 'disabled', caret: 'hide' });
  await info.attach(name, { path, contentType: 'image/png' });
}

const source = (page) => page.evaluate(() => window.boardMarkdown());
const tab = (page, name) => page.getByRole('tab', { name, exact: true });
const lane = (page, name) =>
  page.locator('.kanban-plugin__lane').filter({
    has: page.locator('.kanban-plugin__lane-title-text').getByText(name, { exact: true }),
  });
const card = (page, text) => page.locator('.kanban-plugin__item-wrapper').filter({ hasText: text });

const views = [
  ['看板', 'Board', '.kanban-plugin__board'],
  ['泳道', 'Swimlane', '.kp-swimlane-viewport'],
  ['表格', 'Table', '.kp-table-scroll'],
  ['时间轴', 'Timeline', '.kp-timeline-view'],
  ['便签', 'Notes', '.kp-notes-view'],
];

for (const [width, height, theme, lang] of [
  [1440, 900, 'light', 'zh'],
  [1024, 660, 'dark', 'zh'],
  [430, 780, 'light', 'en'],
]) {
  test('views ' + theme + ' ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    await openBoard(page, { theme, lang });
    for (const [zh, en, selector] of views) {
      const button = tab(page, lang === 'zh' ? zh : en);
      await expect(button).toBeInViewport({ ratio: 0.98 });
      await button.click();
      await expect(button).toHaveAttribute('aria-selected', 'true');
      const panel = page.locator(selector);
      await expect(panel).toBeVisible();
      await expect(panel).toContainText(en === 'Notes' ? '改进导航' : '整理需求');
      await expect(page.locator('.kp-toolbar .kp-primary-btn')).toBeInViewport({ ratio: 0.98 });
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width
      );
      await capture(page, info, en);
    }
  });
}

test('note input, IME, conversion, editing and Markdown reopen', async ({ page }, info) => {
  await openBoard(page);
  await tab(page, '便签').click();
  const draft = page.getByLabel('新便签', { exact: true }).and(page.locator('textarea'));
  await draft.fill('制作示例');
  await draft.dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
  await expect(draft).toHaveValue('制作示例');
  await draft.press('Shift+Enter');
  await page.keyboard.insertText('- 第一步\n- 第二步');
  await expect(draft).toHaveValue('制作示例\n- 第一步\n- 第二步');
  await draft.press('Enter');
  await expect(draft).toHaveValue('');
  const note = page.getByRole('article').filter({ hasText: '制作示例' });
  await expect(note).toHaveCount(1);
  await note.getByText('转为任务').click();
  await expect(note).toHaveCount(0);
  await tab(page, '看板').click();
  const task = card(page, '制作示例');
  await task.locator('summary').click();
  await expect(task.locator('.kp-description-text')).toHaveText('- 第一步\n- 第二步');
  await task.getByText('编辑正文').click();
  const body = page.getByLabel('任务正文', { exact: true });
  await expect(body).toHaveValue('- 第一步\n- 第二步');
  await body.fill('- 第一步\n- 第二步\n- 完成验证');
  await expect(body).toBeFocused();
  await expect(body).toHaveValue('- 第一步\n- 第二步\n- 完成验证');
  await expect(page.locator('#kp-task-title-input')).toHaveValue('制作示例');
  await capture(page, info, 'description');
  await page.getByText('保存更改', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openBoard(page, { markdown: await source(page) });
  await task.locator('summary').click();
  await expect(task.locator('.kp-description-text')).toHaveText('- 第一步\n- 第二步\n- 完成验证');
});

test('insert list only after valid input, cancel and reopen', async ({ page }) => {
  await openBoard(page);
  const before = await source(page);
  const insert = async () => {
    await lane(page, '待办')
      .locator('.kanban-plugin__lane-header-wrapper')
      .getByRole('button', { name: '更多操作' })
      .click();
    await page.getByText('在右侧插入列').click();
  };
  await insert();
  const field = page.getByPlaceholder('输入列名称');
  await expect(field).toBeFocused();
  await field.press('Enter');
  await expect(page.getByRole('alert')).toHaveText('请输入列名称');
  await field.press('Escape');
  await expect(field).toHaveCount(0);
  expect(await source(page)).toBe(before);
  await insert();
  await field.fill('初审');
  await field.press('Enter');
  await expect(page.locator('.kanban-plugin__lane-title-text')).toHaveText([
    '待办',
    '初审',
    '进行中',
    '待验收',
    '已完成',
  ]);
  await openBoard(page, { markdown: await source(page) });
  await expect(page.locator('.kanban-plugin__lane-title-text')).toHaveText([
    '待办',
    '初审',
    '进行中',
    '待验收',
    '已完成',
  ]);
});

test('table edit keeps position and focus across status changes', async ({ page }) => {
  await openBoard(page);
  await tab(page, '表格').click();
  const row = page.locator('.kp-table-row').first();
  await expect(row).toContainText('整理需求');
  const status = row.locator('.kp-status-select');
  await status.focus();
  await status.selectOption({ label: '待验收' });
  await expect(row).toContainText('整理需求');
  await expect(status).toBeFocused();
  await expect(status).toHaveValue('2');
  await tab(page, '看板').click();
  await expect(lane(page, '待验收')).toContainText('整理需求');
});

test('Sunday scheduling stores a single due date', async ({ page }) => {
  await openBoard(page);
  await tab(page, '时间轴').click();
  const unscheduled = page.locator('.kp-tl-unscheduled-item').filter({ hasText: '编写操作指南' });
  await unscheduled.getByLabel('快速排期').selectOption({ label: '本周截止 (12/20)' });
  await expect(unscheduled).toHaveCount(0);
  await expect(page.locator('.kp-tl-row-title').filter({ hasText: '编写操作指南' })).toBeVisible();
  expect(await source(page)).toMatch(/编写操作指南.*@\{2026-12-20\}/);
});

test('drag into occupied list, then undo', async ({ page }, info) => {
  await openBoard(page);
  await expect(card(page, '整理需求')).toBeVisible();
  const start = await card(page, '整理需求').boundingBox();
  const end = await card(page, '绘制原型').boundingBox();
  await page.mouse.move(start.x + 55, start.y + 20);
  await page.mouse.down();
  await page.mouse.move(end.x + 75, end.y + end.height - 5, { steps: 20 });
  await expect(page.locator('.kanban-plugin__drag-container')).toBeVisible();
  await capture(page, info, 'drag');
  await page.mouse.up();
  await expect(lane(page, '进行中')).toContainText('整理需求');
  await expect(lane(page, '待办')).not.toContainText('整理需求');
  await page.locator('.kp-undo button').click();
  await expect(lane(page, '待办')).toContainText('整理需求');
});

test('create a task, filter, complete and reopen', async ({ page }) => {
  await openBoard(page);
  await page.locator('.kp-toolbar .kp-primary-btn').click();
  await page.locator('#kp-task-title-input').fill('验收测试');
  await page.getByText('创建任务', { exact: true }).click();
  await expect(card(page, '验收测试')).toBeVisible();
  await page.locator('.kp-search-input').fill('验收测试');
  await expect(card(page, '整理需求')).not.toBeVisible();
  await expect(card(page, '验收测试')).toBeVisible();
  await page.getByLabel('清除搜索').click();
  await expect(card(page, '整理需求')).toBeVisible();
  await card(page, '验收测试').getByRole('checkbox').check();
  await expect(lane(page, '已完成')).toContainText('验收测试');
  await expect(page.locator('.kp-progress-percent')).toHaveText('40%');
  await openBoard(page, { markdown: await source(page) });
  await expect(card(page, '验收测试').getByRole('checkbox')).toBeChecked();
  await expect(lane(page, '已完成')).toContainText('验收测试');
});

test('board pixels survive a round trip through other views', async ({ page }, info) => {
  await openBoard(page);
  await page.mouse.move(1, 1);
  const screenshot = () =>
    page.locator('.kp-root').screenshot({ animations: 'disabled', caret: 'hide' });
  const before = await screenshot();
  await tab(page, '时间轴').click();
  await expect(page.locator('.kp-timeline-view')).toBeVisible();
  await tab(page, '看板').click();
  await page.mouse.move(1, 1);
  await expect(card(page, '整理需求')).toBeVisible();
  const after = await screenshot();
  if (!before.equals(after)) {
    await info.attach('before', { body: before, contentType: 'image/png' });
    await info.attach('after', { body: after, contentType: 'image/png' });
  }
  expect(before.equals(after), 'Board layout changed after switching tabs').toBe(true);
});

test('undo list insertion, then undo the previous task edit', async ({ page }) => {
  await openBoard(page);
  await lane(page, '进行中').locator('.kanban-plugin__lane-collapse').click();
  const folded = page.locator('.collapse-horizontal');
  await expect(folded).toContainText('进行中');
  await card(page, '整理需求').getByRole('checkbox').check();
  await expect(lane(page, '已完成')).toContainText('整理需求');
  await lane(page, '待办')
    .locator('.kanban-plugin__lane-header-wrapper')
    .getByRole('button', { name: '更多操作' })
    .click();
  await page.getByText('在右侧插入列').click();
  const field = page.getByPlaceholder('输入列名称');
  await field.fill('初审');
  await field.press('Enter');
  await expect(lane(page, '初审')).toBeVisible();
  await expect(folded).toContainText('进行中');
  await page.locator('.kp-undo button').click();
  await expect(lane(page, '初审')).toHaveCount(0);
  await expect(folded).toContainText('进行中');
  await expect(lane(page, '已完成')).toContainText('整理需求');
  await page.locator('.kp-undo button').click();
  await expect(lane(page, '待办')).toContainText('整理需求');
  expect(await source(page)).not.toContain('## 初审');
});

test('quick due selection follows edits, clear, swap and reopen', async ({ page }, info) => {
  await openBoard(page);
  const edit = () => card(page, '整理需求').locator('.kanban-plugin__item-markdown').dblclick();
  await edit();
  const presets = page.locator('.kp-date-presets');
  const selected = presets.locator('button[aria-pressed=true]');
  const due = page.locator('#kp-due-date-input');
  const assertHighlight = async () => {
    const inactive = presets.locator('button[aria-pressed=false]').first();
    const background = await inactive.evaluate(
      (button) => getComputedStyle(button).backgroundColor
    );
    await expect(selected).not.toHaveCSS('background-color', background);
    await expect(selected.locator('svg')).toBeVisible();
  };
  await expect(selected).toHaveText('明天');
  for (const [name, iso] of [
    ['今天', '2026-12-20'],
    ['明天', '2026-12-21'],
    ['3天后', '2026-12-23'],
    ['1周后', '2026-12-27'],
  ]) {
    await presets.getByRole('button', { name, exact: true }).click();
    await expect(selected).toHaveText(name);
    await expect(due).toHaveValue(iso);
    await expect(selected.locator('svg')).toBeVisible();
  }
  await assertHighlight();
  await capture(page, info, 'quick-due');
  await due.fill('2026-12-28');
  await expect(selected).toHaveCount(0);
  await due.fill('2026-12-21');
  await expect(selected).toHaveText('明天');
  await page.getByLabel('清除截止日期').click();
  await expect(selected).toHaveCount(0);
  await page.locator('#kp-start-date-input').fill('2026-12-23');
  await presets.getByText('今天').click();
  await presets.getByText('交换起止日期').click();
  await expect(selected).toHaveText('3天后');
  await page.getByText('保存更改', { exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await openBoard(page, { markdown: await source(page), theme: 'dark' });
  await edit();
  await expect(selected).toHaveText('3天后');
  await assertHighlight();
  await capture(page, info, 'quick-due-dark');
});

test('notes view creates per-note and project canvases with direction and incremental sync', async ({
  page,
}, info) => {
  const md = [
    '---',
    'kanban-plugin: board',
    '---',
    '',
    '## 待办',
    '',
    '- [ ] 整理需求 #P1',
    '',
    '***',
    '',
    '## 便签',
    '',
    '- 数据集',
    '\t- 自己上传',
    '\t\t- ①格式校验',
    '\t\t- ②提示用户仅保存本地',
    '\t- 平台拉取',
    '- 封装训练镜像',
    '',
  ].join('\n');

  await openBoard(page, { markdown: md });
  await tab(page, '便签').click();
  await expect(page.locator('.kp-notes-view')).toBeVisible();

  // Switch direction to down via dropdown menu
  await page.getByLabel('白板排布与追加选项').click();
  await page.getByRole('button', { name: '排布方向：向下树状 ↓' }).click();

  // Create per-note canvas for the structured outline note (unified docs/ folder)
  const datasetCard = page.locator('.kp-note-card').filter({ hasText: '数据集' });
  await datasetCard.getByLabel('创建白板导图（.canvas）').click();
  await expect(datasetCard.getByLabel('打开白板导图（.canvas）')).toBeVisible();
  expect(await source(page)).toContain('[[docs/数据集.canvas|导图]]');
  // Card text stays clean without showing raw trailing "导图" link text
  await expect(datasetCard.locator('.kp-note-card-content')).not.toContainText('导图');

  let vaultFiles = await page.evaluate(() => window.vaultFiles());
  const singleCanvas = JSON.parse(vaultFiles['docs/数据集.canvas']);
  expect(singleCanvas.nodes).toHaveLength(0);
  expect(singleCanvas.edges).toHaveLength(0);

  // Create project-level ideas canvas in docs/
  await page.getByRole('button', { name: '基于当前便签生成项目白板导图（.canvas）' }).click();
  await expect(page.getByRole('button', { name: '打开项目白板（.canvas）' })).toBeVisible();

  // Add a new note and incrementally sync it to the project canvas
  const composer = page.getByLabel('新便签');
  await composer.fill('异常归因结合退出码与日志');
  await composer.press('Enter');
  await page.getByLabel('白板排布与追加选项').click();
  await page.getByRole('button', { name: '追加新便签' }).click();

  vaultFiles = await page.evaluate(() => window.vaultFiles());
  const projectCanvas = JSON.parse(vaultFiles['docs/Demo-ideas.canvas']);
  expect(projectCanvas.nodes.some((n) => n.text === '异常归因结合退出码与日志')).toBe(true);
  await capture(page, info, 'notes-canvas');

  // Convert the canvas-linked note into a task so we can verify its canvas icon is clickable on Board
  await datasetCard.getByRole('button', { name: '转为任务' }).click();

  // Also verify Board task cards display clean text + vertically stacked clickable indicators without hover overlap
  await tab(page, '看板').click();
  const taskCard = card(page, '整理需求');
  await taskCard.hover();
  await taskCard.getByRole('button', { name: '创建任务详情文档 (.md)' }).click();
  await taskCard.hover();
  await taskCard.getByRole('button', { name: '创建白板导图 (.canvas)' }).click();
  await page.mouse.move(1, 1);

  // Both linked note & canvas icons stay visible unhovered and stack vertically (📄 on top, 🔀 below)
  const noteBtn = taskCard.getByRole('button', { name: '打开任务详情文档' });
  const taskCanvasBtn = taskCard.getByRole('button', { name: '打开白板导图' });
  await expect(noteBtn).toBeVisible();
  await expect(taskCanvasBtn).toBeVisible();
  await expect(taskCard.locator('.kanban-plugin__item-markdown')).toHaveText('整理需求');
  const mdSrc = await source(page);
  expect(mdSrc).toContain('[[docs/整理需求.md|整理需求]]');
  expect(mdSrc).toContain('[[docs/整理需求.canvas|导图]]');

  const noteBox = await noteBtn.boundingBox();
  const canvasBox = await taskCanvasBtn.boundingBox();
  expect(noteBox && canvasBox).toBeTruthy();
  // Vertically stacked: same horizontal column, canvas icon sits cleanly below note icon
  expect(Math.abs(noteBox.x - canvasBox.x)).toBeLessThanOrEqual(4);
  expect(canvasBox.y).toBeGreaterThan(noteBox.y + 8);

  // Verify the task's newly created canvas is a clean blank whiteboard
  vaultFiles = await page.evaluate(() => window.vaultFiles());
  expect(JSON.parse(vaultFiles['docs/整理需求.canvas'])).toEqual({ nodes: [], edges: [] });

  // On hover, both expand into a single horizontal bar and remain 100% clickable
  await taskCard.hover();
  await expect(noteBtn).toBeVisible();
  await expect(taskCanvasBtn).toBeVisible();
  const hoverNoteBox = await noteBtn.boundingBox();
  const hoverCanvasBox = await taskCanvasBtn.boundingBox();
  expect(Math.abs(hoverNoteBox.y - hoverCanvasBox.y)).toBeLessThanOrEqual(4);
  expect(hoverCanvasBox.x).toBeGreaterThan(hoverNoteBox.x + 8);
  await noteBtn.click();
  await taskCanvasBtn.click();
  expect(await page.evaluate(() => window.openedFiles.at(-1))).toEqual({
    path: 'docs/整理需求.canvas',
    mode: 'split',
    direction: 'vertical',
  });
  await taskCard.locator('.kanban-plugin__item-markdown').click();
  expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe('docs/整理需求.md');

  // Converted canvas-linked task card also shows clickable canvas icon both unhovered and hovered
  const canvasTaskCard = card(page, '数据集');
  const canvasBtn = canvasTaskCard.getByRole('button', { name: '打开白板导图' });
  await page.mouse.move(1, 1);
  await expect(canvasBtn).toBeVisible();
  await canvasTaskCard.hover();
  await expect(canvasBtn).toBeVisible();
  await canvasBtn.click();

  await page.mouse.move(1, 1);
  await capture(page, info, 'board-linked-clean');
});

test('hover keeps titles stable, swimlane linked cards stay compact, and note footers stay single-row', async ({
  page,
}, info) => {
  const title = '整理需求并检查所有用户反馈的关键内容';
  await page.setViewportSize({ width: 1280, height: 720 });
  await openBoard(page, { markdown: sample.replace('整理需求', title) });
  const boardCard = card(page, title);
  await boardCard.hover();
  await boardCard.getByRole('button', { name: '创建任务详情文档 (.md)' }).click();
  await boardCard.hover();
  await boardCard.getByRole('button', { name: '创建白板导图 (.canvas)' }).click();

  for (const [name, selector, actions] of [
    ['看板', '.kanban-plugin__item-wrapper', '.kanban-plugin__item-postfix-button-wrapper'],
    ['泳道', '.kp-swimlane-card', '.kp-swimlane-card-actions'],
  ]) {
    await tab(page, name).click();
    const c = page.locator(selector).filter({ hasText: title }).first();
    await page.mouse.move(1, 1);
    const beforeCard = await c.boundingBox();
    const beforeText = await c.locator('.kanban-plugin__item-markdown').boundingBox();
    await c.hover();
    const toolbar = c.locator(actions);
    await expect(toolbar.locator('button:visible')).toHaveCount(4);
    const afterCard = await c.boundingBox();
    const afterText = await c.locator('.kanban-plugin__item-markdown').boundingBox();
    // Hovering must not cause title text to wrap/jump or card height to shift
    expect(Math.abs(afterText.height - beforeText.height)).toBeLessThanOrEqual(1);
    expect(Math.abs(afterCard.height - beforeCard.height)).toBeLessThanOrEqual(1);
    await capture(page, info, name === '看板' ? 'hoverBoard' : 'hoverSwim');
    await c.locator('.kanban-plugin__item-markdown').click();
    expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe('docs/' + title + '.md');
  }

  // Linked swimlane card with both .md + .canvas must keep the exact same height as before linking
  await tab(page, '泳道').click();
  await page.mouse.move(1, 1);
  const protoSwim = page.locator('.kp-swimlane-card').filter({ hasText: '绘制原型' }).first();
  const beforeLinkBox = await protoSwim.boundingBox();
  await protoSwim.hover();
  await protoSwim.getByRole('button', { name: '创建任务详情文档 (.md)' }).click();
  await protoSwim.hover();
  await protoSwim.getByRole('button', { name: '创建白板导图 (.canvas)' }).click();
  await page.mouse.move(1, 1);
  const afterLinkBox = await protoSwim.boundingBox();
  expect(Math.abs(afterLinkBox.height - beforeLinkBox.height)).toBeLessThanOrEqual(1);
  await capture(page, info, 'swimlane-compact-linked');

  // Note card footer stays on one crisp horizontal row even when both detail note & canvas are linked
  await tab(page, '便签').click();
  const firstNote = page.locator('.kp-note-card').first();
  await firstNote.getByLabel('创建便签详情文档（适合写长文/贴图）').click();
  await firstNote.getByLabel('创建白板导图（.canvas）').click();
  const convertBtn = firstNote.locator('.kp-note-convert-btn');
  const lastIconBtn = firstNote.locator('.kp-note-icon-actions button').last();
  const convertBox = await convertBtn.boundingBox();
  const lastIconBox = await lastIconBtn.boundingBox();
  expect(Math.abs(convertBox.y - lastIconBox.y)).toBeLessThanOrEqual(6);
  await capture(page, info, 'notes-single-row-footer');

  await tab(page, '表格').click();
  const row = page.locator('.kp-table-row').filter({ hasText: title });
  await row.getByLabel('打开白板导图').click();
  expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe(
    'docs/' + title + '.canvas'
  );
  await row.locator('.kp-table-title-main').click();
  expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe('docs/' + title + '.md');
});

test('blank canvas from edit dialog, link picker, unlink and same title collision', async ({
  page,
}) => {
  await openBoard(page, { markdown: sample.replace('编写操作指南', '整理需求') });
  const cards = card(page, '整理需求');
  await cards.first().locator('.kanban-plugin__item-markdown').dblclick();
  await page.evaluate(() => {
    window.failNextSave = true;
  });
  await page.getByRole('button', { name: '保存并创建导图' }).click();
  await expect(page.getByText('写入文件失败，输入已保留，请重试')).toBeVisible();
  expect(await page.evaluate(() => window.openedFiles)).toHaveLength(0);
  await page.getByRole('button', { name: '保存并创建导图' }).click();
  await expect
    .poll(() => page.evaluate(() => window.openedFiles.at(-1)?.path))
    .toBe('docs/整理需求.canvas');
  await cards.last().hover();
  await cards.last().getByLabel('创建白板导图 (.canvas)').click();
  await page.getByRole('button', { name: '新建独立文件' }).click();
  expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe('docs/整理需求 2.canvas');
  await tab(page, '便签').click();
  const note = page.locator('.kp-note-card').first();
  await note.getByLabel('管理关联文件').click();
  await page.getByRole('button', { name: '关联已有文件' }).click();
  await page.getByRole('button', { name: 'docs/整理需求.canvas', exact: true }).click();
  await note.locator('.kp-note-card-content').click();
  expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe('docs/整理需求.canvas');
  await note.getByLabel('管理关联文件').click();
  await page.getByRole('button', { name: '解除关联 · 白板' }).click();
  await expect(note.getByLabel('创建白板导图（.canvas）')).toBeVisible();
  expect(Object.keys(await page.evaluate(() => window.vaultFiles()))).toHaveLength(2);
});

test('repair an unresolved attachment after reopening without creating files', async ({ page }) => {
  await openBoard(page, {
    markdown: sample.replace('整理需求', '整理需求 [[docs/gone.canvas|导图]]'),
  });
  const c = card(page, '整理需求');
  await expect(c.getByText('修复失效链接')).toHaveCount(0);
  await reviewLinks(page);
  await page.getByRole('button', { name: '解除选中关联 (1)' }).click();
  expect(await source(page)).not.toContain('gone.canvas');
  expect(await source(page)).toContain('整理需求 #P0 #设计 @{2026-12-21}');
  expect(await page.evaluate(() => window.vaultFiles())).toEqual({});
  await c.hover();
  await c.getByLabel('更多操作与移动至状态列').click();
  await page.getByText('创建白板导图 (.canvas)', { exact: true }).click();
  expect(await page.evaluate(() => window.openedFiles.at(-1).path)).toBe('docs/整理需求.canvas');
});

async function reviewLinks(page) {
  await page.locator('.kp-toolbar-actions .kp-more').click();
  await page.getByRole('button', { name: '检查关联文件' }).click();
}

test('inspect, cancel, select, relink, and auto-unlink across cards and notes', async ({
  page,
}, info) => {
  const markdown = sample
    .replace('整理需求', '[[docs/gone.md|整理需求]] [[docs/gone.canvas|导图]]')
    .replace('改进导航', '[[docs/gone.md|改进导航]]');
  await openBoard(page, { markdown });
  await tab(page, '便签').click();
  await expect(page.getByLabel('管理关联文件')).toBeVisible();
  await reviewLinks(page);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox')).toHaveCount(3);
  await dialog.getByRole('checkbox').nth(1).uncheck();
  await capture(page, info, 'check-linked-files');
  await dialog.getByText('取消').click();
  expect(await source(page)).toEqual(markdown);
  await reviewLinks(page);
  await dialog.getByRole('checkbox').nth(1).uncheck();
  await dialog.getByRole('button', { name: '解除选中关联 (2)' }).click();
  expect(await source(page)).not.toContain('gone.md');
  expect(await source(page)).toContain('gone.canvas');
  await page.evaluate(() => window.app.vault.create('new.canvas', '{}').then(() => true));
  await reviewLinks(page);
  await dialog.getByText('重新关联').click();
  await page.getByRole('button', { name: 'new.canvas' }).click();
  expect(await source(page)).toContain('[[new.canvas|导图]]');
  await page.evaluate(() => window.removeAttachment('new.canvas'));
  expect(await source(page)).not.toContain('new.canvas');
  expect(await source(page)).toContain('整理需求 #P0 #设计 @{2026-12-21}');
  await page.locator('.kp-toolbar-actions .kp-more').click();
  await page.getByRole('button', { name: '撤销', exact: true }).last().click();
  expect(await source(page)).toContain('[[new.canvas|导图]]');
});
