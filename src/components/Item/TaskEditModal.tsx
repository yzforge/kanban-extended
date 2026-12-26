import classcat from 'classcat';
import { memo, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import { stripCanvasLinkForDisplay } from 'src/helpers/noteCanvas';
import {
  PriorityLevel,
  readTaskFields,
  addIsoDays,
  extractOrdinaryTagsFromRawTitle,
  findCompletedLaneIndex,
  findReopenLaneIndex,
  getDefaultPresetTags,
  getSemanticTagTone,
  isCompletedLane,
  mergeBoardAndPresetTags,
  normalizeOrdinaryTag,
  stripStructuredMetadataFromFirstLine,
  updateTaskRawTitle,
  taskBody,
} from 'src/helpers/taskMetadata';
import {
  createOrOpenTaskCanvas,
  createOrOpenTaskDetailNote,
  getLinkedProjectCanvas,
  getLinkedTaskNote,
} from 'src/helpers/taskNoteService';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { getTaskStatusDone } from 'src/parsers/helpers/inlineMetadata';
import { defaultDateTrigger } from 'src/settingHelpers';

import { MarkdownEditor } from '../Editor/MarkdownEditor';
import { Icon } from '../Icon/Icon';
import { KanbanContext, TaskModalRequest } from '../context';
import { c, collectBoardTagCounts } from '../helpers';
import { Board } from '../types';

export interface TaskEditModalProps {
  todayIso: string;
  request: TaskModalRequest;
  boardData: Board;
  stateManager: StateManager;
  onClose: () => void;
  onCreateTask: (laneIndex: number, rawTitle: string, completed: boolean) => boolean;
}

export const TaskEditModal = memo(function TaskEditModal({
  todayIso,
  request,
  boardData,
  stateManager,
  onClose,
  onCreateTask,
}: TaskEditModalProps) {
  const { boardModifiers } = useContext(KanbanContext);
  const dateTrigger = (stateManager.getSetting('date-trigger') as string) || defaultDateTrigger;
  const priorityLevels = useMemo(() => stateManager.getPriorityLevels(), [stateManager]);
  const isEdit = request.mode === 'edit' && !!request.item && !!request.path;
  const hasLinkedNote = isEdit && request.item ? !!getLinkedTaskNote(stateManager, request.item) : false;
  const hasLinkedCanvas =
    isEdit && request.item ? !!getLinkedProjectCanvas(stateManager, request.item.data.titleRaw) : false;

  const initialStrippedTitle = useMemo(() => {
    if (!isEdit || !request.item) return '';
    return stripCanvasLinkForDisplay(
      stripStructuredMetadataFromFirstLine(
        request.item.data.titleRaw,
        dateTrigger,
        true,
        priorityLevels
      )
    );
  }, [isEdit, request.item, dateTrigger, priorityLevels]);

  const initialTags = useMemo(() => {
    if (!isEdit || !request.item) return [];
    return extractOrdinaryTagsFromRawTitle(request.item.data.titleRaw, dateTrigger, priorityLevels);
  }, [isEdit, request.item, dateTrigger, priorityLevels]);

  const initialBody = isEdit ? taskBody(request.item.data.titleRaw) : '';
  const [body, setBody] = useState(initialBody);

  const [titleInput, setTitleInput] = useState<string>(initialStrippedTitle);
  const [selectedTags, setSelectedTags] = useState<string[]>(initialTags);
  const [tagDraft, setTagDraft] = useState<string>('');
  const [laneId, setLaneId] = useState(boardData.children[request.laneIndex]?.id);
  const laneIndex = boardData.children.findIndex((lane) => lane.id === laneId);
  const setLaneIndex = (index: number) => setLaneId(boardData.children[index]?.id);
  const [priority, setPriority] = useState<PriorityLevel | null>(
    isEdit ? request.item.data.metadata.priority ?? null : request.defaultPriority ?? null
  );
  const [startDateStr, setStartDateStr] = useState<string>(
    isEdit ? request.item.data.metadata.startDateStr || '' : ''
  );
  const [dueDateStr, setDueDateStr] = useState<string>(
    isEdit ? request.item.data.metadata.dueDateStr || '' : ''
  );
  const [completed, setCompleted] = useState<boolean>(
    isEdit
      ? request.item.data.checked
      : isCompletedLane(boardData.children[request.laneIndex]?.data.title, boardData.children[request.laneIndex]?.data.shouldMarkItemsComplete)
  );
  const [errorMsg, setErrorMsg] = useState<string>('');

  const baseline = useRef(request.item);
  const sourceLane = useRef(boardData.children[request.laneIndex]?.id);
  const saving = useRef(false);
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Set initial focus before the first paint. A deferred effect can steal
  // focus back from the description after the user has started typing.
  useLayoutEffect(() => {
    if (request.focusTitle === false && initialBody.trim()) return;
    inputRef.current?.focus();
    if (isEdit && inputRef.current) {
      inputRef.current.select();
    }
  }, [isEdit, request.focusTitle]);

  const presetTags = (stateManager.getSetting('preset-tags') as string[] | undefined) || [
    ...getDefaultPresetTags(getLocaleCode()),
  ];

  const existingBoardTags = useMemo(() => {
    const sortedBoard = collectBoardTagCounts(boardData).map(([tag]) => tag);
    return mergeBoardAndPresetTags(sortedBoard, presetTags, priorityLevels);
  }, [boardData, presetTags, priorityLevels]);

  const isDateInverted = Boolean(startDateStr && dueDateStr && startDateStr > dueDateStr);

  const handleToggleTag = useCallback(
    (rawTag: string) => {
      const norm = normalizeOrdinaryTag(rawTag, priorityLevels);
      if (!norm) return;
      const lower = norm.toLocaleLowerCase();
      setSelectedTags((prev) =>
        prev.some((t) => t.toLocaleLowerCase() === lower)
          ? prev.filter((t) => t.toLocaleLowerCase() !== lower)
          : [...prev, norm]
      );
    },
    [priorityLevels]
  );

  const handleAddDraftTag = useCallback(() => {
    const parts = tagDraft
      .split(/[\s,，]+/)
      .map((s) => normalizeOrdinaryTag(s, priorityLevels))
      .filter((s): s is string => !!s);
    if (!parts.length) {
      setTagDraft('');
      return;
    }
    setSelectedTags((prev) => {
      const next = [...prev];
      const lowerSet = new Set(prev.map((t) => t.toLocaleLowerCase()));
      for (const p of parts) {
        if (!lowerSet.has(p.toLocaleLowerCase())) {
          lowerSet.add(p.toLocaleLowerCase());
          next.push(p);
        }
      }
      return next;
    });
    setTagDraft('');
  }, [tagDraft, priorityLevels]);

  const handleSubmit = useCallback(
    async (e?: Event, postAction: 'none' | 'note' | 'canvas' = 'none') => {
      e?.preventDefault();
      if (saving.current) return;
      if (laneIndex < 0) {
        setErrorMsg(bi('请选择有效的状态列', 'Select an existing list.'));
        return;
      }
      const trimmedTitle = titleInput.trim();
      if (!trimmedTitle) {
        setErrorMsg(bi('请输入任务标题', 'Please enter a task title'));
        inputRef.current?.focus();
        return;
      }

      if (isDateInverted) {
        setErrorMsg(
          bi(
            '开始日期不能晚于截止日期，请调整或点击「交换日期」',
            'Start date cannot be later than due date. Adjust or click "Swap dates".'
          )
        );
        return;
      }

      // Include any uncommitted draft tag typed right before hitting Save
      const finalTags = [...selectedTags];
      const lowerSet = new Set(finalTags.map((t) => t.toLocaleLowerCase()));
      if (tagDraft.trim()) {
        tagDraft
          .split(/[\s,，]+/)
          .map((s) => normalizeOrdinaryTag(s, priorityLevels))
          .filter((s): s is string => !!s)
          .forEach((tag) => {
            if (!lowerSet.has(tag.toLocaleLowerCase())) {
              lowerSet.add(tag.toLocaleLowerCase());
              finalTags.push(tag);
            }
          });
      }

      const normalizedStart = startDateStr.trim() || null;
      const normalizedDue = dueDateStr.trim() || null;

      if (isEdit && request.path) {
        const titleChanged =
          trimmedTitle !==
          stripCanvasLinkForDisplay(
            stripStructuredMetadataFromFirstLine(
              baseline.current.data.titleRaw,
              dateTrigger,
              true,
              priorityLevels
            )
          );
        const current = stateManager.findTask(baseline.current.id);
        if (!current || current.item.data.titleRaw !== baseline.current.data.titleRaw ||
            current.item.data.checkChar !== baseline.current.data.checkChar || current.lane.id !== sourceLane.current) {
          setErrorMsg(bi('原任务已变更，请先保留输入并重新打开', 'Task changed. Copy your edits and reopen it.'));
          return;
        }
        if (!stateManager.updateItemMetadata(current.path, {
          ...(titleChanged ? { titleFirstLine: trimmedTitle } : {}),
          ...(body !== taskBody(current.item.data.titleRaw) ? { body } : {}),
          laneIndex,
          priority,
          startDateStr: normalizedStart,
          dueDateStr: normalizedDue,
          tags: finalTags,
          completed,
        })) {
          setErrorMsg(bi('修改未保存，请重试', 'Changes not saved. Try again.'));
          return;
        }
        const saved = stateManager.findTask(current.item.id);
        if (!saved) return;
        baseline.current = saved.item;
        sourceLane.current = saved.lane.id;
        if (postAction !== 'none') {
          saving.current = true;
          setBusy(true);
          try {
            await stateManager.getAView().save();
          } catch {
            setErrorMsg(bi('写入文件失败，输入已保留，请重试', 'Write failed. Your edits are still here. Retry.'));
            return;
          } finally {
            saving.current = false;
            setBusy(false);
          }
          const live = stateManager.findTask(saved.item.id);
          if (!live || live.item.data.titleRaw !== saved.item.data.titleRaw) {
            setErrorMsg(bi('任务已变更，请重新打开', 'Task changed. Reopen it.'));
            return;
          }
          onClose();
          if (postAction === 'canvas') {
            await createOrOpenTaskCanvas({
              stateManager,
              boardModifiers,
              item: live.item,
              path: live.path,
              laneTitle: live.lane.data.title,
            });
          } else {
            await createOrOpenTaskDetailNote({
              stateManager,
              boardModifiers,
              item: live.item,
              path: live.path,
              laneTitle: live.lane.data.title,
            });
          }
          return;
        }
      } else {
        const rawTitle = updateTaskRawTitle(
          trimmedTitle,
          {
            body,
            priority,
            startDateStr: normalizedStart,
            dueDateStr: normalizedDue,
            tags: finalTags,
          },
          dateTrigger,
          priorityLevels
        );
        if (onCreateTask(laneIndex, rawTitle, completed) === false) return;
      }

      onClose();
    },
    [
      boardModifiers,
      titleInput,
      body,
      isDateInverted,
      selectedTags,
      tagDraft,
      startDateStr,
      dueDateStr,
      isEdit,
      request.path,
      stateManager,
      laneIndex,
      priority,
      completed,
      dateTrigger,
      priorityLevels,
      onCreateTask,
      onClose,
    ]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving.current && !e.isComposing) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    activeWindow.addEventListener('keydown', onKeyDown, true);
    return () => activeWindow.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const duePresets = [
    { date: todayIso, label: bi('今天', 'Today') },
    { date: addIsoDays(todayIso, 1), label: bi('明天', 'Tomorrow') },
    { date: addIsoDays(todayIso, 3), label: bi('3天后', '+3 days') },
    { date: addIsoDays(todayIso, 7), label: bi('1周后', '+1 week') },
  ];
  const selectedTagLowerSet = useMemo(
    () => new Set(selectedTags.map((t) => t.toLocaleLowerCase())),
    [selectedTags]
  );

  return (
    <div
      className="kp-modal-backdrop"
      data-ignore-drag={true}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !saving.current) {
          onClose();
        }
      }}
    >
      <div
        className="kp-modal"
        aria-busy={busy}
        role="dialog"
        aria-modal="true"
        aria-label={isEdit ? bi('编辑任务', 'Edit task') : bi('新建任务', 'New task')}
      >
        <div className="kp-modal-header">
          <h3 className="kp-modal-title">
            {isEdit ? bi('编辑任务', 'Edit task') : bi('新建任务', 'New task')}
          </h3>
          <button
            type="button"
            className="kp-modal-close clickable-icon"
            aria-label={bi('关闭', 'Close')}
            disabled={busy} onClick={onClose}
          >
            <Icon name="lucide-x" />
          </button>
        </div>

        <form inert={busy ? true : undefined} className="kp-modal-body" onSubmit={handleSubmit as any}>
          <div className="kp-form-field">
            <label className="kp-form-label" htmlFor="kp-task-title-input">
              {bi('任务标题', 'Task title')}
            </label>
            <input
              ref={inputRef}
              id="kp-task-title-input"
              type="text"
              className="kp-text-input"
              value={titleInput}
              placeholder={bi(
                '输入任务内容，可包含 [[双链]] 或行内代码...',
                'Enter task title (supports [[wikilinks]] and `code`)...'
              )}
              onInput={(e) => {
                const next = (e.target as HTMLInputElement).value;
                const before = readTaskFields(titleInput, dateTrigger, priorityLevels);
                const after = readTaskFields(next, dateTrigger, priorityLevels);
                if (before.priority !== after.priority) setPriority(after.priority);
                if (before.startDateStr !== after.startDateStr) setStartDateStr(after.startDateStr || '');
                if (before.dueDateStr !== after.dueDateStr) setDueDateStr(after.dueDateStr || '');
                setSelectedTags((tags) => [
                  ...tags.filter(t => !before.tags.includes(t) || after.tags.includes(t)),
                  ...after.tags.filter(t => !before.tags.includes(t) && !tags.some(tag => tag.toLowerCase() === t.toLowerCase())),
                ]);
                setTitleInput(next);
                if (errorMsg) setErrorMsg('');
              }}
            />
          </div>
          <details className="kp-task-description" open={!!initialBody}>
            <summary>{bi('任务正文', 'Task description')}</summary>
            <div className="kp-modal-body-editor-wrap">
              <MarkdownEditor
                className={classcat([c('item-input'), 'kp-modal-body-editor'])}
                ariaLabel={bi('任务正文', 'Task description')}
                placeholder={bi(
                  '支持实时预览、子清单 (- [ ] ...) 与直接粘贴图片 (Cmd/Ctrl+V)…',
                  'Live Preview Markdown — supports checklists (- [ ] ...) and pasting images (Cmd/Ctrl+V)…'
                )}
                value={body}
                focusOnMount={false}
                onEnter={(_cm, mod) => {
                  if (mod) {
                    void handleSubmit();
                    return true;
                  }
                  return false;
                }}
                onEscape={() => {
                  if (!saving.current) onClose();
                }}
                onSubmit={() => {
                  void handleSubmit();
                }}
                onChange={(update) => {
                  if (update.docChanged) {
                    setBody(update.state.doc.toString());
                  }
                }}
              />
            </div>
            {hasLinkedNote && (
              <div className="kp-form-hint">
                {bi('正文保存在看板中，编辑不会修改已关联的文档。', 'Edits stay on the board and do not change the linked note.')}
              </div>
            )}
          </details>

          <div className="kp-form-field">
            <label className="kp-form-label">{bi('状态列', 'Status')}</label>
            {boardData.children.length <= 6 ? (
              <div className="kp-segmented-group">
                {boardData.children.map((lane, idx) => (
                  <button
                    key={lane.id}
                    type="button"
                    className={classcat(['kp-segment-btn', { 'is-selected': laneIndex === idx }])}
                    onClick={() => {
                      const prevLane = boardData.children[laneIndex];
                      const prevIsDone = isCompletedLane(
                        prevLane?.data.title,
                        prevLane?.data.shouldMarkItemsComplete
                      );
                      const nextIsDone = isCompletedLane(
                        lane.data.title,
                        lane.data.shouldMarkItemsComplete
                      );
                      setLaneIndex(idx);
                      if (prevIsDone !== nextIsDone) {
                        setCompleted(nextIsDone);
                      }
                    }}
                  >
                    {lane.data.title}
                  </button>
                ))}
              </div>
            ) : (
              <select
                className="kp-select dropdown"
                value={laneIndex}
                onChange={(e) => {
                  const nextIdx = Number((e.target as HTMLSelectElement).value);
                  const prevLane = boardData.children[laneIndex];
                  const nextLane = boardData.children[nextIdx];
                  const prevIsDone = isCompletedLane(
                    prevLane?.data.title,
                    prevLane?.data.shouldMarkItemsComplete
                  );
                  const nextIsDone = isCompletedLane(
                    nextLane?.data.title,
                    nextLane?.data.shouldMarkItemsComplete
                  );
                  setLaneIndex(nextIdx);
                  if (prevIsDone !== nextIsDone) {
                    setCompleted(nextIsDone);
                  }
                }}
              >
                {boardData.children.map((lane, idx) => (
                  <option key={lane.id} value={idx}>
                    {lane.data.title}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="kp-form-field">
            <label className="kp-form-label">{bi('优先级', 'Priority')}</label>
            <div className="kp-priority-selector">
              <button
                type="button"
                className={classcat([
                  'kp-priority-choice',
                  'kp-tone-none',
                  { 'is-selected': priority === null },
                ])}
                onClick={() => setPriority(null)}
              >
                {bi('未分级', 'Ungraded')}
              </button>
              {priorityLevels.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={classcat([
                    'kp-priority-choice',
                    `kp-tone-${p.color}`,
                    { 'is-selected': priority?.toLocaleLowerCase() === p.id.toLocaleLowerCase() },
                  ])}
                  title={p.label ? `${p.id} · ${p.label}` : p.id}
                  onClick={() => setPriority(p.id)}
                >
                  {p.id}
                </button>
              ))}
            </div>
          </div>

          {/* Dedicated Tag Management Section */}
          <div className="kp-form-field">
            <label className="kp-form-label" htmlFor="kp-tag-draft-input">
              {bi('标签', 'Tags')}
            </label>
            <div className="kp-modal-tag-editor">
              {selectedTags.map((tag) => (
                <span
                  key={tag}
                  className={classcat([
                    'kp-editable-tag-pill',
                    `kp-tag-tone-${getSemanticTagTone(tag)}`,
                  ])}
                >
                  <span>{tag}</span>
                  <button
                    type="button"
                    className="kp-editable-tag-remove"
                    aria-label={bi(`移除 ${tag}`, `Remove ${tag}`)}
                    onClick={() => handleToggleTag(tag)}
                  >
                    ×
                  </button>
                </span>
              ))}
              <input
                id="kp-tag-draft-input"
                type="text"
                className="kp-modal-tag-input"
                value={tagDraft}
                placeholder={bi(
                  '输入标签后按回车（如 后端、文档、Bug）...',
                  'Type a tag and press Enter (e.g. backend, docs, bug)...'
                )}
                onInput={(e) => setTagDraft((e.target as HTMLInputElement).value)}
                onKeyDown={(e) => {
                  if (e.isComposing) return;
                  if (e.key === 'Enter' || e.key === ',') {
                    e.preventDefault();
                    handleAddDraftTag();
                  } else if (e.key === 'Backspace' && !tagDraft && selectedTags.length > 0) {
                    setSelectedTags((prev) => prev.slice(0, -1));
                  }
                }}
              />
              {tagDraft.trim() && (
                <button
                  type="button"
                  className="kp-preset-btn"
                  onClick={handleAddDraftTag}
                >
                  {bi('添加', 'Add')}
                </button>
              )}
            </div>
            {existingBoardTags.length > 0 && (
              <div className="kp-quick-tags">
                <span className="kp-quick-tags-label">{bi('常用标签:', 'Quick tags:')}</span>
                {existingBoardTags.slice(0, 14).map((tag) => {
                  const isPicked = selectedTagLowerSet.has(tag.toLocaleLowerCase());
                  return (
                    <button
                      key={tag}
                      type="button"
                      className={classcat([
                        'kp-tag-chip-btn',
                        `kp-tag-tone-${getSemanticTagTone(tag)}`,
                        { 'is-selected': isPicked },
                      ])}
                      onClick={() => handleToggleTag(tag)}
                    >
                      {tag}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="kp-form-row-2col">
            <div className="kp-form-field">
              <label className="kp-form-label" htmlFor="kp-start-date-input">
                {bi('开始日期（可选）', 'Start date (optional)')}
              </label>
              <div className="kp-date-input-wrap">
                <input
                  id="kp-start-date-input"
                  type="date"
                  className="kp-date-input"
                  value={startDateStr}
                  onChange={(e) => {
                    setStartDateStr((e.target as HTMLInputElement).value);
                    if (errorMsg) setErrorMsg('');
                  }}
                />
                {startDateStr && (
                  <button
                    type="button"
                    className="kp-date-clear clickable-icon"
                    aria-label={bi('清除开始日期', 'Clear start date')}
                    onClick={() => setStartDateStr('')}
                  >
                    <Icon name="lucide-x" />
                  </button>
                )}
              </div>
            </div>

            <div className="kp-form-field">
              <label className="kp-form-label" htmlFor="kp-due-date-input">
                {bi('截止日期（可选）', 'Due date (optional)')}
              </label>
              <div className="kp-date-input-wrap">
                <input
                  id="kp-due-date-input"
                  type="date"
                  className="kp-date-input"
                  value={dueDateStr}
                  onChange={(e) => {
                    setDueDateStr((e.target as HTMLInputElement).value);
                    if (errorMsg) setErrorMsg('');
                  }}
                />
                {dueDateStr && (
                  <button
                    type="button"
                    className="kp-date-clear clickable-icon"
                    aria-label={bi('清除截止日期', 'Clear due date')}
                    onClick={() => setDueDateStr('')}
                  >
                    <Icon name="lucide-x" />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="kp-date-presets" role="group" aria-label={bi('快捷截止日', 'Quick due date')}>
            <span className="kp-quick-tags-label">{bi('快捷截止日', 'Quick due')}</span>
            {duePresets.map(({ date, label }) => (
              <button
                key={date}
                type="button"
                className="kp-preset-btn"
                aria-pressed={dueDateStr === date}
                title={date}
                onClick={() => {
                  setDueDateStr(date);
                  setErrorMsg('');
                }}
              >
                {dueDateStr === date && <Icon name="lucide-check" />}
                {label}
              </button>
            ))}
            {isDateInverted && (
              <button
                type="button"
                className="kp-preset-btn is-warning"
                onClick={() => {
                  const s = startDateStr;
                  setStartDateStr(dueDateStr);
                  setDueDateStr(s);
                  setErrorMsg('');
                }}
              >
                {bi('交换起止日期', 'Swap dates')}
              </button>
            )}
          </div>

          {startDateStr && !dueDateStr && (
            <div className="kp-form-hint">
              {bi(
                '只填开始日期会按单日截止日期保存。',
                'A start date alone is stored as a single due date.'
              )}
            </div>
          )}

          <label className="kp-checkbox-row">
            <input
              type="checkbox"
              className="task-list-item-checkbox"
              checked={completed}
              data-task={completed ? getTaskStatusDone() : ' '}
              onChange={(e) => {
                const nextChecked = (e.target as HTMLInputElement).checked;
                setCompleted(nextChecked);
                const descriptors = boardData.children.map((l) => ({
                  title: l.data.title,
                  shouldMarkItemsComplete: l.data.shouldMarkItemsComplete,
                }));
                const currentLane = boardData.children[laneIndex];
                const curIsDone = isCompletedLane(
                  currentLane?.data.title,
                  currentLane?.data.shouldMarkItemsComplete
                );
                if (nextChecked && !curIsDone) {
                  const doneIdx = findCompletedLaneIndex(descriptors);
                  if (doneIdx >= 0) setLaneIndex(doneIdx);
                } else if (!nextChecked && curIsDone) {
                  const reopenIdx = findReopenLaneIndex(descriptors, laneIndex);
                  if (reopenIdx >= 0) setLaneIndex(reopenIdx);
                }
              }}
            />
            <span>{bi('标记为已完成', 'Mark as completed')}</span>
          </label>

          {errorMsg && <div className="kp-form-error">{errorMsg}</div>}

          <div className="kp-modal-footer kp-modal-footer-split">
            {isEdit && request.item && request.path ? (
              <div className="kp-modal-footer-left">
                <button
                  type="button"
                  className="kp-btn-note"
                  disabled={busy}
                  onClick={(e) => void handleSubmit(e, 'note')}
                >
                  <Icon name={hasLinkedNote ? 'lucide-file-text' : 'lucide-file-plus-2'} />
                  <span>
                    {hasLinkedNote
                      ? bi('保存并打开详情', 'Save & open detail')
                      : bi('保存并创建详情', 'Save & create detail')}
                  </span>
                </button>
                <button
                  type="button"
                  className="kp-btn-note"
                  disabled={busy}
                  onClick={(e) => void handleSubmit(e, 'canvas')}
                >
                  <Icon name="lucide-workflow" />
                  <span>
                    {hasLinkedCanvas
                      ? bi('保存并打开导图', 'Save & open canvas')
                      : bi('保存并创建导图', 'Save & create canvas')}
                  </span>
                </button>
              </div>
            ) : (
              <span />
            )}
            <div className="kp-modal-footer-right">
              <button type="button" className="kp-btn-secondary" disabled={busy} onClick={onClose}>
                {bi('取消', 'Cancel')}
              </button>
              <button type="submit" disabled={busy} className="kp-btn-primary mod-cta">
                {isEdit ? bi('保存更改', 'Save changes') : bi('创建任务', 'Create task')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
});
