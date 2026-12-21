import update from 'immutability-helper';
import { App, Notice, TFile, moment } from 'obsidian';
import { useEffect, useState } from 'preact/compat';

import { KanbanView } from './KanbanView';
import { KanbanSettings, SettingRetrievers } from './Settings';
import {
  generateInstanceId,
  getDefaultDateFormat,
  getDefaultTimeFormat,
} from './components/helpers';
import { Board, BoardTemplate, Item, ProjectNote } from './components/types';
import { Path } from './dnd/types';
import { getEntityFromPath, moveEntity, updateParentEntity } from './dnd/util/data';
import {
  PriorityConfigItem,
  TaskMetadataUpdate,
  PriorityLevel,
  extractStandaloneNoteLinkTarget,
  findCompletedLaneIndex,
  findReopenLaneIndex,
  getDefaultPresetTags,
  isCompletedLane,
  sanitizePriorityConfig,
  setPriorityInRawTitle,
  unlinkProjectNoteContent,
  unlinkTaskTitleInRawTitle,
  updateTaskRawTitle,
} from './helpers/taskMetadata';
import { bi, getLocaleCode } from './lang/helpers';
import { ListFormat } from './parsers/List';
import { BaseFormat, frontmatterKey, shouldRefreshBoard } from './parsers/common';
import { getTaskStatusDone } from './parsers/helpers/inlineMetadata';
import { addBlockId } from './parsers/helpers/parser';
import { defaultDateTrigger, defaultMetadataPosition, defaultTimeTrigger } from './settingHelpers';

function limitArchive(board: Board, limit: number | undefined): Board {
  if (!Number.isInteger(limit) || !(limit > 0) || board.data.archive.length <= limit) return board;
  return update(board, { data: { archive: { $set: board.data.archive.slice(-limit) } } });
}

export class StateManager {
  // History is shared only by panes of this file. Board mutations use structural sharing.
  private history: Array<{ board: Board; insertedLane?: number }> = [];
  private loading = 0;
  private revision = 0;
  undoVersion = 0;

  clearHistory() {
    this.history.length = 0;
    this.undoVersion++;
  }

  get canUndo() {
    return !this.loading && !this.hasError() && this.history.length > 0;
  }

  undo(version = this.undoVersion) {
    if (!this.canUndo || version !== this.undoVersion) return;
    const previous = this.history.pop();
    this.undoVersion++;
    if (!this.setState(previous.board, true, false)) return;
    // Each pane can have a different collapse map. Remove the inserted slot in
    // each live pane instead of copying the saving pane's flags to all of them.
    const index = previous.insertedLane;
    if (index !== undefined) {
      this.getAView()?.setViewState('list-collapse', undefined, (flags = []) => {
        const next = flags.slice();
        next.splice(index, 1);
        return next;
      });
    }
  }

  findTask(id: string) {
    for (const [laneIndex, lane] of this.state.children.entries()) {
      const index = lane.children.findIndex((item) => item.id === id);
      if (index >= 0) return { path: [laneIndex, index], item: lane.children[index], lane };
    }
    return null;
  }

  onEmpty: () => void;
  getGlobalSettings: () => KanbanSettings;

  stateReceivers: Array<(state: Board) => void> = [];
  settingsNotifiers: Map<keyof KanbanSettings, Array<() => void>> = new Map();

  viewSet: Set<KanbanView> = new Set();
  compiledSettings: KanbanSettings = {};

  app: App;
  state: Board;
  file: TFile;

  parser: BaseFormat;

  constructor(
    app: App,
    initialView: KanbanView,
    initialData: string,
    onEmpty: () => void,
    getGlobalSettings: () => KanbanSettings
  ) {
    this.app = app;
    this.file = initialView.file;
    this.onEmpty = onEmpty;
    this.getGlobalSettings = getGlobalSettings;
    this.parser = new ListFormat(this);

    this.registerView(initialView, initialData, true);
  }

  getAView(): KanbanView {
    return this.viewSet.values().next().value;
  }

  hasError(): boolean {
    return !!this.state?.data?.errors?.length;
  }

