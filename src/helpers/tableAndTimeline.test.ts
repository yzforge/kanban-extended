import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  computeDraggedTimelineDates,
  computeTimelineRange,
  getMondayOfWeek,
  getTimelineBarGeometry,
  keepTableOrder,
  sortTaskRows,
} from './tableAndTimeline.ts';

describe('table sorting helper', () => {
  const sample = [
    {
      laneIndex: 1,
      laneItemIndex: 0,
      title: '任务C',
      priority: 'P2' as const,
      startDateStr: null,
      dueDateStr: '2026-12-20',
    },
    {
      laneIndex: 0,
      laneItemIndex: 0,
      title: '任务A',
      priority: null,
      startDateStr: null,
      dueDateStr: null,
    },
    {
      laneIndex: 2,
      laneItemIndex: 0,
      title: '任务B',
      priority: 'P0' as const,
      startDateStr: '2026-12-13',
      dueDateStr: '2026-12-16',
    },
    {
      laneIndex: 1,
      laneItemIndex: 1,
      title: '任务D',
      priority: 'P1' as const,
      startDateStr: '2026-12-17',
      dueDateStr: '2026-12-21',
    },
  ];

  it('sorts by priority P0 -> P3 -> ungraded ascending and descending', () => {
    const asc = sortTaskRows(sample, 'priority', 'asc');
    assert.deepEqual(
      asc.map((r) => r.priority),
      ['P0', 'P1', 'P2', null]
    );

    const desc = sortTaskRows(sample, 'priority', 'desc');
    assert.deepEqual(
      desc.map((r) => r.priority),
      [null, 'P2', 'P1', 'P0']
    );
  });

  it('sorts by dueDate while always keeping undated items at bottom', () => {
    const asc = sortTaskRows(sample, 'dueDate', 'asc');
    assert.deepEqual(
      asc.map((r) => r.dueDateStr),
      ['2026-12-16', '2026-12-20', '2026-12-21', null]
    );

    const desc = sortTaskRows(sample, 'dueDate', 'desc');
    assert.deepEqual(
      desc.map((r) => r.dueDateStr),
      ['2026-12-21', '2026-12-20', '2026-12-16', null]
    );
  });

  it('sorts by status lane index', () => {
    const asc = sortTaskRows(sample, 'status', 'asc');
    assert.deepEqual(
      asc.map((r) => r.laneIndex),
      [0, 1, 1, 2]
    );
  });

  it('sorts by custom priority levels accurately', () => {
    const customPriorities = [
      { id: '高', label: '紧急', color: 'red' as const },
      { id: '中', label: '常规', color: 'blue' as const },
      { id: '低', label: '延后', color: 'gray' as const },
    ];
    const customRows = [
      { laneIndex: 0, laneItemIndex: 0, title: 'A', priority: '低', startDateStr: null, dueDateStr: null },
      { laneIndex: 0, laneItemIndex: 1, title: 'B', priority: null, startDateStr: null, dueDateStr: null },
      { laneIndex: 0, laneItemIndex: 2, title: 'C', priority: '高', startDateStr: null, dueDateStr: null },
      { laneIndex: 0, laneItemIndex: 3, title: 'D', priority: '中', startDateStr: null, dueDateStr: null },
    ];

    const asc = sortTaskRows(customRows, 'priority', 'asc', customPriorities);
    assert.deepEqual(
      asc.map((r) => r.priority),
      ['高', '中', '低', null]
    );

    const desc = sortTaskRows(customRows, 'priority', 'desc', customPriorities);
    assert.deepEqual(
      desc.map((r) => r.priority),
      [null, '低', '中', '高']
    );
  });
});

describe('timeline range, bar geometry, and drag date math', () => {
  it('snaps week mode range to Monday and enforces minimum span', () => {
    assert.equal(getMondayOfWeek('2026-12-14'), '2026-12-14'); // Monday
    assert.equal(getMondayOfWeek('2026-12-16'), '2026-12-14'); // Wednesday -> Monday
    assert.equal(getMondayOfWeek('2026-12-20'), '2026-12-14'); // Sunday -> Monday

    const weekRange = computeTimelineRange([], 'week', '2026-12-14');
    assert.equal(weekRange.totalDays % 7, 0);
    assert.ok(weekRange.totalDays >= 70);
  });

  it('computes inclusive bar width and distinguishes milestones vs ranges', () => {
    const rangeBar = getTimelineBarGeometry('2026-12-13', '2026-12-16', '2026-12-10', 36);
    assert.deepEqual(rangeBar, {
      leftPx: 3 * 36,
      widthPx: 4 * 36,
      isMilestone: false,
      effectiveStartIso: '2026-12-13',
      effectiveDueIso: '2026-12-16',
    });

    const milestone = getTimelineBarGeometry(null, '2026-12-15', '2026-12-10', 36);
    assert.deepEqual(milestone, {
      leftPx: 5 * 36,
      widthPx: 36,
      isMilestone: true,
      effectiveStartIso: '2026-12-15',
      effectiveDueIso: '2026-12-15',
    });

    assert.equal(getTimelineBarGeometry(null, null, '2026-12-10', 36), null);
  });

  it('shifts and resizes dates accurately while keeping single dates concise', () => {
    // Move range +2 days
    assert.deepEqual(
      computeDraggedTimelineDates({
        startDateStr: '2026-12-13',
        dueDateStr: '2026-12-16',
        mode: 'move',
        deltaDays: 2,
      }),
      { startDateStr: '2026-12-15', dueDateStr: '2026-12-18' }
    );

    // Move milestone -3 days stays single dueDate
    assert.deepEqual(
      computeDraggedTimelineDates({
        startDateStr: null,
        dueDateStr: '2026-12-20',
        mode: 'move',
        deltaDays: -3,
      }),
      { startDateStr: null, dueDateStr: '2026-12-17' }
    );

    // Resize left edge of range
    assert.deepEqual(
      computeDraggedTimelineDates({
        startDateStr: '2026-12-13',
        dueDateStr: '2026-12-16',
        mode: 'resize-left',
        deltaDays: -2,
      }),
      { startDateStr: '2026-12-11', dueDateStr: '2026-12-16' }
    );

    // Resize left past due clamps cleanly to single dueDate
    assert.deepEqual(
      computeDraggedTimelineDates({
        startDateStr: '2026-12-13',
        dueDateStr: '2026-12-16',
        mode: 'resize-left',
        deltaDays: 5,
      }),
      { startDateStr: null, dueDateStr: '2026-12-16' }
    );

    // Stretch right edge of single milestone into a range
    assert.deepEqual(
      computeDraggedTimelineDates({
        startDateStr: null,
        dueDateStr: '2026-12-16',
        mode: 'resize-right',
        deltaDays: 3,
      }),
      { startDateStr: '2026-12-16', dueDateStr: '2026-12-19' }
    );
  });
});

it('keeps editing positions but uses live paths and respects changed result sets', () => {
  const current = [{ item: { id: 'b' }, laneIndex: 0 }, { item: { id: 'a' }, laneIndex: 2 }];
  const ids = ['a', 'b'];
  const ordered = keepTableOrder(current, ids);
  assert.equal(ordered[0], current[1]);
  assert.equal(ordered[0].laneIndex, 2);
  assert.equal(keepTableOrder(current, null), current);
  assert.equal(keepTableOrder(current, ['a', 'c']), current);
  assert.deepEqual(keepTableOrder([current[0]], ids), [current[0]]);
});
