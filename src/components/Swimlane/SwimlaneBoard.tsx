import { showFieldMenu } from '../Item/quickFields';
import { useSessionState } from '../session';
import classcat from 'classcat';
import {
  JSX,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'preact/compat';
import { StateManager } from 'src/StateManager';
import {
  SwimlaneRowDef,
  SwimlaneRowKey,
  buildSwimlaneRows,
  computeSwimlaneDropIndex,
  getRowKeyForPriority,
  isNoOpSwimlaneMove,
} from 'src/helpers/swimlane';
import {
  PriorityLevel,
  formatCardTitleForDisplay,
  formatDateBadgeText,
  getDateUrgency,
  getSemanticStatusTone,
  isCompletedLane,
  stripStructuredMetadataFromFirstLine,
} from 'src/helpers/taskMetadata';
import {
  createOrOpenTaskCanvas,
  createOrOpenTaskDetailNote,
  getLinkedProjectCanvas,
  getLinkedTaskNote,
  openExistingVaultFile,
} from 'src/helpers/taskNoteService';
import { bi, getLocaleCode, isChineseLocale, t } from 'src/lang/helpers';
import { useInlineCardEditor } from '../Item/useInlineCardEditor';

import { MarkdownEditor } from '../Editor/MarkdownEditor';
import { Icon } from '../Icon/Icon';
import { CardBody } from '../Item/CardBody';
import { ItemCheckbox } from '../Item/ItemCheckbox';
import { Tags } from '../Item/ItemContent';
import { useItemMenu } from '../Item/ItemMenu';
import { MarkdownRenderer } from '../MarkdownRenderer/MarkdownRenderer';
import { KanbanContext, SearchContext } from '../context';
import { c } from '../helpers';
import { Board, EditingState, Item } from '../types';

const ZOOM_LEVELS = [0.8, 0.9, 1, 1.1] as const;
const DRAG_THRESHOLD_PX = 5;

interface DragPayload {
  itemId: string;
  fromLaneIndex: number;
  fromItemIndex: number;
  fromPriority: PriorityLevel | null;
  previewText: string;
}

interface ActiveDragState {
  payload: DragPayload;
  width: number;
  offsetX: number;
  offsetY: number;
  initX: number;
  initY: number;
}

interface DropIndicator {
  laneIndex: number;
  rowKey: SwimlaneRowKey;
  targetItemLaneIndex: number | null;
  position: 'before' | 'after';
}

interface CellEntry {
  item: Item;
  laneItemIndex: number;
}

interface SwimlaneCardProps {
  item: Item;
  laneIndex: number;
  laneItemIndex: number;
  rowKey: SwimlaneRowKey;
  shouldMarkItemsComplete: boolean;
  isDragging: boolean;
  dropPosition: 'before' | 'after' | null;
  searchQuery?: string;
  onCardPointerDown: (payload: DragPayload, e: PointerEvent, cardEl: HTMLElement) => void;
}

const SwimlaneCard = memo(function SwimlaneCard({
  item,
  laneIndex,
  laneItemIndex,
  rowKey,
  shouldMarkItemsComplete,
  isDragging,
  dropPosition,
  searchQuery,
  onCardPointerDown,
}: SwimlaneCardProps) {
  const { stateManager, boardModifiers, openTaskModal } = useContext(KanbanContext);
  const inline = useInlineCardEditor(item);
  const { setEditState } = inline;
  const path = useMemo(() => [laneIndex, laneItemIndex], [laneIndex, laneItemIndex]);
  const titlePointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const isCardEditing = !!inline.editorProps;

  const onOpenQuickEdit = useCallback(() => {
    if (openTaskModal) {
      openTaskModal({
        mode: 'edit',
        laneIndex,
        path,
        item,
      });
    }
  }, [openTaskModal, laneIndex, path, item]);

  const showItemMenu = useItemMenu({
    boardModifiers,
    item,
    setEditState,
    openQuickEdit: onOpenQuickEdit,
    stateManager,
    path,
  });

  const onContextMenu: JSX.MouseEventHandler<HTMLDivElement> = useCallback(
    (e) => {
      if (isCardEditing) return;
      const target = e.target as HTMLElement | null;
      if (
        target instanceof HTMLAnchorElement &&
        (target.classList.contains('internal-link') || target.classList.contains('external-link'))
      ) {
        return;
      }
      showItemMenu(e);
    },
    [isCardEditing, showItemMenu]
  );

  const onPointerDown = useCallback(
    (e: PointerEvent) => {
      if (isCardEditing || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, input, button, .clickable-icon, .task-list-item-checkbox, .kp-card-body')) {
        return;
      }
      const cardEl = e.currentTarget as HTMLElement;
      const previewText =
        stripStructuredMetadataFromFirstLine(
          item.data.titleRaw,
          undefined,
          false,
          stateManager.getPriorityLevels()
        ) || item.data.titleRaw;
      onCardPointerDown(
        {
          itemId: item.id,
          fromLaneIndex: laneIndex,
          fromItemIndex: laneItemIndex,
          fromPriority: item.data.metadata.priority ?? null,
          previewText,
        },
        e,
        cardEl
      );
    },
    [item, laneIndex, laneItemIndex, onCardPointerDown]
  );

  const dateBadgeText = formatDateBadgeText(
    item.data.metadata.startDateStr,
    item.data.metadata.dueDateStr,
    undefined,
    getLocaleCode()
  );
  const dateUrgency = getDateUrgency(item.data.metadata.dueDateStr, item.data.checked);
  const tags = item.data.metadata.tags || [];
  const hasFooter = !!dateBadgeText || tags.length > 0;
  const linkedNote = getLinkedTaskNote(stateManager, item);
  const linkedCanvas = getLinkedProjectCanvas(stateManager, item.data.titleRaw);
  const primaryLinkedFile = linkedNote || linkedCanvas;
  const hasLinkedNote = !!linkedNote;
  const hasLinkedCanvas = !!linkedCanvas;
  const indicatorCount = (hasLinkedNote ? 1 : 0) + (hasLinkedCanvas ? 1 : 0);
  const displayTitle = formatCardTitleForDisplay(item.data.title);

  const onCreateOrOpenNote = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      const laneTitle = stateManager.state?.children?.[laneIndex]?.data.title;
      void createOrOpenTaskDetailNote({
        stateManager,
        boardModifiers,
        item,
        path,
        laneTitle,
      });
    },
    [stateManager, boardModifiers, item, path, laneIndex]
  );

  const onCreateOrOpenCanvas = useCallback(
    (e: MouseEvent) => {
      e.stopPropagation();
      const laneTitle = stateManager.state?.children?.[laneIndex]?.data.title;
      void createOrOpenTaskCanvas({
        stateManager,
        boardModifiers,
        item,
        path,
        laneTitle,
      });
    },
    [stateManager, boardModifiers, item, path, laneIndex]
  );

  return (
    <div
      data-sl-card="1"
      data-sl-lane={laneIndex}
      data-sl-row={rowKey}
      data-sl-item-idx={laneItemIndex}
      data-sl-item-id={item.id}
      className={classcat([
        'kp-swimlane-card',
        {
          'is-completed': item.data.checked,
          'is-editing': isCardEditing,
          'is-dragging': isDragging,
          'is-drop-before': dropPosition === 'before',
          'is-drop-after': dropPosition === 'after',
          'kp-has-one-indicator': !isCardEditing && indicatorCount === 1,
          'kp-has-two-indicators': !isCardEditing && indicatorCount === 2,
        },
      ])}
      // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
      onDblClick={inline.onDoubleClick(onOpenQuickEdit)}
      onContextMenu={onContextMenu}
      onPointerDown={onPointerDown as any}
    >
      {isCardEditing ? (
        <div
          ref={inline.clickOutsideRef}
          className="kp-swimlane-inline-edit"
          data-ignore-drag={true}
        >
          <div className="kp-swimlane-inline-edit-bar">
            <button
              type="button"
              className={classcat([
                'kp-card-action-btn clickable-icon',
                c('ignore-click-outside'),
              ])}
              aria-label={bi('保存卡片', 'Save card')}
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                inline.save();
              }}
            >
              <Icon name="lucide-check" />
            </button>
            <button
              type="button"
              className={classcat([
                'kp-card-action-btn clickable-icon',
                c('ignore-click-outside'),
              ])}
              aria-label={t('Cancel')}
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setEditState(EditingState.cancel);
              }}
            >
              <Icon name="lucide-x" />
            </button>
          </div>
          <MarkdownEditor {...inline.editorProps} />
        </div>
      ) : (
        <>
          <div className="kp-swimlane-card-top">
            <ItemCheckbox
              boardModifiers={boardModifiers}
              item={item}
              path={path}
              shouldMarkItemsComplete={shouldMarkItemsComplete}
              stateManager={stateManager}
            />
            <div
              className={classcat([
                'kp-swimlane-card-body',
                'kp-item-title-row',
                { 'has-linked-detail': !!primaryLinkedFile },
              ])}
              onPointerDown={(e) => {
                if (!primaryLinkedFile || e.button !== 0) return;
                titlePointerStartRef.current = { x: e.clientX, y: e.clientY };
              }}
              onClick={(e) => {
                if (!primaryLinkedFile) return;
                const target = e.target as HTMLElement | null;
                if (target?.closest('a, button, input, .clickable-icon')) return;
                const start = titlePointerStartRef.current;
                titlePointerStartRef.current = null;
                if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
                if (activeWindow.getSelection()?.toString()) return;
                e.stopPropagation();
                void openExistingVaultFile(stateManager, primaryLinkedFile);
              }}
            >
              <MarkdownRenderer
                entityId={item.id}
                className={c('item-markdown')}
                markdownString={displayTitle}
                searchQuery={searchQuery}
              />
            </div>
          </div>

          <CardBody item={item} searchQuery={searchQuery} compact={true} />
        </>
      )}

      {hasFooter && (
        <div className="kp-card-pills kp-swimlane-card-pills">
          {dateBadgeText && (
            <button
              type="button"
              className={classcat(['kp-pill', 'kp-date-pill', 'is-' + dateUrgency])}
              aria-label={bi('点击修改日期', 'Click to edit dates')}
              onClick={(e) => showFieldMenu(e, stateManager, item, 'date', onOpenQuickEdit)}
            >
              <Icon name="lucide-calendar" />
              <span>{dateBadgeText}</span>
            </button>
          )}
          <Tags tags={tags} searchQuery={searchQuery} alwaysShow={true} />
        </div>
      )}

      {!isCardEditing && (
        <div
          className={classcat([
            'kp-swimlane-card-actions',
            { 'has-linked-indicators': indicatorCount > 0 },
          ])}
        >
        <button
          type="button"
          className={classcat([
            'kp-card-action-btn clickable-icon',
            { 'is-linked': hasLinkedNote, 'is-linked-indicator': hasLinkedNote },
          ])}
          aria-label={
            hasLinkedNote
              ? bi('打开任务详情文档', 'Open task detail note')
              : bi('创建任务详情文档 (.md)', 'Create task detail note (.md)')
          }
          onClick={onCreateOrOpenNote as any}
        >
          <Icon name={hasLinkedNote ? 'lucide-file-text' : 'lucide-file-plus-2'} />
        </button>
        <button
          type="button"
          className={classcat([
            'kp-card-action-btn is-canvas clickable-icon',
            { 'is-linked': hasLinkedCanvas, 'is-linked-indicator': hasLinkedCanvas },
          ])}
          aria-label={
            hasLinkedCanvas
              ? bi('打开白板导图', 'Open canvas')
              : bi('创建白板导图 (.canvas)', 'Create canvas (.canvas)')
          }
          onClick={onCreateOrOpenCanvas as any}
        >
          <Icon name="lucide-workflow" />
        </button>
        <button
          type="button"
          className="kp-card-action-btn clickable-icon"
          aria-label={bi('编辑任务属性', 'Edit task properties')}
          onClick={(e) => {
            e.stopPropagation();
            onOpenQuickEdit();
          }}
        >
          <Icon name="lucide-pencil" />
        </button>
        <button
          type="button"
          className="kp-card-action-btn clickable-icon"
          aria-label={bi('更多操作', 'More options')}
          onClick={(e) => {
            e.stopPropagation();
            showItemMenu(e as any);
          }}
        >
          <Icon name="lucide-more-vertical" />
        </button>
      </div>
      )}
    </div>
  );
});

