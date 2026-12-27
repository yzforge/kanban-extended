import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

// Bundle the real state manager, Markdown parser and serializer. Replace only
// Obsidian integrations and rendering, without opening a vault or writing files.
let notices,
  SortManager,
  DragManager,
  StateManager,
  TFile,
  TFolder,
  getBoardModifiers,
  createOrOpenTaskDetailNote,
  createOrOpenTaskCanvas,
  createOrOpenProjectNoteDetail,
  openOrSyncProjectIdeasCanvas,
  getLinkedTaskNote,
  createOrOpenProjectNoteCanvas;
before(async () => {
  const stubs = {
    obsidian: `export const notices = []; export class Notice { constructor(message) { notices.push(message); } }
      export class TFile {}
      export class TFolder {}
      export class Modal {} export class FuzzySuggestModal {} export class Menu {}
      export const normalizePath = path => path;
      export const moment = { isMoment: () => false };
      export const getLanguage = () => 'zh';
      export const parseYaml = () => ({'kanban-plugin':'board'});
      export const stringifyYaml = () => 'kanban-plugin: board\\n';`,
    'components/Item/helpers': 'export const handleDragOrPaste=()=>{};',
    'components/helpers': `let id=0;
      export const generateInstanceId=()=>String(++id);
      export const applyTemplate=async()=>{};
      export const getDefaultDateFormat=()=>'YYYY-MM-DD', getDefaultTimeFormat=()=>'HH:mm';`,
    'components/Item/MetadataTable': 'export const anyToString = String;',
    'helpers/renderMarkdown': 'export const getNormalizedPath=root=>({root});',
    'helpers/inlineMetadata': `export const getTaskStatusDone=()=>'x', taskFields=new Set(), extractInlineFields=()=>[];`,
    'helpers/hydrateBoard': `export const preprocessTitle=(_,s)=>s;
      export const hydrateItem=(_,item)=>item, hydrateBoard=(_,b)=>b, hydratePostOp=(_,b)=>b;`,
    'helpers/dataview': 'export const getDataviewAPI=()=>null;',
    settingHelpers: `export const defaultMetadataPosition='footer',defaultTimeTrigger='@@',defaultDateTrigger='@';`,
    Settings: 'export const settingKeyLookup=new Set();',
    'src/helpers': 'export const laneTitleWithMaxItems=s=>s;',
  };
  const result = await build({
    stdin: {
      contents: `export {StateManager} from './src/StateManager';
      export {SortManager} from './src/dnd/managers/SortManager';
      export {DragManager} from './src/dnd/managers/DragManager';
      export {TFile,TFolder,notices} from 'obsidian';
      export {getBoardModifiers} from './src/helpers/boardModifiers';
      export {openOrSyncProjectIdeasCanvas,getLinkedTaskNote,createOrOpenTaskDetailNote,createOrOpenTaskCanvas,createOrOpenProjectNoteDetail,createOrOpenProjectNoteCanvas} from './src/helpers/taskNoteService';`,
      resolveDir: process.cwd(),
    },
    bundle: true,
    format: 'esm',
    write: false,
    platform: 'node',
    plugins: [
      {
        name: 'test-host',
        setup(b) {
          b.onResolve({ filter: /.*/ }, ({ path }) => {
            const key = Object.keys(stubs).find((k) => path === k || path.endsWith('/' + k));
            if (key) return { path: key, namespace: 'mock' };
          });
          b.onLoad({ filter: /.*/, namespace: 'mock' }, ({ path }) => ({ contents: stubs[path] }));
        },
      },
    ],
  });
  ({
    notices,
    SortManager,
    DragManager,
    StateManager,
    TFile,
    TFolder,
    getBoardModifiers,
    createOrOpenTaskDetailNote,
    createOrOpenTaskCanvas,
    createOrOpenProjectNoteDetail,
    openOrSyncProjectIdeasCanvas,
    getLinkedTaskNote,
    createOrOpenProjectNoteCanvas,
  } = await import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  ));
  globalThis.activeWindow = globalThis;
  globalThis.app = {
    vault: { getConfig: () => false, getAbstractFileByPath: () => null },
    metadataCache: { getFirstLinkpathDest: () => null },
  };
  Array.prototype.first = function () {
    return this[0];
  };
  Array.prototype.last = function () {
    return this[this.length - 1];
  };
});

const sample =
  '---\nkanban-plugin: board\n---\n\n## 未完成\n\n- [ ] 测试 #P1 #文档 @{2026-12-21} ^abc\n\n## 已完成\n\n***\n\n## 便签\n\n- 甲\n- 乙\n- 丙\n';
async function open(md = sample, previous = undefined) {
  let ready;
  const initialized = new Promise((resolve) => {
    ready = resolve;
  });
  const view = {
    file: previous?.file ?? { path: 'board.md' },
    data: md,
    prerender: async () => {},
    populateViewState: () => ready(),
    initHeaderButtons() {},
    validatePreviewCache() {},
    requestSaveToDisk() {},
  };
  const manager = new StateManager(
    previous?.app ?? globalThis.app,
    view,
    md,
    () => {},
    () => ({}),
    previous?.links
  );
  await initialized;
  assert.deepEqual(manager.state.data.errors, []);
  return manager;
}

