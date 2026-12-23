import classcat from 'classcat';
import update from 'immutability-helper';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/compat';
import { KanbanView } from 'src/KanbanView';
import { KanbanExtendedViewMode, TimelineScale } from 'src/Settings';
import { StateManager } from 'src/StateManager';
import { useIsAnythingDragging } from 'src/dnd/components/DragOverlay';
import { ScrollContainer } from 'src/dnd/components/ScrollContainer';
import { SortPlaceholder } from 'src/dnd/components/SortPlaceholder';
import { Sortable } from 'src/dnd/components/Sortable';
import { createHTMLDndHandlers } from 'src/dnd/managers/DragManager';
import { ProgressFilter, getLocalTodayIso } from 'src/helpers/taskMetadata';
import { bi, t } from 'src/lang/helpers';
import { getTaskStatusDone } from 'src/parsers/helpers/inlineMetadata';

import { DndScope } from '../dnd/components/Scope';
import { getBoardModifiers } from '../helpers/boardModifiers';
import { frontmatterKey } from '../parsers/common';
import { ArchiveModal } from './Archive/ArchiveModal';
import { TaskEditModal } from './Item/TaskEditModal';
import { Lanes } from './Lane/Lane';
import { LaneForm } from './Lane/LaneForm';
import { NotesView } from './Notes/NotesView';
import { SwimlaneBoard } from './Swimlane/SwimlaneBoard';
import { KanbanExtendedTableView } from './Table/KanbanExtendedTableView';
import { TimelineView } from './Timeline/TimelineView';
import { checkBoardLinks } from 'src/helpers/attachmentDialogs';
import { BoardToolbar } from './Toolbar/BoardToolbar';
import { KanbanContext, PriorityFilterValue, SearchContext, TaskModalRequest } from './context';
import { baseClassName, c, useSearchValue } from './helpers';
import { PaneSession } from './session';
import { DataTypes } from './types';

const boardScrollTiggers = [DataTypes.Item, DataTypes.Lane];
const boardAccepts = [DataTypes.Lane];

interface KanbanProps {
  stateManager: StateManager;
  view: KanbanView;
}

function getCSSClass(frontmatter: Record<string, any>): string[] {
  const classes = [];
  if (Array.isArray(frontmatter.cssclass)) {
    classes.push(...frontmatter.cssclass);
  } else if (typeof frontmatter.cssclass === 'string') {
    classes.push(frontmatter.cssclass);
  }
  if (Array.isArray(frontmatter.cssclasses)) {
    classes.push(...frontmatter.cssclasses);
  } else if (typeof frontmatter.cssclasses === 'string') {
    classes.push(frontmatter.cssclasses);
  }

  return classes;
}

