import classcat from 'classcat';
import { Notice } from 'obsidian';
import { memo, useEffect, useMemo, useRef, useState } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import { getSemanticStatusTone, isCompletedLane } from 'src/helpers/taskMetadata';
import {
  createOrOpenProjectNoteDetail,
  getLinkedProjectNote,
} from 'src/helpers/taskNoteService';
import { bi } from 'src/lang/helpers';

import { Icon } from '../Icon/Icon';
import { MarkdownRenderer } from '../MarkdownRenderer/MarkdownRenderer';
import { Board } from '../types';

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
    if (editingIndex === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setEditingIndex(null);
        setEditingText('');
      }
    };
    activeWindow.addEventListener('keydown', onKeyDown, true);
    return () => activeWindow.removeEventListener('keydown', onKeyDown, true);
  }, [editingIndex]);

  const safeLaneIndex = Math.max(0, Math.min(targetLaneIndex, Math.max(0, lanes.length - 1)));

  const filteredNotes = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const mapped = notes.map((note, realIndex) => ({ note, realIndex }));
    if (!query) return mapped;
    return mapped.filter(({ note }) => note.content.toLocaleLowerCase().includes(query));
  }, [notes, searchQuery]);

  const handleAddNote = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    stateManager.addProjectNote(trimmed);
    setDraft('');
    draftRef.current?.focus();
  };

  const handleSaveEdit = (realIdx: number) => {
    const trimmed = editingText.trim();
    if (trimmed) {
      stateManager.updateProjectNote(realIdx, trimmed);
    }
    setEditingIndex(null);
    setEditingText('');
  };

  return (
    <div className="kp-notes-view" data-ignore-drag={true}>
      <div className="kp-notes-view-inner">
        {/* Quick composer card */}
        <div className="kp-notes-composer-card">
          <div className="kp-notes-composer-top">
            <div className="kp-notes-composer-heading">
              <Icon name="lucide-sticky-note" />
              <span>
                {bi('项目便签与想法', 'Project Notes & Ideas')}
              </span>
              <span className="kp-notes-composer-subtitle">
                {bi(
                  '记录踩坑备忘、架构思路与灵感，不计入任务进度；长内容或需贴图可一键创建独立详情文档',
                  'Capture memos, pitfalls, and ideas outside task progress — create a detail .md note anytime for long specs or images'
                )}
              </span>
            </div>
            {lanes.length > 0 && (
              <div className="kp-notes-target-inline">
                <span className="kp-notes-target-label">
                  {bi('转为任务放入:', 'Convert to:')}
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
          </div>

          <div className="kp-notes-composer-input-row">
            <textarea
              ref={draftRef}
              className="kp-notes-textarea"
              rows={2}
              value={draft}
              placeholder={bi(
                '随手记一条备忘、踩坑记录或想法（支持 Markdown，Cmd/Ctrl + Enter 保存）...',
                'Jot down a memo, pitfall, or idea (Markdown supported, Cmd/Ctrl + Enter to save)...'
              )}
              onInput={(e) => setDraft((e.target as HTMLTextAreaElement).value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  handleAddNote();
                }
              }}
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
        </div>

        {/* Multi-column card wall */}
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
            <p>
              {bi('尝试调整上方搜索关键字。', 'Try adjusting your search query.')}
            </p>
          </div>
        ) : (
          <div className="kp-notes-grid">
            {filteredNotes.map(({ note, realIndex }) => {
              const isEditingThis = editingIndex === realIndex;
              const linkedFile = getLinkedProjectNote(stateManager, note.content);
              return (
                <article
                  key={note.id}
                  className={classcat(['kp-note-card', { 'has-detail-note': !!linkedFile }])}
                >
                  {isEditingThis ? (
                    <div className="kp-note-edit-box">
                      <textarea
                        className="kp-notes-textarea"
                        rows={4}
                        autoFocus
                        value={editingText}
                        onInput={(e) => setEditingText((e.target as HTMLTextAreaElement).value)}
                        onKeyDown={(e) => {
                          if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                            e.preventDefault();
                            handleSaveEdit(realIndex);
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
                          onClick={() => handleSaveEdit(realIndex)}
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
                              stateManager.convertProjectNoteToTask(realIndex, safeLaneIndex);
                              new Notice(
                                bi(
                                  `已转为任务并移入「${laneName}」`,
                                  `Converted to task in "${laneName}"`
                                )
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
                            className={classcat([
                              'kp-note-icon-btn clickable-icon',
                              { 'is-linked': !!linkedFile },
                            ])}
                            aria-label={
                              linkedFile
                                ? bi('打开便签详情文档', 'Open detail note')
                                : bi('创建便签详情文档（适合写长文/贴图）', 'Create detail note (.md)')
                            }
                            onClick={() => {
                              void createOrOpenProjectNoteDetail({
                                stateManager,
                                noteIndex: realIndex,
                                noteContent: note.content,
                              });
                            }}
                          >
                            <Icon name={linkedFile ? 'lucide-file-text' : 'lucide-file-plus'} />
                          </button>
                          <button
                            type="button"
                            className="kp-note-icon-btn clickable-icon"
                            aria-label={bi('编辑便签', 'Edit note')}
                            onClick={() => {
                              setEditingIndex(realIndex);
                              setEditingText(note.content);
                            }}
                          >
                            <Icon name="lucide-pencil" />
                          </button>
                          <button
                            type="button"
                            className="kp-note-icon-btn is-danger clickable-icon"
                            aria-label={bi('删除便签', 'Delete note')}
                            onClick={() => stateManager.deleteProjectNote(realIndex)}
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
