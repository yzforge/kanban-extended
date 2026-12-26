import { EditorView, ViewUpdate } from '@codemirror/view';
import { Notice } from 'obsidian';
import { JSX, useContext, useMemo, useState } from 'preact/compat';
import useOnclickOutside from 'react-cool-onclickoutside';
import {
  extractCleanInlineEditText,
  mergeInlineDraft,
  shouldContinueListOnEnter,
} from 'src/helpers/cardBody';
import { bi } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { allowNewLine } from '../Editor/MarkdownEditor';
import { KanbanContext } from '../context';
import { c } from '../helpers';
import { EditState, EditingState, Item, isEditing } from '../types';

export function useInlineCardEditor(item: Item) {
  const { stateManager, boardModifiers } = useContext(KanbanContext);
  const [editState, setEditState] = useState<EditState>(EditingState.cancel);
  // Capture the editing baseline once. A re-render from another pane must
  // never reset it or replace the text being typed.
  const session = useMemo(() => {
    if (!isEditing(editState)) return null;
    const trigger = stateManager.getSetting('date-trigger') || defaultDateTrigger;
    const priorities = stateManager.getPriorityLevels();
    const baseline = item.data.titleRaw;
    const value = extractCleanInlineEditText(baseline, trigger, priorities);
    return { baseline, value, draft: value, trigger, priorities, id: item.id };
  }, [editState]);

  const cancel = () => setEditState(EditingState.cancel);
  function save() {
    if (!session) return;
    const live = stateManager.findTask(session.id);
    const conflict = bi(
      '任务已在别处修改，请保留草稿后重新打开。',
      'Task changed elsewhere. Copy your draft and reopen the task.'
    );
    if (!live) {
      new Notice(conflict);
      return;
    }
    const result = mergeInlineDraft(
      session.baseline,
      live.item.data.titleRaw,
      session.draft,
      session.trigger,
      session.priorities
    );
    if ('error' in result) {
      const messages = {
        empty: bi('请输入任务标题', 'Enter a task title.'),
        link: bi(
          '标题已关联详情文档。请将新链接放入正文，或先解除关联。',
          'This title links to a detail note. Put the new link in the description or unlink the note first.'
        ),
        conflict,
      };
      new Notice(messages[result.error]);
      return;
    }
    if (result.raw !== live.item.data.titleRaw) {
      const updated = stateManager.updateItemContent(live.item, result.raw);
      if (!boardModifiers.updateItem(live.path, updated)) return;
    }
    cancel();
  }

  const clickOutsideRef = useOnclickOutside(save, {
    disabled: !session,
    ignoreClass: [c('ignore-click-outside'), 'mobile-toolbar', 'suggestion-container'],
  });

  const onDoubleClick =
    (openProperties: () => void, disabled = false): JSX.MouseEventHandler<HTMLDivElement> =>
    (event) => {
      event.stopPropagation();
      const target = event.target as HTMLElement;
      if (
        disabled ||
        session ||
        target.closest('a, input, button, .clickable-icon, .kp-subtask-progress')
      )
        return;
      if (event.shiftKey) openProperties();
      else setEditState({ x: event.clientX, y: event.clientY });
    };

  const editorProps = session && {
    editState,
    value: session.value,
    className: c('item-input'),
    focusOnMount: true,
    onChange(update: ViewUpdate) {
      if (update.docChanged) session.draft = update.state.doc.toString();
    },
    onEnter(cm: EditorView, mod: boolean, shift: boolean) {
      if (allowNewLine(stateManager, mod, shift)) return false;
      if (
        !mod &&
        !shift &&
        shouldContinueListOnEnter(cm.state.doc.lineAt(cm.state.selection.main.head).text)
      )
        return false;
      save();
      return true;
    },
    onEscape: cancel,
    onSubmit: save,
  };
  return { editState, setEditState, save, clickOutsideRef, editorProps, onDoubleClick };
}
