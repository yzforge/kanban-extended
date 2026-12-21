import classcat from 'classcat';
import { Menu, Notice } from 'obsidian';
import { memo, useMemo, useRef, useState } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import { CanvasLayoutDirection } from 'src/helpers/noteCanvas';
import { handleNoteKey } from 'src/helpers/noteKeys';
import {
  formatCardTitleForDisplay,
  getSemanticStatusTone,
  isCompletedLane,
} from 'src/helpers/taskMetadata';
import {
  createOrOpenProjectNoteCanvas,
  createOrOpenProjectNoteDetail,
  getLinkedProjectCanvas,
  getLinkedProjectNote,
  missingLinks,
  showAttachments,
  getProjectIdeasCanvasFile,
  openExistingVaultFile,
  openOrSyncProjectIdeasCanvas,
} from 'src/helpers/taskNoteService';
import { bi } from 'src/lang/helpers';

import { Icon } from '../Icon/Icon';
import { MarkdownRenderer } from '../MarkdownRenderer/MarkdownRenderer';
import { useSessionState } from '../session';
import { Board, ProjectNote } from '../types';

export interface NotesViewProps {
  boardData: Board;
  stateManager: StateManager;
  searchQuery: string;
}

export const NotesView = memo(function NotesView({
  boardData,
  stateManager,
  searchQuery,
}: NotesViewProps) {
  const lanes = boardData.children;
  const notes = boardData.data.notes || [];

  const defaultTargetLaneIndex = useMemo(() => {
    if (!lanes.length) return 0;
    const todoIdx = lanes.findIndex(
      (l) => getSemanticStatusTone(l.data.title) === 'todo' && !l.data.shouldMarkItemsComplete
    );
    if (todoIdx >= 0) return todoIdx;
    const activeIdx = lanes.findIndex(
      (l) => !isCompletedLane(l.data.title, l.data.shouldMarkItemsComplete)
    );
    return activeIdx >= 0 ? activeIdx : 0;
  }, [lanes]);

  const [draft, setDraft] = useSessionState('notes.new', '');
  const [editing, setEditing] = useSessionState<ProjectNote | null>('notes.edit', null);
  const [editingText, setEditingText] = useSessionState('notes.text', '');
  const [canvasRefreshTick, setCanvasRefreshTick] = useState(0);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  const savedCanvasDirection = stateManager.useSetting('canvas-layout-direction');
  const canvasDirection: CanvasLayoutDirection = savedCanvasDirection === 'down' ? 'down' : 'right';
  const projectCanvasFile = useMemo(
    () => getProjectIdeasCanvasFile(stateManager),
    [stateManager, boardData, canvasRefreshTick]
  );
  const setCanvasDirection = (dir: CanvasLayoutDirection) => {
    stateManager.updateBoardSetting('canvas-layout-direction', dir);
  };
  const cancel = () => {
    setEditing(null);
    setEditingText('');
  };
  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    return notes
      .filter((note) => note.content.toLocaleLowerCase().includes(query))
      .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
  }, [notes, searchQuery]);

  const convert = (note: ProjectNote, laneId: string) => {
    const index = stateManager.state.children.findIndex((l) => l.id === laneId);
    if (index < 0) return;
    const name = stateManager.state.children[index].data.title;
    if (stateManager.convertProjectNoteToTask(note, index)) {
      new Notice(bi('已转为任务并移入「' + name + '」', 'Converted to task in ' + name));
    }
  };

  const keyHint = bi(
    'Enter 保存 · Shift + Enter 换行',
    'Enter to save · Shift + Enter for a new line'
  );
  const handleAddNote = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    if (!stateManager.addProjectNote(trimmed)) return;
    setDraft('');
    draftRef.current?.focus();
  };

  const handleSaveEdit = () => {
    if (editing && stateManager.updateProjectNote(editing, editingText)) cancel();
  };
  const hiddenEdit = editing && !filteredNotes.some((note) => note.id === editing.id);

  return (
    <div className="kp-notes-view" data-ignore-drag={true}>
      <div className="kp-notes-view-inner">
        {/* Quick composer card */}
        <div className="kp-notes-composer-card">
          <div className="kp-notes-composer-top">
            <div className="kp-notes-composer-heading">
              <Icon name="lucide-sticky-note" />
              <span>{bi('项目便签与想法', 'Project Notes & Ideas')}</span>
              <span className="kp-notes-composer-subtitle">
                {bi(
                  '记录踩坑备忘、架构思路与灵感，不计入任务进度；支持独立详情文档与原生白板导图',
                  'Capture memos, pitfalls, and ideas outside task progress — supports detail .md notes and native .canvas boards'
                )}
              </span>
            </div>
            <div className="kp-canvas-split-group">
              <button
                type="button"
                className={classcat(['kp-canvas-entry-btn', { 'is-linked': !!projectCanvasFile }])}
                aria-label={
                  projectCanvasFile
                    ? bi('打开项目白板（.canvas）', 'Open project canvas (.canvas)')
                    : bi(
                        '基于当前便签生成项目白板导图（.canvas）',
                        'Create project ideas canvas (.canvas)'
                      )
                }
                onClick={async () => {
                  await openOrSyncProjectIdeasCanvas({
                    stateManager,
                    direction: canvasDirection,
                  });
                  setCanvasRefreshTick((v) => v + 1);
                }}
              >
                <Icon name="lucide-workflow" />
                <span>
                  {projectCanvasFile
                    ? bi('打开项目白板', 'Open project canvas')
                    : bi('生成项目白板', 'Project canvas')}
                </span>
              </button>
              <button
                type="button"
                className="kp-canvas-menu-btn clickable-icon"
                aria-label={bi('白板排布与追加选项', 'Canvas layout and append options')}
                onClick={(e) => {
                  const menu = new Menu();
                  if (projectCanvasFile) {
                    menu.addItem((item) =>
                      item
                        .setTitle(bi('追加新便签', 'Append new notes'))
                        .setIcon('lucide-refresh-cw')
                        .onClick(async () => {
                          await openOrSyncProjectIdeasCanvas({
                            stateManager,
                            direction: canvasDirection,
                            syncMissing: true,
                          });
                          setCanvasRefreshTick((v) => v + 1);
                        })
                    );
                    menu.addSeparator();
                  }
                  menu.addItem((item) =>
                    item
                      .setTitle(bi('排布方向：向右展开 →', 'Layout: Expand right →'))
                      .setChecked(canvasDirection === 'right')
                      .onClick(() => setCanvasDirection('right'))
                  );
                  menu.addItem((item) =>
                    item
                      .setTitle(bi('排布方向：向下树状 ↓', 'Layout: Tree down ↓'))
                      .setChecked(canvasDirection === 'down')
                      .onClick(() => setCanvasDirection('down'))
                  );
                  menu.showAtMouseEvent(e);
                }}
              >
                <Icon name="lucide-chevron-down" />
              </button>
            </div>
          </div>

          <div className="kp-notes-composer-input-row">
            <textarea
              ref={draftRef}
              className="kp-notes-textarea"
              rows={2}
              value={draft}
              placeholder={bi(
                '写下备忘或想法，支持 Markdown…',
                'Jot down a memo or idea in Markdown…'
              )}
              onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
              aria-label={bi('新便签', 'New note')}
              onKeyDown={(e) => handleNoteKey(e, handleAddNote)}
            />
            <button
              type="button"
              className="kp-primary-btn kp-notes-add-btn"
              disabled={!draft.trim()}
              onClick={handleAddNote}
            >
              <Icon name="lucide-plus" />
              <span>{bi('添加便签', 'Add note')}</span>
            </button>
          </div>
          <div className="kp-note-keys">{keyHint}</div>
        </div>

        {hiddenEdit && (
          <div className="kp-note-edit-box">
            <span>
              {bi(
                '便签已移除或被筛选隐藏，草稿已保留。',
                'Note removed or filtered. Draft retained.'
              )}
            </span>
            <textarea className="kp-notes-textarea" readOnly value={editingText} />
            <button
              onClick={() => {
                if (stateManager.addProjectNote(editingText)) cancel();
              }}
            >
              {bi('另存为新便签', 'Save as new note')}
            </button>
            <button onClick={cancel}>{bi('放弃草稿', 'Discard draft')}</button>
          </div>
        )}
        {notes.length === 0 ? (
          <div className="kp-notes-empty">
            <Icon name="lucide-sticky-note" />
            <div>{bi('暂无项目便签', 'No project notes yet')}</div>
            <p>
              {bi(
                '在上方随手记下你的想法或踩坑备忘，或在看板列的「⋯」菜单中选择「迁入项目便签」。',
                'Capture quick memos above, or use "Move cards to project notes" in any list menu.'
              )}
            </p>
          </div>
        ) : filteredNotes.length === 0 ? (
          <div className="kp-notes-empty">
            <Icon name="lucide-search" />
            <div>{bi('没有匹配的便签', 'No matching notes')}</div>
            <p>{bi('尝试调整上方搜索关键字。', 'Try adjusting your search query.')}</p>
          </div>
        ) : (
          <div className="kp-notes-grid">
            {filteredNotes.map((note) => {
              const isEditingThis = editing?.id === note.id;
              const linkedFile = getLinkedProjectNote(stateManager, note.content);
              const linkedCanvas = getLinkedProjectCanvas(stateManager, note.content);
              const primaryLinkedFile = linkedFile || linkedCanvas;
              const missing = missingLinks(stateManager, note, linkedFile, linkedCanvas);
              const displayContent = formatCardTitleForDisplay(note.content, {
                unwrapStandaloneMdLink: !!linkedFile || !!missing.length,
              });
              return (
                <article
                  key={note.id}
                  className={classcat(['kp-note-card', { 'has-detail-note': !!primaryLinkedFile }])}
                >
                  {isEditingThis ? (
                    <div className="kp-note-edit-box">
                      <textarea
                        className="kp-notes-textarea"
                        rows={4}
                        autoFocus
                        value={editingText}
                        onInput={(e) => setEditingText((e.target as HTMLTextAreaElement).value)}
                        aria-label={bi('编辑便签', 'Edit note')}
                        onKeyDown={(e) => handleNoteKey(e, handleSaveEdit, cancel)}
                      />
                      <div className="kp-note-keys">{keyHint}</div>
                      <div className="kp-note-edit-actions">
                        <button
                          type="button"
                          className="kp-btn-secondary kp-btn-sm"
                          onClick={cancel}
                        >
                          {bi('取消', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          className="kp-btn-primary kp-btn-sm mod-cta"
                          disabled={!editingText.trim()}
                          onClick={() => handleSaveEdit()}
                        >
                          {bi('保存', 'Save')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div
                        className={classcat([
                          'kp-note-card-content',
                          { 'has-linked-detail': !!primaryLinkedFile },
                        ])}
                        onClick={(e) => {
                          if (!primaryLinkedFile) return;
                          const target = e.target as HTMLElement | null;
                          if (target?.closest('a, button, input, .clickable-icon')) return;
                          if (activeWindow.getSelection()?.toString()) return;
                          e.stopPropagation();
                          void openExistingVaultFile(stateManager, primaryLinkedFile);
                        }}
                      >
                        <MarkdownRenderer
                          entityId={`note-${note.id}`}
                          className="kp-note-markdown"
                          markdownString={displayContent}
                        />
                      </div>
                      <div className="kp-note-card-actions">
                        {lanes.length > 0 && (
                          <div className="kp-convert-group">
                            <button
                              type="button"
                              className="kp-note-convert-btn"
                              title={lanes[defaultTargetLaneIndex].data.title}
                              onClick={() => convert(note, lanes[defaultTargetLaneIndex].id)}
                            >
                              <Icon name="lucide-arrow-right-circle" />
                              {bi('转为任务', 'To task')}
                            </button>
                            <button
                              className="clickable-icon"
                              aria-label={bi('选择目标列', 'Choose list')}
                              onClick={(e) => {
                                const menu = new Menu();
                                lanes.forEach((lane) =>
                                  menu.addItem((i) =>
                                    i
                                      .setTitle(lane.data.title)
                                      .onClick(() => convert(note, lane.id))
                                  )
                                );
                                menu.showAtMouseEvent(e);
                              }}
                            >
                              <Icon name="lucide-chevron-down" />
                            </button>
                          </div>
                        )}
                        <div className="kp-note-icon-actions">
                          <button
                            type="button"
                            className={classcat([
                              'kp-note-icon-btn clickable-icon',
                              { 'kp-file-warning': !!missing.length },
                            ])}
                            aria-label={
                              missing.length
                                ? bi('修复失效链接', 'Repair links') + ' · ' + missing.join(', ')
                                : bi('管理关联文件', 'Manage linked files')
                            }
                            onClick={(e) => showAttachments({ stateManager, note }, e)}
                          >
                            <Icon name={missing.length ? 'lucide-alert-triangle' : 'lucide-link'} />
                          </button>
                          <button
                            className="kp-note-icon-btn clickable-icon"
                            aria-pressed={!!note.pinned}
                            aria-label={note.pinned ? bi('取消置顶', 'Unpin') : bi('置顶', 'Pin')}
                            onClick={() => stateManager.toggleNotePin(note)}
                          >
                            <Icon name={note.pinned ? 'lucide-pin-off' : 'lucide-pin'} />
                          </button>
                          <button
                            type="button"
                            className={classcat([
                              'kp-note-icon-btn clickable-icon',
                              { 'is-linked': !!linkedFile },
                            ])}
                            aria-label={
                              linkedFile
                                ? bi('打开便签详情文档', 'Open detail note')
                                : bi(
                                    '创建便签详情文档（适合写长文/贴图）',
                                    'Create detail note (.md)'
                                  )
                            }
                            onClick={() => {
                              void createOrOpenProjectNoteDetail({
                                stateManager,
                                note,
                              });
                            }}
                          >
                            <Icon name={linkedFile ? 'lucide-file-text' : 'lucide-file-plus'} />
                          </button>
                          <button
                            type="button"
                            className={classcat([
                              'kp-note-icon-btn clickable-icon',
                              { 'is-linked': !!linkedCanvas },
                            ])}
                            aria-label={
                              linkedCanvas
                                ? bi('打开白板导图（.canvas）', 'Open canvas (.canvas)')
                                : bi('创建白板导图（.canvas）', 'Create canvas (.canvas)')
                            }
                            onClick={() => {
                              void createOrOpenProjectNoteCanvas({
                                stateManager,
                                note,
                              });
                            }}
                          >
                            <Icon name="lucide-workflow" />
                          </button>
                          <button
                            type="button"
                            className="kp-note-icon-btn clickable-icon"
                            aria-label={bi('编辑便签', 'Edit note')}
                            onClick={() => {
                              if (editing && editing.content !== editingText) {
                                new Notice(
                                  bi(
                                    '请先保存或取消当前编辑',
                                    'Save or cancel the current edit first.'
                                  )
                                );
                                return;
                              }
                              setEditing(note);
                              setEditingText(note.content);
                            }}
                          >
                            <Icon name="lucide-pencil" />
                          </button>
                          <button
                            type="button"
                            className="kp-note-icon-btn is-danger clickable-icon"
                            aria-label={bi('删除便签', 'Delete note')}
                            onClick={() => stateManager.deleteProjectNote(note)}
                          >
                            <Icon name="lucide-trash-2" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
