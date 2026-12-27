import { EditorView, ViewUpdate } from '@codemirror/view';
import { Notice, TFile } from 'obsidian';
import { JSX, useContext, useEffect, useMemo, useRef, useState } from 'preact/compat';
import useOnclickOutside from 'react-cool-onclickoutside';
import {
  extractCleanInlineEditText,
  mergeInlineDraft,
  shouldContinueListOnEnter,
} from 'src/helpers/cardBody';
import { openExistingVaultFile } from 'src/helpers/taskNoteService';
import { bi } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { allowNewLine } from '../Editor/MarkdownEditor';
import { KanbanContext } from '../context';
import { c } from '../helpers';
import { PaneSession } from '../session';
import { EditState, EditingState, Item, isEditing } from '../types';

// A title click opens its linked file. Wait for a possible second click so
// editing a card does not also open one or two document panes.
export function useLinkedTitle(file: TFile | null) {
  const { stateManager } = useContext(KanbanContext);
  const start = useRef<{ x: number; y: number }>();
  const timer = useRef<number>();
  const clear = () => window.clearTimeout(timer.current);
  useEffect(() => clear, [file, stateManager]);
  return {
    onPointerDown(e: PointerEvent) {
      clear();
      if (file && e.button === 0) start.current = { x: e.clientX, y: e.clientY };
    },
    onClick(e: MouseEvent) {
      clear();
      if (
        !file ||
        e.detail > 1 ||
        e.shiftKey ||
        (e.target as HTMLElement).closest('a,button,input,.clickable-icon,.task-list-item-checkbox')
      )
        return;
      const down = start.current;
      start.current = undefined;
      if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
      if ((e.currentTarget as HTMLElement).ownerDocument.getSelection()?.toString()) return;
      e.stopPropagation();
      timer.current = window.setTimeout(() => {
        void openExistingVaultFile(stateManager, file);
      }, 350);
    },
  };
}

export function useInlineCardEditor(item: Item, isStatic = false) {
  const { stateManager, boardModifiers, filePath } = useContext(KanbanContext);
  const pane = useContext(PaneSession);
  const key = JSON.stringify(['inline', filePath, item.id]);
  const begin = () => {
    const trigger = stateManager.getSetting('date-trigger') || defaultDateTrigger;
    const priorities = stateManager.getPriorityLevels();
    const baseline = item.data.titleRaw;
    const value = extractCleanInlineEditText(baseline, { trigger, priorities });
    return { baseline, value, draft: value, trigger, priorities, id: item.id };
  };
  // Only dirty sessions enter the pane store. Moving a card or switching views
  // remounts the editor, but must not establish a new baseline for its draft.
  const [editState, setEditState] = useState<EditState>(() =>
    !isStatic && pane?.has(key) ? { x: 0, y: 0 } : EditingState.cancel
  );
  const session = useMemo(() => {
    if (isStatic || !isEditing(editState)) return null;
    return (pane?.get(key) as ReturnType<typeof begin> | undefined) ?? begin();
  }, [key, editState, isStatic]);
  const cancel = () => {
    pane?.delete(key);
    setEditState(EditingState.cancel);
  };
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
      session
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
    value: session.draft,
    className: c('item-input'),
    focusOnMount: true,
    onChange(update: ViewUpdate) {
      if (!update.docChanged) return;
      session.draft = update.state.doc.toString();
      if (session.draft === session.value) pane?.delete(key);
      else pane?.set(key, session);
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
  return { editState, setEditState, save, cancel, clickOutsideRef, editorProps, onDoubleClick };
}
