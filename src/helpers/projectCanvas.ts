import { Notice, TFile } from 'obsidian';
import type { StateManager } from 'src/StateManager';
import { bi } from 'src/lang/helpers';

import { chooseAction } from './attachmentDialogs';
import { docsPath, ensureDocs } from './boardFiles';
import {
  CanvasLayoutDirection,
  appendMissingNotesToCanvas,
  buildProjectIdeasCanvas,
  parseCanvasDocument,
  serializeCanvasDocument,
} from './noteCanvas';

export function projectPath(manager: StateManager) {
  return docsPath(manager) + '/' + manager.file.basename + '-ideas.canvas';
}

export function getProjectIdeasCanvasFile(manager: StateManager) {
  const existing = manager.app.vault.getAbstractFileByPath(projectPath(manager));
  return existing instanceof TFile ? existing : null;
}

export interface ProjectRequest {
  stateManager: StateManager;
  direction?: CanvasLayoutDirection;
  syncMissing?: boolean;
}

export async function projectCanvas({ stateManager: m, direction, syncMissing }: ProjectRequest) {
  const { vault } = m.app;
  const layout =
    direction || (m.getSetting('canvas-layout-direction') === 'down' ? 'down' : 'right');
  const notes = (m.state.data.notes || []).map((n) => n.content);
  const existing = getProjectIdeasCanvasFile(m);
  const name = m.file.basename;
  const title = name.toLowerCase() === 'board' && m.file.parent?.name ? m.file.parent.name : name;
  if (!existing) {
    if (syncMissing) {
      new Notice(bi('项目白板已不存在，请重新创建', 'Project canvas missing. Create it again.'));
      return null;
    }
    await ensureDocs(m);
    return vault.create(
      projectPath(m),
      serializeCanvasDocument(buildProjectIdeasCanvas(title, notes, layout))
    );
  }
  if (!syncMissing || !notes.length) return existing;

  // Preview outside the transaction, then refuse a stale decision. Never
  // overwrite manual edits made while a confirmation was on screen.
  const snapshot = await vault.read(existing);
  const parsed = parseCanvasDocument(snapshot);
  if (!parsed) {
    new Notice(bi('白板结构异常，未写入。请检查原文件。', 'Invalid canvas. File left unchanged.'));
    return null;
  }
  let result = appendMissingNotesToCanvas(parsed, notes, layout, title);
  if (result.missingRoot) {
    new Notice(
      bi(
        '无法唯一识别项目根节点，未写入。请检查项目名称和连线。',
        'Cannot identify the project root. No changes made.'
      )
    );
    return null;
  }
  if (result.conflicts.length) {
    const choice = await chooseAction(
      m.app,
      bi('同名便签内容有变化', 'Notes with matching titles differ'),
      result.conflicts.slice(0, 5).join(' · ') +
        '\n' +
        bi(
          '保留原节点和连线，是否将这些便签作为新分支追加？',
          'Keep existing nodes and edges. Add these notes as separate branches?'
        ),
      [bi('作为新分支追加', 'Add branches'), bi('跳过同名便签', 'Skip conflicts')]
    );
    if (choice < 0) return null;
    if (choice === 0) result = appendMissingNotesToCanvas(parsed, notes, layout, title, true);
  }
  const added = result.addedCount;
  if (added) {
    const output = serializeCanvasDocument(result.canvas);
    const stale = new Error('Canvas changed');
    try {
      await vault.process(existing, (current) => {
        if (
          current !== snapshot ||
          getProjectIdeasCanvasFile(m) !== existing ||
          JSON.stringify(m.state.data.notes.map((n) => n.content)) !== JSON.stringify(notes)
        )
          throw stale;
        return output;
      });
    } catch (error) {
      if (error !== stale) throw error;
      new Notice(
        bi('白板或便签已改变，未写入。请重新追加。', 'Canvas or notes changed. Retry to append.')
      );
      return null;
    }
  }
  const skipped = notes.length - added;
  new Notice(
    bi(
      `已追加 ${added} 条便签，跳过 ${skipped} 条。原有节点和连线已保留。`,
      `Added ${added}, skipped ${skipped}. Existing nodes and edges kept.`
    )
  );
  return existing;
}