  async registerView(view: KanbanView, data: string, shouldParseData: boolean) {
    if (!this.viewSet.has(view)) {
      this.viewSet.add(view);
    }

    if (shouldParseData) {
      this.clearHistory();
      this.loading = ++this.revision;
    }
    const revision = this.revision;
    // This helps delay blocking the UI until the the loading indicator is displayed
    await new Promise((res) => activeWindow.setTimeout(res, 10));

    if (shouldParseData) {
      if (revision !== this.revision) return;
      await this.newBoard(view, data, revision);
    } else {
      await view.prerender(this.state);
    }

    if (this.state) view.populateViewState(this.state.data.settings);
  }

  unregisterView(view: KanbanView) {
    if (this.viewSet.has(view)) {
      this.viewSet.delete(view);

      if (this.viewSet.size === 0) {
        this.onEmpty();
      }
    }
  }

  buildSettingRetrievers(): SettingRetrievers {
    return {
      getGlobalSettings: this.getGlobalSettings,
      getGlobalSetting: this.getGlobalSetting,
      getSetting: this.getSetting,
    };
  }

  async newBoard(view: KanbanView, md: string, revision = this.revision) {
    try {
      const board = this.getParsedBoard(md);
      await view.prerender(board);
      if (revision !== this.revision) return;
      this.loading = 0;
      this.setState(board, false);
    } catch (e) {
      if (revision !== this.revision) return;
      this.loading = 0;
      this.setError(e);
    }
  }

  saveToDisk() {
    if (this.state.data.errors.length > 0) {
      return;
    }

    const view = this.getAView();

    if (view) {
      const fileStr = this.parser.boardToMd(this.state);
      view.requestSaveToDisk(fileStr);

      this.viewSet.forEach((view) => {
        view.data = fileStr;
      });
    }
  }

  softRefresh() {
    this.stateReceivers.forEach((receiver) => receiver({ ...this.state }));
  }

  forceRefresh() {
    if (this.state) {
      try {
        this.compileSettings();
        this.state = this.parser.reparseBoard();

        this.stateReceivers.forEach((receiver) => receiver(this.state));
        this.settingsNotifiers.forEach((notifiers) => {
          notifiers.forEach((fn) => fn());
        });
        this.viewSet.forEach((view) => view.initHeaderButtons());
      } catch (e) {
        console.error(e);
        this.setError(e);
      }
    }
  }

  applyArchiveLimit() {
    if (!this.state || this.hasError() || this.loading) return;
    const trimmed = limitArchive(this.state, this.getSetting('max-archive-size'));
    if (trimmed !== this.state) {
      this.clearHistory();
      this.setState(trimmed, true, false);
    }
  }

  setState(
    state: Board | ((board: Board) => Board),
    shouldSave = true,
    remember: boolean | { insertedLane: number } = true
  ): boolean {
    if (shouldSave && (this.loading || this.hasError())) {
      new Notice(
        bi('看板正在重新载入或存在错误，请稍后重试', 'Board reloading or invalid. Try again.')
      );
      return false;
    }
    const previous = this.state;
    try {
      const oldSettings = this.state?.data.settings;
      let newState = typeof state === 'function' ? state(this.state) : state;
      if (previous === newState) return true;
      const newSettings = newState?.data.settings;
      // Rotate the archive in the same transaction, so a single Undo restores both lists.
      if (
        shouldSave &&
        remember &&
        previous &&
        newState.data.archive.length > previous.data.archive.length
      ) {
        newState = limitArchive(newState, this.getSetting('max-archive-size', newSettings));
      }

      if (oldSettings && newSettings && shouldRefreshBoard(oldSettings, newSettings)) {
        this.state = update(this.state, {
          data: {
            settings: {
              $set: newSettings,
            },
          },
        });
        this.compileSettings();
        this.state = this.parser.reparseBoard();
      } else {
        this.state = newState;
        this.compileSettings();
      }

      this.viewSet.forEach((view) => {
        view.initHeaderButtons();
        view.validatePreviewCache(newState);
      });

      if (shouldSave) {
        this.saveToDisk();
        // Inserting a lane also shifts list-collapse. It is one board edit,
        // while unrelated settings changes still invalidate old snapshots.
        const insertedLane = typeof remember === 'object' ? remember.insertedLane : undefined;
        if (remember && previous && (oldSettings === newSettings || insertedLane !== undefined)) {
          this.history.push({ board: previous, insertedLane });
          if (this.history.length > 30) this.history.shift();
          this.undoVersion++;
        } else if (remember) {
          this.clearHistory();
        }
      } else if (this.hasError()) {
        this.clearHistory();
      }

      this.stateReceivers.forEach((receiver) => receiver(this.state));

      if (oldSettings !== newSettings && newSettings) {
        this.settingsNotifiers.forEach((notifiers, key) => {
          if ((!oldSettings && newSettings) || oldSettings[key] !== newSettings[key]) {
            notifiers.forEach((fn) => fn());
          }
        });
      }
      return true;
    } catch (e) {
      console.error(e);
      this.state = previous;
      this.clearHistory();
      new Notice(bi('无法应用更改，请重试', 'Could not apply changes. Please retry.'));
      return false;
    }
  }

