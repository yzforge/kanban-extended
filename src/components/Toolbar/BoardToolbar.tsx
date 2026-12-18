import classcat from 'classcat';
import { Fragment, RefObject, memo, useMemo } from 'preact/compat';
import { KanbanExtendedViewMode } from 'src/Settings';
import {
  PriorityConfigItem,
  computeBoardProgress,
  getSemanticTagTone,
} from 'src/helpers/taskMetadata';
import { bi, isChineseLocale } from 'src/lang/helpers';

import { Icon } from '../Icon/Icon';
import { PriorityFilterValue } from '../context';
import { collectBoardTagCounts } from '../helpers';
import { Board } from '../types';

export interface BoardToolbarProps {
  boardData: Board;
  viewMode: KanbanExtendedViewMode;
  onViewModeChange: (mode: KanbanExtendedViewMode) => void;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  searchInputRef: RefObject<HTMLInputElement>;
  selectedPriorities: PriorityFilterValue[];
  onTogglePriority: (p: PriorityFilterValue) => void;
  selectedTags: string[];
  onToggleTag: (tag: string) => void;
  onClearFilters: () => void;
  matchedCount: number;
  isFiltering: boolean;
  priorityLevels: PriorityConfigItem[];
  onQuickCreateTask: () => void;
  notesCount: number;
  notesMatchedCount: number;
  archiveCount: number;
  onOpenArchive: () => void;
  hideEmptySwimlanes: boolean;
  onToggleHideEmptySwimlanes: () => void;
}

const VIEW_TABS: Array<{
  id: KanbanExtendedViewMode;
  labelZh: string;
  labelEn: string;
  icon: string;
  enabled: boolean;
  soonHint?: string;
  isSeparated?: boolean;
}> = [
  { id: 'board', labelZh: '看板', labelEn: 'Board', icon: 'lucide-trello', enabled: true },
  { id: 'swimlane', labelZh: '泳道', labelEn: 'Swimlane', icon: 'lucide-layout-grid', enabled: true },
  { id: 'table', labelZh: '表格', labelEn: 'Table', icon: 'lucide-table', enabled: true },
  { id: 'timeline', labelZh: '时间轴', labelEn: 'Timeline', icon: 'lucide-gantt-chart', enabled: true },
  {
    id: 'notes',
    labelZh: '便签',
    labelEn: 'Notes',
    icon: 'lucide-sticky-note',
    enabled: true,
    isSeparated: true,
  },
];

