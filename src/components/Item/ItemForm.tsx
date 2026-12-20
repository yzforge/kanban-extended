import { EditorView } from '@codemirror/view';
import { Dispatch, StateUpdater, useContext, useRef } from 'preact/hooks';
import useOnclickOutside from 'react-cool-onclickoutside';
import { bi } from 'src/lang/helpers';

import { MarkdownEditor, allowNewLine } from '../Editor/MarkdownEditor';
import { getDropAction } from '../Editor/helpers';
import { KanbanContext } from '../context';
import { c } from '../helpers';
import { EditState, EditingState, Item, isEditing } from '../types';

interface ItemFormProps {
  addItems: (items: Item[]) => boolean;
  editState: EditState;
  setEditState: Dispatch<StateUpdater<EditState>>;
  hideButton?: boolean;
}

export function ItemForm({ addItems, editState, setEditState, hideButton }: ItemFormProps) {
  const { stateManager } = useContext(KanbanContext);
  const editorRef = useRef<EditorView>();

  const createItem = (title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    if (!addItems([stateManager.getNewItem(trimmed, ' ')])) return false;
    const cm = editorRef.current;
    if (cm) {
      cm.dispatch({
        changes: {
          from: 0,
          to: cm.state.doc.length,
          insert: '',
        },
      });
    }
    return true;
  };

  const clear = () => setEditState(EditingState.cancel);

  const submitAndClose = () => {
    const cm = editorRef.current;
    if (cm) {
      const text = cm.state.doc.toString().trim();
      if (text) {
        if (createItem(text) === false) return;
      }
    }
    setEditState(EditingState.cancel);
  };

  const clickOutsideRef = useOnclickOutside(submitAndClose, {
    ignoreClass: [c('ignore-click-outside'), 'mobile-toolbar', 'suggestion-container'],
  });

  if (isEditing(editState)) {
    return (
      <div className={c('item-form')} ref={clickOutsideRef}>
        <div className={c('item-input-wrapper')}>
          <MarkdownEditor
            editorRef={editorRef}
            editState={{ x: 0, y: 0 }}
            className={c('item-input')}
            placeholder={bi('输入任务标题...', 'Enter task title...')}
            onEnter={(cm, mod, shift) => {
              if (!allowNewLine(stateManager, mod, shift)) {
                createItem(cm.state.doc.toString());
                return true;
              }
            }}
            onSubmit={(cm) => {
              createItem(cm.state.doc.toString());
            }}
            onEscape={clear}
          />
        </div>
      </div>
    );
  }

  if (hideButton) return null;

  return (
    <div className={c('item-button-wrapper')}>
      <button
        className={c('new-item-button')}
        onClick={() => setEditState({ x: 0, y: 0 })}
        onDragOver={(e) => {
          if (getDropAction(stateManager, e.dataTransfer)) {
            setEditState({ x: 0, y: 0 });
          }
        }}
      >
        <span className={c('item-button-plus')}>+</span> {bi('添加卡片', 'Add a card')}
      </button>
    </div>
  );
}
