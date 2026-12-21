import { Menu, Notice, TFile, normalizePath } from 'obsidian';
import { StateManager } from 'src/StateManager';
import { applyTemplate } from 'src/components/helpers';
import { Item, ProjectNote } from 'src/components/types';
import { Path } from 'src/dnd/types';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { chooseAction, selectAttachment } from './attachmentDialogs';
import { ensureDocs, resolveTarget } from './boardFiles';
import { BoardModifiers } from './boardModifiers';
import {
  attachCanvasLinkToNote,
  detachCanvasLinkFromNote,
  extractCanvasLinkTarget,
  serializeCanvasDocument,
  stripCanvasLinkForDisplay,
} from './noteCanvas';
import { ProjectRequest, projectCanvas, projectPath } from './projectCanvas';
import {
  attachCanvasLinkToTaskRawTitle,
  buildDefaultProjectNoteContent,
  buildDefaultTaskNoteContent,
  detachCanvasLinkFromTask,
  extractStandaloneNoteLinkTarget,
  extractStandaloneTaskLinkTarget,
  linkProjectNoteContent,
  linkTaskTitleInRawTitle,
  sanitizeLinkDisplayAlias,
  sanitizeProjectNoteFileName,
  sanitizeTaskNoteFileName,
  stripAllMetadataForDisplay,
  taskBody,
  unlinkProjectNoteContent,
  unlinkTaskTitleInRawTitle,
} from './taskMetadata';

export { getProjectIdeasCanvasFile } from './projectCanvas';

export type TaskNoteOpenMode = 'split' | 'tab';

function isLiveVaultFile(
  stateManager: StateManager,
  file: TFile | null | undefined
): file is TFile {
  if (!(file instanceof TFile)) return false;
  const live = stateManager.app.vault.getAbstractFileByPath(file.path);
  return live === file;
}

async function openFileInPreferredLeaf(
  stateManager: StateManager,
  file: TFile,
  openMode: TaskNoteOpenMode
) {
  if (!isLiveVaultFile(stateManager, file)) return;
  const leaf =
    openMode === 'tab'
      ? stateManager.app.workspace.getLeaf('tab')
      : stateManager.app.workspace.getLeaf('split', 'vertical');

  await leaf.openFile(file);
  stateManager.app.workspace.setActiveLeaf(leaf, { focus: true });
}

export async function openExistingVaultFile(
  stateManager: StateManager,
  file: TFile | null | undefined
): Promise<boolean> {
  if (!isLiveVaultFile(stateManager, file)) return false;
  const openMode = (stateManager.getSetting('task-note-open-mode') as TaskNoteOpenMode) || 'split';
  await openFileInPreferredLeaf(stateManager, file, openMode);
  return true;
}

export function getLinkedTaskNote(stateManager: StateManager, item: Item): TFile | null {
  return resolveTarget(stateManager, detailTarget(stateManager, item), 'md');
}

function detailTarget(m: StateManager, item: Item) {
  return extractStandaloneTaskLinkTarget(
    item.data.titleRaw,
    m.getSetting('date-trigger') || defaultDateTrigger,
    m.getPriorityLevels()
  );
}

export function getLinkedProjectNote(m: StateManager, content: string) {
  return resolveTarget(m, extractStandaloneNoteLinkTarget(content), 'md');
}

export function getLinkedProjectCanvas(m: StateManager, content: string) {
  return resolveTarget(m, extractCanvasLinkTarget(content), 'canvas');
}

export function openOrSyncProjectIdeasCanvas(params: ProjectRequest) {
  return openOnce(params.stateManager, 'project-ideas-canvas', async () => {
    const file = await projectCanvas(params);
    if (file) await openExistingVaultFile(params.stateManager, file);
    return file;
  });
}

// Serialize repeated clicks on the same card without blocking unrelated files.
const opening = new WeakMap<StateManager, Set<string>>();
async function openOnce(manager: StateManager, key: string, run: () => Promise<TFile | null>) {
  const pending = opening.get(manager) ?? new Set<string>();
  opening.set(manager, pending);
  if (pending.has(key)) return null;
  pending.add(key);
  try {
    return await run();
  } catch {
    new Notice(
      bi(
        '无法打开详情，请检查文件路径与写入权限',
        'Cannot open detail. Check the path and write permissions.'
      )
    );
    return null;
  } finally {
    pending.delete(key);
  }
}

interface TaskDetailRequest {
  stateManager: StateManager;
  boardModifiers: BoardModifiers;
  item: Item;
  path: Path;
  laneTitle?: string;
}
interface NoteRequest {
  stateManager: StateManager;
  note: ProjectNote;
}
type Request = TaskDetailRequest | NoteRequest;
type Kind = 'md' | 'canvas';