// A virtual vault can interleave another board action while a detail file opens.
function mockDetails(m, onOpen) {
  const files = new Map(['docs'].map((path) => [path, Object.assign(new TFolder(), { path })]));
  let writes = 0;
  m.app = {
    vault: {
      getConfig: () => false,
      getAbstractFileByPath: (path) => files.get(path),
      remove: (path) => files.delete(path),
      create: async (path, content) => {
        writes++;
        const file = Object.assign(new TFile(), { path, content });
        files.set(path, file);
        return file;
      },
    },
    metadataCache: { getFirstLinkpathDest: (path) => files.get(path) ?? null },
    fileManager: { generateMarkdownLink: () => '[[short]]' },
    workspace: { getLeaf: () => ({ openFile: onOpen }), setActiveLeaf() {} },
  };
  return () => writes;
}

function removeFile(m, path) {
  m.app.vault.remove(path);
  m.links.record(path);
  m.reconcileLinks();
}

describe('board workflow', () => {
  it('preserves lazy continuations, mixed indentation and hard breaks across unrelated saves', async () => {
    for (const parent of ['- [ ] Parent\nouter\n    - [ ] inner', '- [x] Parent  \n    body']) {
      let markdown = sample.replace('- [ ] 测试', parent + '\n- [ ] 测试');
      for (const priority of ['P2', 'P0']) {
        const m = await open(markdown);
        m.updateItemMetadata([0, 1], { priority });
        markdown = m.getAView().data;
        assert.ok(markdown.includes(parent), markdown);
        assert.ok(markdown.includes('测试 #' + priority), markdown);
      }
      const m = await open(markdown);
      m.updateItemMetadata([0, 0], { priority: 'P2' });
      assert.ok(m.getAView().data.includes(parent.replace('Parent', 'Parent #P2')), m.getAView().data);
    }
  });

  it('keeps multiline notes visible to the editor and copies the body once to new details', async () => {
    const m = await open();
    const body = '- First\n- Second\n    - Nested #P3';
    m.addProjectNote('Plan #P1\n' + body);
    m.convertProjectNoteToTask(m.state.data.notes[0], 0);
    const item = m.state.children[0].children[1];
    assert.equal(item.data.titleRaw, 'Plan #P1\n' + body);
    const count = mockDetails(m, async () => {});
    const params = {
      stateManager: m,
      boardModifiers: getBoardModifiers(m.getAView(), m),
      item,
      path: [0, 1],
      laneTitle: 'Todo',
    };
    const file = await createOrOpenTaskDetailNote(params);
    assert.ok(file.content.endsWith('---\n\n' + body + '\n'));
    assert.ok(m.findTask(item.id).item.data.titleRaw.endsWith('\n' + body));
    file.content = 'Handwritten';
    await createOrOpenTaskDetailNote({ ...params, item: m.findTask(item.id).item });
    assert.equal(count(), 1);
    assert.equal(file.content, 'Handwritten');
    const reopened = await open(m.getAView().data);
    assert.ok(reopened.state.children[0].children[1].data.titleRaw.endsWith('\n' + body));
  });

  it('saves edited body and status together and restores both on undo', async () => {
    const m = await open();
    const before = m.state.children[0].children[0].data.titleRaw;
    const body = 'line one\n\n- Next #P0';
    m.updateItemMetadata([0, 0], { body, laneIndex: 1 });
    const task = m.state.children[1].children[0];
    assert.equal(task.data.titleRaw, before + '\n' + body);
    assert.equal(task.data.metadata.priority, 'P1');
    assert.equal(task.data.blockId, 'abc');
    m.undo();
    assert.equal(m.state.children[0].children[0].data.titleRaw, before);
  });

  it('edits the original note after a prepend, rejects stale writes and undoes a deletion', async () => {
    const m = await open();
    const second = m.state.data.notes[1];
    m.addProjectNote('新增');
    assert.equal(m.updateProjectNote(second, '修改'), true);
    assert.equal(m.updateProjectNote(second, '过期'), false);
    assert.equal(m.deleteProjectNote(second), false);
    m.deleteProjectNote(m.state.data.notes[1]);
    m.undo();
    assert.deepEqual(
      m.state.data.notes.map((n) => n.content),
      ['新增', '甲', '修改', '丙']
    );
  });
  it('keeps notes pinned through a Markdown round trip', async () => {
    const m = await open();
    m.toggleNotePin(m.state.data.notes[1]);
    const reopened = await open(m.getAView().data);
    assert.equal(reopened.state.data.notes[1].content, '乙');
    assert.equal(reopened.state.data.notes[1].pinned, true);
  });
  it('converts in either direction without dropping block IDs or task fields', async () => {
    const m = await open();
    const item = m.state.children[0].children[0];
    m.moveTaskToNotes(item);
    assert.equal(m.state.children[0].children.length, 0);
    m.convertProjectNoteToTask(m.state.data.notes[0], 1);
    const result = m.state.children[1].children[0];
    assert.equal(result.data.checked, true);
    assert.equal(result.data.blockId, 'abc');
    assert.equal(result.data.metadata.priority, 'P1');
    assert.equal(result.data.metadata.dueDateStr, '2026-12-21');
    assert.deepEqual(result.data.metadata.tags, ['#文档']);
    m.undo();
    m.undo();
    assert.equal(m.state.children[0].children[0].id, item.id);
  });
  it('follows a renamed task after moving, then undoes the entire edit', async () => {
    const m = await open();
    const task = m.state.children[0].children[0];
    m.updateItemMetadata([0, 0], { titleFirstLine: '修改', laneIndex: 1 });
    const current = m.findTask(task.id);
    assert.deepEqual(current.path, [1, 0]);
    assert.equal(current.item.data.checked, true);
    assert.ok(current.item.data.titleRaw.startsWith('修改'));
    m.undo();
    assert.equal(m.state.children[0].children[0].data.titleRaw, task.data.titleRaw);
  });
  it('invalidates obsolete undo prompts and prevents rollback across an external reload', async () => {
    const m = await open();
    m.addProjectNote('第一条');
    const stale = m.undoVersion;
    m.addProjectNote('第二条');
    m.undo(stale);
    assert.equal(m.state.data.notes[0].content, '第二条');
    await m.registerView(m.getAView(), sample.replace('甲', '外部修改'), true);
    assert.equal(m.canUndo, false);
    m.undo();
    assert.equal(m.state.data.notes[0].content, '外部修改');
  });

  it('never bulk archives unchecked tasks based only on a lane title', async () => {
    const m = await open(sample.replace('## 已完成', '## 已完成\n\n- [ ] 待复核\n- [x] 确认'));
    await m.archiveCompletedCards();
    assert.deepEqual(
      m.state.data.archive.map((i) => i.data.titleRaw),
      ['确认']
    );
    assert.equal(m.state.children[1].children[0].data.titleRaw, '待复核');
    m.undo();
    assert.equal(m.state.children[1].children.length, 2);
  });

  it('rejects edits during reload and ignores a stale render that finishes last', async () => {
    const m = await open();
    const view = m.getAView();
    let release, started;
    const rendering = new Promise((resolve) => {
      started = resolve;
    });
    const wait = new Promise((resolve) => {
      release = resolve;
    });
    view.prerender = async () => {
      started();
      await wait;
    };
    const old = m.registerView(view, sample.replace('甲', '较早'), true);
    await rendering;
    assert.equal(m.updateProjectNote(m.state.data.notes[0], '加载期间'), false);
    view.prerender = async () => {};
    await m.registerView(view, sample.replace('甲', '最新'), true);
    release();
    await old;
    assert.equal(m.state.data.notes[0].content, '最新');
    assert.equal(m.canUndo, false);
  });

  it('coalesces detail creation and links the original card after an insertion', async () => {
    const m = await open();
    const boardModifiers = getBoardModifiers(m.getAView(), m);
    const item = m.state.children[0].children[0];
    const count = mockDetails(m, async () => {
      boardModifiers.prependItems([0, 0], [m.getNewItem('新增', ' ')]);
    });
    const openDetail = () =>
      createOrOpenTaskDetailNote({
        stateManager: m,
        boardModifiers,
        item,
        path: [0, 0],
        laneTitle: '未完成',
      });
    const [created, duplicate] = await Promise.all([openDetail(), openDetail()]);
    assert.ok(created);
    assert.equal(duplicate, null);
    assert.equal(count(), 1);
    assert.equal(m.state.children[0].children[0].data.titleRaw, '新增');
    assert.ok(m.findTask(item.id).item.data.titleRaw.includes('[[docs/'));
  });

  it('refuses a stale detail link when the note was edited while opening', async () => {
    const m = await open();
    const note = m.state.data.notes[1];
    const count = mockDetails(m, async () => {
      m.updateProjectNote(note, '新的内容');
    });
    const result = await createOrOpenProjectNoteDetail({ stateManager: m, note });
    assert.equal(count(), 1);
    assert.equal(result, null);
    assert.equal(m.state.data.notes[1].content, '新的内容');
  });

  it('undoes archive rotation together with the action that triggered it', async () => {
    const m = await open(sample.replace('## 已完成', '## 已完成\n\n- [x] 甲任务\n- [x] 乙任务'));
    m.getGlobalSettings = () => ({ 'max-archive-size': 1 });
    await m.archiveCompletedCards();
    assert.deepEqual(
      m.state.data.archive.map((i) => i.data.titleRaw),
      ['乙任务']
    );
    m.undo();
    assert.equal(m.state.children[1].children.length, 2);
    assert.equal(m.state.data.archive.length, 0);
    assert.equal(m.canUndo, false);
  });

  it('does not add another undo step when retrying the same saved edit', async () => {
    const m = await open();
    const original = m.state.children[0].children[0].data.titleRaw;
    const patch = { titleFirstLine: '重试', laneIndex: 0 };
    m.updateItemMetadata([0, 0], patch);
    m.updateItemMetadata([0, 0], patch);
    m.undo();
    assert.equal(m.state.children[0].children[0].data.titleRaw, original);
    assert.equal(m.canUndo, false);
  });

  it('keeps at most thirty changes in one board', async () => {
    const m = await open();
    for (let i = 0; i < 32; i++) m.addProjectNote(String(i));
    for (let i = 0; i < 30; i++) m.undo();
    assert.equal(m.state.data.notes[0].content, '1');
    assert.equal(m.canUndo, false);
  });
});

