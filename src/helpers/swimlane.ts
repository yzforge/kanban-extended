import type { PriorityConfigItem, PriorityLevel } from './taskMetadata';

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
    accentClass: 'kp-tone-red',
  },
  {
    key: 'P1',
    priority: 'P1',
    label: '高优',
    labelEn: 'High',
    shortLabel: 'P1',
    shortLabelEn: 'P1',
    accentClass: 'kp-tone-orange',
  },
  {
    key: 'P2',
    priority: 'P2',
    label: '常规',
    labelEn: 'Normal',
    shortLabel: 'P2',
    shortLabelEn: 'P2',
    accentClass: 'kp-tone-blue',
  },
  {
    key: 'P3',
    priority: 'P3',
    label: '低优',
    labelEn: 'Low',
    shortLabel: 'P3',
    shortLabelEn: 'P3',
    accentClass: 'kp-tone-gray',
  },
  {
    key: 'NONE',
    priority: null,
    label: '未分级',
    labelEn: 'Ungraded',
    shortLabel: '无',
    shortLabelEn: 'None',
    accentClass: 'kp-tone-none',
  },
] as const;

export function buildSwimlaneRows(priorities: readonly PriorityConfigItem[]): SwimlaneRowDef[] {
  const rows: SwimlaneRowDef[] = priorities.map((p) => ({
    key: p.id,
    priority: p.id,
    label: p.label,
    labelEn: p.label,
    shortLabel: p.id,
    shortLabelEn: p.id,
    accentClass: `kp-tone-${p.color}`,
  }));
  rows.push({
    key: 'NONE',
    priority: null,
    label: '未分级',
    labelEn: 'Ungraded',
    shortLabel: '无',
    shortLabelEn: 'None',
    accentClass: 'kp-tone-none',
  });
  return rows;
}

export function getRowKeyForPriority(
  priority: PriorityLevel | null | undefined,
  priorities?: readonly PriorityConfigItem[]
): SwimlaneRowKey {
  if (!priority) return 'NONE';
  if (priorities) {
    const lower = priority.toLocaleLowerCase();
    const hit = priorities.find((p) => p.id.toLocaleLowerCase() === lower);
    return hit ? hit.id : 'NONE';
  }
  return priority;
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