export const BoardToolbar = memo(function BoardToolbar({
  boardData,
  viewMode,
  onViewModeChange,
  searchQuery,
  onSearchQueryChange,
  searchInputRef,
  selectedPriorities,
  onTogglePriority,
  selectedTags,
  onToggleTag,
  onClearFilters,
  matchedCount,
  isFiltering,
  priorityLevels,
  onQuickCreateTask,
  notesCount,
  notesMatchedCount,
  archiveCount,
  onOpenArchive,
  hideEmptySwimlanes,
  onToggleHideEmptySwimlanes,
}: BoardToolbarProps) {
  const { stats, tagCounts } = useMemo(() => {
    const flatItems: Array<{
      checked: boolean;
      dueDateStr?: string | null;
      isCompletedLane?: boolean;
    }> = [];

    boardData.children.forEach((lane) => {
      const isCompletedLane = !!lane.data.shouldMarkItemsComplete;
      lane.children.forEach((item) => {
        flatItems.push({
          checked: item.data.checked,
          dueDateStr: item.data.metadata.dueDateStr,
          isCompletedLane,
        });
      });
    });

    return {
      stats: computeBoardProgress(flatItems),
      tagCounts: collectBoardTagCounts(boardData),
    };
  }, [boardData]);

  const activePrioritySet = useMemo(() => new Set(selectedPriorities), [selectedPriorities]);
  const activeTagSet = useMemo(
    () => new Set(selectedTags.map((t) => t.toLocaleLowerCase())),
    [selectedTags]
  );
  // Keep selected tags visible first, then top 5 most frequent tags to prevent toolbar crowding
  const orderedTagCounts = useMemo(() => {
    return [...tagCounts].sort((a, b) => {
      const aSel = activeTagSet.has(a[0].toLocaleLowerCase()) ? 1 : 0;
      const bSel = activeTagSet.has(b[0].toLocaleLowerCase()) ? 1 : 0;
      if (aSel !== bSel) return bSel - aSel;
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0], 'zh-CN');
    });
  }, [tagCounts, activeTagSet]);
  const isZh = isChineseLocale();
  const inlineTags = orderedTagCounts.slice(0, 5);
  const overflowTags = orderedTagCounts.slice(5);

  return (
    <div className="kp-toolbar">
      <div className="kp-toolbar-row kp-toolbar-top">
        <div className="kp-view-switcher" role="tablist" aria-label={bi('视图切换', 'Switch view')}>
          {VIEW_TABS.map((tab) => {
            const isActive = viewMode === tab.id || (!tab.enabled && false);
            const label = isZh ? tab.labelZh : tab.labelEn;
            return (
              <Fragment key={tab.id}>
                {tab.isSeparated && <span className="kp-view-tab-divider" />}
                <button
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-label={tab.soonHint || label}
                  disabled={!tab.enabled}
                  className={classcat([
                    'kp-view-tab',
                    {
                      'is-active': isActive,
                      'is-disabled': !tab.enabled,
                      'is-notes-tab': tab.id === 'notes',
                    },
                  ])}
                  onClick={() => {
                    if (tab.enabled) onViewModeChange(tab.id);
                  }}
                >
                  <Icon name={tab.icon} />
                  <span>{label}</span>
                  {tab.id === 'notes' && notesCount > 0 && (
                    <span className="kp-view-tab-badge">{notesCount}</span>
                  )}
                </button>
              </Fragment>
            );
          })}
        </div>

        <div className="kp-progress-summary" aria-label={bi('项目进度总览', 'Project progress')}>
          <div className="kp-progress-meta">
            <span className="kp-progress-count">
              {bi('已完成', 'Done')} <strong>{stats.completed}</strong> / {stats.total}
            </span>
            <span className="kp-progress-percent">{stats.percent}%</span>
          </div>
          <div className="kp-progress-track" role="progressbar" aria-valuenow={stats.percent} aria-valuemin={0} aria-valuemax={100}>
            <div className="kp-progress-fill" style={{ width: `${stats.percent}%` }} />
          </div>
          {stats.dueSoon > 0 && (
            <span
              className="kp-alert-pill is-due-soon"
              aria-label={bi('2天内到期的未完成任务', 'Incomplete tasks due within 2 days')}
            >
              {bi(`临期 ${stats.dueSoon}`, `Due soon ${stats.dueSoon}`)}
            </span>
          )}
          {stats.overdue > 0 && (
            <span
              className="kp-alert-pill is-overdue"
              aria-label={bi('已逾期的未完成任务', 'Overdue incomplete tasks')}
            >
              {bi(`已逾期 ${stats.overdue}`, `Overdue ${stats.overdue}`)}
            </span>
          )}
        </div>

        <div className="kp-toolbar-actions">
          {viewMode === 'swimlane' && (
            <button
              type="button"
              className={classcat(['kp-toggle-btn', { 'is-active': hideEmptySwimlanes }])}
              onClick={onToggleHideEmptySwimlanes}
              aria-pressed={hideEmptySwimlanes}
              aria-label={bi(
                '切换是否隐藏没有任务的优先级泳道（拖拽时仍会自动展开落点）',
                'Hide priority swimlanes with no tasks (auto-expands while dragging)'
              )}
            >
              <Icon name={hideEmptySwimlanes ? 'lucide-eye-off' : 'lucide-eye'} />
              <span>{bi('隐藏空泳道', 'Hide empty rows')}</span>
            </button>
          )}
          {archiveCount > 0 && (
            <button
              type="button"
              className="kp-toggle-btn kp-archive-entry-btn"
              onClick={onOpenArchive}
              aria-label={bi('查看或还原已归档任务', 'View or restore archived tasks')}
            >
              <Icon name="lucide-archive" />
              <span>{bi('已归档', 'Archive')}</span>
              <span className="kp-archive-count-badge">{archiveCount}</span>
            </button>
          )}
          <button
            type="button"
            className="kp-primary-btn"
            onClick={onQuickCreateTask}
            aria-label={bi('新建任务', 'New task')}
          >
            <Icon name="lucide-plus" />
            <span>{bi('新建任务', 'New task')}</span>
          </button>
        </div>
      </div>

      <div className="kp-toolbar-row kp-toolbar-filters">
        <div className="kp-search-box">
          <Icon name="lucide-search" />
          <input
            ref={searchInputRef}
            type="text"
            className="kp-search-input"
            value={searchQuery}
            placeholder={
              viewMode === 'notes'
                ? bi('搜索便签内容...', 'Search project notes...')
                : bi('搜索任务标题、标签...', 'Search tasks or tags...')
            }
            onInput={(e) => onSearchQueryChange((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onSearchQueryChange('');
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          {searchQuery && (
            <button
              type="button"
              className="kp-search-clear clickable-icon"
              aria-label={bi('清除搜索', 'Clear search')}
              onClick={() => onSearchQueryChange('')}
            >
              <Icon name="lucide-x" />
            </button>
          )}
        </div>

        {viewMode !== 'notes' && (
          <div className="kp-priority-filters" role="group" aria-label={bi('按优先级筛选', 'Filter by priority')}>
            {priorityLevels.map((p) => {
              const active = activePrioritySet.has(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  className={classcat([
                    'kp-filter-pill',
                    `kp-tone-${p.color}`,
                    { 'is-selected': active },
                  ])}
                  onClick={() => onTogglePriority(p.id)}
                  aria-pressed={active}
                  title={p.label ? `${p.id} · ${p.label}` : p.id}
                >
                  {p.id}
                </button>
              );
            })}
            <button
              type="button"
              className={classcat([
                'kp-filter-pill',
                'kp-tone-none',
                { 'is-selected': activePrioritySet.has('NONE') },
              ])}
              onClick={() => onTogglePriority('NONE')}
              aria-pressed={activePrioritySet.has('NONE')}
            >
              {bi('未分级', 'Ungraded')}
            </button>
          </div>
        )}

        {viewMode !== 'notes' && tagCounts.length > 0 && (
          <div className="kp-tag-filters" role="group" aria-label={bi('按标签多选筛选', 'Filter by tags')}>
            <span className="kp-filter-divider" />
            {inlineTags.map(([tag, count]) => {
              const active = activeTagSet.has(tag.toLocaleLowerCase());
              const tone = getSemanticTagTone(tag);
              return (
                <button
                  key={tag}
                  type="button"
                  className={classcat([
                    'kp-tag-filter-pill',
                    `kp-tag-tone-${tone}`,
                    { 'is-selected': active },
                  ])}
                  onClick={() => onToggleTag(tag)}
                  aria-pressed={active}
                >
                  <span>{tag}</span>
                  <span className="kp-tag-filter-count">{count}</span>
                </button>
              );
            })}
            {overflowTags.length > 0 && (
              <select
                className="kp-tag-select dropdown"
                value=""
                aria-label={bi('更多标签筛选', 'More tag filters')}
                onChange={(e) => {
                  const val = (e.target as HTMLSelectElement).value;
                  if (val) onToggleTag(val);
                }}
              >
                <option value="">
                  {bi(`更多标签 (${overflowTags.length})`, `More tags (${overflowTags.length})`)}
                </option>
                {overflowTags.map(([tag, count]) => (
                  <option key={tag} value={tag}>
                    {activeTagSet.has(tag.toLocaleLowerCase()) ? '✓ ' : ''}
                    {tag} ({count})
                  </option>
                ))}
              </select>
            )}
          </div>
        )}

        {viewMode === 'notes' && searchQuery.trim() && (
          <div className="kp-filter-status">
            <span className="kp-filter-match-count">
              {bi(
                `匹配 ${notesMatchedCount} / ${notesCount}`,
                `Showing ${notesMatchedCount} / ${notesCount}`
              )}
            </span>
            <button
              type="button"
              className="kp-clear-filter-btn"
              onClick={() => onSearchQueryChange('')}
            >
              {bi('清除搜索', 'Clear search')}
            </button>
          </div>
        )}

        {viewMode !== 'notes' && isFiltering && (
          <div className="kp-filter-status">
            <span className="kp-filter-match-count">
              {bi(`匹配 ${matchedCount} / ${stats.total}`, `Showing ${matchedCount} / ${stats.total}`)}
            </span>
            <button type="button" className="kp-clear-filter-btn" onClick={onClearFilters}>
              {bi('清除筛选', 'Clear filters')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
});