describe('Board interaction regressions', () => {
  function dropFixture() {
    let drops = 0;
    const queued = new Map();
    let serial = 0;
    const win = {
      setTimeout(fn) {
        queued.set(++serial, fn);
        return serial;
      },
      clearTimeout(id) {
        queued.delete(id);
      },
    };
    const dragManager = new DragManager(
      win,
      { on() {}, off() {}, emit() {} },
      new Map(),
      new Map()
    );
    const sorter = new SortManager(
      {
        win,
        dragManager,
        onDrop() {
          drops++;
        },
      },
      'vertical'
    );
    const source = {
      entityId: 'v:::card',
      getPath: () => [0, 0],
      getData: () => ({ type: 'item' }),
    };
    const tail = {
      entityId: 'v:::tail',
      getData: () => ({ type: 'placeholder', sortAxis: 'vertical' }),
      getPath: () => [1, 1],
      getHitbox: () => [120, 80, 220, 120],
    };
    const el = {
      style: { getPropertyValue() {}, setProperty() {}, removeProperty() {} },
      dataset: {},
      classList: { add() {}, remove() {} },
    };
    sorter.registerSortable(tail.entityId, tail, el, el);
    const event = {
      dragEntity: source,
      dragPosition: { x: 160, y: 85 },
      dragEntityMargin: [0, 0, 0, 0],
      dragOriginHitbox: [0, 0, 100, 50],
      primaryIntersection: tail,
    };
    return {
      sorter,
      dragManager,
      event,
      flush() {
        for (const [id, fn] of queued) {
          queued.delete(id);
          fn();
        }
        return drops;
      },
    };
  }
  it('commits a drop released before the hover animation starts, exactly once', () => {
    const { sorter, event, flush } = dropFixture();
    sorter.handleDragEnter(event);
    sorter.handleDragEnd(event);
    assert.equal(flush(), 1);
    assert.equal(sorter.isSorting, false);
  });
  it('does not re-activate hover after leaving a list within one frame', () => {
    const { sorter, event, flush } = dropFixture();
    sorter.handleDragEnter(event);
    sorter.handleDragLeave(event);
    assert.equal(flush(), 0);
    assert.equal(sorter.isSorting, false);
  });
  it('clears the target and does not commit a cancelled pointer gesture', () => {
    const { sorter, dragManager, event, flush } = dropFixture();
    Object.assign(dragManager, event);
    dragManager.emitter.emit = (kind, data) => {
      if (kind === 'dragLeave') sorter.handleDragLeave(data);
      if (kind === 'dragEnd') sorter.handleDragEnd(data);
    };
    sorter.handleDragEnter(event);
    dragManager.dragEnd(true);
    assert.equal(flush(), 0);
    assert.equal(sorter.isSorting, false);
    assert.equal(dragManager.primaryIntersection, undefined);
  });
  it('explains a missed card drop but stays silent on cancellation or a valid drop', () => {
    const { dragManager, event } = dropFixture();
    notices.length = 0;
    Object.assign(dragManager, event);
    dragManager.dragEnd(true);
    Object.assign(dragManager, event);
    dragManager.dragEnd();
    assert.equal(notices.length, 0);
    Object.assign(dragManager, event, { primaryIntersection: undefined });
    dragManager.dragEnd();
    assert.equal(notices.length, 1);
    assert.match(notices[0], /插入线/);
  });
  it('prefers the tail under the pointer over the overlapping last card', () => {
    const { dragManager, event } = dropFixture();
    const last = {
      entityId: 'other',
      getHitbox: () => [120, 20, 220, 76],
      getData: () => ({ type: 'item' }),
    };
    const tail = event.primaryIntersection;
    dragManager.dragPosition = event.dragPosition;
    dragManager.handleHitboxIntersect(
      [120, 55, 220, 105],
      event.dragEntity,
      [last.getHitbox(), tail.getHitbox()],
      [last, tail]
    );
    assert.equal(dragManager.primaryIntersection, tail);
  });
});

