import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  SWIMLANE_ROWS,
  buildSwimlaneRows,
  computeSwimlaneDropIndex,
  getRowKeyForPriority,
  isNoOpSwimlaneMove,
} from './swimlane.ts';

describe('swimlane row mapping & drop index calculation', () => {
  it('defines P0-P3 + NONE in canonical priority order', () => {
    assert.deepEqual(
      SWIMLANE_ROWS.map((r) => r.key),
      ['P0', 'P1', 'P2', 'P3', 'NONE']
    );
    assert.equal(getRowKeyForPriority('P0'), 'P0');
    assert.equal(getRowKeyForPriority(null), 'NONE');
    assert.equal(getRowKeyForPriority(undefined), 'NONE');
  });

  it('builds dynamic swimlane rows from custom priority definitions', () => {
    const customPriorities = [
      { id: 'High', label: 'Urgent', color: 'red' as const },
      { id: 'Medium', label: 'Normal', color: 'yellow' as const },
      { id: 'Low', label: 'Later', color: 'green' as const },
    ];
    const rows = buildSwimlaneRows(customPriorities);
    assert.deepEqual(
      rows.map((r) => ({ key: r.key, accentClass: r.accentClass })),
      [
        { key: 'High', accentClass: 'kp-tone-red' },
        { key: 'Medium', accentClass: 'kp-tone-yellow' },
        { key: 'Low', accentClass: 'kp-tone-green' },
        { key: 'NONE', accentClass: 'kp-tone-none' },
      ]
    );
    assert.equal(getRowKeyForPriority('high', customPriorities), 'High');
    assert.equal(getRowKeyForPriority('P0', customPriorities), 'NONE');
  });

  it('computes exact lane index when dropping before or after a card in cell', () => {
    const cellItems = [{ laneItemIndex: 0 }, { laneItemIndex: 2 }, { laneItemIndex: 5 }];

    assert.equal(
      computeSwimlaneDropIndex({
        destLaneLength: 6,
        cellItems,
        targetCellItemLaneIndex: 0,
        position: 'before',
      }),
      0
    );

    assert.equal(
      computeSwimlaneDropIndex({
        destLaneLength: 6,
        cellItems,
        targetCellItemLaneIndex: 2,
        position: 'after',
      }),
      3
    );

    // Dropping on empty bottom of populated cell appends right after last cell item
    assert.equal(
      computeSwimlaneDropIndex({
        destLaneLength: 6,
        cellItems,
        targetCellItemLaneIndex: null,
        position: 'after',
      }),
      6
    );

    // Dropping on empty cell appends to end of lane
    assert.equal(
      computeSwimlaneDropIndex({
        destLaneLength: 4,
        cellItems: [],
        targetCellItemLaneIndex: null,
        position: 'after',
      }),
      4
    );
  });

  it('detects no-op vs real moves accurately', () => {
    // Same lane, same priority, same position -> no-op
    assert.equal(
      isNoOpSwimlaneMove({
        fromLaneIndex: 1,
        fromItemIndex: 2,
        fromPriority: 'P1',
        toLaneIndex: 1,
        toItemIndex: 2,
        toPriority: 'P1',
      }),
      true
    );
    assert.equal(
      isNoOpSwimlaneMove({
        fromLaneIndex: 1,
        fromItemIndex: 2,
        fromPriority: 'P1',
        toLaneIndex: 1,
        toItemIndex: 3,
        toPriority: 'P1',
      }),
      true
    );

    // Same lane, DIFFERENT priority -> NOT a no-op!
    assert.equal(
      isNoOpSwimlaneMove({
        fromLaneIndex: 1,
        fromItemIndex: 2,
        fromPriority: 'P2',
        toLaneIndex: 1,
        toItemIndex: 2,
        toPriority: 'P0',
      }),
      false
    );

    // Different lane, same priority -> NOT a no-op!
    assert.equal(
      isNoOpSwimlaneMove({
        fromLaneIndex: 1,
        fromItemIndex: 2,
        fromPriority: 'P1',
        toLaneIndex: 2,
        toItemIndex: 2,
        toPriority: 'P1',
      }),
      false
    );
  });
});