export interface SwimlaneBoardProps {
  boardData: Board;
  stateManager: StateManager;
  hideEmptySwimlanes: boolean;
}

export const SwimlaneBoard = memo(function SwimlaneBoard({
  boardData,
  stateManager,
  hideEmptySwimlanes,
}: SwimlaneBoardProps) {
  const { openTaskModal, view } = useContext(KanbanContext);
  const search = useContext(SearchContext);

  const [collapsedRows, setCollapsedRows] = useSessionState<Record<string, boolean>>(
    'swimlane.rows',
    {}
  );
  const [zoomLevel, setZoomLevel] = useSessionState<number>('swimlane.zoom', 1);
  const [activeDrag, setActiveDrag] = useState<ActiveDragState | null>(null);
  const [dropIndicator, setDropIndicator] = useState<DropIndicator | null>(null);

  const wrapperRef = useRef<HTMLDivElement>(null);
  const ghostRef = useRef<HTMLDivElement>(null);
  const dropIndicatorRef = useRef<DropIndicator | null>(null);
  const collapsedRowsRef = useRef<Record<string, boolean>>(collapsedRows);
  collapsedRowsRef.current = collapsedRows;

  const lanes = boardData.children;
  const prioritySetting = stateManager.useSetting('priority-levels');
  const priorityLevels = useMemo(
    () => stateManager.getPriorityLevels(),
    [stateManager, prioritySetting]
  );
  const swimlaneRows = useMemo(() => buildSwimlaneRows(priorityLevels), [priorityLevels]);
  const rowByKey = useMemo(() => {
    const map: Record<SwimlaneRowKey, SwimlaneRowDef> = {};
    swimlaneRows.forEach((row) => {
      map[row.key] = row;
    });
    return map;
  }, [swimlaneRows]);
  const rowByKeyRef = useRef(rowByKey);
  rowByKeyRef.current = rowByKey;

  // Build matrix: matrix[rowKey][laneIndex] -> CellEntry[]
  const { matrix, rowCounts, laneCounts } = useMemo(() => {
    const nextMatrix: Record<SwimlaneRowKey, CellEntry[][]> = {};
    const nextRowCounts: Record<SwimlaneRowKey, number> = {};
    swimlaneRows.forEach((row) => {
      nextMatrix[row.key] = lanes.map<CellEntry[]>(() => []);
      nextRowCounts[row.key] = 0;
    });
    const nextLaneCounts: number[] = lanes.map(() => 0);

    lanes.forEach((lane, laneIdx) => {
      lane.children.forEach((item, itemIdx) => {
        if (search?.isFiltering && !search.items.has(item)) {
          return;
        }
        const rowKey = getRowKeyForPriority(item.data.metadata.priority, priorityLevels);
        const bucket = nextMatrix[rowKey] || nextMatrix.NONE;
        const resolvedKey = nextMatrix[rowKey] ? rowKey : 'NONE';
        bucket[laneIdx].push({ item, laneItemIndex: itemIdx });
        nextRowCounts[resolvedKey]++;
        nextLaneCounts[laneIdx]++;
      });
    });

    return {
      matrix: nextMatrix,
      rowCounts: nextRowCounts,
      laneCounts: nextLaneCounts,
    };
  }, [lanes, search, swimlaneRows, priorityLevels]);

  const lanesRef = useRef(lanes);
  lanesRef.current = lanes;
  const matrixRef = useRef(matrix);
  matrixRef.current = matrix;
  const cleanupListenersRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupListenersRef.current?.();
    };
  }, []);

  const toggleRowCollapsed = useCallback((rowKey: SwimlaneRowKey) => {
    setCollapsedRows((prev) => ({
      ...prev,
      [rowKey]: !prev[rowKey],
    }));
  }, []);

  const updateDropIndicator = useCallback((next: DropIndicator | null) => {
    const prev = dropIndicatorRef.current;
    if (
      prev === next ||
      (prev &&
        next &&
        prev.laneIndex === next.laneIndex &&
        prev.rowKey === next.rowKey &&
        prev.targetItemLaneIndex === next.targetItemLaneIndex &&
        prev.position === next.position)
    ) {
      return;
    }
    dropIndicatorRef.current = next;
    setDropIndicator(next);
  }, []);

  const onCardPointerDown = useCallback(
    (payload: DragPayload, startEvent: PointerEvent, cardEl: HTMLElement) => {
      cleanupListenersRef.current?.();

      const win = view.getWindow();
      const doc = win.document;
      const startX = startEvent.clientX;
      const startY = startEvent.clientY;
      const rect = cardEl.getBoundingClientRect();
      const wrapperRect = wrapperRef.current?.getBoundingClientRect();
      const wrapperLeft = wrapperRect?.left ?? 0;
      const wrapperTop = wrapperRect?.top ?? 0;
      const offsetX = startX - rect.left;
      const offsetY = startY - rect.top;
      let isDragging = false;

      const hitTest = (clientX: number, clientY: number) => {
        const els = doc.elementsFromPoint(clientX, clientY);

        for (const el of els) {
          if (!(el instanceof HTMLElement)) continue;

          // Check card target first for precise vertical reorder
          const cardTarget = el.closest<HTMLElement>('[data-sl-card="1"]');
          if (cardTarget) {
            const laneIdx = Number(cardTarget.dataset.slLane);
            const rowKey = cardTarget.dataset.slRow as SwimlaneRowKey;
            const itemIdx = Number(cardTarget.dataset.slItemIdx);
            if (!Number.isNaN(laneIdx) && rowKey && !Number.isNaN(itemIdx)) {
              const cardRect = cardTarget.getBoundingClientRect();
              const pos: 'before' | 'after' =
                clientY < cardRect.top + cardRect.height / 2 ? 'before' : 'after';
              updateDropIndicator({
                laneIndex: laneIdx,
                rowKey,
                targetItemLaneIndex: itemIdx,
                position: pos,
              });
              return;
            }
          }

          // Check cell target
          const cellTarget = el.closest<HTMLElement>('[data-sl-cell="1"]');
          if (cellTarget) {
            const laneIdx = Number(cellTarget.dataset.slLane);
            const rowKey = cellTarget.dataset.slRow as SwimlaneRowKey;
            if (!Number.isNaN(laneIdx) && rowKey) {
              if (collapsedRowsRef.current[rowKey]) {
                setCollapsedRows((prev) => ({ ...prev, [rowKey]: false }));
              }
              updateDropIndicator({
                laneIndex: laneIdx,
                rowKey,
                targetItemLaneIndex: null,
                position: 'after',
              });
              return;
            }
          }
        }

        updateDropIndicator(null);
      };

      const viewport = wrapperRef.current?.querySelector<HTMLElement>('.kp-swimlane-viewport');
      let frame = 0;
      let x = startX,
        y = startY;
      const pan = () => {
        frame = 0;
        if (!viewport) return;
        const r = viewport.getBoundingClientRect();
        if (x < r.left || x > r.right || y < r.top || y > r.bottom) return;
        const step = (a: number, b: number) =>
          Math.round(Math.max(0, 48 - b) / 3 - Math.max(0, 48 - a) / 3);
        const left = viewport.scrollLeft,
          top = viewport.scrollTop;
        viewport.scrollBy(step(x - r.left, r.right - x), step(y - r.top, r.bottom - y));
        if (left !== viewport.scrollLeft || top !== viewport.scrollTop) {
          hitTest(x, y);
          frame = win.requestAnimationFrame(pan);
        }
      };
      const onPointerMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - startX;
        const dy = moveEvent.clientY - startY;

        if (!isDragging) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
          isDragging = true;
          win.getSelection()?.removeAllRanges();
          setActiveDrag({
            payload,
            width: Math.min(Math.max(rect.width, 180), 320),
            offsetX,
            offsetY,
            initX: moveEvent.clientX - wrapperLeft - offsetX,
            initY: moveEvent.clientY - wrapperTop - offsetY,
          });
        }

        moveEvent.preventDefault();

        if (ghostRef.current) {
          ghostRef.current.style.transform = `translate3d(${
            moveEvent.clientX - wrapperLeft - offsetX
          }px, ${moveEvent.clientY - wrapperTop - offsetY}px, 0)`;
        }

        x = moveEvent.clientX;
        y = moveEvent.clientY;
        hitTest(x, y);
        if (!frame) frame = win.requestAnimationFrame(pan);
      };

      const finishDrag = (commit: boolean) => {
        cleanupListenersRef.current?.();
        cleanupListenersRef.current = null;

        const target = dropIndicatorRef.current;
        dropIndicatorRef.current = null;
        setDropIndicator(null);
        setActiveDrag(null);

        if (!isDragging || !commit || !target) return;

        const currentLanes = lanesRef.current;
        if (
          currentLanes[payload.fromLaneIndex]?.children[payload.fromItemIndex]?.id !==
          payload.itemId
        )
          return;
        const currentMatrix = matrixRef.current;
        const destLane = currentLanes[target.laneIndex];
        const targetRow = rowByKeyRef.current[target.rowKey];
        if (!destLane || !targetRow) return;

        const cellEntries = currentMatrix[target.rowKey]?.[target.laneIndex] || [];
        const toItemIndex = computeSwimlaneDropIndex({
          destLaneLength: destLane.children.length,
          cellItems: cellEntries,
          targetCellItemLaneIndex: target.targetItemLaneIndex,
          position: target.position,
        });

        if (
          isNoOpSwimlaneMove({
            fromLaneIndex: payload.fromLaneIndex,
            fromItemIndex: payload.fromItemIndex,
            fromPriority: payload.fromPriority,
            toLaneIndex: target.laneIndex,
            toItemIndex,
            toPriority: targetRow.priority,
          })
        ) {
          return;
        }

        stateManager.moveItemWithPriority(
          [payload.fromLaneIndex, payload.fromItemIndex],
          target.laneIndex,
          toItemIndex,
          targetRow.priority
        );
      };

      const onPointerUp = () => finishDrag(true);
      const onPointerCancel = () => finishDrag(false);
      const onKeyDown = (ke: KeyboardEvent) => {
        if (ke.key === 'Escape') {
          finishDrag(false);
        }
      };

      win.addEventListener('pointermove', onPointerMove, { passive: false });
      win.addEventListener('pointerup', onPointerUp);
      win.addEventListener('pointercancel', onPointerCancel);
      win.addEventListener('keydown', onKeyDown);

      cleanupListenersRef.current = () => {
        win.cancelAnimationFrame(frame);
        win.removeEventListener('pointermove', onPointerMove);
        win.removeEventListener('pointerup', onPointerUp);
        win.removeEventListener('pointercancel', onPointerCancel);
        win.removeEventListener('keydown', onKeyDown);
      };
    },
    [view, stateManager, updateDropIndicator]
  );

  const isDraggingAny = activeDrag !== null;

  const visibleRows = useMemo(() => {
    return swimlaneRows.filter((row) => {
      const isEmpty = rowCounts[row.key] === 0;
      if (hideEmptySwimlanes && isEmpty && !isDraggingAny) {
        return false;
      }
      return true;
    });
  }, [swimlaneRows, rowCounts, hideEmptySwimlanes, isDraggingAny]);

  const gridStyle = useMemo(
    () => ({
      gridTemplateColumns: `96px repeat(${Math.max(1, lanes.length)}, minmax(0, 1fr))`,
      minWidth: `${96 + Math.max(1, lanes.length) * 190}px`,
    }),
    [lanes.length]
  );

  const isZh = isChineseLocale();

  if (lanes.length === 0) {
    return (
      <div className="kp-swimlane-empty-board">
        {bi(
          '请先在看板中添加状态列（例如「待办」「进行中」「已完成」）。',
          'Please add status lists to the board first (e.g. Todo, In Progress, Done).'
        )}
      </div>
    );
  }

  return (
    <div
      ref={wrapperRef}
      className={classcat(['kp-swimlane-wrapper', { 'is-sl-dragging': isDraggingAny }])}
    >
      <div className="kp-swimlane-viewport">
        <div
          className="kp-swimlane-canvas"
          style={zoomLevel !== 1 ? ({ zoom: zoomLevel } as any) : undefined}
        >
          <div className="kp-swimlane-grid" style={gridStyle}>
            {/* Sticky Header Row */}
            <div className="kp-sl-corner-cell">
              <span>{bi('优先级 \\ 状态', 'Priority \\ Status')}</span>
            </div>
            {lanes.map((lane, laneIdx) => (
              <div key={lane.id} className="kp-sl-col-header">
                <div className="kp-sl-col-header-main">
                  <span
                    className={classcat([
                      'kp-status-dot',
                      `kp-status-tone-${getSemanticStatusTone(lane.data.title)}`,
                    ])}
                  />
                  <span className="kp-sl-col-title">{lane.data.title}</span>
                  <span className="kp-sl-count-badge">{laneCounts[laneIdx]}</span>
                </div>
                {openTaskModal && (
                  <button
                    type="button"
                    className="kp-sl-col-add-btn clickable-icon"
                    aria-label={bi(
                      `在「${lane.data.title}」新建任务`,
                      `Add task to "${lane.data.title}"`
                    )}
                    onClick={() => openTaskModal({ mode: 'create', laneIndex: laneIdx })}
                  >
                    <Icon name="lucide-plus" />
                  </button>
                )}
              </div>
            ))}

            {/* Swimlane Rows */}
            {visibleRows.length === 0 ? (
              <div
                className="kp-sl-all-empty"
                style={{ gridColumn: `1 / span ${lanes.length + 1}` }}
              >
                {bi('当前筛选条件下暂无任务', 'No tasks match current filters')}
              </div>
            ) : (
              visibleRows.map((row) => {
                const count = rowCounts[row.key];
                const isEmptyRow = count === 0;
                const isCollapsed = !!collapsedRows[row.key];
                const isSlimRow = isEmptyRow || isCollapsed;
                const rowLabel = isZh ? row.label : row.labelEn;

                return (
                  <div key={row.key} className="kp-sl-row-contents">
                    {/* Left Priority Row Header */}
                    <div
                      className={classcat([
                        'kp-sl-row-header',
                        row.accentClass,
                        {
                          'is-collapsed': isCollapsed,
                          'is-empty-row': isEmptyRow,
                          'is-drag-reveal': isEmptyRow && hideEmptySwimlanes && isDraggingAny,
                        },
                      ])}
                      onClick={() => !isEmptyRow && toggleRowCollapsed(row.key)}
                      aria-label={
                        isCollapsed
                          ? bi(`展开 ${rowLabel} 泳道`, `Expand ${rowLabel} swimlane`)
                          : bi(`折叠 ${rowLabel} 泳道`, `Collapse ${rowLabel} swimlane`)
                      }
                    >
                      <span className="kp-sl-row-accent-bar" />
                      <div className="kp-sl-row-header-content">
                        <div className="kp-sl-row-title-line">
                          {!isEmptyRow && (
                            <span className="kp-sl-row-chevron">
                              <Icon name={isCollapsed ? 'chevron-right' : 'chevron-down'} />
                            </span>
                          )}
                          <span className={classcat(['kp-sl-row-pill', row.accentClass])}>
                            {row.key === 'NONE' ? bi('未分级', 'Ungraded') : row.key}
                          </span>
                          <span className="kp-sl-row-count">{count}</span>
                        </div>
                        {!isSlimRow && row.key !== 'NONE' && rowLabel && (
                          <span className="kp-sl-row-subtitle">{rowLabel}</span>
                        )}
                      </div>
                    </div>

                    {/* Status × Priority Cells */}
                    {lanes.map((lane, laneIdx) => {
                      const entries = matrix[row.key][laneIdx];
                      const isCellDropTarget =
                        dropIndicator?.laneIndex === laneIdx && dropIndicator?.rowKey === row.key;

                      return (
                        <div
                          key={`${row.key}-${lane.id}`}
                          data-sl-cell="1"
                          // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
                          onDblClick={(e) => {
                            if (
                              isCollapsed ||
                              isDraggingAny ||
                              (e.target as HTMLElement).closest('button,[data-sl-card]')
                            )
                              return;
                            openTaskModal?.({
                              mode: 'create',
                              laneIndex: laneIdx,
                              defaultPriority: row.priority,
                            });
                          }}
                          data-sl-lane={laneIdx}
                          data-sl-row={row.key}
                          className={classcat([
                            'kp-sl-cell',
                            {
                              'is-slim': isSlimRow,
                              'is-collapsed': isCollapsed,
                              'is-empty': entries.length === 0,
                              'is-drop-target': isCellDropTarget,
                              'is-drag-reveal': isEmptyRow && hideEmptySwimlanes && isDraggingAny,
                            },
                          ])}
                        >
                          {isCollapsed ? (
                            <div
                              className="kp-sl-collapsed-summary"
                              onClick={() => toggleRowCollapsed(row.key)}
                            >
                              {entries.length > 0
                                ? bi(`${entries.length} 项任务`, `${entries.length} tasks`)
                                : '—'}
                            </div>
                          ) : (
                            <>
                              <div className="kp-sl-cell-cards">
                                {entries.map(({ item, laneItemIndex }) => {
                                  const isCardDragging = activeDrag?.payload.itemId === item.id;
                                  const cardDropPos =
                                    isCellDropTarget &&
                                    dropIndicator?.targetItemLaneIndex === laneItemIndex
                                      ? dropIndicator.position
                                      : null;

                                  return (
                                    <SwimlaneCard
                                      key={item.id}
                                      item={item}
                                      laneIndex={laneIdx}
                                      laneItemIndex={laneItemIndex}
                                      rowKey={row.key}
                                      shouldMarkItemsComplete={isCompletedLane(
                                        lane.data.title,
                                        lane.data.shouldMarkItemsComplete
                                      )}
                                      isDragging={isCardDragging}
                                      dropPosition={cardDropPos}
                                      searchQuery={search?.query || undefined}
                                      onCardPointerDown={onCardPointerDown}
                                    />
                                  );
                                })}
                              </div>

                              {openTaskModal && !isDraggingAny && (
                                <button
                                  type="button"
                                  className="kp-sl-cell-add-btn"
                                  aria-label={bi(
                                    `在「${lane.data.title} / ${
                                      row.key === 'NONE' ? '未分级' : row.key
                                    }」新建任务`,
                                    `Add task to "${lane.data.title} / ${
                                      row.key === 'NONE' ? 'Ungraded' : row.key
                                    }"`
                                  )}
                                  onClick={() =>
                                    openTaskModal({
                                      mode: 'create',
                                      laneIndex: laneIdx,
                                      defaultPriority: row.priority,
                                    })
                                  }
                                >
                                  <Icon name="lucide-plus" />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Floating drag preview ghost */}
      {activeDrag && (
        <div
          ref={ghostRef}
          className="kp-sl-drag-ghost"
          style={{
            width: `${activeDrag.width}px`,
            transform: `translate3d(${activeDrag.initX}px, ${activeDrag.initY}px, 0)`,
          }}
        >
          <span className="kp-sl-drag-ghost-text">{activeDrag.payload.previewText}</span>
        </div>
      )}

      {/* Bottom-right lightweight canvas zoom bar */}
      <div className="kp-zoom-bar" role="group" aria-label={bi('画布缩放', 'Canvas zoom')}>
        {ZOOM_LEVELS.map((lvl) => (
          <button
            key={lvl}
            type="button"
            className={classcat(['kp-zoom-btn', { 'is-active': zoomLevel === lvl }])}
            onClick={() => setZoomLevel(lvl)}
          >
            {Math.round(lvl * 100)}%
          </button>
        ))}
      </div>
    </div>
  );
});