  useState(): Board {
    const [state, setState] = useState(this.state);

    useEffect(() => {
      this.stateReceivers.push(setState);
      setState(this.state);
      return () => {
        this.stateReceivers.remove(setState);
      };
    }, []);

    return state;
  }

  useSetting<K extends keyof KanbanSettings>(key: K): KanbanSettings[K] {
    const [state, setState] = useState<KanbanSettings[K]>(this.getSetting(key));

    useEffect(() => {
      const receiver = () => setState(this.getSetting(key));

      receiver();
      if (this.settingsNotifiers.has(key)) {
        this.settingsNotifiers.get(key).push(receiver);
      } else {
        this.settingsNotifiers.set(key, [receiver]);
      }

      return () => {
        this.settingsNotifiers.get(key).remove(receiver);
      };
    }, []);

    return state;
  }

  compileSettings(suppliedSettings?: KanbanSettings) {
    const globalKeys = this.getGlobalSetting('metadata-keys') || [];
    const localKeys = this.getSettingRaw('metadata-keys', suppliedSettings) || [];
    const metadataKeys = Array.from(new Set([...globalKeys, ...localKeys]));

    const dateFormat =
      this.getSettingRaw('date-format', suppliedSettings) || getDefaultDateFormat(this.app);
    const dateDisplayFormat =
      this.getSettingRaw('date-display-format', suppliedSettings) || dateFormat;

    const timeFormat =
      this.getSettingRaw('time-format', suppliedSettings) || getDefaultTimeFormat(this.app);

    const archiveDateFormat =
      this.getSettingRaw('archive-date-format', suppliedSettings) || `${dateFormat} ${timeFormat}`;

    this.compiledSettings = {
      [frontmatterKey]: this.getSettingRaw(frontmatterKey, suppliedSettings) || 'board',
      'view-mode': this.getSettingRaw('view-mode', suppliedSettings) || 'board',
      'hide-empty-swimlanes': this.getSettingRaw('hide-empty-swimlanes', suppliedSettings) ?? true,
      'timeline-scale': this.getSettingRaw('timeline-scale', suppliedSettings) || 'day',
      'priority-levels': sanitizePriorityConfig(
        this.getSettingRaw('priority-levels', suppliedSettings),
        getLocaleCode()
      ),
      'preset-tags': this.getSettingRaw('preset-tags', suppliedSettings) || [
        ...getDefaultPresetTags(getLocaleCode()),
      ],
      'task-note-subfolder': this.getSettingRaw('task-note-subfolder', suppliedSettings) ?? 'tasks',
      'task-note-open-mode': this.getSettingRaw('task-note-open-mode', suppliedSettings) || 'split',
      'date-format': dateFormat,
      'date-display-format': dateDisplayFormat,
      'date-time-display-format': dateDisplayFormat + ' ' + timeFormat,
      'date-trigger': this.getSettingRaw('date-trigger', suppliedSettings) || defaultDateTrigger,
      'inline-metadata-position':
        this.getSettingRaw('inline-metadata-position', suppliedSettings) || defaultMetadataPosition,
      'time-format': timeFormat,
      'time-trigger': this.getSettingRaw('time-trigger', suppliedSettings) || defaultTimeTrigger,
      'link-date-to-daily-note': this.getSettingRaw('link-date-to-daily-note', suppliedSettings),
      'move-dates': this.getSettingRaw('move-dates', suppliedSettings) ?? true,
      'move-tags': this.getSettingRaw('move-tags', suppliedSettings) ?? true,
      'move-task-metadata': this.getSettingRaw('move-task-metadata', suppliedSettings),
      'metadata-keys': metadataKeys,
      'archive-date-separator': this.getSettingRaw('archive-date-separator') || '',
      'archive-date-format': archiveDateFormat,
      'show-add-list': this.getSettingRaw('show-add-list', suppliedSettings) ?? true,
      'show-archive-all': this.getSettingRaw('show-archive-all', suppliedSettings) ?? true,
      'show-view-as-markdown':
        this.getSettingRaw('show-view-as-markdown', suppliedSettings) ?? true,
      'show-board-settings': this.getSettingRaw('show-board-settings', suppliedSettings) ?? true,
      'show-checkboxes': this.getSettingRaw('show-checkboxes', suppliedSettings) ?? true,
      'show-search': this.getSettingRaw('show-search', suppliedSettings) ?? true,
      'show-set-view': this.getSettingRaw('show-set-view', suppliedSettings) ?? true,
      'tag-colors': this.getSettingRaw('tag-colors', suppliedSettings) ?? [],
      'tag-sort': this.getSettingRaw('tag-sort', suppliedSettings) ?? [],
      'date-colors': this.getSettingRaw('date-colors', suppliedSettings) ?? [],
      'tag-action': this.getSettingRaw('tag-action', suppliedSettings) ?? 'kanban',
    };
  }

