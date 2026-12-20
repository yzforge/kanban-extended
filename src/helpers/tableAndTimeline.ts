import type { PriorityConfigItem, PriorityLevel } from './taskMetadata';

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function isValidIsoDate(str: string | null | undefined): str is string {
  if (!str) return false;
  const match = str.trim().match(ISO_DATE_RE);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function diffIsoDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86400000);
}

function addIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const ny = utc.getUTCFullYear();
  const nm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(utc.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export type TableSortField = 'none' | 'priority' | 'dueDate' | 'startDate' | 'status' | 'title';
export type SortDirection = 'asc' | 'desc';

export interface SortableTaskRow {
  laneIndex: number;
  laneItemIndex: number;
  title: string;
  priority: PriorityLevel | null;
  startDateStr: string | null;
  dueDateStr: string | null;
}

const DEFAULT_PRIORITY_ORDER = ['P0', 'P1', 'P2', 'P3'];

export function getPrioritySortWeight(
  priority: PriorityLevel | null | undefined,
  priorities?: readonly PriorityConfigItem[]
): number {
  const order = priorities ? priorities.map((p) => p.id) : DEFAULT_PRIORITY_ORDER;
  if (!priority) return order.length;
  const lower = priority.toLocaleLowerCase();
  const idx = order.findIndex((id) => id.toLocaleLowerCase() === lower);
  return idx >= 0 ? idx : order.length;
}

// Freeze presentation order only. Every row still carries its latest lane and item indexes.
export function keepTableOrder<T extends { item: { id: string } }>(
  rows: T[],
  ids: readonly string[] | null
): T[] {
  if (!ids || rows.length !== ids.length) return rows;
  const byId = new Map(rows.map((row) => [row.item.id, row]));
  if (byId.size !== ids.length) return rows;
  const ordered: T[] = [];
  for (const id of ids) {
    const row = byId.get(id);
    if (!row) return rows;
    ordered.push(row);
    byId.delete(id);
  }
  return ordered;
}

export function sortTaskRows<T extends SortableTaskRow>(
  rows: readonly T[],
  field: TableSortField,
  direction: SortDirection,
  priorities?: readonly PriorityConfigItem[]
): T[] {
  if (field === 'none') return [...rows];

  const dir = direction === 'asc' ? 1 : -1;

  return [...rows].sort((a, b) => {
    let cmp = 0;

    switch (field) {
      case 'priority': {
        cmp =
          (getPrioritySortWeight(a.priority, priorities) -
            getPrioritySortWeight(b.priority, priorities)) *
          dir;
        break;
      }
      case 'status': {
        cmp = (a.laneIndex - b.laneIndex) * dir;
        break;
      }
      case 'dueDate': {
        const aHas = isValidIsoDate(a.dueDateStr);
        const bHas = isValidIsoDate(b.dueDateStr);
        if (aHas && !bHas) return -1; // Undated items always stay at bottom
        if (!aHas && bHas) return 1;
        if (aHas && bHas) {
          cmp = a.dueDateStr.localeCompare(b.dueDateStr) * dir;
        }
        break;
      }
      case 'startDate': {
        const aHas = isValidIsoDate(a.startDateStr);
        const bHas = isValidIsoDate(b.startDateStr);
        if (aHas && !bHas) return -1;
        if (!aHas && bHas) return 1;
        if (aHas && bHas) {
          cmp = a.startDateStr.localeCompare(b.startDateStr) * dir;
        }
        break;
      }
      case 'title': {
        cmp = a.title.localeCompare(b.title, 'zh-CN') * dir;
        break;
      }
    }

    if (cmp !== 0) return cmp;
    if (a.laneIndex !== b.laneIndex) return a.laneIndex - b.laneIndex;
    return a.laneItemIndex - b.laneItemIndex;
  });
}

export interface TimelineRange {
  rangeStartIso: string;
  rangeEndIso: string;
  totalDays: number;
}

export function getMondayOfWeek(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const day = utc.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const diffToMonday = day === 0 ? -6 : 1 - day;
  return addIsoDays(iso, diffToMonday);
}

export function computeTimelineRange(
  items: ReadonlyArray<{ startDateStr?: string | null; dueDateStr?: string | null }>,
  scale: 'day' | 'week',
  todayIso: string = getLocalTodayIso()
): TimelineRange {
  let minIso = todayIso;
  let maxIso = todayIso;

  for (const item of items) {
    if (isValidIsoDate(item.startDateStr)) {
      if (item.startDateStr < minIso) minIso = item.startDateStr;
      if (item.startDateStr > maxIso) maxIso = item.startDateStr;
    }
    if (isValidIsoDate(item.dueDateStr)) {
      if (item.dueDateStr < minIso) minIso = item.dueDateStr;
      if (item.dueDateStr > maxIso) maxIso = item.dueDateStr;
    }
  }

  const padBefore = scale === 'week' ? 14 : 6;
  const padAfter = scale === 'week' ? 28 : 14;
  const minSpanDays = scale === 'week' ? 70 : 30;

  let rangeStartIso = addIsoDays(minIso, -padBefore);
  if (scale === 'week') {
    rangeStartIso = getMondayOfWeek(rangeStartIso);
  }

  let rangeEndIso = addIsoDays(maxIso, padAfter);
  const currentSpan = diffIsoDays(rangeStartIso, rangeEndIso) + 1;
  if (currentSpan < minSpanDays) {
    rangeEndIso = addIsoDays(rangeStartIso, minSpanDays - 1);
  }

  if (scale === 'week') {
    const total = diffIsoDays(rangeStartIso, rangeEndIso) + 1;
    const remainder = total % 7;
    if (remainder !== 0) {
      rangeEndIso = addIsoDays(rangeEndIso, 7 - remainder);
    }
  }

  return {
    rangeStartIso,
    rangeEndIso,
    totalDays: diffIsoDays(rangeStartIso, rangeEndIso) + 1,
  };
}

export interface TimelineBarGeometry {
  leftPx: number;
  widthPx: number;
  isMilestone: boolean;
  effectiveStartIso: string;
  effectiveDueIso: string;
}

export function getTimelineBarGeometry(
  startDateStr: string | null | undefined,
  dueDateStr: string | null | undefined,
  rangeStartIso: string,
  pxPerDay: number
): TimelineBarGeometry | null {
  const validStart = isValidIsoDate(startDateStr) ? startDateStr : null;
  const validDue = isValidIsoDate(dueDateStr) ? dueDateStr : null;

  const anchor = validDue || validStart;
  if (!anchor) return null;

  const isMilestone = !validStart || !validDue || validStart === validDue;
  const effectiveStartIso = validStart && validDue ? (validStart <= validDue ? validStart : validDue) : anchor;
  const effectiveDueIso = validStart && validDue ? (validStart <= validDue ? validDue : validStart) : anchor;

  const startOffsetDays = diffIsoDays(rangeStartIso, effectiveStartIso);
  const spanDays = Math.max(1, diffIsoDays(effectiveStartIso, effectiveDueIso) + 1);

  return {
    leftPx: startOffsetDays * pxPerDay,
    widthPx: spanDays * pxPerDay,
    isMilestone,
    effectiveStartIso,
    effectiveDueIso,
  };
}

export type TimelineDragMode = 'move' | 'resize-left' | 'resize-right';

export function computeDraggedTimelineDates(params: {
  startDateStr: string | null | undefined;
  dueDateStr: string | null | undefined;
  mode: TimelineDragMode;
  deltaDays: number;
}): { startDateStr: string | null; dueDateStr: string | null } {
  const validStart = isValidIsoDate(params.startDateStr) ? params.startDateStr : null;
  const validDue = isValidIsoDate(params.dueDateStr) ? params.dueDateStr : null;
  const { mode, deltaDays } = params;

  const anchor = validDue || validStart;
  if (!anchor) {
    return { startDateStr: null, dueDateStr: null };
  }

  if (deltaDays === 0) {
    return { startDateStr: validStart, dueDateStr: validDue };
  }

  if (mode === 'move') {
    if (validStart && validDue && validStart !== validDue) {
      return {
        startDateStr: addIsoDays(validStart, deltaDays),
        dueDateStr: addIsoDays(validDue, deltaDays),
      };
    }
    return {
      startDateStr: null,
      dueDateStr: addIsoDays(anchor, deltaDays),
    };
  }

  if (mode === 'resize-left') {
    const baseStart = validStart || anchor;
    const baseDue = validDue || anchor;
    const candidateStart = addIsoDays(baseStart, deltaDays);
    if (candidateStart >= baseDue) {
      return { startDateStr: null, dueDateStr: baseDue };
    }
    return { startDateStr: candidateStart, dueDateStr: baseDue };
  }

  // resize-right
  const baseStart = validStart || anchor;
  const baseDue = validDue || anchor;
  const candidateDue = addIsoDays(baseDue, deltaDays);
  if (candidateDue <= baseStart) {
    return { startDateStr: null, dueDateStr: baseStart };
  }
  return { startDateStr: baseStart, dueDateStr: candidateDue };
}
