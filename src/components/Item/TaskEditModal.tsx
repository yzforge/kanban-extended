import classcat from 'classcat';
import { memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import {
  PriorityLevel,
  addIsoDays,
  extractOrdinaryTagsFromRawTitle,
  findCompletedLaneIndex,
  findReopenLaneIndex,
  getDefaultPresetTags,
  getLocalTodayIso,
  getSemanticTagTone,
  isCompletedLane,
  mergeBoardAndPresetTags,
  normalizeOrdinaryTag,
  stripStructuredMetadataFromFirstLine,
  updateTaskRawTitle,
} from 'src/helpers/taskMetadata';
import { createOrOpenTaskDetailNote, getLinkedTaskNote } from 'src/helpers/taskNoteService';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { getTaskStatusDone } from 'src/parsers/helpers/inlineMetadata';
import { defaultDateTrigger } from 'src/settingHelpers';

import { Icon } from '../Icon/Icon';
import { KanbanContext, TaskModalRequest } from '../context';
import { collectBoardTagCounts } from '../helpers';
import { Board } from '../types';

export interface TaskEditModalProps {
  request: TaskModalRequest;
  boardData: Board;
  stateManager: StateManager;
  onClose: () => void;
  onCreateTask: (laneIndex: number, rawTitle: string, completed: boolean) => void;
}

export const TaskEditModal = memo(function TaskEditModal({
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

  const initialStrippedTitle = useMemo(() => {
    if (!isEdit || !request.item) return '';
    return stripStructuredMetadataFromFirstLine(
      request.item.data.titleRaw,
      dateTrigger,
      true,
      priorityLevels
    );
  }, [isEdit, request.item, dateTrigger, priorityLevels]);

  const initialTags = useMemo(() => {
    if (!isEdit || !request.item) return [];
    return extractOrdinaryTagsFromRawTitle(request.item.data.titleRaw, dateTrigger, priorityLevels);
  }, [isEdit, request.item, dateTrigger, priorityLevels]);

  const hasSubLines = useMemo(() => {
    if (!isEdit || !request.item) return false;
    return /\r?\n/.test(request.item.data.titleRaw);
  }, [isEdit, request.item]);

  const [titleInput, setTitleInput] = useState<string>(initialStrippedTitle);
  const [selectedTags, setSelectedTags] = useState<string[]>(initialTags);
  const [tagDraft, setTagDraft] = useState<string>('');
  const [laneIndex, setLaneIndex] = useState<number>(
    Math.max(0, Math.min(request.laneIndex, Math.max(0, boardData.children.length - 1)))
  );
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
      : !!boardData.children[request.laneIndex]?.data.shouldMarkItemsComplete
  );
  const [errorMsg, setErrorMsg] = useState<string>('');

  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    if (isEdit && inputRef.current) {
      inputRef.current.select();
    }
  }, [isEdit]);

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
    (e?: Event) => {
      e?.preventDefault();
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
        const titleChanged = trimmedTitle !== initialStrippedTitle.trim();
        stateManager.updateItemMetadata(request.path, {
          ...(titleChanged ? { titleFirstLine: trimmedTitle } : {}),
          laneIndex,
          priority,
          startDateStr: normalizedStart,
          dueDateStr: normalizedDue,
          tags: finalTags,
          completed,
        });
      } else {
        const rawTitle = updateTaskRawTitle(
          trimmedTitle,
          {
            priority,
            startDateStr: normalizedStart,
            dueDateStr: normalizedDue,
            tags: finalTags,
          },
          dateTrigger,
          priorityLevels
        );
        onCreateTask(laneIndex, rawTitle, completed);
      }

      onClose();
    },
    [
      titleInput,
      isDateInverted,
      selectedTags,
      tagDraft,
      startDateStr,
      dueDateStr,
      isEdit,
      request.path,
      initialStrippedTitle,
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
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    activeWindow.addEventListener('keydown', onKeyDown, true);
    return () => activeWindow.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const todayIso = useMemo(() => getLocalTodayIso(), []);
  const selectedTagLowerSet = useMemo(
    () => new Set(selectedTags.map((t) => t.toLocaleLowerCase())),
    [selectedTags]
  );

  return (
    <div
      className="kp-modal-backdrop"
      data-ignore-drag={true}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="kp-modal"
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
            onClick={onClose}
          >
            <Icon name="lucide-x" />
          </button>
        </div>

        <form className="kp-modal-body" onSubmit={handleSubmit as any}>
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
                setTitleInput((e.target as HTMLInputElement).value);
                if (errorMsg) setErrorMsg('');
              }}
            />
            {hasSubLines && (
              <div className="kp-form-hint">
                {bi(
                  '已自动保留该任务下的多行说明与子列表内容',
                  'Multi-line notes and sublists under this task are preserved automatically'
                )}
              </div>
            )}
          </div>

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

          <div className="kp-date-presets">
            <span className="kp-quick-tags-label">{bi('快捷截止日:', 'Quick due:')}</span>
            <button
              type="button"
              className="kp-preset-btn"
              onClick={() => setDueDateStr(todayIso)}
            >
              {bi('今天', 'Today')}
            </button>
            <button
              type="button"
              className="kp-preset-btn"
              onClick={() => setDueDateStr(addIsoDays(todayIso, 1))}
            >
              {bi('明天', 'Tomorrow')}
            </button>
            <button
              type="button"
              className="kp-preset-btn"
              onClick={() => setDueDateStr(addIsoDays(todayIso, 3))}
            >
              {bi('3天后', '+3 days')}
            </button>
            <button
              type="button"
              className="kp-preset-btn"
              onClick={() => setDueDateStr(addIsoDays(todayIso, 7))}
            >
              {bi('1周后', '+1 week')}
            </button>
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
                `仅填写单个日期时，将简洁保存为 @{${startDateStr}}`,
                `A single date will be saved concisely as @{${startDateStr}}`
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
              <button
                type="button"
                className="kp-btn-note"
                onClick={async () => {
                  const laneTitle = boardData.children[laneIndex]?.data.title;
                  onClose();
                  await createOrOpenTaskDetailNote({
                    stateManager,
                    boardModifiers,
                    item: request.item!,
                    path: request.path!,
                    laneTitle,
                  });
                }}
              >
                <Icon name={hasLinkedNote ? 'lucide-file-text' : 'lucide-file-plus-2'} />
                <span>
                  {hasLinkedNote
                    ? bi('打开详情文档', 'Open detail note')
                    : bi('创建详情文档 (.md)', 'Create detail note (.md)')}
                </span>
              </button>
            ) : (
              <span />
            )}
            <div className="kp-modal-footer-right">
              <button type="button" className="kp-btn-secondary" onClick={onClose}>
                {bi('取消', 'Cancel')}
              </button>
              <button type="submit" className="kp-btn-primary mod-cta">
                {isEdit ? bi('保存更改', 'Save changes') : bi('创建任务', 'Create task')}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
});