  getPriorityLevels = (): PriorityConfigItem[] => {
    return sanitizePriorityConfig(this.getSetting('priority-levels'), getLocaleCode());
  };

  getSetting = <K extends keyof KanbanSettings>(
    key: K,
    suppliedLocalSettings?: KanbanSettings
  ): KanbanSettings[K] => {
    if (suppliedLocalSettings?.[key] !== undefined) {
      return suppliedLocalSettings[key];
    }

    if (this.compiledSettings?.[key] !== undefined) {
      return this.compiledSettings[key];
    }

    return this.getSettingRaw(key);
  };

  getSettingRaw = <K extends keyof KanbanSettings>(
    key: K,
    suppliedLocalSettings?: KanbanSettings
  ): KanbanSettings[K] => {
    if (suppliedLocalSettings?.[key] !== undefined) {
      return suppliedLocalSettings[key];
    }

    if (this.state?.data?.settings?.[key] !== undefined) {
      return this.state.data.settings[key];
    }

    return this.getGlobalSetting(key);
  };

  getGlobalSetting = <K extends keyof KanbanSettings>(key: K): KanbanSettings[K] => {
    const globalSettings = this.getGlobalSettings();

    if (globalSettings?.[key] !== undefined) {
      return globalSettings[key];
    }

    return null;
  };

  getParsedBoard(data: string) {
    const trimmedContent = data.trim();

    let board: Board = {
      ...BoardTemplate,
      id: this.file.path,
      children: [],
      data: {
        archive: [],
        notes: [],
        settings: { [frontmatterKey]: 'board' },
        frontmatter: {},
        isSearching: false,
        errors: [],
      },
    };

    try {
      if (trimmedContent) {
        board = this.parser.mdToBoard(trimmedContent);
      }
    } catch (e) {
      console.error(e);

      board = update(board, {
        data: {
          errors: {
            $push: [{ description: e.toString(), stack: e.stack }],
          },
        },
      });
    }

    return board;
  }

  setError(e: Error) {
    this.setState(
      update(this.state, {
        data: {
          errors: {
            $push: [{ description: e.toString(), stack: e.stack }],
          },
        },
      }),
      false
    );
  }

  onFileMetadataChange() {
    this.reparseBoardFromMd();
  }

  async reparseBoardFromMd() {
    try {
      this.setState(this.getParsedBoard(this.getAView().data), false);
    } catch (e) {
      console.error(e);
      this.setError(e);
    }
  }

