import type { PriorityLevel } from './taskMetadata';

export type SwimlaneRowKey = PriorityLevel | 'NONE';

export interface SwimlaneRowDef {
  key: SwimlaneRowKey;
  priority: PriorityLevel | null;
  label: string;
  labelEn: string;
  shortLabel: string;
  shortLabelEn: string;
  accentClass: string;
}

export const SWIMLANE_ROWS: readonly SwimlaneRowDef[] = [
  {
    key: 'P0',
    priority: 'P0',
    label: '紧急',
    labelEn: 'Critical',
    shortLabel: 'P0',
    shortLabelEn: 'P0',
    accentClass: 'is-priority-p0',
  },
  {
    key: 'P1',
    priority: 'P1',
    label: '高优',
    labelEn: 'High',
    shortLabel: 'P1',
    shortLabelEn: 'P1',
    accentClass: 'is-priority-p1',
  },
  {
    key: 'P2',
    priority: 'P2',
    label: '常规',
    labelEn: 'Normal',
    shortLabel: 'P2',
    shortLabelEn: 'P2',
    accentClass: 'is-priority-p2',
  },
  {
    key: 'P3',
    priority: 'P3',
    label: '低优',
    labelEn: 'Low',
    shortLabel: 'P3',
    shortLabelEn: 'P3',
    accentClass: 'is-priority-p3',
  },
  {
    key: 'NONE',
    priority: null,
    label: '未分级',
    labelEn: 'Ungraded',
    shortLabel: '无',
    shortLabelEn: 'None',
    accentClass: 'is-priority-none',
  },
] as const;

export function getRowKeyForPriority(priority: PriorityLevel | null | undefined): SwimlaneRowKey {
  return priority ?? 'NONE';
}

export interface CellItemPosition {
  laneItemIndex: number;
}

/**
 * Computes the destination item index inside `destLane.children` when dropping a card
 * into a swimlane cell `(destLaneIndex, destPriority)`.
 *
 * `targetCellItemLaneIndex`: the `laneItemIndex` of the hovered card in the target cell,
 * or `null` if dropped onto the empty cell background / bottom area.
 * `position`: whether the drop indicator is `'before'` or `'after'` the hovered card.
 */
export function computeSwimlaneDropIndex(params: {
  destLaneLength: number;
  cellItems: CellItemPosition[];
  targetCellItemLaneIndex: number | null;
  position: 'before' | 'after';
}): number {
  const { destLaneLength, cellItems, targetCellItemLaneIndex, position } = params;

  if (targetCellItemLaneIndex !== null) {
    const raw = position === 'before' ? targetCellItemLaneIndex : targetCellItemLaneIndex + 1;
    return Math.max(0, Math.min(raw, destLaneLength));
  }

  if (cellItems.length > 0) {
    const lastIndex = cellItems[cellItems.length - 1].laneItemIndex;
    return Math.min(lastIndex + 1, destLaneLength);
  }

  return destLaneLength;
}

/**
 * Checks whether a same-lane drop would actually result in a no-op move
 * (same lane, same priority, and item ends up at the exact same slot).
 */
export function isNoOpSwimlaneMove(params: {
  fromLaneIndex: number;
  fromItemIndex: number;
  fromPriority: PriorityLevel | null;
  toLaneIndex: number;
  toItemIndex: number;
  toPriority: PriorityLevel | null;
}): boolean {
  const {
    fromLaneIndex,
    fromItemIndex,
    fromPriority,
    toLaneIndex,
    toItemIndex,
    toPriority,
  } = params;

  if (fromLaneIndex !== toLaneIndex) return false;
  if ((fromPriority ?? null) !== (toPriority ?? null)) return false;

  return toItemIndex === fromItemIndex || toItemIndex === fromItemIndex + 1;
}
