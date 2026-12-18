import animateScrollTo from 'animated-scroll-to';
import classcat from 'classcat';
import update from 'immutability-helper';
import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/compat';
import { KanbanView } from 'src/KanbanView';
import { KanbanExtendedViewMode, TimelineScale } from 'src/Settings';
import { StateManager } from 'src/StateManager';
import { useIsAnythingDragging } from 'src/dnd/components/DragOverlay';
import { ScrollContainer } from 'src/dnd/components/ScrollContainer';
import { SortPlaceholder } from 'src/dnd/components/SortPlaceholder';
import { Sortable } from 'src/dnd/components/Sortable';
import { createHTMLDndHandlers } from 'src/dnd/managers/DragManager';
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
import { BoardToolbar } from './Toolbar/BoardToolbar';
import { KanbanContext, PriorityFilterValue, SearchContext, TaskModalRequest } from './context';
import { baseClassName, c, useSearchValue } from './helpers';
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

  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [debouncedSearchQuery, setDebouncedSearchQuery] = useState<string>('');
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [selectedPriorities, setSelectedPriorities] = useState<PriorityFilterValue[]>([]);
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [taskModalRequest, setTaskModalRequest] = useState<TaskModalRequest | null>(null);
  const [isArchiveModalOpen, setIsArchiveModalOpen] = useState<boolean>(false);

  const [isLaneFormVisible, setIsLaneFormVisible] = useState<boolean>(
    boardData?.children.length === 0
  );

  const filePath = stateManager.file.path;
  const maxArchiveLength = stateManager.useSetting('max-archive-size');
  const dateColors = stateManager.useSetting('date-colors');
  const tagColors = stateManager.useSetting('tag-colors');
  const boardView = view.useViewState(frontmatterKey);
  const savedViewMode = stateManager.useSetting('view-mode') || 'board';
  const hideEmptySwimlanes = stateManager.useSetting('hide-empty-swimlanes') ?? true;
  const timelineScale: TimelineScale = stateManager.useSetting('timeline-scale') || 'day';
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

  const closeLaneForm = useCallback(() => {
    if (boardData?.children.length > 0) {
      setIsLaneFormVisible(false);
    }
  }, [boardData?.children.length]);

  useEffect(() => {
    if (boardData?.children.length === 0 && !stateManager.hasError()) {
      setIsLaneFormVisible(true);
    }
  }, [boardData?.children.length, stateManager]);

  const onNewLane = useCallback(() => {
    rootRef.current?.win.setTimeout(() => {
      const board = rootRef.current?.getElementsByClassName(c('board'));

      if (board?.length) {
        animateScrollTo([board[0].scrollWidth, 0], {
          elementToScroll: board[0],
          speed: 300,
          minDuration: 150,
          easing: (x: number) => {
            return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
          },
        });
      }
    });
  }, []);

  useEffect(() => {
    const onSearchHotkey = (data: { commandId: string; data: string }) => {
      if (data.commandId === 'editor:open-search') {
        if (typeof data.data === 'string') {
          setIsSearching(true);
          setSearchQuery(data.data);
          setDebouncedSearchQuery(data.data);
        } else {
          setIsSearching((val) => !val);
        }
      }
    };

    const showLaneForm = () => {
      setIsLaneFormVisible(true);
    };

    view.emitter.on('hotkey', onSearchHotkey);
    view.emitter.on('showLaneForm', showLaneForm);

    return () => {
      view.emitter.off('hotkey', onSearchHotkey);
      view.emitter.off('showLaneForm', showLaneForm);
    };
  }, [view]);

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
    if (maxArchiveLength === undefined || maxArchiveLength === -1) {
      return;
    }

    if (typeof maxArchiveLength === 'number' && boardData?.data.archive.length > maxArchiveLength) {
      stateManager.setState((board) =>
        update(board, {
          data: {
            archive: {
              $set: board.data.archive.slice(maxArchiveLength * -1),
            },
          },
        })
      );
    }
  }, [boardData?.data.archive.length, maxArchiveLength]);

  const boardModifiers = useMemo(() => {
    return getBoardModifiers(view, stateManager);
  }, [stateManager, view]);

  const openTaskModal = useCallback((req: TaskModalRequest) => {
    setTaskModalRequest(req);
  }, []);

  const handleCreateTask = useCallback(
    (laneIndex: number, rawTitle: string, completed: boolean) => {
      if (!boardData || !boardData.children[laneIndex]) return;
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
      const shouldPrepend =
        insertionMethod === 'prepend' || insertionMethod === 'prepend-compact';
      boardModifiers[shouldPrepend ? 'prependItems' : 'appendItems'](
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
  }, []);

  const handleViewModeChange = useCallback(
    (mode: KanbanExtendedViewMode) => {
      stateManager.updateBoardSetting('view-mode', mode);
    },
    [stateManager]
  );

  const handleToggleHideEmptySwimlanes = useCallback(() => {
    stateManager.updateBoardSetting('hide-empty-swimlanes', !hideEmptySwimlanes);
  }, [stateManager, hideEmptySwimlanes]);

  const handleTimelineScaleChange = useCallback(
    (scale: TimelineScale) => {
      stateManager.updateBoardSetting('timeline-scale', scale);
    },
    [stateManager]
  );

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

  if (boardData === null || boardData === undefined)
    return (
      <div className={c('loading')}>
        <div className="sk-pulse"></div>
      </div>
    );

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
  const searchValue = useSearchValue(
    boardData,
    debouncedSearchQuery,
    setSearchQuery,
    setDebouncedSearchQuery,
    setIsSearching,
    selectedPriorities,
    selectedTags,
    handleToggleTag
  );

  const notes = boardData.data.notes || [];
  const trimmedNoteQuery = searchQuery.trim().toLocaleLowerCase();
  const notesMatchedCount = trimmedNoteQuery
    ? notes.filter((n) => n.content.toLocaleLowerCase().includes(trimmedNoteQuery)).length
    : notes.length;

  return (
    <DndScope id={view.id}>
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
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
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
              hideEmptySwimlanes={hideEmptySwimlanes}
              onToggleHideEmptySwimlanes={handleToggleHideEmptySwimlanes}
              onQuickCreateTask={() => {
                if (boardData.children.length > 0) {
                  setTaskModalRequest({ mode: 'create', laneIndex: 0 });
                } else {
                  setIsLaneFormVisible(true);
                }
              }}
            />
            {(isLaneFormVisible || boardData.children.length === 0) && (
              <LaneForm onNewLane={onNewLane} closeLaneForm={closeLaneForm} />
            )}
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
                scale={timelineScale}
                onScaleChange={handleTimelineScaleChange}
              />
            ) : activeViewMode === 'notes' ? (
              <NotesView
                boardData={boardData}
                stateManager={stateManager}
                searchQuery={searchQuery}
              />
            ) : (
              <ScrollContainer
                id={view.id}
                className={classcat([
                  c('board'),
                  {
                    [c('horizontal')]: boardView !== 'list',
                    [c('vertical')]: boardView === 'list',
                    'is-adding-lane': isLaneFormVisible,
                  },
                ])}
                triggerTypes={boardScrollTiggers}
              >
                <div>
                  <Sortable axis={axis}>
                    <Lanes lanes={boardData.children} collapseDir={axis} />
                    <SortPlaceholder
                      accepts={boardAccepts}
                      className={c('lane-placeholder')}
                      index={boardData.children.length}
                    />
                  </Sortable>
                </div>
              </ScrollContainer>
            )}
            {taskModalRequest && boardData.children.length > 0 && (
              <TaskEditModal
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
    </DndScope>
  );
};