export function createOrOpenProjectNoteDetail(params: NoteRequest) {
  return openAttachment(params, 'md');
}
export function createOrOpenProjectNoteCanvas(params: NoteRequest) {
  return openAttachment(params, 'canvas');
}
export function createOrOpenTaskDetailNote(params: TaskDetailRequest) {
  return openAttachment(params, 'md');
}
export function createOrOpenTaskCanvas(params: TaskDetailRequest) {
  return openAttachment(params, 'canvas');
}

function requestText(r: Request) {
  return 'item' in r ? r.item.data.titleRaw : r.note.content;
}

function targetFor(r: Request, kind: Kind) {
  if (kind === 'canvas') return extractCanvasLinkTarget(requestText(r));
  return 'item' in r
    ? detailTarget(r.stateManager, r.item)
    : extractStandaloneNoteLinkTarget(r.note.content);
}

export function missingLinks(
  m: StateManager,
  source: Item | ProjectNote,
  linkedNote: TFile | null,
  linkedCanvas: TFile | null
) {
  if (linkedNote && linkedCanvas) return [];
  const raw = 'content' in source ? source.content : source.data.titleRaw;
  const md = 'content' in source ? extractStandaloneNoteLinkTarget(raw) : detailTarget(m, source);
  const canvas = extractCanvasLinkTarget(raw);
  return [md && !linkedNote ? md : '', canvas && !linkedCanvas ? canvas : ''].filter(Boolean);
}

function writeLink(r: Request, kind: Kind, file?: TFile) {
  const m = r.stateManager;
  if (!m.getAView()) return false;
  const raw = requestText(r);
  const trigger = m.getSetting('date-trigger') || defaultDateTrigger;
  const levels = m.getPriorityLevels();
  const display =
    'item' in r
      ? stripAllMetadataForDisplay(raw, trigger, levels)
      : stripCanvasLinkForDisplay(unlinkProjectNoteContent(raw)).split(/\r?\n/, 1)[0];
  const alias = kind === 'canvas' ? bi('导图', 'Canvas') : sanitizeLinkDisplayAlias(display);
  const link = file
    ? m.app.fileManager.generateMarkdownLink(file, m.file.path, undefined, alias)
    : '';
  if ('note' in r) {
    const content =
      kind === 'canvas'
        ? link
          ? attachCanvasLinkToNote(raw, link)
          : detachCanvasLinkFromNote(raw)
        : link
          ? linkProjectNoteContent(raw, link)
          : unlinkProjectNoteContent(raw);
    return m.updateProjectNote(r.note, content);
  }
  const current = m.findTask(r.item.id);
  if (!current || current.item.data.titleRaw !== raw) {
    new Notice(bi('任务已变更，未修改关联', 'Task changed. Link not applied.'));
    return false;
  }
  const next =
    kind === 'canvas'
      ? link
        ? attachCanvasLinkToTaskRawTitle(raw, link, trigger, levels)
        : detachCanvasLinkFromTask(raw, trigger, levels)
      : link
        ? linkTaskTitleInRawTitle(raw, link, trigger, levels)
        : unlinkTaskTitleInRawTitle(raw, trigger, levels);
  return r.boardModifiers.updateItem(current.path, m.updateItemContent(current.item, next));
}

function initialFile(r: Request, kind: Kind, title: string) {
  if (kind === 'canvas') return serializeCanvasDocument({ nodes: [], edges: [] });
  const board = r.stateManager.file;
  const source = {
    boardBasename: board.basename,
    boardLink: board.path.replace(/\.md$/i, '') + '|' + board.basename,
  };
  if ('note' in r) return buildDefaultProjectNoteContent(source);
  const meta = r.item.data.metadata;
  return buildDefaultTaskNoteContent({
    ...source,
    title,
    body: taskBody(r.item.data.titleRaw),
    status: r.laneTitle,
    priority: meta.priority,
    startDateStr: meta.startDateStr,
    dueDateStr: meta.dueDateStr,
    tags: meta.tags,
    locale: getLocaleCode(),
  });
}

function pickExisting(r: Request, kind?: Kind) {
  const m = r.stateManager;
  const files = m.app.vault
    .getFiles()
    .filter(
      (f) =>
        f.path !== m.file.path &&
        (kind ? f.extension === kind : ['md', 'canvas'].includes(f.extension))
    );
  if (!files.length) {
    new Notice(bi('没有可关联的文件', 'No matching files.'));
    return;
  }
  selectAttachment(m.app, files, (file) => {
    if (isLiveVaultFile(m, file) && (file.extension === 'md' || file.extension === 'canvas'))
      writeLink(r, file.extension, file);
  });
}