  async archiveCompletedCards() {
    const board = this.state;

    const archived: Item[] = [];
    const shouldAppendArchiveDate = !!this.getSetting('archive-with-date');
    const archiveDateSeparator = this.getSetting('archive-date-separator');
    const archiveDateFormat = this.getSetting('archive-date-format');
    const archiveDateAfterTitle = this.getSetting('append-archive-date');

    const appendArchiveDate = (item: Item) => {
      const newTitle = [moment().format(archiveDateFormat)];

      if (archiveDateSeparator) newTitle.push(archiveDateSeparator);

      newTitle.push(item.data.titleRaw);

      if (archiveDateAfterTitle) newTitle.reverse();

      const titleRaw = newTitle.join(' ');

      return this.parser.updateItemContent(item, titleRaw);
    };

    const lanes = board.children.map((lane) => {
      // A guessed status is not enough to bulk archive an unchecked task.
      const done = lane.data.shouldMarkItemsComplete;
      return update(lane, {
        children: {
          $set: lane.children.filter((item) => {
            const isComplete = item.data.checked && item.data.checkChar === getTaskStatusDone();
            if (done || isComplete) {
              archived.push(item);
            }

            return !isComplete && !done;
          }),
        },
      });
    });

    if (!archived.length) return;
    try {
      this.setState(
        update(board, {
          children: {
            $set: lanes,
          },
          data: {
            archive: {
              $push: shouldAppendArchiveDate ? archived.map(appendArchiveDate) : archived,
            },
          },
        })
      );
    } catch (e) {
      this.setError(e);
    }
  }

  getNewItem(content: string, checkChar: string, forceEdit?: boolean) {
    return this.parser.newItem(content, checkChar, forceEdit);
  }

  updateItemContent(item: Item, content: string) {
    return this.parser.updateItemContent(item, content);
  }

  updateBoardSetting<K extends keyof KanbanSettings>(key: K, value: KanbanSettings[K]) {
    this.setState((board) => {
      if (!board) return board;
      return update(board, {
        data: {
          settings: {
            [key]: { $set: value },
          },
        },
      });
    });
  }

  updateItemMetadata(
    path: Path,
    updates: TaskMetadataUpdate & { laneIndex?: number; completed?: boolean }
  ) {
    const dateTrigger = (this.getSetting('date-trigger') as string) || defaultDateTrigger;
    const priorityLevels = this.getPriorityLevels();
    return this.setState((board) => {
      const item = board.children[path[0]]?.children[path[1]];
      if (!item) return board;

      const nextTitleRaw = updateTaskRawTitle(
        item.data.titleRaw,
        updates,
        dateTrigger,
        priorityLevels
      );

      let nextItem = item;
      if (updates.completed !== undefined && updates.completed !== item.data.checked) {
        nextItem = update(nextItem, {
          data: {
            checked: { $set: updates.completed },
            checkChar: { $set: updates.completed ? getTaskStatusDone() : ' ' },
          },
        });
      }

      if (
        nextTitleRaw === item.data.titleRaw &&
        nextItem === item &&
        updates.laneIndex === path[0]
      ) {
        return board;
      }
      nextItem = this.updateItemContent(nextItem, nextTitleRaw);

      let nextBoard = updateParentEntity(board, path, {
        children: {
          [path[path.length - 1]]: {
            $set: nextItem,
          },
        },
      });

      let targetLaneIndex = updates.laneIndex;
      if (targetLaneIndex === undefined && updates.completed !== undefined) {
        const laneDescriptors = nextBoard.children.map((l) => ({
          title: l.data.title,
          shouldMarkItemsComplete: l.data.shouldMarkItemsComplete,
        }));
        const srcLane = nextBoard.children[path[0]];
        const srcIsDone = isCompletedLane(
          srcLane?.data.title,
          srcLane?.data.shouldMarkItemsComplete
        );
        if (updates.completed && !srcIsDone) {
          const doneIdx = findCompletedLaneIndex(laneDescriptors);
          if (doneIdx >= 0 && doneIdx !== path[0]) {
            targetLaneIndex = doneIdx;
          }
        } else if (!updates.completed && srcIsDone) {
          const reopenIdx = findReopenLaneIndex(laneDescriptors, path[0]);
          if (reopenIdx >= 0 && reopenIdx !== path[0]) {
            targetLaneIndex = reopenIdx;
          }
        }
      }

      if (
        targetLaneIndex !== undefined &&
        targetLaneIndex !== path[0] &&
        nextBoard.children[targetLaneIndex]
      ) {
        const srcLane = nextBoard.children[path[0]];
        const destLane = nextBoard.children[targetLaneIndex];
        const srcIsDone = isCompletedLane(
          srcLane?.data.title,
          srcLane?.data.shouldMarkItemsComplete
        );
        const destIsDone = isCompletedLane(
          destLane.data.title,
          destLane.data.shouldMarkItemsComplete
        );
        const destPath: Path = [targetLaneIndex, destLane.children.length];
        nextBoard = moveEntity(nextBoard, path, destPath, (entity: Item) => {
          if (updates.completed === undefined && srcIsDone !== destIsDone) {
            return update(entity, {
              data: {
                checked: { $set: destIsDone },
                checkChar: { $set: destIsDone ? getTaskStatusDone() : ' ' },
              },
            });
          }
          return entity;
        });
      }

      return nextBoard;
    });
  }

