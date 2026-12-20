import { build } from 'esbuild';
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

// Bundle the real state manager, Markdown parser and serializer. Replace only
// Obsidian integrations and rendering, without opening a vault or writing files.
let StateManager,
  TFile,
  TFolder,
  getBoardModifiers,
  createOrOpenTaskDetailNote,
  createOrOpenProjectNoteDetail;
before(async () => {
  const stubs = {
    obsidian: `export class Notice {}
      export class TFile {}
      export class TFolder {}
      export const normalizePath = path => path;
      export const moment = { isMoment: () => false };
      export const getLanguage = () => 'zh';
      export const parseYaml = () => ({'kanban-plugin':'board'});
      export const stringifyYaml = () => 'kanban-plugin: board\\n';`,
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
      export {TFile,TFolder} from 'obsidian';
      export {getBoardModifiers} from './src/helpers/boardModifiers';
      export {createOrOpenTaskDetailNote,createOrOpenProjectNoteDetail} from './src/helpers/taskNoteService';`,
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
    StateManager,
    TFile,
    TFolder,
    getBoardModifiers,
    createOrOpenTaskDetailNote,
    createOrOpenProjectNoteDetail,
  } = await import(
    'data:text/javascript;base64,' + Buffer.from(result.outputFiles[0].contents).toString('base64')
  ));
  globalThis.activeWindow = globalThis;
  globalThis.app = { vault: { getConfig: () => false } };
  Array.prototype.first = function () {
    return this[0];
  };
  Array.prototype.last = function () {
    return this[this.length - 1];
  };
});

const sample =
  '---\nkanban-plugin: board\n---\n\n## 未完成\n\n- [ ] 测试 #P1 #文档 @{2026-12-21} ^abc\n\n## 已完成\n\n***\n\n## 便签\n\n- 甲\n- 乙\n- 丙\n';
async function open(md = sample) {
  let ready;
  const initialized = new Promise((resolve) => {
    ready = resolve;
  });
  const view = {
    file: { path: 'board.md' },
    data: md,
    prerender: async () => {},
    populateViewState: () => ready(),
    initHeaderButtons() {},
    validatePreviewCache() {},
    requestSaveToDisk() {},
  };
  const manager = new StateManager(
    globalThis.app,
    view,
    md,
    () => {},
    () => ({})
  );
  await initialized;
  assert.deepEqual(manager.state.data.errors, []);
  return manager;
}

// A virtual vault can interleave another board action while a detail file opens.
function mockDetails(m, onOpen) {
  const files = new Map(
    ['tasks', 'notes'].map((path) => [path, Object.assign(new TFolder(), { path })])
  );
  let writes = 0;
  m.app = {
    vault: {
      getConfig: () => false,
      getAbstractFileByPath: (path) => files.get(path),
      create: async (path) => {
        writes++;
        const file = Object.assign(new TFile(), { path });
        files.set(path, file);
        return file;
      },
    },
    metadataCache: { getFirstLinkpathDest: (path) => files.get(path) ?? null },
    fileManager: { generateMarkdownLink: (file) => '[[' + file.path + ']]' },
    workspace: { getLeaf: () => ({ openFile: onOpen }), setActiveLeaf() {} },
  };
  return () => writes;
}

describe('board workflow', () => {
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
    assert.ok(m.findTask(item.id).item.data.titleRaw.includes('[[tasks/'));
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