// Never silently adopt an unrelated file just because two cards have the same title.
function openAttachment(r: Request, kind: Kind) {
  const m = r.stateManager;
  const key = 'item' in r ? 'task:' + r.item.id : 'note:' + r.note.id;
  return openOnce(m, key, async () => {
    const raw = requestText(r);
    const target = targetFor(r, kind);
    const existing = resolveTarget(m, target, kind);
    if (existing) {
      await openExistingVaultFile(m, existing);
      return existing;
    }
    if (target) {
      const action = await chooseAction(
        m.app,
        bi('关联文件未找到', 'Linked file missing'),
        target,
        [
          bi('重新关联', 'Relink'),
          bi('在关联目录新建', 'Create in board folder'),
          bi('解除关联', 'Unlink'),
        ]
      );
      if (action === 0) pickExisting(r, kind);
      if (action === 2) writeLink(r, kind);
      if (action !== 1) return null;
    }
    const title =
      'item' in r
        ? sanitizeTaskNoteFileName(
            raw,
            m.getSetting('date-trigger') || defaultDateTrigger,
            getLocaleCode(),
            m.getPriorityLevels()
          )
        : sanitizeProjectNoteFileName(raw, getLocaleCode());
    const folder = await ensureDocs(m);
    const pathFor = (n: number) =>
      normalizePath(folder + '/' + title + (n > 1 ? ' ' + n : '') + '.' + kind);
    let path = pathFor(1);
    const reserved = projectPath(m).normalize('NFC').toLowerCase();
    const isReserved = (candidate: string) => candidate.normalize('NFC').toLowerCase() === reserved;
    const { vault } = m.app;
    const conflict = vault.getAbstractFileByPath(path);
    if (conflict instanceof TFile && !isReserved(path)) {
      const choice = await chooseAction(m.app, bi('已存在同名文件', 'File already exists'), path, [
        bi('新建独立文件', 'Create separate file'),
        bi('关联已有文件', 'Link existing file'),
      ]);
      if (choice < 0) return null;
      if (choice === 1) {
        if (vault.getAbstractFileByPath(path) !== conflict || !writeLink(r, kind, conflict))
          return null;
        await openExistingVaultFile(m, conflict);
        return conflict;
      }
    }
    for (let n = 2; isReserved(path) || vault.getAbstractFileByPath(path); n++) path = pathFor(n);
    const template = kind === 'md' && 'item' in r && m.getSetting('new-note-template');
    const file = await vault.create(path, template ? '' : initialFile(r, kind, title));
    if (!(await openExistingVaultFile(m, file))) return null;
    if (template) await applyTemplate(m, template);
    if (!isLiveVaultFile(m, file) || !writeLink(r, kind, file)) return null;
    new Notice(bi('已创建并关联 ' + file.path, 'Created and linked ' + file.path));
    return file;
  });
}

export function showAttachments(r: Request, event: MouseEvent) {
  const m = r.stateManager;
  const menu = new Menu();
  menu.addItem((i) =>
    i
      .setTitle(bi('关联已有文件', 'Link existing file'))
      .setIcon('link')
      .onClick(() => pickExisting(r))
  );
  for (const kind of ['md', 'canvas'] as const) {
    const target = targetFor(r, kind);
    if (!target) continue;
    const file = resolveTarget(m, target, kind);
    const label = kind === 'md' ? bi('详情文档', 'detail note') : bi('白板', 'canvas');
    menu.addSeparator();
    menu.addItem((i) =>
      i
        .setIcon(file ? 'file' : 'alert-triangle')
        .setTitle(
          file
            ? bi('打开' + label, 'Open ' + label)
            : bi('修复失效链接 · ', 'Repair link · ') + target
        )
        .onClick(() => {
          void openAttachment(r, kind);
        })
    );
    if (file) {
      const explorer = m.app.workspace.getLeavesOfType('file-explorer')[0];
      const view = explorer?.view as unknown as { revealInFolder?: (file: TFile) => void };
      if (view?.revealInFolder)
        menu.addItem((i) =>
          i
            .setIcon('folder')
            .setTitle(bi('在文件列表中显示', 'Reveal in file explorer · ') + file.name)
            .onClick(() => {
              const root = explorer.getRoot();
              if (root === m.app.workspace.leftSplit) m.app.workspace.leftSplit.expand();
              else if (root === m.app.workspace.rightSplit) m.app.workspace.rightSplit.expand();
              m.app.workspace.setActiveLeaf(explorer, { focus: true });
              view.revealInFolder(file);
            })
        );
    }
    menu.addItem((i) =>
      i
        .setIcon('unlink')
        .setTitle(bi('解除关联 · ', 'Unlink ') + label)
        .onClick(() => {
          writeLink(r, kind);
        })
    );
  }
  menu.showAtMouseEvent(event);
}
