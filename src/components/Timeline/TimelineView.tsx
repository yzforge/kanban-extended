import { useSessionState } from '../session';
import classcat from 'classcat';
import {
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'preact/compat';
import { TimelineScale } from 'src/Settings';
import { StateManager } from 'src/StateManager';
import {
  TimelineDragMode,
  computeDraggedTimelineDates,
  computeTimelineRange,
  getTimelineBarGeometry,
} from 'src/helpers/tableAndTimeline';
import { parseBodySubtasks } from 'src/helpers/cardBody';
import {
  PriorityLevel,
  isCompletedLane, scheduleOptions,
  addIsoDays,
  diffIsoDays,
  formatDateBadgeText,
  getDateUrgency,
  getPriorityToneClass,
  getSemanticStatusTone,
  getSemanticTagTone,
  stripAllMetadataForDisplay,
  taskBody,
} from 'src/helpers/taskMetadata';
import { bi, getLocaleCode, isChineseLocale } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { Icon } from '../Icon/Icon';
import { CardBodyBadge } from '../Item/CardBody';
import { ItemCheckbox } from '../Item/ItemCheckbox';
import { KanbanContext, SearchContext } from '../context';
import { Board, Item } from '../types';

export interface TimelineViewProps {
  boardData: Board;
  stateManager: StateManager;
  todayIso: string;
  scale: TimelineScale;
  onScaleChange: (scale: TimelineScale) => void;
}

interface TimelineTaskEntry {
  item: Item;
  laneIndex: number;
  laneItemIndex: number;
  laneTitle: string;
  shouldMarkItemsComplete: boolean;
  displayTitle: string;
  priority: PriorityLevel | null;
  startDateStr: string | null;
  dueDateStr: string | null;
  tags: string[];
}

interface ActiveBarDrag {
  itemId: string;
  path: [number, number];
  mode: TimelineDragMode;
  origStart: string | null;
  origDue: string | null;
  deltaDays: number;
}

const WEEKDAY_ZH = ['日', '一', '二', '三', '四', '五', '六'];
const WEEKDAY_EN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const MONTH_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function getWeekdayIdx(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export const TimelineView = memo(function TimelineView({
  boardData,
  stateManager,
  todayIso,
  scale,
  onScaleChange,
}: TimelineViewProps) {
  const { boardModifiers, openTaskModal, view } = useContext(KanbanContext);
  const search = useContext(SearchContext);

  const options = scheduleOptions(todayIso, getLocaleCode());
  const [unscheduledOpen, setUnscheduledOpen] = useSessionState('timeline.open', true);
  const [activeDrag, setActiveDrag] = useState<ActiveBarDrag | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const activeDragRef = useRef<ActiveBarDrag | null>(null);

  const dateTrigger = (stateManager.getSetting('date-trigger') as string) || defaultDateTrigger;
  const prioritySetting = stateManager.useSetting('priority-levels');
  const priorityLevels = useMemo(
    () => stateManager.getPriorityLevels(),
    [stateManager, prioritySetting]
  );
  const [lastScale, setLastScale] = useSessionState<TimelineScale | null>('timeline.lastScale', null);
  const pxPerDay = scale === 'day' ? 36 : 16;

  useEffect(() => {
    return () => cleanupRef.current?.();
  }, []);

  const { scheduled, unscheduled } = useMemo(() => {
    const withDate: TimelineTaskEntry[] = [];
    const withoutDate: TimelineTaskEntry[] = [];

    boardData.children.forEach((lane, laneIndex) => {
      lane.children.forEach((item, laneItemIndex) => {
        if (search?.isFiltering && !search.items.has(item)) return;

        const entry: TimelineTaskEntry = {
          item,
          laneIndex,
          laneItemIndex,
          laneTitle: lane.data.title,
          shouldMarkItemsComplete: isCompletedLane(lane.data.title, lane.data.shouldMarkItemsComplete),
          displayTitle:
            stripAllMetadataForDisplay(item.data.titleRaw, dateTrigger, priorityLevels) ||
            item.data.titleRaw,
          priority: item.data.metadata.priority ?? null,
          startDateStr: item.data.metadata.startDateStr ?? null,
          dueDateStr: item.data.metadata.dueDateStr ?? null,
          tags: item.data.metadata.tags || [],
        };

        if (entry.startDateStr || entry.dueDateStr) {
          withDate.push(entry);
        } else {
          withoutDate.push(entry);
        }
      });
    });

    // Sort scheduled tasks chronologically by effective start date, then due date
    withDate.sort((a, b) => {
      const aStart = a.startDateStr || a.dueDateStr || '';
      const bStart = b.startDateStr || b.dueDateStr || '';
      const cmp = aStart.localeCompare(bStart);
      if (cmp !== 0) return cmp;
      return (a.dueDateStr || '').localeCompare(b.dueDateStr || '');
    });

    return { scheduled: withDate, unscheduled: withoutDate };
  }, [boardData, search, dateTrigger, priorityLevels]);

  const range = useMemo(
    () => computeTimelineRange(scheduled, scale, todayIso),
    [scheduled, scale, todayIso]
  );

  const totalWidthPx = range.totalDays * pxPerDay;
  const todayOffsetPx = useMemo(
    () => diffIsoDays(range.rangeStartIso, todayIso) * pxPerDay,
    [range.rangeStartIso, todayIso, pxPerDay]
  );

  // Build month groups & day/week tick cells
  const isZh = isChineseLocale();
  const { monthGroups, ticks } = useMemo(() => {
    const months: Array<{ key: string; label: string; widthPx: number }> = [];
    const tickItems: Array<{
      key: string;
      iso: string;
      label: string;
      subLabel?: string;
      widthPx: number;
      isWeekend?: boolean;
      isToday?: boolean;
    }> = [];

    // Group months day by day
    for (let i = 0; i < range.totalDays; i++) {
      const iso = addIsoDays(range.rangeStartIso, i);
      const ym = iso.slice(0, 7);
      const last = months[months.length - 1];
      if (last && last.key === ym) {
        last.widthPx += pxPerDay;
      } else {
        const [y, m] = ym.split('-');
        const mNum = Number(m);
        months.push({
          key: ym,
          label: isZh ? `${y}年${mNum}月` : `${MONTH_EN[mNum - 1] || m} ${y}`,
          widthPx: pxPerDay,
        });
      }
    }

    if (scale === 'day') {
      for (let i = 0; i < range.totalDays; i++) {
        const iso = addIsoDays(range.rangeStartIso, i);
        const wd = getWeekdayIdx(iso);
        tickItems.push({
          key: iso,
          iso,
          label: String(Number(iso.slice(8, 10))),
          subLabel: isZh ? WEEKDAY_ZH[wd] : WEEKDAY_EN[wd],
          widthPx: pxPerDay,
          isWeekend: wd === 0 || wd === 6,
          isToday: iso === todayIso,
        });
      }
    } else {
      const weekCount = Math.ceil(range.totalDays / 7);
      for (let w = 0; w < weekCount; w++) {
        const startIso = addIsoDays(range.rangeStartIso, w * 7);
        const endIso = addIsoDays(startIso, 6);
        const containsToday = todayIso >= startIso && todayIso <= endIso;
        tickItems.push({
          key: startIso,
          iso: startIso,
          label: `${startIso.slice(5)} ~ ${endIso.slice(5)}`,
          widthPx: 7 * pxPerDay,
          isToday: containsToday,
        });
      }
    }

    return { monthGroups: months, ticks: tickItems };
  }, [range, scale, pxPerDay, todayIso, isZh]);

  const scrollToToday = useCallback(
    (smooth: boolean = true) => {
      const el = scrollContainerRef.current;
      if (!el) return;
      const targetLeft = Math.max(0, todayOffsetPx - el.clientWidth * 0.25);
      el.scrollTo({ left: targetLeft, behavior: smooth ? 'smooth' : 'auto' });
    },
    [todayOffsetPx]
  );

  useEffect(() => {
    if (scheduled.length && lastScale !== scale) {
      scrollToToday(false);
      setLastScale(scale);
    }
  }, [scale, lastScale, scheduled.length, scrollToToday]);

  const startBarDrag = useCallback(
    (entry: TimelineTaskEntry, mode: TimelineDragMode, e: PointerEvent) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      cleanupRef.current?.();

      const win = view.getWindow();
      const startX = e.clientX;
      const initial: ActiveBarDrag = {
        itemId: entry.item.id,
        path: [entry.laneIndex, entry.laneItemIndex],
        mode,
        origStart: entry.startDateStr,
        origDue: entry.dueDateStr,
        deltaDays: 0,
      };
      activeDragRef.current = initial;
      setActiveDrag(initial);

      const onPointerMove = (moveEvent: PointerEvent) => {
        moveEvent.preventDefault();
        const deltaPx = moveEvent.clientX - startX;
        const deltaDays = Math.round(deltaPx / pxPerDay);
        if (activeDragRef.current && activeDragRef.current.deltaDays !== deltaDays) {
          const next = { ...activeDragRef.current, deltaDays };
          activeDragRef.current = next;
          setActiveDrag(next);
        }
      };

      const finish = (commit: boolean) => {
        cleanupRef.current?.();
        cleanupRef.current = null;
        const drag = activeDragRef.current;
        activeDragRef.current = null;
        setActiveDrag(null);

        if (!commit || !drag || drag.deltaDays === 0) return;

        const nextDates = computeDraggedTimelineDates({
          startDateStr: drag.origStart,
          dueDateStr: drag.origDue,
          mode: drag.mode,
          deltaDays: drag.deltaDays,
        });

        const live = stateManager.findTask(drag.itemId);
        if (!live || live.item.data.titleRaw !== entry.item.data.titleRaw) return;
        stateManager.updateItemMetadata(live.path, {
          startDateStr: nextDates.startDateStr,
          dueDateStr: nextDates.dueDateStr,
        });
      };

      const onPointerUp = () => finish(true);
      const onPointerCancel = () => finish(false);
      const onKeyDown = (ke: KeyboardEvent) => {
        if (ke.key === 'Escape') finish(false);
      };

      win.addEventListener('pointermove', onPointerMove, { passive: false });
      win.addEventListener('pointerup', onPointerUp);
      win.addEventListener('pointercancel', onPointerCancel);
      win.addEventListener('keydown', onKeyDown);

      cleanupRef.current = () => {
        win.removeEventListener('pointermove', onPointerMove);
        win.removeEventListener('pointerup', onPointerUp);
        win.removeEventListener('pointercancel', onPointerCancel);
        win.removeEventListener('keydown', onKeyDown);
      };
    },
    [view, pxPerDay, stateManager]
  );

  return (
    <div className={classcat(['kp-timeline-view', { 'is-tl-dragging': !!activeDrag }])}>
      {/* Sub-header controls */}
      <div className="kp-timeline-controls">
        <div className="kp-timeline-scale-group" role="group" aria-label={bi('时间刻度', 'Time scale')}>
          <button
            type="button"
            className={classcat(['kp-tl-scale-btn', { 'is-active': scale === 'day' }])}
            onClick={() => onScaleChange('day')}
          >
            {bi('按日', 'Day')}
          </button>
          <button
            type="button"
            className={classcat(['kp-tl-scale-btn', { 'is-active': scale === 'week' }])}
            onClick={() => onScaleChange('week')}
          >
            {bi('按周', 'Week')}
          </button>
        </div>

        <button
          type="button"
          className="kp-tl-today-btn"
          onClick={() => scrollToToday(true)}
        >
          <Icon name="lucide-crosshair" />
          <span>{bi('回到今天', 'Today')}</span>
        </button>

        <span className="kp-tl-legend">
          <span>{bi('◆ 截止日', '◆ Due date')}</span>
          <span>{bi('▬ 日期区间', '▬ Date range')}</span>
        </span>
        <span className="kp-tl-meta-hint">
          {bi(
            `已排期 ${scheduled.length} 项 · 拖动任务条可平移日期，拖动左右边缘可拉伸起止日`,
            `${scheduled.length} scheduled · Drag bar to shift dates, drag edges to resize`
          )}
        </span>
      </div>

      {/* Main Split Timeline */}
      <div className="kp-timeline-body">
        {scheduled.length === 0 ? (
          <div className="kp-timeline-empty">
            {bi(
              '当前暂无带日期的任务。可在下方「未排期任务」中点击「快速排期」一键加入时间轴。',
              'No dated tasks yet. Click "Schedule" in the unscheduled drawer below to add one.'
            )}
          </div>
        ) : (
          <div className="kp-timeline-scroll" ref={scrollContainerRef}>
            <div
              className="kp-timeline-stage"
              style={{ width: `${268 + totalWidthPx}px` }}
            >
              {/* Sticky Header */}
              <div className="kp-tl-header-row">
                <div className="kp-tl-sidebar-header">{bi('任务列表', 'Tasks')}</div>
                <div className="kp-tl-axis-header" style={{ width: `${totalWidthPx}px` }}>
                  <div className="kp-tl-months-row">
                    {monthGroups.map((m) => (
                      <div
                        key={m.key}
                        className="kp-tl-month-cell"
                        style={{ width: `${m.widthPx}px` }}
                      >
                        {m.label}
                      </div>
                    ))}
                  </div>
                  <div className="kp-tl-ticks-row">
                    {ticks.map((tick) => (
                      <div
                        key={tick.key}
                        className={classcat([
                          'kp-tl-tick-cell',
                          {
                            'is-weekend': tick.isWeekend,
                            'is-today': tick.isToday,
                          },
                        ])}
                        style={{ width: `${tick.widthPx}px` }}
                      >
                        <span className="kp-tl-tick-num">{tick.label}</span>
                        {tick.subLabel && <span className="kp-tl-tick-sub">{tick.subLabel}</span>}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Rows + Vertical Today Line */}
              <div className="kp-tl-rows-container">
                {/* Today reference line */}
                <div
                  className="kp-tl-today-line"
                  style={{ left: `${268 + todayOffsetPx + pxPerDay / 2}px` }}
                  aria-label={bi('今天', 'Today')}
                >
                  <span className="kp-tl-today-badge">{bi('今天', 'Today')}</span>
                </div>

                {scheduled.map((entry) => {
                  const isThisDragging = activeDrag?.itemId === entry.item.id;
                  const previewDates = isThisDragging
                    ? computeDraggedTimelineDates({
                        startDateStr: entry.startDateStr,
                        dueDateStr: entry.dueDateStr,
                        mode: activeDrag.mode,
                        deltaDays: activeDrag.deltaDays,
                      })
                    : { startDateStr: entry.startDateStr, dueDateStr: entry.dueDateStr };

                  const geom = getTimelineBarGeometry(
                    previewDates.startDateStr,
                    previewDates.dueDateStr,
                    range.rangeStartIso,
                    pxPerDay
                  );
                  if (!geom) return null;

                  const path = [entry.laneIndex, entry.laneItemIndex];
                  const urgency = getDateUrgency(previewDates.dueDateStr, entry.item.data.checked);
                  const priorityClass = getPriorityToneClass(entry.priority, priorityLevels);
                  const { effectiveStartIso: start, effectiveDueIso: end } = geom;
                  const span = diffIsoDays(start, end) + 1;
                  const schedule = geom.isMilestone
                    ? bi(`截止 ${end}`, `Due ${end}`)
                    : bi(`${start} 至 ${end} · 共 ${span} 天`, `${start} – ${end} · ${span} days`);
                  const subtasks = parseBodySubtasks(taskBody(entry.item.data.titleRaw));
                  const tooltip = [
                    entry.displayTitle,
                    schedule,
                    subtasks.total > 0 &&
                      bi(
                        `子任务 ${subtasks.completed}/${subtasks.total}`,
                        `Subtasks ${subtasks.completed}/${subtasks.total}`
                      ),
                    urgency === 'overdue' && bi('已逾期', 'Overdue'),
                    urgency === 'completed' && bi('已完成', 'Completed'),
                  ].filter(Boolean).join(' · ');
                  const badgeLabel =
                    formatDateBadgeText(
                      previewDates.startDateStr,
                      previewDates.dueDateStr,
                      undefined,
                      getLocaleCode()
                    ) || '';

                  return (
                    <div
                      key={entry.item.id}
                      className={classcat([
                        'kp-tl-row',
                        { 'is-completed': entry.item.data.checked },
                      ])}
                    >
                      {/* Sticky Left Task Label */}
                      <div
                        className="kp-tl-row-sidebar"
                        // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
                        onDblClick={() =>
                          openTaskModal?.({
                            mode: 'edit',
                            laneIndex: entry.laneIndex,
                            path,
                            item: entry.item,
                          })
                        }
                      >
                        <ItemCheckbox
                          boardModifiers={boardModifiers}
                          item={entry.item}
                          path={path}
                          shouldMarkItemsComplete={entry.shouldMarkItemsComplete}
                          stateManager={stateManager}
                        />
                        {entry.priority && (
                          <span className={classcat(['kp-tl-mini-priority', priorityClass])}>
                            {entry.priority}
                          </span>
                        )}
                        <span className="kp-tl-row-title" title={entry.displayTitle}>
                          {entry.displayTitle}
                        </span>
                        <CardBodyBadge
                          titleRaw={entry.item.data.titleRaw}
                          onClick={() =>
                            openTaskModal?.({
                              mode: 'edit',
                              laneIndex: entry.laneIndex,
                              path,
                              item: entry.item,
                              focusTitle: false,
                            })
                          }
                        />
                        <span
                          className={classcat([
                            'kp-tl-lane-chip',
                            `kp-status-tone-${getSemanticStatusTone(entry.laneTitle)}`,
                          ])}
                        >
                          {entry.laneTitle}
                        </span>
                      </div>

                      {/* Right Track */}
                      <div
                        className="kp-tl-row-track"
                        style={{ width: `${totalWidthPx}px` }}
                      >
                        {/* Background grid columns */}
                        <div className="kp-tl-grid-bg">
                          {ticks.map((tick) => (
                            <div
                              key={tick.key}
                              className={classcat([
                                'kp-tl-bg-col',
                                { 'is-weekend': tick.isWeekend },
                              ])}
                              style={{ width: `${tick.widthPx}px` }}
                            />
                          ))}
                        </div>

                        {/* Interactive Task Bar or Milestone */}
                        {geom.isMilestone ? (
                          <div
                            className={classcat([
                              'kp-tl-milestone',
                              priorityClass,
                              `is-urgency-${urgency}`,
                              {
                                'is-completed': entry.item.data.checked,
                                'is-dragging': isThisDragging,
                              },
                            ])}
                            style={{
                              left: `${geom.leftPx}px`,
                              width: `${Math.max(geom.widthPx, 28)}px`,
                            }}
                            aria-label={tooltip}
                            onPointerDown={(e: any) => startBarDrag(entry, 'move', e)}
                            // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
                            onDblClick={() =>
                              openTaskModal?.({
                                mode: 'edit',
                                laneIndex: entry.laneIndex,
                                path,
                                item: entry.item,
                              })
                            }
                          >
                            <div
                              className="kp-tl-handle is-left"
                              onPointerDown={(e: any) => startBarDrag(entry, 'resize-left', e)}
                            />
                            <span className="kp-tl-diamond" />
                            <div
                              className="kp-tl-handle is-right"
                              onPointerDown={(e: any) => startBarDrag(entry, 'resize-right', e)}
                            />
                            <span className="kp-tl-milestone-label">
                              {isThisDragging ? badgeLabel : entry.displayTitle}
                            </span>
                          </div>
                        ) : (
                          <div
                            className={classcat([
                              'kp-tl-bar',
                              priorityClass,
                              `is-urgency-${urgency}`,
                              {
                                'is-completed': entry.item.data.checked,
                                'is-dragging': isThisDragging,
                              },
                            ])}
                            style={{
                              left: `${geom.leftPx + 2}px`,
                              width: `${Math.max(geom.widthPx - 4, 24)}px`,
                            }}
                            aria-label={tooltip}
                            onPointerDown={(e: any) => startBarDrag(entry, 'move', e)}
                            // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
                            onDblClick={() =>
                              openTaskModal?.({
                                mode: 'edit',
                                laneIndex: entry.laneIndex,
                                path,
                                item: entry.item,
                              })
                            }
                          >
                            <div
                              className="kp-tl-handle is-left"
                              onPointerDown={(e: any) => startBarDrag(entry, 'resize-left', e)}
                            />
                            <span className="kp-tl-bar-label">
                              {isThisDragging ? badgeLabel : entry.displayTitle}
                            </span>
                            <div
                              className="kp-tl-handle is-right"
                              onPointerDown={(e: any) => startBarDrag(entry, 'resize-right', e)}
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Collapsible Unscheduled Tasks Drawer */}
      <div className="kp-tl-unscheduled">
        <button
          type="button"
          className="kp-tl-unscheduled-header"
          onClick={() => setUnscheduledOpen((v) => !v)}
        >
          <Icon name={unscheduledOpen ? 'chevron-down' : 'chevron-right'} />
          <span>
            {bi(`未排期任务（${unscheduled.length}）`, `Unscheduled Tasks (${unscheduled.length})`)}
          </span>
          <span className="kp-tl-unscheduled-hint">
            {bi(
              '无日期碎活无需强制排期，随时可一键加入时间轴',
              'Undated tasks stay optional — schedule them whenever you need'
            )}
          </span>
        </button>

        {unscheduledOpen && unscheduled.length > 0 && (
          <div className="kp-tl-unscheduled-list">
            {unscheduled.map((entry) => {
              const path = [entry.laneIndex, entry.laneItemIndex];
              const priorityClass = getPriorityToneClass(entry.priority, priorityLevels);

              return (
                <div
                  key={entry.item.id}
                  className={classcat([
                    'kp-tl-unscheduled-item',
                    { 'is-completed': entry.item.data.checked },
                  ])}
                >
                  <ItemCheckbox
                    boardModifiers={boardModifiers}
                    item={entry.item}
                    path={path}
                    shouldMarkItemsComplete={entry.shouldMarkItemsComplete}
                    stateManager={stateManager}
                  />
                  {entry.priority && (
                    <span className={classcat(['kp-tl-mini-priority', priorityClass])}>
                      {entry.priority}
                    </span>
                  )}
                  <span className="kp-tl-unscheduled-title">{entry.displayTitle}</span>
                  <CardBodyBadge
                    titleRaw={entry.item.data.titleRaw}
                    onClick={() => openTaskModal?.({
                      mode: 'edit', laneIndex: entry.laneIndex, path,
                      item: entry.item, focusTitle: false,
                    })}
                  />
                  {entry.tags.length > 0 && (
                    <div className="kp-tl-unscheduled-tags">
                      {entry.tags.map((tag) => (
                        <span
                          key={tag}
                          className={classcat([
                            'kp-tl-tag-chip',
                            `kp-tag-tone-${getSemanticTagTone(tag)}`,
                          ])}
                          onClick={() => search?.toggleTag?.(tag)}
                        >
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                  <span
                          className={classcat([
                            'kp-tl-lane-chip',
                            `kp-status-tone-${getSemanticStatusTone(entry.laneTitle)}`,
                          ])}
                        >
                          {entry.laneTitle}
                        </span>
                  <select className="kp-tl-quick-schedule-btn dropdown" value=""
                    aria-label={bi('快速排期','Schedule')}
                    onChange={e => {
                      const input = e.currentTarget;
                      const option = options.find((entry) => entry.preset === input.value);
                      input.value = '';
                      if (option) stateManager.updateItemMetadata(path, option.range);
                    }}>
                    <option value="" disabled>{bi('快速排期', 'Schedule')}</option>
                    {options.map(({ preset, label }) => (
                      <option key={preset} value={preset}>{label}</option>
                    ))}
                  </select>
                  {openTaskModal && (
                    <button
                      type="button"
                      className="kp-tl-quick-schedule-btn"
                      onClick={() =>
                        openTaskModal({
                          mode: 'edit',
                          laneIndex: entry.laneIndex,
                          path,
                          item: entry.item,
                        })
                      }
                    >
                      {bi('自定义日期', 'Set dates')}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
});
