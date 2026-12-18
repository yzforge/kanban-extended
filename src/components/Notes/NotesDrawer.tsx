import { Notice } from 'obsidian';
import { memo, useEffect, useMemo, useRef, useState } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import { getSemanticStatusTone, isCompletedLane } from 'src/helpers/taskMetadata';
import { bi } from 'src/lang/helpers';

import { Icon } from '../Icon/Icon';
import { MarkdownRenderer } from '../MarkdownRenderer/MarkdownRenderer';
import { Board } from '../types';

export interface NotesDrawerProps {
  boardData: Board;
  stateManager: StateManager;
  onClose: () => void;
}

export const NotesDrawer = memo(function NotesDrawer({
  boardData,
  stateManager,
  onClose,
}: NotesDrawerProps) {
  const lanes = boardData.children;
  const notes = boardData.data.notes || [];

  const defaultTargetLaneIndex = useMemo(() => {
    if (!lanes.length) return 0;
    const todoIdx = lanes.findIndex((l) => getSemanticStatusTone(l.data.title) === 'todo');
    if (todoIdx >= 0) return todoIdx;
    const activeIdx = lanes.findIndex(
      (l) => !isCompletedLane(l.data.title, l.data.shouldMarkItemsComplete)
    );
    return activeIdx >= 0 ? activeIdx : 0;
  }, [lanes]);

  const [draft, setDraft] = useState('');
  const [targetLaneIndex, setTargetLaneIndex] = useState<number>(defaultTargetLaneIndex);
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editingText, setEditingText] = useState('');
  const draftRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (editingIndex !== null) {
          e.preventDefault();
          e.stopPropagation();
          setEditingIndex(null);
          setEditingText('');
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    activeWindow.addEventListener('keydown', onKeyDown, true);
    return () => activeWindow.removeEventListener('keydown', onKeyDown, true);
  }, [onClose, editingIndex]);

  const safeLaneIndex = Math.max(0, Math.min(targetLaneIndex, Math.max(0, lanes.length - 1)));

  const handleAddNote = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    stateManager.addProjectNote(trimmed);
    setDraft('');
    draftRef.current?.focus();
  };

  const handleSaveEdit = (idx: number) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      stateManager.updateProjectNote(idx, trimmed);
    }
    setEditingIndex(null);
    setEditingText('');
  };

  return (
    <div
      className="kp-drawer-backdrop"
      data-ignore-drag={true}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <aside
        className="kp-notes-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={bi('项目便签', 'Project Notes')}
      >
        <div className="kp-notes-drawer-header">
          <div className="kp-notes-header-main">
            <div className="kp-notes-header-title">
              <Icon name="lucide-sticky-note" />
              <h3>
                {bi(`项目便签（${notes.length}）`, `Project Notes (${notes.length})`)}
              </h3>
            </div>
            <div className="kp-notes-header-sub">
              {bi(
                '记录踩坑备忘、架构决策与灵感，不计入任务进度',
                'Capture memos, pitfalls, and ideas — excluded from task progress'
              )}
            </div>
          </div>
          <button
            type="button"
            className="kp-modal-close clickable-icon"
            aria-label={bi('关闭', 'Close')}
            onClick={onClose}
          >
            <Icon name="lucide-x" />
          </button>
        </div>

        {/* Quick add note composer */}
        <div className="kp-notes-composer">
          <textarea
            ref={draftRef}
            className="kp-notes-textarea"
            rows={3}
            value={draft}
            placeholder={bi(
              '随手记一条备忘或踩坑记录（支持 Markdown，Cmd/Ctrl + Enter 保存）...',
              'Jot down a note or pitfall memo (Markdown supported, Cmd/Ctrl + Enter to save)...'
            )}
            onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleAddNote();
              }
            }}
          />
          <div className="kp-notes-composer-footer">
            <span className="kp-notes-shortcut-hint">
              {bi('支持 `行内代码`、[[双链]]，保存在当前 .md 文件中', 'Saved cleanly in this .md file')}
            </span>
            <button
              type="button"
              className="kp-primary-btn kp-btn-sm"
              disabled={!draft.trim()}
              onClick={handleAddNote}
            >
              <Icon name="lucide-plus" />
              <span>{bi('添加便签', 'Add note')}</span>
            </button>
          </div>
        </div>

        {/* Convert target selector */}
        {notes.length > 0 && lanes.length > 0 && (
          <div className="kp-notes-target-bar">
            <span className="kp-notes-target-label">
              {bi('转为任务时放入:', 'Convert to list:')}
            </span>
            <select
              className="kp-archive-select dropdown"
              value={safeLaneIndex}
              onChange={(e) => setTargetLaneIndex(Number((e.target as HTMLSelectElement).value))}
            >
              {lanes.map((lane, idx) => (
                <option key={lane.id} value={idx}>
                  {lane.data.title}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Notes list */}
        <div className="kp-notes-list">
          {notes.length === 0 ? (
            <div className="kp-notes-empty">
              <Icon name="lucide-sticky-note" />
              <div>
                {bi('暂无项目便签', 'No project notes yet')}
              </div>
              <p>
                {bi(
                  '可在上方随手记录技术备忘，或在原有「想法」列的「⋯」菜单中一键「迁入项目便签」。',
                  'Add quick memos above, or use "Move cards to project notes" in any list menu.'
                )}
              </p>
            </div>
          ) : (
            notes.map((note, idx) => {
              const isEditingThis = editingIndex === idx;
              return (
                <div key={note.id} className="kp-note-card">
                  {isEditingThis ? (
                    <div className="kp-note-edit-box">
                      <textarea
                        className="kp-notes-textarea"
                        rows={3}
                        autoFocus
                        value={editingText}
                        onInput={(e) => setEditingText((e.target as HTMLTextAreaElement).value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEdit(idx);
                          }
                        }}
                      />
                      <div className="kp-note-edit-actions">
                        <button
                          type="button"
                          className="kp-btn-secondary kp-btn-sm"
                          onClick={() => {
                            setEditingIndex(null);
                            setEditingText('');
                          }}
                        >
                          {bi('取消', 'Cancel')}
                        </button>
                        <button
                          type="button"
                          className="kp-btn-primary kp-btn-sm mod-cta"
                          disabled={!editingText.trim()}
                          onClick={() => handleSaveEdit(idx)}
                        >
                          {bi('保存', 'Save')}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="kp-note-card-content">
                        <MarkdownRenderer
                          entityId={`note-${note.id}`}
                          className="kp-note-markdown"
                          markdownString={note.content}
                        />
                      </div>
                      <div className="kp-note-card-actions">
                        {lanes.length > 0 && (
                          <button
                            type="button"
                            className="kp-note-convert-btn"
                            aria-label={bi('转为正式任务', 'Convert to task')}
                            onClick={() => {
                              const laneName = lanes[safeLaneIndex]?.data.title || '';
                              stateManager.convertProjectNoteToTask(idx, safeLaneIndex);
                              new Notice(
                                bi(`已转为任务并移入「${laneName}」`, `Converted to task in "${laneName}"`)
                              );
                            }}
                          >
                            <Icon name="lucide-arrow-right-circle" />
                            <span>{bi('转为任务', 'To task')}</span>
                          </button>
                        )}
                        <div className="kp-note-icon-actions">
                          <button
                            type="button"
                            className="kp-note-icon-btn clickable-icon"
                            aria-label={bi('编辑便签', 'Edit note')}
                            onClick={() => {
                              setEditingIndex(idx);
                              setEditingText(note.content);
                            }}
                          >
                            <Icon name="lucide-pencil" />
                          </button>
                          <button
                            type="button"
                            className="kp-note-icon-btn is-danger clickable-icon"
                            aria-label={bi('删除便签', 'Delete note')}
                            onClick={() => stateManager.deleteProjectNote(idx)}
                          >
                            <Icon name="lucide-trash-2" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      </aside>
    </div>
  );
});