  /**
   * Atomically updates an item after toggling its checkbox and moves it into the
   * completed lane when checked (or back to an active lane when unchecked from a completed lane).
   */
  toggleItemCompletion(path: Path, updatedItem: Item) {
    this.setState((board) => {
      if (!board) return board;

      let nextBoard = updateParentEntity(board, path, {
        children: {
          [path[path.length - 1]]: {
            $set: updatedItem,
          },
        },
      });

      const laneDescriptors = nextBoard.children.map((l) => ({
        title: l.data.title,
        shouldMarkItemsComplete: l.data.shouldMarkItemsComplete,
      }));
      const srcLane = nextBoard.children[path[0]];
      if (!srcLane) return nextBoard;

      const srcIsDone = isCompletedLane(srcLane.data.title, srcLane.data.shouldMarkItemsComplete);
      let destLaneIndex = -1;

      if (updatedItem.data.checked && !srcIsDone) {
        destLaneIndex = findCompletedLaneIndex(laneDescriptors);
      } else if (!updatedItem.data.checked && srcIsDone) {
        destLaneIndex = findReopenLaneIndex(laneDescriptors, path[0]);
      }

      if (destLaneIndex >= 0 && destLaneIndex !== path[0] && nextBoard.children[destLaneIndex]) {
        const destLane = nextBoard.children[destLaneIndex];
        nextBoard = moveEntity(nextBoard, path, [destLaneIndex, destLane.children.length]);
      }

      return nextBoard;
    });
  }

  moveItemWithPriority(
    fromPath: Path,
    toLaneIndex: number,
    toItemIndex: number,
    targetPriority: PriorityLevel | null
  ) {
    const dateTrigger = (this.getSetting('date-trigger') as string) || defaultDateTrigger;
    const priorityLevels = this.getPriorityLevels();
    this.setState((board) => {
      const item = getEntityFromPath(board, fromPath) as Item;
      const destLane = board.children[toLaneIndex];
      if (!item || !destLane) return board;

      const nextTitleRaw = setPriorityInRawTitle(
        item.data.titleRaw,
        targetPriority,
        dateTrigger,
        priorityLevels
      );
      let nextItem = this.updateItemContent(item, nextTitleRaw);

      const srcLane = board.children[fromPath[0]];
      if (srcLane !== destLane) {
        const srcIsDone = isCompletedLane(
          srcLane?.data.title,
          srcLane?.data.shouldMarkItemsComplete
        );
        const destIsDone = isCompletedLane(
          destLane.data.title,
          destLane.data.shouldMarkItemsComplete
        );
        if (destIsDone && !nextItem.data.checked) {
          nextItem = update(nextItem, {
            data: {
              checked: { $set: true },
              checkChar: { $set: getTaskStatusDone() },
            },
          });
        } else if (srcIsDone && !destIsDone && nextItem.data.checked) {
          nextItem = update(nextItem, {
            data: {
              checked: { $set: false },
              checkChar: { $set: ' ' },
            },
          });
        }
      }

      const clampedIndex = Math.max(0, Math.min(toItemIndex, destLane.children.length));
      const updatedBoard = updateParentEntity(board, fromPath, {
        children: {
          [fromPath[fromPath.length - 1]]: {
            $set: nextItem,
          },
        },
      });

      if (fromPath[0] === toLaneIndex && fromPath[1] === clampedIndex) {
        return updatedBoard;
      }

      return moveEntity(updatedBoard, fromPath, [toLaneIndex, clampedIndex]);
    });
  }

