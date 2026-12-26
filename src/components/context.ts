import { createContext } from 'preact/compat';
import { KanbanView } from 'src/KanbanView';
import { StateManager } from 'src/StateManager';
import { IntersectionObserverHandler } from 'src/dnd/managers/ScrollManager';
import { Path } from 'src/dnd/types';
import { PriorityLevel } from 'src/helpers/taskMetadata';

import { BoardModifiers } from '../helpers/boardModifiers';
import { Item, Lane, LaneSort } from './types';

export type PriorityFilterValue = PriorityLevel | 'NONE';

export interface TaskModalRequest {
  mode: 'create' | 'edit';
  laneIndex: number;
  path?: Path;
  item?: Item;
  defaultPriority?: PriorityLevel | null;
  focusTitle?: boolean;
}

export interface KanbanContextProps {
  filePath?: string;
  stateManager: StateManager;
  boardModifiers: BoardModifiers;
  view: KanbanView;
  openTaskModal?: (req: TaskModalRequest) => void;
}

export const KanbanContext = createContext<KanbanContextProps>(null);

export interface SearchContextProps {
  query: string;
  priorities: PriorityFilterValue[];
  tags: string[];
  isFiltering: boolean;
  items: Set<Item>;
  lanes: Set<Lane>;
  search: (query: string, immediate?: boolean) => void;
  toggleTag?: (tag: string) => void;
}

export const SearchContext = createContext<SearchContextProps | null>(null);
export const SortContext = createContext<LaneSort | string | null>(null);
export const IntersectionObserverContext = createContext<{
  registerHandler: (el: HTMLElement, handler: IntersectionObserverHandler) => void;
  unregisterHandler: (el: HTMLElement) => void;
} | null>(null);
