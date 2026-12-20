import { Notice, TFile, TFolder, normalizePath } from 'obsidian';
import { StateManager } from 'src/StateManager';
import { applyTemplate } from 'src/components/helpers';
import { Item, ProjectNote } from 'src/components/types';
import { Path } from 'src/dnd/types';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { BoardModifiers } from './boardModifiers';
import {
  buildDefaultProjectNoteContent,
  buildDefaultTaskNoteContent,
  extractStandaloneNoteLinkTarget,
  linkProjectNoteContent,
  linkTaskTitleInRawTitle,
  sanitizeLinkDisplayAlias,
  sanitizeProjectNoteFileName,
  sanitizeTaskNoteFileName,
  taskBody,
} from './taskMetadata';

export type TaskNoteOpenMode = 'split' | 'tab';

async function ensureFolderPath(
  stateManager: StateManager,
  folderPath: string
): Promise<TFolder | null> {
  const normalized = normalizePath(folderPath);
  if (!normalized || normalized === '/') {
    return stateManager.app.vault.getRoot();
  }

  const existing = stateManager.app.vault.getAbstractFileByPath(normalized);
  if (existing instanceof TFolder) {
    return existing;
  }

  const segments = normalized.split('/').filter(Boolean);
  let current = '';
  for (const seg of segments) {
    current = current ? `${current}/${seg}` : seg;
    const node = stateManager.app.vault.getAbstractFileByPath(current);
    if (!node) {
      await stateManager.app.vault.createFolder(current);
    }
  }

  const created = stateManager.app.vault.getAbstractFileByPath(normalized);
  return created instanceof TFolder ? created : null;
}

function isLiveVaultFile(
  stateManager: StateManager,
  file: TFile | null | undefined
): file is TFile {
  if (!(file instanceof TFile)) return false;
  const live = stateManager.app.vault.getAbstractFileByPath(file.path);
  return live instanceof TFile;
}

