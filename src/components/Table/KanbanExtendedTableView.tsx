import { useSessionState } from '../session';
import classcat from 'classcat';
import {
  memo,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'preact/compat';
import { StateManager } from 'src/StateManager';
import {
  SortDirection,
  SortableTaskRow,
  TableSortField,
  keepTableOrder,
  sortTaskRows,
} from 'src/helpers/tableAndTimeline';
import {
  PriorityLevel,
  formatCardTitleForDisplay,
  getDateUrgency,
  getDefaultPresetTags,
  getPriorityToneClass,
  getSemanticStatusTone,
  getSemanticTagTone,
  isCompletedLane,
  mergeBoardAndPresetTags,
  normalizeOrdinaryTag,
  readTaskFields,
  stripStructuredMetadataFromFirstLine,
  updateTaskRawTitle,
} from 'src/helpers/taskMetadata';
import {
  createOrOpenTaskCanvas,
  createOrOpenTaskDetailNote,
  getLinkedProjectCanvas,
  getLinkedTaskNote,
  missingLinks,
  showAttachments,
  openExistingVaultFile,
} from 'src/helpers/taskNoteService';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { Icon } from '../Icon/Icon';
import { ItemCheckbox } from '../Item/ItemCheckbox';
import { MarkdownRenderer } from '../MarkdownRenderer/MarkdownRenderer';
import { KanbanContext, SearchContext } from '../context';
import { c, collectBoardTagCounts } from '../helpers';
import { Board, Item } from '../types';

export interface KanbanExtendedTableViewProps {
  boardData: Board;
  stateManager: StateManager;
  onCreateTask: (laneIndex: number, rawTitle: string, completed: boolean) => boolean;
}

interface TableRowEntry extends SortableTaskRow {
  item: Item;
  laneTitle: string;
  shouldMarkItemsComplete: boolean;
}

export const KanbanExtendedTableView = memo(function KanbanExtendedTableView({
  boardData,
  stateManager,
  onCreateTask,
}: KanbanExtendedTableViewProps) {
  const { boardModifiers, openTaskModal } = useContext(KanbanContext);
  const search = useContext(SearchContext);

  const [sortField, setSortField] = useSessionState<TableSortField>('table.sortField', 'none');
  const [sortDir, setSortDir] = useSessionState<SortDirection>('table.sortDir', 'asc');

  // Quick-add row state
  const [newTitle, setNewTitle] = useSessionState('table.newTitle', '');
  const [newLaneId, setNewLaneId] = useSessionState('table.newLaneId', boardData.children[0]?.id);
  const newLaneIdx = boardData.children.findIndex((lane) => lane.id === newLaneId);
  const [newPriority, setNewPriority] = useSessionState<PriorityLevel | ''>(
    'table.newPriority',
    ''
  );
  const [newStartDate, setNewStartDate] = useSessionState('table.newStartDate', '');
  const [newDueDate, setNewDueDate] = useSessionState('table.newDueDate', '');
  const [tableWarning, setTableWarning] = useState('');
  const [editingTagRowId, setEditingTagRowId] = useState<string | null>(null);
  const [inlineTagDraft, setInlineTagDraft] = useState('');

  const lanes = boardData.children;
  const dateTrigger = (stateManager.getSetting('date-trigger') as string) || defaultDateTrigger;
  const prioritySetting = stateManager.useSetting('priority-levels');
  const priorityLevels = useMemo(
    () => stateManager.getPriorityLevels(),
    [stateManager, prioritySetting]
  );

  const presetTags = (stateManager.useSetting('preset-tags') as string[] | undefined) || [
    ...getDefaultPresetTags(getLocaleCode()),
  ];

  const boardTags = useMemo(() => {
    const sortedBoard = collectBoardTagCounts(boardData).map(([tag]) => tag);
    return mergeBoardAndPresetTags(sortedBoard, presetTags, priorityLevels);
  }, [boardData, presetTags, priorityLevels]);

  const [editOrder, setEditOrder] = useState<string[] | null>(null);
  const handleHeaderSort = useCallback(
    (field: TableSortField) => {
      setEditOrder(null);
      if (sortField !== field) {
        setSortField(field);
        setSortDir('asc');
      } else if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortField('none');
        setSortDir('asc');
      }
    },
    [sortField, sortDir]
  );

  const rows = useMemo(() => {
    const flat: TableRowEntry[] = [];
    lanes.forEach((lane, laneIndex) => {
      lane.children.forEach((item, laneItemIndex) => {
        if (search?.isFiltering && !search.items.has(item)) {
          return;
        }
        flat.push({
          item,
          laneIndex,
          laneItemIndex,
          laneTitle: lane.data.title,
          shouldMarkItemsComplete: isCompletedLane(
            lane.data.title,
            lane.data.shouldMarkItemsComplete
          ),
          title: stripStructuredMetadataFromFirstLine(
            item.data.titleRaw,
            dateTrigger,
            false,
            priorityLevels
          ),
          priority: item.data.metadata.priority ?? null,
          startDateStr: item.data.metadata.startDateStr ?? null,
          dueDateStr: item.data.metadata.dueDateStr ?? null,
        });
      });
    });

    return sortField === 'none'
      ? keepTableOrder(flat, editOrder)
      : sortTaskRows(flat, sortField, sortDir, priorityLevels);
  }, [lanes, search, dateTrigger, sortField, sortDir, priorityLevels, editOrder]);

  // Follow the item, not the old row number, when a status edit reorders the table.
  const [moved, setMoved] = useState<{ id: string; focus: boolean } | null>(null);
  const movedRow = useRef<HTMLTableRowElement>(null);
  const visible = moved && rows.some((row) => row.item.id === moved.id);
  useLayoutEffect(() => {
    if (!moved) return;
    const row = movedRow.current;
    if (row) {
      if (moved.focus)
        row.querySelector<HTMLElement>('.kp-status-select')?.focus({ preventScroll: true });
      row.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    const timer = window.setTimeout(() => setMoved(null), row ? 2200 : 3500);
    return () => window.clearTimeout(timer);
  }, [moved]);

  const handleQuickAddSubmit = useCallback(
    (e?: Event) => {
      e?.preventDefault();
      const trimmed = newTitle.trim();
      if (!trimmed || lanes.length === 0) return;

      if (newLaneIdx < 0) {
        setTableWarning(
          bi('原状态列已变更，请重新选择', 'The original list has changed. Select a list.')
        );
        return;
      }
      const start = newStartDate.trim() || null;
      const due = newDueDate.trim() || null;
      if (start && due && start > due) {
        setTableWarning(bi('开始日期不能晚于截止日期', 'Start date cannot be later than due date'));
        return;
      }

      const raw = updateTaskRawTitle(
        trimmed,
        {
          priority: newPriority || null,
          startDateStr: start,
          dueDateStr: due,
        },
        dateTrigger,
        priorityLevels
      );

      const completed = isCompletedLane(
        lanes[newLaneIdx].data.title,
        lanes[newLaneIdx].data.shouldMarkItemsComplete
      );
      if (!onCreateTask(newLaneIdx, raw, completed)) return;
      setNewTitle('');
      setNewPriority('');
      setNewStartDate('');
      setNewDueDate('');
      setTableWarning('');
    },
    [
      newTitle,
      lanes,
      newLaneIdx,
      newStartDate,
      newDueDate,
      newPriority,
      dateTrigger,
      priorityLevels,
      onCreateTask,
    ]
  );

  const handleStartDateChange = useCallback(
    (row: TableRowEntry, nextStart: string) => {
      const normalizedStart = nextStart.trim() || null;
      let nextDue = row.dueDateStr;

      if (normalizedStart && nextDue && normalizedStart > nextDue) {
        // Keep date interval valid: shift due to start
        nextDue = normalizedStart;
        setTableWarning(bi('截止日已同步调整至开始日', 'Due date moved to start date.'));
      } else {
        setTableWarning(
          normalizedStart && !nextDue
            ? bi('单个日期按截止日保存', 'A single date is saved as due.')
            : ''
        );
      }

      stateManager.updateItemMetadata([row.laneIndex, row.laneItemIndex], {
        startDateStr: normalizedStart,
        dueDateStr: nextDue,
      });
    },
    [stateManager]
  );

  const handleDueDateChange = useCallback(
    (row: TableRowEntry, nextDue: string) => {
      const normalizedDue = nextDue.trim() || null;
      let nextStart = row.startDateStr;

      if (nextStart && normalizedDue && nextStart > normalizedDue) {
        nextStart = normalizedDue;
        setTableWarning(bi('开始日已同步调整至截止日', 'Start date moved to due date.'));
      } else {
        setTableWarning('');
      }

      stateManager.updateItemMetadata([row.laneIndex, row.laneItemIndex], {
        startDateStr: nextStart,
        dueDateStr: normalizedDue,
      });
    },
    [stateManager]
  );

  const renderSortIcon = (field: TableSortField) => {
    if (sortField !== field) {
      return <span className="kp-sort-icon is-idle">⇅</span>;
    }
    return <span className="kp-sort-icon is-active">{sortDir === 'asc' ? '↑' : '↓'}</span>;
  };

  return (
    <div className="kp-table-view">
      {/* Quick-add bar */}
      <form className="kp-table-quick-add" onSubmit={handleQuickAddSubmit as any}>
        <input
          type="text"
          className="kp-table-quick-input"
          value={newTitle}
          placeholder={bi(
            '+ 快速新建任务（输入标题，可带 #标签，按 Enter 保存）...',
            '+ Quick add task (supports #tags, press Enter to save)...'
          )}
          onInput={(e) => {
            const next = (e.target as HTMLInputElement).value;
            const before = readTaskFields(newTitle, dateTrigger, priorityLevels);
            const after = readTaskFields(next, dateTrigger, priorityLevels);
            if (before.priority !== after.priority) setNewPriority(after.priority || '');
            if (before.startDateStr !== after.startDateStr)
              setNewStartDate(after.startDateStr || '');
            if (before.dueDateStr !== after.dueDateStr) setNewDueDate(after.dueDateStr || '');
            setNewTitle(next);
            if (tableWarning) setTableWarning('');
          }}
        />
        <select
          className="kp-table-quick-select dropdown"
          value={newLaneIdx < 0 ? '' : newLaneId}
          aria-label={bi('选择状态列', 'Select status')}
          onChange={(e) => {
            setNewLaneId((e.target as HTMLSelectElement).value);
            setTableWarning('');
          }}
        >
          {newLaneIdx < 0 && (
            <option disabled value="">
              {bi('请选择状态列', 'Select status')}
            </option>
          )}
          {lanes.map((lane) => (
            <option key={lane.id} value={lane.id}>
              {lane.data.title}
            </option>
          ))}
        </select>
        <select
          className="kp-table-quick-select dropdown"
          value={newPriority}
          aria-label={bi('选择优先级', 'Select priority')}
          onChange={(e) =>
            setNewPriority((e.target as HTMLSelectElement).value as PriorityLevel | '')
          }
        >
          <option value="">{bi('未分级', 'Ungraded')}</option>
          {priorityLevels.map((p) => (
            <option key={p.id} value={p.id}>
              {p.id}
            </option>
          ))}
        </select>
        <input
          type="date"
          className="kp-table-date-input"
          value={newStartDate}
          aria-label={bi('开始日期', 'Start date')}
          title={bi('开始日期（可选）', 'Start date (optional)')}
          onChange={(e) => {
            setNewStartDate((e.target as HTMLInputElement).value);
            if (tableWarning) setTableWarning('');
          }}
        />
        <input
          type="date"
          className="kp-table-date-input"
          value={newDueDate}
          aria-label={bi('截止日期', 'Due date')}
          title={bi('截止日期（可选）', 'Due date (optional)')}
          onChange={(e) => {
            setNewDueDate((e.target as HTMLInputElement).value);
            if (tableWarning) setTableWarning('');
          }}
        />
        <button
          type="submit"
          className="kp-primary-btn"
          disabled={!newTitle.trim() || lanes.length === 0}
        >
          <Icon name="lucide-plus" />
          <span>{bi('新建', 'Add')}</span>
        </button>
      </form>
      {newStartDate && !newDueDate && !tableWarning && (
        <div className="kp-form-hint">
          {bi('单个日期按截止日保存', 'A single date is saved as due.')}
        </div>
      )}
      {tableWarning && <div className="kp-table-inline-warning">{tableWarning}</div>}

      {moved && !visible && (
        <div className="kp-table-filter-notice" role="status">
          {bi(
            '任务已更新，已移出当前筛选结果',
            'Task updated. It no longer matches the current filters.'
          )}
        </div>
      )}
      <div className="kp-table-scroll">
        <table className="kp-table">
          <thead>
            <tr>
              <th className="kp-col-check">{bi('勾选', 'Done')}</th>
              <th className="kp-col-title is-sortable" onClick={() => handleHeaderSort('title')}>
                <span>{bi('任务名称', 'Task')}</span>
                {renderSortIcon('title')}
              </th>
              <th className="kp-col-status is-sortable" onClick={() => handleHeaderSort('status')}>
                <span>{bi('状态', 'Status')}</span>
                {renderSortIcon('status')}
              </th>
              <th
                className="kp-col-priority is-sortable"
                onClick={() => handleHeaderSort('priority')}
              >
                <span>{bi('优先级', 'Priority')}</span>
                {renderSortIcon('priority')}
              </th>
              <th className="kp-col-date is-sortable" onClick={() => handleHeaderSort('startDate')}>
                <span>{bi('开始日期', 'Start')}</span>
                {renderSortIcon('startDate')}
              </th>
              <th className="kp-col-date is-sortable" onClick={() => handleHeaderSort('dueDate')}>
                <span>{bi('截止日期', 'Due')}</span>
                {renderSortIcon('dueDate')}
              </th>
              <th className="kp-col-tags">{bi('标签', 'Tags')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="kp-table-empty">
                  {search?.isFiltering
                    ? bi('当前筛选条件下暂无匹配任务', 'No tasks match current filters')
                    : bi(
                        '暂无任务，可在上方快速新建',
                        'No tasks yet. Use the bar above to add one.'
                      )}
                </td>
              </tr>
            ) : (
              rows.map((row) => {
                const path = [row.laneIndex, row.laneItemIndex];
                const urgency = getDateUrgency(row.dueDateStr, row.item.data.checked);
                const priorityClass = getPriorityToneClass(row.priority, priorityLevels);
                const statusToneClass = `kp-status-tone-${getSemanticStatusTone(row.laneTitle)}`;
                const linkedNote = getLinkedTaskNote(stateManager, row.item);
                const linkedCanvas = getLinkedProjectCanvas(stateManager, row.item.data.titleRaw);
                const primaryLinkedFile = linkedNote || linkedCanvas;
                const missing = missingLinks(stateManager, row.item, linkedNote, linkedCanvas);
                const hasLinkedNote = !!linkedNote;
                const displayTitle = formatCardTitleForDisplay(row.item.data.title, {
                  unwrapStandaloneMdLink: hasLinkedNote || !!missing.length,
                });

                return (
                  <tr
                    key={row.item.id}
                    ref={moved?.id === row.item.id ? movedRow : undefined}
                    className={classcat([
                      'kp-table-row',
                      {
                        'is-completed': row.item.data.checked,
                        'kp-row-moved': moved?.id === row.item.id,
                      },
                    ])}
                  >
                    <td className="kp-col-check">
                      <ItemCheckbox
                        boardModifiers={boardModifiers}
                        item={row.item}
                        path={path}
                        shouldMarkItemsComplete={row.shouldMarkItemsComplete}
                        stateManager={stateManager}
                      />
                    </td>

                    <td
                      className="kp-col-title"
                      // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
                      onDblClick={() =>
                        openTaskModal?.({
                          mode: 'edit',
                          laneIndex: row.laneIndex,
                          path,
                          item: row.item,
                        })
                      }
                    >
                      <div
                        className={classcat([
                          'kp-table-title-cell',
                          { 'has-linked-detail': !!primaryLinkedFile },
                        ])}
                      >
                        <div
                          className={classcat([
                            'kp-table-title-main',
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
                            entityId={row.item.id}
                            className={c('item-markdown')}
                            markdownString={displayTitle}
                            searchQuery={search?.query || undefined}
                          />
                        </div>
                        {missing.length > 0 && (
                          <button
                            type="button"
                            className="kp-file-warning"
                            data-ignore-drag={true}
                            title={missing.join(', ')}
                            onClick={(e) => {
                              e.stopPropagation();
                              showAttachments(
                                { stateManager, boardModifiers, item: row.item, path },
                                e
                              );
                            }}
                          >
                            {bi('修复失效链接', 'Repair link')}
                          </button>
                        )}
                        <div className="kp-table-title-actions">
                          <button
                            type="button"
                            className={classcat([
                              'kp-table-edit-btn',
                              'clickable-icon',
                              { 'is-always-visible': hasLinkedNote },
                            ])}
                            aria-label={
                              hasLinkedNote
                                ? bi('打开任务详情文档', 'Open task detail note')
                                : bi('创建任务详情文档 (.md)', 'Create task detail note (.md)')
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              void createOrOpenTaskDetailNote({
                                stateManager,
                                boardModifiers,
                                item: row.item,
                                path,
                                laneTitle: row.laneTitle,
                              });
                            }}
                          >
                            <Icon
                              name={hasLinkedNote ? 'lucide-file-text' : 'lucide-file-plus-2'}
                            />
                          </button>
                          <button
                            type="button"
                            className={classcat([
                              'kp-table-edit-btn',
                              'clickable-icon',
                              { 'is-always-visible': !!linkedCanvas },
                            ])}
                            aria-label={
                              linkedCanvas
                                ? bi('打开白板导图', 'Open canvas')
                                : bi('创建白板导图 (.canvas)', 'Create canvas (.canvas)')
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              void createOrOpenTaskCanvas({
                                stateManager,
                                boardModifiers,
                                item: row.item,
                                path,
                                laneTitle: row.laneTitle,
                              });
                            }}
                          >
                            <Icon name="lucide-workflow" />
                          </button>
                          {openTaskModal && (
                            <button
                              type="button"
                              className="kp-table-edit-btn clickable-icon"
                              aria-label={bi('编辑任务详情', 'Edit task properties')}
                              onClick={(e) => {
                                e.stopPropagation();
                                openTaskModal({
                                  mode: 'edit',
                                  laneIndex: row.laneIndex,
                                  path,
                                  item: row.item,
                                });
                              }}
                            >
                              <Icon name="lucide-pencil" />
                            </button>
                          )}
                        </div>
                      </div>
                    </td>

                    <td className="kp-col-status">
                      <select
                        className={classcat([
                          'kp-cell-select',
                          'kp-status-select',
                          statusToneClass,
                        ])}
                        value={row.laneIndex}
                        aria-label={bi('修改状态列', 'Change status')}
                        onChange={(e) => {
                          const nextLaneIndex = Number((e.target as HTMLSelectElement).value);
                          if (nextLaneIndex !== row.laneIndex) {
                            const focus =
                              e.currentTarget.ownerDocument.activeElement === e.currentTarget;
                            if (
                              stateManager.updateItemMetadata(path, { laneIndex: nextLaneIndex })
                            ) {
                              if (sortField === 'none') setEditOrder(rows.map((r) => r.item.id));
                              setMoved({ id: row.item.id, focus });
                            }
                          }
                        }}
                      >
                        {lanes.map((lane, idx) => (
                          <option key={lane.id} value={idx}>
                            {lane.data.title}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="kp-col-priority">
                      <select
                        className={classcat([
                          'kp-cell-select',
                          'kp-priority-select',
                          priorityClass,
                        ])}
                        value={row.priority ?? ''}
                        aria-label={bi('修改优先级', 'Change priority')}
                        onChange={(e) => {
                          const val = (e.target as HTMLSelectElement).value as PriorityLevel | '';
                          stateManager.updateItemMetadata(path, {
                            priority: val || null,
                          });
                        }}
                      >
                        <option value="">{bi('未分级', 'Ungraded')}</option>
                        {priorityLevels.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.id}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td className="kp-col-date">
                      <div className="kp-table-date-cell">
                        <input
                          type="date"
                          className="kp-table-date-input"
                          value={row.startDateStr || ''}
                          aria-label={bi('开始日期', 'Start date')}
                          onChange={(e) =>
                            handleStartDateChange(row, (e.target as HTMLInputElement).value)
                          }
                        />
                        {row.startDateStr && (
                          <button
                            type="button"
                            className="kp-table-date-clear clickable-icon"
                            aria-label={bi('清除开始日期', 'Clear start date')}
                            onClick={() => handleStartDateChange(row, '')}
                          >
                            <Icon name="lucide-x" />
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="kp-col-date">
                      <div className={classcat(['kp-table-date-cell', `is-urgency-${urgency}`])}>
                        <input
                          type="date"
                          className="kp-table-date-input"
                          value={row.dueDateStr || ''}
                          aria-label={bi('截止日期', 'Due date')}
                          onChange={(e) =>
                            handleDueDateChange(row, (e.target as HTMLInputElement).value)
                          }
                        />
                        {row.dueDateStr && (
                          <button
                            type="button"
                            className="kp-table-date-clear clickable-icon"
                            aria-label={bi('清除截止日期', 'Clear due date')}
                            onClick={() => handleDueDateChange(row, '')}
                          >
                            <Icon name="lucide-x" />
                          </button>
                        )}
                      </div>
                    </td>

                    <td className="kp-col-tags">
                      <div className="kp-table-tags-cell">
                        {(row.item.data.metadata.tags || []).map((tag) => (
                          <span
                            key={tag}
                            className={classcat([
                              'kp-editable-tag-pill',
                              `kp-tag-tone-${getSemanticTagTone(tag)}`,
                            ])}
                          >
                            <span
                              className="kp-editable-tag-text"
                              onClick={() => search?.toggleTag?.(tag)}
                            >
                              {tag}
                            </span>
                            <button
                              type="button"
                              className="kp-editable-tag-remove"
                              aria-label={bi(`移除 ${tag}`, `Remove ${tag}`)}
                              onClick={() => {
                                const current = row.item.data.metadata.tags || [];
                                const lower = tag.toLocaleLowerCase();
                                stateManager.updateItemMetadata(path, {
                                  tags: current.filter((t) => t.toLocaleLowerCase() !== lower),
                                });
                              }}
                            >
                              ×
                            </button>
                          </span>
                        ))}

                        {editingTagRowId === row.item.id ? (
                          <div className="kp-inline-tag-adder">
                            <input
                              type="text"
                              autoFocus
                              className="kp-inline-tag-input"
                              value={inlineTagDraft}
                              placeholder={bi('新标签...', 'New tag...')}
                              onInput={(e) =>
                                setInlineTagDraft((e.target as HTMLInputElement).value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault();
                                  const norm = normalizeOrdinaryTag(inlineTagDraft, priorityLevels);
                                  if (norm) {
                                    const current = row.item.data.metadata.tags || [];
                                    stateManager.updateItemMetadata(path, {
                                      tags: [...current, norm],
                                    });
                                  }
                                  setInlineTagDraft('');
                                  setEditingTagRowId(null);
                                } else if (e.key === 'Escape') {
                                  setInlineTagDraft('');
                                  setEditingTagRowId(null);
                                }
                              }}
                              onBlur={() => {
                                const norm = normalizeOrdinaryTag(inlineTagDraft);
                                if (norm) {
                                  const current = row.item.data.metadata.tags || [];
                                  stateManager.updateItemMetadata(path, {
                                    tags: [...current, norm],
                                  });
                                }
                                setInlineTagDraft('');
                                setEditingTagRowId(null);
                              }}
                            />
                            {boardTags.length > 0 && (
                              <div className="kp-inline-tag-suggestions">
                                {boardTags
                                  .filter(
                                    (bt) =>
                                      !(row.item.data.metadata.tags || []).some(
                                        (t) => t.toLocaleLowerCase() === bt.toLocaleLowerCase()
                                      )
                                  )
                                  .slice(0, 8)
                                  .map((bt) => (
                                    <button
                                      key={bt}
                                      type="button"
                                      className={classcat([
                                        'kp-tag-chip-btn',
                                        `kp-tag-tone-${getSemanticTagTone(bt)}`,
                                      ])}
                                      onMouseDown={(e) => {
                                        e.preventDefault();
                                        const current = row.item.data.metadata.tags || [];
                                        stateManager.updateItemMetadata(path, {
                                          tags: [...current, bt],
                                        });
                                        setInlineTagDraft('');
                                        setEditingTagRowId(null);
                                      }}
                                    >
                                      {bt}
                                    </button>
                                  ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            className="kp-inline-tag-add-btn"
                            aria-label={bi('添加标签', 'Add tag')}
                            onClick={() => {
                              setEditingTagRowId(row.item.id);
                              setInlineTagDraft('');
                            }}
                          >
                            +
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
});
