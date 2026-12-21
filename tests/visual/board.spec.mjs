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
    const background = await inactive.evaluate((button) => getComputedStyle(button).backgroundColor);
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