  restoreArchivedItem(archiveIndex: number, targetLaneIndex: number) {
    this.setState((board) => {
      if (!board) return board;
      const item = board.data.archive[archiveIndex];
      const destLane = board.children[targetLaneIndex];
      if (!item || !destLane) return board;

      return update(board, {
        data: {
          archive: {
            $splice: [[archiveIndex, 1]],
          },
        },
        children: {
          [targetLaneIndex]: {
            children: {
              $push: [item],
            },
          },
        },
      });
    });
  }

  restoreAllArchivedItems(targetLaneIndex: number) {
    this.setState((board) => {
      if (!board || !board.data.archive.length || !board.children[targetLaneIndex]) {
        return board;
      }
      const itemsToRestore = [...board.data.archive];
      return update(board, {
        data: {
          archive: {
            $set: [],
          },
        },
        children: {
          [targetLaneIndex]: {
            children: {
              $push: itemsToRestore,
            },
          },
        },
      });
    });
  }

  deleteArchivedItem(archiveIndex: number) {
    this.setState((board) => {
      if (!board || !board.data.archive[archiveIndex]) return board;
      return update(board, {
        data: {
          archive: {
            $splice: [[archiveIndex, 1]],
          },
        },
      });
    });
  }

  clearArchive() {
    this.setState((board) => {
      if (!board || !board.data.archive.length) return board;
      return update(board, {
        data: {
          archive: {
            $set: [],
          },
        },
      });
    });
  }

