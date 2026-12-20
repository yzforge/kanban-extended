import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { handleNoteKey } from './noteKeys.ts';

describe('creating and editing a project note', () => {
  function press(opts: Partial<KeyboardEvent> = {}) {
    const actions: string[] = [];
    const e = {
      key: 'Enter',
      preventDefault: () => actions.push('prevent'),
      stopPropagation: () => actions.push('stop'),
      ...opts,
    } as KeyboardEvent;
    handleNoteKey(e, () => actions.push('save'), () => actions.push('cancel'));
    return actions;
  }
  it('submits once and suppresses auto-repeat', () => {
    assert.deepEqual(press(), ['prevent', 'stop', 'save']);
    assert.deepEqual(press({ repeat: true }), ['prevent', 'stop']);
    assert.deepEqual(press({ ctrlKey: true }), ['prevent', 'stop', 'save']);
  });
  it('leaves Shift+Enter to the native textarea and ignores IME confirmation', () => {
    assert.deepEqual(press({ shiftKey: true }), []);
    assert.deepEqual(press({ isComposing: true }), []);
    assert.deepEqual(press({ keyCode: 229 }), []);
    assert.deepEqual(press({ defaultPrevented: true }), []);
  });
  it('only cancels an edit outside composition', () => {
    assert.deepEqual(press({ key: 'Escape' }), ['prevent', 'stop', 'cancel']);
    assert.deepEqual(press({ key: 'Escape', isComposing: true }), []);
  });
});