describe('Large boards, split panes and Markdown', () => {
  for (const size of [100, 300, 500]) {
    it('preserves ' + size + ' cards across edits, a filtered move, undo and reload', async () => {
      const lines = Array.from(
        { length: size },
        (_, i) => '- [ ] Card ' + i + ' #P' + (i % 4) + ' #demo @{2026-12-20} ^item-' + i
      );
      const m = await open(sample.replace(/- \[ \] 测试[^\n]*/, lines.join('\n')));
      const first = m.getAView();
      const other = { ...first };
      await m.registerView(other, first.data, false);
      const tasks = m.state.children[0].children;
      assert.equal(tasks.length, size);
      const selected = tasks.filter((item) => item.data.metadata.priority === 'P1').at(-1);
      for (let i = 0; i < 12; i++) {
        assert.ok(m.updateItemMetadata([0, i], { titleFirstLine: 'Edited ' + i }));
      }
      assert.ok(m.updateItemMetadata(m.findTask(selected.id).path, { laneIndex: 1 }));
      assert.equal(m.state.children[1].children[0].id, selected.id);
      assert.equal(first.data, other.data);
      m.undo();
      assert.equal(first.data, other.data);
      assert.deepEqual(
        m.state.children[0].children.map((i) => i.id),
        tasks.map((i) => i.id)
      );
      const reloaded = await open(other.data.replace('Edited 1 #', 'Edited by hand #'));
      const rows = reloaded.state.children[0].children;
      assert.equal(rows.length, size);
      assert.ok(rows[1].data.titleRaw.includes('Edited by hand'));
      assert.equal(rows[1].data.metadata.priority, 'P1');
      assert.equal(rows[1].data.metadata.dueDateStr, '2026-12-20');
      assert.equal(new Set(rows.map((i) => i.data.blockId)).size, size);
      assert.equal(reloaded.state.data.notes.length, 3);
    });
  }
  it('undoes list insertion and an earlier edit in order, preserving each pane’s folded lists', async () => {
    const m = await open();
    const view = m.getAView();
    const other = { ...view };
    m.viewSet.add(other);
    const folds = new Map([
      [view, [false, true]],
      [other, [true, false]],
    ]);
    for (const pane of m.viewSet) {
      pane.getViewState = () => folds.get(pane);
      pane.setViewState = (key, value, op) => {
        assert.equal(key, 'list-collapse');
        if (op) for (const v of m.viewSet) folds.set(v, op(folds.get(v)));
        else folds.set(pane, value);
      };
    }
    const initial = m.state;
    m.addProjectNote('Before insert');
    const before = view.data;
    const stale = m.undoVersion;
    const mod = getBoardModifiers(view, m);
    const draft = { ...m.state.children[0], children: [], id: 'new', data: { title: 'Review' } };
    assert.ok(mod.insertLane([1], draft));
    assert.equal(m.canUndo, true);
    assert.deepEqual(folds.get(view), [false, false, true]);
    assert.deepEqual(folds.get(other), [true, false, false]);
    m.undo(stale);
    assert.equal(m.state.children.length, 3);
    m.undo();
    assert.equal(view.data, before);
    assert.equal(other.data, before);
    assert.deepEqual(folds.get(view), [false, true]);
    assert.deepEqual(folds.get(other), [true, false]);
    assert.equal(m.canUndo, true);
    m.undo();
    assert.deepEqual(m.state, initial);
    assert.equal(m.canUndo, false);
  });

  it('still clears history for actual board setting changes', async () => {
    const m = await open();
    m.addProjectNote('Before settings');
    assert.equal(m.canUndo, true);
    const { data } = m.state;
    m.setState({
      ...m.state,
      data: { ...data, settings: { ...data.settings, 'lane-width': 350 } },
    });
    assert.equal(m.canUndo, false);
  });

  it('rejects blank columns and inserts a named column without modifying its neighbours', async () => {
    const m = await open();
    const view = m.getAView();
    view.getViewState = () => [false, true];
    view.setViewState = () => {};
    const mod = getBoardModifiers(view, m);
    const draft = { ...m.state.children[0], children: [], id: 'new', data: { title: '   ' } };
    const md = view.data;
    assert.equal(mod.insertLane([1], draft), false);
    assert.equal(view.data, md);
    draft.data.title = 'Review';
    assert.ok(mod.insertLane([1], draft));
    assert.deepEqual(
      m.state.children.map((l) => l.data.title),
      ['未完成', 'Review', '已完成']
    );
    assert.deepEqual(m.state.data.settings['list-collapse'], [false, false, true]);
    assert.equal((await open(view.data)).state.children[1].data.title, 'Review');
  });

  it('creates .canvas alongside .md detail note in unified docs/ and unlinks only the deleted .canvas file', async () => {
    const m = await open();
    mockDetails(m, async () => {});
    const note = m.state.data.notes[0];

    // 1. Create .md detail note first
    const mdFile = await createOrOpenProjectNoteDetail({ stateManager: m, note });
    assert.ok(mdFile);
    assert.equal(m.state.data.notes[0].content, '[[docs/甲.md|甲]]');

    // 2. Create .canvas on the same note -> both coexist in docs/
    const canvasFile = await createOrOpenProjectNoteCanvas({
      stateManager: m,
      note: m.state.data.notes[0],
    });
    assert.ok(canvasFile);
    assert.equal(m.state.data.notes[0].content, '[[docs/甲.md|甲]] [[docs/甲.canvas|导图]]');

    // 3. Deleting the .canvas file removes only the .canvas link and preserves the .md link
    removeFile(m, 'docs/甲.canvas');
    assert.equal(m.state.data.notes[0].content, '[[docs/甲.md|甲]]');
  });

  it('creates blank per-note canvas and auto-unlinks deleted .md and .canvas files on tasks', async () => {
    const m = await open();
    const createdFiles = new Map<string, string>();
    const origCreate = m.app.vault.create;
    mockDetails(m, async () => {});
    const wrappedCreate = m.app.vault.create;
    m.app.vault.create = async (path: string, data: string) => {
      createdFiles.set(path, data);
      return wrappedCreate(path, data);
    };

    // 1. Per-note canvas starts as a clean blank whiteboard
    const note = m.state.data.notes[0];
    const canvasFile = await createOrOpenProjectNoteCanvas({ stateManager: m, note });
    assert.ok(canvasFile);
    assert.deepEqual(JSON.parse(createdFiles.get('docs/甲.canvas') || '{}'), {
      nodes: [],
      edges: [],
    });

    // 2. Convert canvas-linked note to task, then delete the .canvas -> task keeps plain title without canvas link
    m.convertProjectNoteToTask(m.state.data.notes[0], 0);
    const convertedTask = m.state.children[0].children.find((i) =>
      i.data.titleRaw.includes('甲.canvas')
    );
    assert.ok(convertedTask);

    removeFile(m, 'docs/甲.canvas');
    const afterCanvasDelete = m.findTask(convertedTask.id);
    assert.ok(afterCanvasDelete);
    assert.equal(afterCanvasDelete.item.data.titleRaw, '甲');

    // 3. Task with shortest-path wikilink [[测试]] unlinks cleanly even if fileAccessor is missing
    const firstTask = m.state.children[0].children[0];
    const mod = getBoardModifiers(m.getAView(), m);
    const original = await m.app.vault.create('docs/测试.md', '');
    m.app.metadataCache.getFirstLinkpathDest = (target) => (target === '测试' ? original : null);
    mod.updateItem([0, 0], m.updateItemContent(firstTask, '[[测试]] #P0 @{2026-12-31} #后端'));
    m.state.children[0].children[0].data.metadata.fileAccessor = undefined;
    m.state.children[0].children[0].data.metadata.file = undefined;

    removeFile(m, 'docs/测试.md');
    assert.equal(m.state.children[0].children[0].data.titleRaw, '测试 #P0 @{2026-12-31} #后端');

    // 4. Directly create blank .canvas + .md detail note on a task, then unlink each independently
    const taskForBoth = m.state.children[0].children[0];
    const taskCanvasFile = await createOrOpenTaskCanvas({
      stateManager: m,
      boardModifiers: mod,
      item: taskForBoth,
      path: [0, 0],
      laneTitle: '未完成',
    });
    assert.ok(taskCanvasFile);
    assert.deepEqual(JSON.parse(createdFiles.get('docs/测试.canvas') || '{}'), {
      nodes: [],
      edges: [],
    });
    assert.equal(
      m.state.children[0].children[0].data.titleRaw,
      '测试 [[docs/测试.canvas|导图]] #P0 @{2026-12-31} #后端'
    );

    const taskMdFile = await createOrOpenTaskDetailNote({
      stateManager: m,
      boardModifiers: mod,
      item: m.state.children[0].children[0],
      path: [0, 0],
      laneTitle: '未完成',
    });
    assert.ok(taskMdFile);
    assert.equal(
      m.state.children[0].children[0].data.titleRaw,
      '[[docs/测试.md|测试]] [[docs/测试.canvas|导图]] #P0 @{2026-12-31} #后端'
    );

    // Deleting .md preserves .canvas; deleting .canvas restores clean task with all metadata
    removeFile(m, 'docs/测试.md');
    assert.equal(
      m.state.children[0].children[0].data.titleRaw,
      '测试 [[docs/测试.canvas|导图]] #P0 @{2026-12-31} #后端'
    );
    removeFile(m, 'docs/测试.canvas');
    assert.equal(m.state.children[0].children[0].data.titleRaw, '测试 #P0 @{2026-12-31} #后端');
    m.app.vault.create = origCreate;
  });
});

