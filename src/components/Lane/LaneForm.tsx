import { EditorView } from '@codemirror/view';
import { useContext, useLayoutEffect, useMemo, useRef, useState } from 'preact/compat';
import useOnclickOutside from 'react-cool-onclickoutside';
import { bi, t } from 'src/lang/helpers';
import { parseLaneTitle } from 'src/parsers/helpers/parser';

import { MarkdownEditor } from '../Editor/MarkdownEditor';
import { KanbanContext } from '../context';
import { c, generateInstanceId } from '../helpers';
import { LaneTemplate } from '../types';

interface LaneFormProps {
  index: number;
  onNewLane: (id: string) => void;
  closeLaneForm: () => void;
}

export function LaneForm({ index, onNewLane, closeLaneForm }: LaneFormProps) {
  const { boardModifiers } = useContext(KanbanContext);
  const [invalid, setInvalid] = useState(false);
  const editor = useRef<EditorView>();
  const complete = useRef<HTMLInputElement>();
  const form = useRef<HTMLFormElement>();
  const submitted = useRef(false);
  const editState = useMemo(() => ({ x: 0, y: 0 }), []);
  const outside = useOnclickOutside(closeLaneForm, {
    ignoreClass: [c('ignore-click-outside'), 'mobile-toolbar', 'suggestion-container'],
  });

  useLayoutEffect(() => {
    form.current.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, []);

  function create() {
    if (index < 0 || submitted.current || !editor.current) return;
    const parsed = parseLaneTitle(editor.current.state.doc.toString().trim());
    if (!parsed.title.trim()) {
      setInvalid(true);
      editor.current.focus();
      return;
    }
    const id = generateInstanceId();
    submitted.current = true;
    if (
      boardModifiers.insertLane([index], {
        ...LaneTemplate,
        id,
        children: [],
        data: { ...parsed, shouldMarkItemsComplete: complete.current.checked },
      })
    )
      onNewLane(id);
    else submitted.current = false;
  }

  return (
    <div ref={outside} className={c('lane-form-wrapper')}>
      <form
        ref={form}
        onSubmit={(e) => {
          e.preventDefault();
          create();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !e.isComposing) closeLaneForm();
        }}
      >
        <div className={c('lane-input-wrapper')}>
          <MarkdownEditor
            className={c('lane-input')}
            placeholder={bi('输入列名称', 'List name')}
            editorRef={editor}
            focusOnMount
            editState={editState}
            onChange={(update) => {
              if (update.docChanged) setInvalid(false);
            }}
            onEnter={(cm, mod, shift) => {
              if (shift && !mod) return false;
              if (!cm.composing) form.current?.requestSubmit();
              return true;
            }}
            onEscape={closeLaneForm}
            onSubmit={() => form.current?.requestSubmit()}
          />
          {(index < 0 || invalid) && (
            <div className="kp-form-error" role="alert">
              {index < 0
                ? bi(
                    '参考列已移除，请重新选择位置',
                    'The original list was removed. Choose a new position.'
                  )
                : bi('请输入列名称', 'Enter a list name.')}
            </div>
          )}
        </div>
        <label className={c('checkbox-wrapper')}>
          <input ref={complete} type="checkbox" />
          <span>{t('Mark cards in this list as complete')}</span>
        </label>
        <div className={c('lane-input-actions')}>
          <button type="submit" disabled={index < 0} className="mod-cta">
            {t('Add list')}
          </button>
          <button type="button" onClick={closeLaneForm}>
            {t('Cancel')}
          </button>
        </div>
      </form>
    </div>
  );
}