export const Kanban = ({ view, stateManager }: KanbanProps) => {
  const boardData = stateManager.useState();
  const isAnythingDragging = useIsAnythingDragging();

  const session = useRef(new Map<string, unknown>()).current;
  const [noteSearch, setNoteSearch] = useState('');
  const [progress, setProgress] = useState<ProgressFilter>(null);
  const [today, setToday] = useState(getLocalTodayIso());
  const [undoPrompt, setUndoPrompt] = useState<number | null>(null);
  const lastVersion = useRef(stateManager.undoVersion);
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [selectedPriorities, setSelectedPriorities] = useState<PriorityFilterValue[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [taskModalRequest, setTaskModalRequest] = useState<TaskModalRequest | null>(null);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState<boolean>(false);

  // Keep the draft out of the board until it has a valid name. Anchor by ID across reorders.
  type LaneAnchor = { id?: string; after?: boolean };
  const [draft, setDraft] = useState<LaneAnchor | null>(null);
  const anchor = boardData?.children.findIndex((lane) => lane.id === draft?.id);
  const insertAt = draft?.id ? (anchor < 0 ? -1 : anchor + Number(!!draft.after)) : boardData?.children.length;
  const createdLane = useRef<string | null>(null);

  const filePath = stateManager.file.path;
  const maxArchiveLength = stateManager.useSetting('max-archive-size');
  const dateColors = stateManager.useSetting('date-colors');
  const tagColors = stateManager.useSetting('tag-colors');
  const boardView = view.useViewState(frontmatterKey);
  const [mode, setMode] = useState(view.viewSettings['view-mode']);
  const defaultMode = stateManager.useSetting('view-mode');
  const savedViewMode = mode || defaultMode || 'board';
  const [hideOverride, setHideOverride] = useState(view.viewSettings['hide-empty-swimlanes']);
  const [scaleOverride, setScaleOverride] = useState(view.viewSettings['timeline-scale']);
  const defaultHide = stateManager.useSetting('hide-empty-swimlanes');
  const defaultScale = stateManager.useSetting('timeline-scale');
  const hideEmptySwimlanes = hideOverride ?? defaultHide ?? true;
  const timelineScale: TimelineScale = scaleOverride || defaultScale || 'day';
  const prioritySetting = stateManager.useSetting('priority-levels');
  const priorityLevels = useMemo(
    () => stateManager.getPriorityLevels(),
    [stateManager, prioritySetting]
  );
  const activeViewMode: KanbanExtendedViewMode =
    savedViewMode === 'swimlane' ||
    savedViewMode === 'table' ||
    savedViewMode === 'timeline' ||
    savedViewMode === 'notes'
      ? savedViewMode
      : 'board';

  useEffect(() => {
    const win = view.getWindow();
    const checkDate = () => setToday(getLocalTodayIso());
    const timer = win.setInterval(checkDate, 60000);
    win.addEventListener('focus', checkDate);
    return () => {
      win.clearInterval(timer);
      win.removeEventListener('focus', checkDate);
    };
  }, [view]);

  useEffect(() => {
    if (lastVersion.current === stateManager.undoVersion) return;
    lastVersion.current = stateManager.undoVersion;
    setUndoPrompt(stateManager.canUndo ? stateManager.undoVersion : null);
  }, [boardData, stateManager]);
  useEffect(() => {
    if (undoPrompt === null) return;
    const win = view.getWindow();
    const timer = win.setTimeout(() => setUndoPrompt(null), 4000);
    return () => win.clearTimeout(timer);
  }, [undoPrompt, view]);

  const closeLaneForm = useCallback(() => setDraft(null), []);
  useEffect(() => {
    if (boardData?.children.length === 0 && !stateManager.hasError()) setDraft({});
  }, [boardData?.children.length, stateManager]);

  useLayoutEffect(() => {
    if (!createdLane.current) return;
    const lane = Array.from(rootRef.current?.querySelectorAll<HTMLElement>('[data-lane-id]') || [])
      .find((el) => el.dataset.laneId === createdLane.current);
    lane?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    createdLane.current = null;
  }, [boardData, draft]);

  useEffect(() => {
    const onSearchHotkey = (data: { commandId: string; data: string }) => {
      if (data.commandId === 'editor:open-search') {
        if (activeViewMode === 'notes') {
          if (typeof data.data === 'string') setNoteSearch(data.data);
          searchRef.current?.focus();
          return;
        }
        if (typeof data.data === 'string') {
          setIsSearching(true);
          setSearchQuery(data.data);
          setDebouncedSearchQuery(data.data);
        } else {
          searchRef.current?.focus();
          searchRef.current?.select();
        }
      }
    };

    const showLaneForm = (anchor?: LaneAnchor) => {
      setDraft(anchor || {});
    };

    view.emitter.on('hotkey', onSearchHotkey);
    view.emitter.on('showLaneForm', showLaneForm);

    return () => {
      view.emitter.off('hotkey', onSearchHotkey);
      view.emitter.off('showLaneForm', showLaneForm);
    };
  }, [view, activeViewMode]);

  useEffect(() => {
    if (isSearching) {
      searchRef.current?.focus();
    }
  }, [isSearching]);

  useEffect(() => {
    const win = view.getWindow();
    const trimmed = searchQuery.trim();
    let id: number;

    if (trimmed) {
      id = win.setTimeout(() => {
        setDebouncedSearchQuery(trimmed);
      }, 250);
    } else {
      setDebouncedSearchQuery('');
    }

    return () => {
      win.clearTimeout(id);
    };
  }, [searchQuery, view]);

  useEffect(() => {
    // Also handle existing files and settings changes without adding a second undo step.
    stateManager.applyArchiveLimit();
  }, [stateManager, boardData?.data.archive.length, maxArchiveLength]);

  const boardModifiers = useMemo(() => {
    return getBoardModifiers(view, stateManager);
  }, [stateManager, view]);

  const openTaskModal = useCallback((req: TaskModalRequest) => {
    setTaskModalRequest(req);
  }, []);

  const handleCreateTask = useCallback(
    (laneIndex: number, rawTitle: string, completed: boolean) => {
      if (!boardData || !boardData.children[laneIndex]) return false;
      const lane = boardData.children[laneIndex];
      const checkChar = completed ? getTaskStatusDone() : ' ';
      const created = stateManager.getNewItem(rawTitle, checkChar);
      const itemWithCheck = completed
        ? update(created, {
            data: {
              checked: { $set: true },
              checkChar: { $set: checkChar },
            },
          })
        : created;

      const insertionMethod = stateManager.getSetting('new-card-insertion-method');
      const shouldPrepend = insertionMethod === 'prepend' || insertionMethod === 'prepend-compact';
      return boardModifiers[shouldPrepend ? 'prependItems' : 'appendItems'](
        [laneIndex, Math.max(0, lane.children.length - 1)],
        [itemWithCheck]
      );
    },
    [boardData, boardModifiers, stateManager]
  );

  const handleTogglePriority = useCallback((p: PriorityFilterValue) => {
    setSelectedPriorities((prev) =>
      prev.includes(p) ? prev.filter((item) => item !== p) : [...prev, p]
    );
  }, []);

  const handleToggleTag = useCallback((tag: string) => {
    const lower = tag.toLocaleLowerCase();
    setSelectedTags((prev) =>
      prev.some((t) => t.toLocaleLowerCase() === lower)
        ? prev.filter((t) => t.toLocaleLowerCase() !== lower)
        : [...prev, tag]
    );
  }, []);

  const handleClearFilters = useCallback(() => {
    setSearchQuery('');
    setDebouncedSearchQuery('');
    setIsSearching(false);
    setSelectedPriorities([]);
    setSelectedTags([]);
    setProgress(null);
  }, []);

  const handleViewModeChange = useCallback(
    (next: KanbanExtendedViewMode) => view.setView(next),
    [view]
  );
  const handleToggleHideEmptySwimlanes = () => {
    view.setViewState('hide-empty-swimlanes', !hideEmptySwimlanes);
    setHideOverride(!hideEmptySwimlanes);
  };
  const handleTimelineScaleChange = (scale: TimelineScale) => {
    view.setViewState('timeline-scale', scale);
    setScaleOverride(scale);
  };

  const createTask = () => {
    if (boardData?.children.length) setTaskModalRequest({ mode: 'create', laneIndex: 0 });
    else setDraft({});
  };
  const focusNote = () => {
    view.setView('notes');
    view
      .getWindow()
      .requestAnimationFrame(() =>
        rootRef.current
          ?.querySelector<HTMLTextAreaElement>('.kp-notes-composer-card textarea')
          ?.focus()
      );
  };
  const positions = useRef(new Map<string, [number, number]>());
  useLayoutEffect(() => {
    const selector =
      '.kanban-plugin__board, .kp-swimlane-viewport, .kp-table-scroll, .kp-timeline-scroll, .kp-notes-view';
    const getPanel = () => rootRef.current?.querySelector<HTMLElement>(selector);
    const panel = getPanel();
    const saved = positions.current.get(activeViewMode);
    if (panel && saved) panel.scrollTo(saved[0], saved[1]);
    const switchMode = (next: KanbanExtendedViewMode) => {
      const current = getPanel();
      if (current) positions.current.set(activeViewMode, [current.scrollLeft, current.scrollTop]);
      setMode(next);
      // The legacy list command shares board mode and changes the layout axis.
      if (next === activeViewMode) stateManager.softRefresh();
    };
    view.emitter.on('switch-mode', switchMode);
    return () => {
      view.emitter.off('switch-mode', switchMode);
    };
  }, [view, activeViewMode, !!boardData, stateManager]);

  useEffect(() => {
    const onAction = (action: string) => {
      if (taskModalRequest || isArchiveModalOpen) return;
      switch (action) {
        case 'new-task':
          createTask();
          break;
        case 'new-note':
          focusNote();
          break;
        case 'clear-filters':
          handleClearFilters();
          setNoteSearch('');
          break;
        case 'show-overdue':
          if (activeViewMode === 'notes') view.setView('board');
          handleClearFilters();
          setProgress('overdue');
          break;
        case 'open-archive':
          setIsArchiveModalOpen(true);
          break;
        case 'undo-board':
          stateManager.undo();
          break;
      }
    };
    const win = view.getWindow();
    const undo = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        !(event.metaKey || event.ctrlKey) ||
        event.shiftKey ||
        event.altKey ||
        event.key.toLowerCase() !== 'z' ||
        !stateManager.canUndo ||
        taskModalRequest ||
        isArchiveModalOpen ||
        view.app.workspace.activeLeaf !== view.leaf
      )
        return;
      const target = event.target as HTMLElement;
      if (target !== win.document.body && !rootRef.current?.contains(target)) return;
      if (
        target?.closest?.(
          'input,textarea,select,[contenteditable],.cm-editor,.modal,.menu,[role="dialog"]'
        )
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      stateManager.undo();
    };
    view.emitter.on('board-action', onAction);
    win.addEventListener('keydown', undo, true);
    return () => {
      view.emitter.off('board-action', onAction);
      win.removeEventListener('keydown', undo, true);
    };
  }, [view, boardData, stateManager, activeViewMode, taskModalRequest, isArchiveModalOpen]);

  const kanbanContext = useMemo(() => {
    return {
      view,
      stateManager,
      boardModifiers,
      filePath,
      openTaskModal,
    };
  }, [view, stateManager, boardModifiers, filePath, dateColors, tagColors, openTaskModal]);

  const html5DragHandlers = createHTMLDndHandlers(stateManager);

  const searchValue = useSearchValue(
    boardData,
    debouncedSearchQuery,
    setSearchQuery,
    setDebouncedSearchQuery,
    setIsSearching,
    selectedPriorities,
    selectedTags,
    handleToggleTag,
    progress,
    today
  );

  if (boardData === null || boardData === undefined)
    return (
      <div className={c('loading')}>
        <div className="sk-pulse"></div>
      </div>
    );

  const laneForm = draft ? (
    <LaneForm
      key={JSON.stringify(draft)}
      index={insertAt}
      onNewLane={(id) => {
        createdLane.current = id;
        setDraft(null);
      }}
      closeLaneForm={closeLaneForm}
    />
  ) : null;

  if (boardData.data.errors.length > 0) {
    return (
      <div>
        <div>Error:</div>
        {boardData.data.errors.map((e, i) => {
          return (
            <div key={i}>
              <div>{e.description}</div>
              <pre>{e.stack}</pre>
            </div>
          );
        })}
      </div>
    );
  }

  const axis = boardView === 'list' ? 'vertical' : 'horizontal';
  const notes = boardData.data.notes || [];
  const trimmedNoteQuery = noteSearch.trim().toLocaleLowerCase();
  const notesMatchedCount = trimmedNoteQuery
    ? notes.filter((n) => n.content.toLocaleLowerCase().includes(trimmedNoteQuery)).length
    : notes.length;

  return (
    <DndScope id={view.id}>
      <PaneSession.Provider value={session}>
        <KanbanContext.Provider value={kanbanContext}>
          <SearchContext.Provider value={searchValue}>
            <div
              ref={rootRef}
              className={classcat([
                baseClassName,
                'kp-root',
                {
                  'something-is-dragging': activeViewMode === 'board' && isAnythingDragging,
                },
                ...getCSSClass(boardData.data.frontmatter),
              ])}
              {...(activeViewMode === 'board' ? html5DragHandlers : {})}
            >
              <BoardToolbar
                boardData={boardData}
                viewMode={activeViewMode}
                onViewModeChange={handleViewModeChange}
                searchQuery={activeViewMode === 'notes' ? noteSearch : searchQuery}
                onSearchQueryChange={activeViewMode === 'notes' ? setNoteSearch : setSearchQuery}
                today={today}
                progress={progress}
                onProgress={(next) => setProgress(progress === next ? null : next)}
                canUndo={stateManager.canUndo}
                onUndo={() => stateManager.undo()}
                searchInputRef={searchRef}
                selectedPriorities={selectedPriorities}
                onTogglePriority={handleTogglePriority}
                selectedTags={selectedTags}
                onToggleTag={handleToggleTag}
                onClearFilters={handleClearFilters}
                matchedCount={searchValue.items.size}
                isFiltering={searchValue.isFiltering}
                priorityLevels={priorityLevels}
                notesCount={notes.length}
                notesMatchedCount={notesMatchedCount}
                archiveCount={boardData.data.archive.length}
                onOpenArchive={() => setIsArchiveModalOpen(true)}
                onCheckLinks={() => checkBoardLinks(stateManager)}
                hideEmptySwimlanes={hideEmptySwimlanes}
                onToggleHideEmptySwimlanes={handleToggleHideEmptySwimlanes}
                onQuickCreateTask={activeViewMode === 'notes' ? focusNote : createTask}
              />
              {activeViewMode !== 'board' && laneForm}
              {activeViewMode === 'swimlane' ? (
                <SwimlaneBoard
                  boardData={boardData}
                  stateManager={stateManager}
                  hideEmptySwimlanes={hideEmptySwimlanes}
                />
              ) : activeViewMode === 'table' ? (
                <KanbanExtendedTableView
                  boardData={boardData}
                  stateManager={stateManager}
                  onCreateTask={handleCreateTask}
                />
              ) : activeViewMode === 'timeline' ? (
                <TimelineView
                  boardData={boardData}
                  stateManager={stateManager}
                  todayIso={today}
                  scale={timelineScale}
                  onScaleChange={handleTimelineScaleChange}
                />
              ) : activeViewMode === 'notes' ? (
                <NotesView
                  boardData={boardData}
                  stateManager={stateManager}
                  searchQuery={noteSearch}
                />
              ) : (
                <ScrollContainer
                  id={view.id}
                  className={classcat([
                    c('board'),
                    {
                      [c('horizontal')]: boardView !== 'list',
                      [c('vertical')]: boardView === 'list',
                    },
                  ])}
                  triggerTypes={boardScrollTiggers}
                >
                  <div>
                    <Sortable axis={axis}>
                      <Lanes lanes={boardData.children} collapseDir={axis}
                        insertion={laneForm && { index: Math.max(0, insertAt), form: laneForm }} />
                      {!laneForm && !boardData.children.length && (
                        <button className="mod-cta" onClick={() => setDraft({})}>{t('Add list')}</button>
                      )}
                      <SortPlaceholder
                        accepts={boardAccepts}
                        className={c('lane-placeholder')}
                        index={boardData.children.length}
                      />
                    </Sortable>
                  </div>
                </ScrollContainer>
              )}
              {undoPrompt !== null &&
                stateManager.canUndo &&
                stateManager.undoVersion === undoPrompt && (
                  <div className="kp-undo" role="status">
                    {bi('看板已更新', 'Board updated')}
                    <button onClick={() => stateManager.undo(undoPrompt)}>
                      {bi('撤销', 'Undo')}
                    </button>
                  </div>
                )}
              {taskModalRequest && boardData.children.length > 0 && (
                <TaskEditModal
                  todayIso={today}
                  request={taskModalRequest}
                  boardData={boardData}
                  stateManager={stateManager}
                  onClose={() => setTaskModalRequest(null)}
                  onCreateTask={handleCreateTask}
                />
              )}
              {isArchiveModalOpen && (
                <ArchiveModal
                  boardData={boardData}
                  stateManager={stateManager}
                  onClose={() => setIsArchiveModalOpen(false)}
                />
              )}
            </div>
          </SearchContext.Provider>
        </KanbanContext.Provider>
      </PaneSession.Provider>
    </DndScope>
  );
};