describe('companion files', () => {
  it('does not unlink short names resolved to a different project', async () => {
    const m = await open(
      sample
        .replace('测试', '[[Plan]] [[Plan.canvas|导图]]')
        .replace('甲', '[[Plan]] [[Plan.canvas|导图]]')
    );
    mockDetails(m, async () => {});
    const plan = await m.app.vault.create('A/docs/Plan.md', '');
    const map = await m.app.vault.create('A/docs/Plan.canvas', '');
    m.app.metadataCache.getFirstLinkpathDest = (path) => (path === 'Plan' ? plan : map);
    m.links.remember(m);
    const raw = m.getAView().data;
    removeFile(m, 'B/docs/Plan.canvas');
    removeFile(m, 'B/docs/Plan.md');
    assert.equal(m.getAView().data, raw);
    removeFile(m, 'A/docs/Plan.md');
    assert.equal(m.state.data.notes[0].content, 'Plan [[Plan.canvas|导图]]');
    assert.match(m.state.children[0].children[0].data.titleRaw, /^Plan \[\[Plan.canvas/);
  });
  it('keeps body references separate from the linked detail file', async () => {
    const m = await open(
      sample.replace('测试', '[[Details]]').replace('^abc', '\n\t- [[Reference]]')
    );
    mockDetails(m, async () => {});
    for (const name of ['Details', 'Reference']) await m.app.vault.create(name + '.md', '');
    const item = m.state.children[0].children[0];
    assert.equal(getLinkedTaskNote(m, item)?.path, 'Details.md');
    removeFile(m, 'docs/Reference.md');
    assert.equal(m.state.children[0].children[0].data.titleRaw, item.data.titleRaw);
  });
  it('retains a standalone canvas across link and unlink with metadata', async () => {
    const m = await open(sample.replace('测试', '[[docs/图.canvas|方案]]'));
    mockDetails(m, async () => {});
    const item = m.state.children[0].children[0];
    await createOrOpenTaskDetailNote({
      stateManager: m,
      boardModifiers: getBoardModifiers(m.getAView(), m),
      item,
      path: [0, 0],
    });
    const raw = () => m.state.children[0].children[0].data.titleRaw;
    assert.match(raw(), /\[\[docs\/方案.md\|方案\]\] \[\[docs\/图.canvas\|方案\]\]/);
    removeFile(m, 'docs/图.canvas');
    assert.match(raw(), /方案.md/);
    assert.doesNotMatch(raw(), /canvas/);
    assert.match(raw(), /#P1/);
  });
  it('coalesces folder and child deletes across notes and tasks and undoes once', async () => {
    const pair = '[[docs/A.md|Plan]] [[docs/A.canvas|Map]]';
    const m = await open(
      sample.replace('测试', pair).replace('甲', pair).replace('乙', '[[docs2/A.md|Other]]')
    );
    mockDetails(m, async () => {});
    for (const path of ['docs/A.md', 'docs/A.canvas']) await m.app.vault.create(path, '');
    m.links.remember(m);
    const old = m.undoVersion;
    m.app.vault.remove('docs/A.md');
    m.app.vault.remove('docs/A.canvas');
    m.links.record('docs/A.md');
    m.links.record('docs');
    m.reconcileLinks();
    assert.equal(m.undoVersion, old + 1);
    assert.match(m.getAView().data, /Plan #P1 #文档 @\{2026-12-21\} \^abc/);
    assert.equal(m.state.data.notes[0].content, 'Plan');
    assert.equal(m.state.data.notes[1].content, '[[docs2/A.md|Other]]');
    m.undo();
    m.reconcileLinks();
    assert.equal(m.state.data.notes[0].content, pair);
    assert.equal(m.canUndo, false);
  });
  it('preserves task text, metadata, fragments, ordinary links and bodies on chained moves', async () => {
    const m = await open(
      sample
        .replace('测试', '[[docs/A.md#Part|Plan]] [Map](docs/A.canvas)')
        .replace('^abc', '^abc\n\t- [[docs/A.md]]')
        .replace('甲', 'See [[docs/A.md]] here')
        .replace('乙', '[Plan](docs/A.md)')
    );
    mockDetails(m, async () => {});
    await m.app.vault.create('docs/A.md', '');
    await m.app.vault.create('docs/A.canvas', '');
    m.links.remember(m);
    m.app.vault.remove('docs/A.md');
    m.app.vault.remove('docs/A.canvas');
    await m.app.vault.create('project files/B.md', '');
    await m.app.vault.create('project files/A.canvas', '');
    m.links.record('docs', 'project files');
    m.links.record('project files/A.md', 'project files/B.md');
    m.reconcileLinks();
    const md = m.getAView().data;
    assert.ok(md.includes('[[project files/B.md#Part|Plan]] [Map](project%20files/A.canvas) #P1'));
    assert.ok(md.includes('- [[docs/A.md]]'));
    assert.ok(md.includes('See [[docs/A.md]] here'));
    assert.ok(md.includes('[Plan](project%20files/B.md)'));
  });
  it('remembers resolved short links across close, ignores unknown short names and missing files', async () => {
    const text = sample
      .replace('测试', '[[Plan]]')
      .replace('甲', '[[Unknown]]')
      .replace('乙', '[[docs/missing.md]]');
    const m = await open(text);
    mockDetails(m, async () => {});
    const file = await m.app.vault.create('external/Plan.md', '');
    m.app.metadataCache.getFirstLinkpathDest = (path) => (path === 'Plan' ? file : null);
    m.links.remember(m);
    m.unregisterView(m.getAView());
    m.app.vault.remove(file.path);
    m.links.record(file.path);
    m.links.record('docs/Unknown.md');
    const reopened = await open(text, m);
    reopened.reconcileLinks();
    assert.ok(reopened.getAView().data.includes('Plan #P1'));
    assert.equal(reopened.state.data.notes[0].content, '[[Unknown]]');
    assert.equal(reopened.state.data.notes[1].content, '[[docs/missing.md]]');
  });
  it('does not unlink a restored file or write a closed board; respects NFC', async () => {
    const m = await open(sample.replace('甲', '[[docs/Café.md|Plan]]'));
    mockDetails(m, async () => {});
    m.links.record('docs/Café.md'.normalize('NFD'));
    await m.app.vault.create('docs/Café.md', '');
    m.reconcileLinks();
    assert.equal(m.canUndo, false);
    m.app.vault.remove('docs/Café.md');
    m.links.record('docs/Café.md'.normalize('NFD'));
    m.reconcileLinks();
    assert.equal(m.state.data.notes[0].content, 'Plan');
    m.unregisterView(m.getAView());
    m.links.record('docs');
    m.reconcileLinks();
    assert.equal(m.state.data.notes[1].content, '乙');
  });
  it('retries a delayed rename destination without clearing an unrelated missing link', async () => {
    const m = await open(
      sample.replace('甲', '[[docs/Old.md|Plan]]').replace('乙', '[[docs/Absent.md]]')
    );
    mockDetails(m, async () => {});
    m.links.record('docs/Old.md', 'docs/New.md');
    m.reconcileLinks();
    assert.equal(m.canUndo, false);
    await m.app.vault.create('docs/New.md', '');
    m.reconcileLinks();
    assert.equal(m.state.data.notes[0].content, '[[docs/New.md|Plan]]');
    assert.equal(m.state.data.notes[1].content, '[[docs/Absent.md]]');
  });
  it('pins explicit links even when the cache suggests a same-named file', async () => {
    const m = await open(sample.replace('测试', '[[docs/Plan.md|Plan]]'));
    mockDetails(m, async () => {});
    const other = await m.app.vault.create('other/Plan.md', '');
    m.app.metadataCache.getFirstLinkpathDest = () => other;
    assert.equal(getLinkedTaskNote(m, m.state.children[0].children[0]), null);
    m.links.record('other/Plan.md');
    m.reconcileLinks();
    assert.equal(m.canUndo, false);
  });
  it('never guesses a folder member from an already broken link', async () => {
    const m = await open(sample.replace('甲', '[[docs/Missing.md|Plan]]'));
    mockDetails(m, async () => {});
    m.links.record('docs');
    m.reconcileLinks();
    assert.equal(m.canUndo, false);
    assert.equal(m.state.data.notes[0].content, '[[docs/Missing.md|Plan]]');
  });
  it('reserves the project filename for the overview', async () => {
    const m = await open(sample.replace('测试', 'Demo-ideas'));
    m.file.basename = 'Demo';
    mockDetails(m, async () => {});
    const file = await createOrOpenTaskCanvas({
      stateManager: m,
      boardModifiers: getBoardModifiers(m.getAView(), m),
      item: m.state.children[0].children[0],
      path: [0, 0],
    });
    assert.equal(file.path, 'docs/Demo-ideas 2.canvas');
  });
  it('does not write on a no-op, malformed input or a concurrent canvas edit', async () => {
    const m = await open();
    m.file.basename = 'Demo';
    mockDetails(m, async () => {});
    const v = m.app.vault;
    const f = await openOrSyncProjectIdeasCanvas({ stateManager: m });
    const append = () => openOrSyncProjectIdeasCanvas({ stateManager: m, syncMissing: true });
    let writes = 0;
    v.read = async (file) => file.content;
    v.process = async (file, fn) => {
      file.content = fn(file.content);
      writes++;
    };
    assert.equal(await append(), f);
    assert.equal(writes, 0);
    m.addProjectNote('New');
    const old = f.content;
    f.content = '{"nodes":{}}';
    assert.equal(await append(), null);
    f.content = old;
    v.read = async (file) => {
      const doc = JSON.parse(file.content);
      doc.nodes[0].x = 77777;
      file.content = JSON.stringify(doc);
      return old;
    };
    assert.equal(await append(), null);
    assert.equal(JSON.parse(f.content).nodes[0].x, 77777);
    assert.equal(writes, 0);
  });
});