function resolveExistingLinkedFile(stateManager: StateManager, item: Item): TFile | null {
  if (isLiveVaultFile(stateManager, item.data.metadata.file)) {
    return item.data.metadata.file;
  }
  const accessor = item.data.metadata.fileAccessor;
  if (accessor?.target) {
    const dest = stateManager.app.metadataCache.getFirstLinkpathDest(
      accessor.target,
      stateManager.file.path
    );
    if (isLiveVaultFile(stateManager, dest)) return dest;
  }
  return null;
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

export function getLinkedTaskNote(stateManager: StateManager, item: Item): TFile | null {
  return resolveExistingLinkedFile(stateManager, item);
}

export function getLinkedProjectNote(
  stateManager: StateManager,
  noteContent: string
): TFile | null {
  const target = extractStandaloneNoteLinkTarget(noteContent);
  if (!target) return null;
  const dest = stateManager.app.metadataCache.getFirstLinkpathDest(target, stateManager.file.path);
  return isLiveVaultFile(stateManager, dest) ? dest : null;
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

export function createOrOpenProjectNoteDetail(params: {
  stateManager: StateManager;
  note: ProjectNote;
}) {
  return openOnce(params.stateManager, 'note:' + params.note.id, () => openProjectDetail(params));
}

async function openProjectDetail(params: {
  stateManager: StateManager;
  note: ProjectNote;
}): Promise<TFile | null> {
  const { stateManager, note } = params;
  const noteContent = note.content;
  const openMode = (stateManager.getSetting('task-note-open-mode') as TaskNoteOpenMode) || 'split';

  const existingLinked = getLinkedProjectNote(stateManager, noteContent);
  if (existingLinked) {
    await openFileInPreferredLeaf(stateManager, existingLinked, openMode);
    return existingLinked;
  }

  const locale = getLocaleCode();
  const cleanFileName = sanitizeProjectNoteFileName(noteContent, locale);
  const firstLinePlain = noteContent.split(/\r?\n/, 1)[0].trim();
  const displayAlias = sanitizeLinkDisplayAlias(firstLinePlain) || cleanFileName;

  const rawSubfolder = stateManager.getSetting('note-detail-subfolder');
  const resolvedSubfolder =
    typeof rawSubfolder === 'string'
      ? rawSubfolder.trim().replace(/\{board\}/g, stateManager.file.basename)
      : 'notes';

  let targetFolder: TFolder | null = null;
  if (resolvedSubfolder) {
    const boardParentPath = stateManager.file.parent?.path || '';
    const combinedPath = boardParentPath
      ? `${boardParentPath}/${resolvedSubfolder}`
      : resolvedSubfolder;
    targetFolder = await ensureFolderPath(stateManager, combinedPath);
  } else {
    targetFolder = stateManager.app.fileManager.getNewFileParent(stateManager.file.path);
  }

  if (!targetFolder) {
    new Notice(
      bi(
        '无法创建便签详情文件夹，请检查路径设置',
        'Failed to create project note folder. Please check your folder setting.'
      )
    );
    return null;
  }

  const targetFilePath = normalizePath(
    targetFolder.path && targetFolder.path !== '/'
      ? `${targetFolder.path}/${cleanFileName}.md`
      : `${cleanFileName}.md`
  );

  let targetFile: TFile;
  const existingAtPath = stateManager.app.vault.getAbstractFileByPath(targetFilePath);

  if (existingAtPath instanceof TFile) {
    targetFile = existingAtPath;
    await openFileInPreferredLeaf(stateManager, targetFile, openMode);
    new Notice(
      bi(
        `已关联已有便签文档：${targetFile.basename}`,
        `Linked existing note: ${targetFile.basename}`
      )
    );
  } else {
    const initialContent = buildDefaultProjectNoteContent({
      boardBasename: stateManager.file.basename,
      boardLink: `${stateManager.file.path.replace(/\.md$/i, '')}|${stateManager.file.basename}`,
    });

    targetFile = await stateManager.app.vault.create(targetFilePath, initialContent);
    await openFileInPreferredLeaf(stateManager, targetFile, openMode);
    new Notice(
      bi(`已创建便签详情文档：${targetFile.path}`, `Created note detail: ${targetFile.path}`)
    );
  }

  const markdownLink = stateManager.app.fileManager.generateMarkdownLink(
    targetFile,
    stateManager.file.path,
    undefined,
    displayAlias
  );
  const nextContent = linkProjectNoteContent(noteContent, markdownLink);
  if (!stateManager.getAView() || !stateManager.updateProjectNote(note, nextContent)) return null;

  return targetFile;
}

interface TaskDetailRequest {
  stateManager: StateManager;
  boardModifiers: BoardModifiers;
  item: Item;
  path: Path;
  laneTitle?: string;
}

export function createOrOpenTaskDetailNote(params: TaskDetailRequest) {
  return openOnce(params.stateManager, 'task:' + params.item.id, () => openTaskDetail(params));
}

async function openTaskDetail(params: TaskDetailRequest): Promise<TFile | null> {
  const { stateManager, boardModifiers, item, laneTitle } = params;
  const openMode = (stateManager.getSetting('task-note-open-mode') as TaskNoteOpenMode) || 'split';

  // 1. If already linked to an existing Markdown note, open it directly
  const existingLinked = resolveExistingLinkedFile(stateManager, item);
  if (existingLinked) {
    await openFileInPreferredLeaf(stateManager, existingLinked, openMode);
    return existingLinked;
  }

  const locale = getLocaleCode();
  const dateTrigger = (stateManager.getSetting('date-trigger') as string) || defaultDateTrigger;
  const priorityLevels = stateManager.getPriorityLevels();
  const cleanFileName = sanitizeTaskNoteFileName(
    item.data.titleRaw,
    dateTrigger,
    locale,
    priorityLevels
  );

  // 2. Resolve target folder: sibling subfolder under current board folder by default
  const rawSubfolder = stateManager.getSetting('task-note-subfolder');
  const resolvedSubfolder =
    typeof rawSubfolder === 'string'
      ? rawSubfolder.trim().replace(/\{board\}/g, stateManager.file.basename)
      : 'tasks';

  let targetFolder: TFolder | null = null;
  if (resolvedSubfolder) {
    const boardParentPath = stateManager.file.parent?.path || '';
    const combinedPath = boardParentPath
      ? `${boardParentPath}/${resolvedSubfolder}`
      : resolvedSubfolder;
    targetFolder = await ensureFolderPath(stateManager, combinedPath);
  } else {
    const legacyFolder = stateManager.getSetting('new-note-folder') as string | undefined;
    if (legacyFolder) {
      targetFolder = await ensureFolderPath(stateManager, legacyFolder);
    } else {
      targetFolder = stateManager.app.fileManager.getNewFileParent(stateManager.file.path);
    }
  }

  if (!targetFolder) {
    new Notice(
      bi(
        '无法创建任务详情文件夹，请检查路径设置',
        'Failed to create task note folder. Please check your folder setting.'
      )
    );
    return null;
  }

  const targetFilePath = normalizePath(
    targetFolder.path && targetFolder.path !== '/'
      ? `${targetFolder.path}/${cleanFileName}.md`
      : `${cleanFileName}.md`
  );

  const newNoteTemplatePath = stateManager.getSetting('new-note-template') as string | undefined;

  let targetFile: TFile;
  const existingAtPath = stateManager.app.vault.getAbstractFileByPath(targetFilePath);

  if (existingAtPath instanceof TFile) {
    // Reuse existing file cleanly without overwriting
    targetFile = existingAtPath;
    await openFileInPreferredLeaf(stateManager, targetFile, openMode);
    new Notice(
      bi(
        `已关联已有详情文档：${targetFile.basename}`,
        `Linked existing task note: ${targetFile.basename}`
      )
    );
  } else {
    const initialContent = newNoteTemplatePath
      ? ''
      : buildDefaultTaskNoteContent({
          body: taskBody(item.data.titleRaw),
          title: cleanFileName,
          boardBasename: stateManager.file.basename,
          boardLink: `${stateManager.file.path.replace(/\.md$/i, '')}|${stateManager.file.basename}`,
          status: laneTitle,
          priority: item.data.metadata.priority,
          startDateStr: item.data.metadata.startDateStr,
          dueDateStr: item.data.metadata.dueDateStr,
          tags: item.data.metadata.tags,
          locale,
        });

    targetFile = await stateManager.app.vault.create(targetFilePath, initialContent);
    await openFileInPreferredLeaf(stateManager, targetFile, openMode);

    if (newNoteTemplatePath) {
      await applyTemplate(stateManager, newNoteTemplatePath);
    }

    new Notice(bi(`已创建详情文档：${targetFile.path}`, `Created task note: ${targetFile.path}`));
  }

  // 3. Losslessly convert task title into clickable link while keeping priority, dates, tags & blockId
  const markdownLink = stateManager.app.fileManager.generateMarkdownLink(
    targetFile,
    stateManager.file.path,
    undefined,
    cleanFileName
  );
  const current = stateManager.findTask(item.id);
  if (!stateManager.getAView() || !current || current.item.data.titleRaw !== item.data.titleRaw) {
    new Notice(bi('原任务已变更，未写入详情链接', 'Task changed. Detail link was not applied.'));
    return null;
  }
  const nextTitleRaw = linkTaskTitleInRawTitle(
    current.item.data.titleRaw,
    markdownLink,
    dateTrigger,
    priorityLevels
  );
  if (
    !boardModifiers.updateItem(
      current.path,
      stateManager.updateItemContent(current.item, nextTitleRaw)
    )
  )
    return null;

  return targetFile;
}