  /**
   * When a linked task detail note is deleted from the vault, automatically restore
   * matching task titles on this board back to plain text while preserving all metadata.
   */
  unlinkDeletedNote(deletedFile: TFile) {
    if (!this.state || this.file.path === deletedFile.path) return;

    const deletedPath = deletedFile.path;
    const deletedPathNoExt = deletedPath.replace(/\.md$/i, '');
    const deletedBasename = deletedFile.basename;
    const boardParent = this.file.parent?.path || '';
    const deletedRelativeNoExt =
      boardParent && deletedPath.startsWith(`${boardParent}/`)
        ? deletedPath.slice(boardParent.length + 1).replace(/\.md$/i, '')
        : deletedPathNoExt;

    const matchesDeletedTarget = (rawTarget: string | undefined): boolean => {
      if (!rawTarget) return false;
      let decoded = rawTarget;
      try {
        decoded = decodeURIComponent(rawTarget);
      } catch {
        // Keep raw target if URI decoding fails
      }
      const clean = decoded.split('#')[0].trim().replace(/^\.\//, '').replace(/\.md$/i, '');
      if (!clean) return false;
      return (
        clean === deletedPathNoExt || clean === deletedRelativeNoExt || clean === deletedBasename
      );
    };

    const dateTrigger = (this.getSetting('date-trigger') as string) || defaultDateTrigger;
    const priorityLevels = this.getPriorityLevels();
    let hasChanges = false;

    const nextLanes = this.state.children.map((lane) => {
      let laneChanged = false;
      const nextItems = lane.children.map((item) => {
        const linkedMatch =
          item.data.metadata.file?.path === deletedPath ||
          matchesDeletedTarget(item.data.metadata.fileAccessor?.target);

        if (!linkedMatch) return item;

        const unlinkedRaw = unlinkTaskTitleInRawTitle(
          item.data.titleRaw,
          dateTrigger,
          priorityLevels
        );
        if (unlinkedRaw === item.data.titleRaw) return item;

        laneChanged = true;
        hasChanges = true;
        return this.updateItemContent(item, unlinkedRaw);
      });

      if (!laneChanged) return lane;
      return update(lane, {
        children: {
          $set: nextItems,
        },
      });
    });

    const existingNotes = this.state.data.notes || [];
    let notesChanged = false;
    const nextNotes = existingNotes.map((note) => {
      const target = extractStandaloneNoteLinkTarget(note.content);
      if (!target || !matchesDeletedTarget(target)) return note;
      const unlinked = unlinkProjectNoteContent(note.content);
      if (unlinked === note.content) return note;
      notesChanged = true;
      hasChanges = true;
      return { ...note, content: unlinked };
    });

    if (!hasChanges) return;

    this.setState((board) => {
      if (!board) return board;
      if (notesChanged) {
        return update(board, {
          children: {
            $set: nextLanes,
          },
          data: {
            notes: {
              $set: nextNotes,
            },
          },
        });
      }
      return update(board, {
        children: {
          $set: nextLanes,
        },
      });
    });
  }

  addProjectNote(content: string) {
    const trimmed = content.trim();
    if (!trimmed) return;
    return this.setState((board) => {
      if (!board) return board;
      const existing = board.data.notes || [];
      return update(board, {
        data: {
          notes: {
            $set: [{ id: generateInstanceId(), content: trimmed }, ...existing],
          },
        },
      });
    });
  }

  private noteIndex(expected: ProjectNote) {
    const index = this.state.data.notes.findIndex(
      (n) => n.id === expected.id && n.content === expected.content
    );
    if (index < 0)
      new Notice(
        bi('便签已变更，请核对后再操作', 'This note changed. Check it before continuing.')
      );
    return index;
  }

  updateProjectNote(note: ProjectNote, content: string) {
    const index = this.noteIndex(note);
    if (index < 0 || !content.trim()) return false;
    return this.setState((board) =>
      update(board, {
        data: { notes: { [index]: { content: { $set: content.trim() } } } },
      })
    );
  }

  toggleNotePin(note: ProjectNote) {
    const index = this.noteIndex(note);
    if (index < 0) return false;
    return this.setState((board) =>
      update(board, {
        data: { notes: { [index]: { pinned: { $set: !note.pinned } } } },
      })
    );
  }

  deleteProjectNote(note: ProjectNote) {
    const index = this.noteIndex(note);
    if (index < 0) return false;
    return this.setState((board) => update(board, { data: { notes: { $splice: [[index, 1]] } } }));
  }

  moveTaskToNotes(item: Item) {
    const task = this.findTask(item.id);
    if (!task || task.item.data.titleRaw !== item.data.titleRaw) return false;
    const [laneIndex, index] = task.path;
    const content = addBlockId(task.item.data.titleRaw, task.item).trim();
    if (!content) return false;
    return this.setState((board) =>
      update(board, {
        children: { [laneIndex]: { children: { $splice: [[index, 1]] } } },
        data: { notes: { $unshift: [{ id: generateInstanceId(), content }] } },
      })
    );
  }

  convertProjectNoteToTask(note: ProjectNote, targetLaneIndex: number) {
    const noteIndex = this.noteIndex(note);
    const destLane = this.state.children[targetLaneIndex];
    if (noteIndex < 0 || !destLane) return false;
    return this.setState((board) => {
      const destIsDone = isCompletedLane(
        destLane.data.title,
        destLane.data.shouldMarkItemsComplete
      );
      const checkChar = destIsDone ? getTaskStatusDone() : ' ';
      const newTask = this.getNewItem(note.content, checkChar);

      return update(board, {
        data: {
          notes: {
            $splice: [[noteIndex, 1]],
          },
        },
        children: {
          [targetLaneIndex]: {
            children: {
              $push: [newTask],
            },
          },
        },
      });
    });
  }

  moveLaneItemsToNotes(laneIndex: number) {
    this.setState((board) => {
      if (!board) return board;
      const lane = board.children[laneIndex];
      if (!lane || lane.children.length === 0) return board;

      const migrated = lane.children
        .map((item) => addBlockId(item.data.titleRaw, item).trim())
        .filter(Boolean)
        .map((content) => ({ id: generateInstanceId(), content }));

      if (migrated.length === 0) return board;
      const existing = board.data.notes || [];

      return update(board, {
        data: {
          notes: {
            $set: [...existing, ...migrated],
          },
        },
        children: {
          [laneIndex]: {
            children: {
              $set: [],
            },
          },
        },
      });
    });
  }
}
