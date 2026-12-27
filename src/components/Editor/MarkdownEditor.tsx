import { defaultKeymap, history, historyKeymap, insertNewline } from '@codemirror/commands';
import { EditorSelection, Extension, Prec } from '@codemirror/state';
import { EditorView, ViewUpdate, keymap, placeholder as placeholderExt } from '@codemirror/view';
import classcat from 'classcat';
import { EditorPosition, Editor as ObsidianEditor, Platform } from 'obsidian';
import { MutableRefObject, useContext, useEffect, useRef } from 'preact/compat';
import { KanbanView } from 'src/KanbanView';
import { StateManager } from 'src/StateManager';
import { nextListMarker } from 'src/helpers/cardBody';
import { t } from 'src/lang/helpers';

import { KanbanContext } from '../context';
import { c, noop } from '../helpers';
import { EditState, isEditing } from '../types';
import { datePlugins, stateManagerField } from './dateWidget';
import { matchDateTrigger, matchTimeTrigger } from './suggest';

interface MarkdownEditorProps {
  editorRef?: MutableRefObject<EditorView>;
  editState?: EditState;
  onEnter: (cm: EditorView, mod: boolean, shift: boolean) => boolean;
  onEscape: (cm: EditorView) => void;
  onSubmit: (cm: EditorView) => void;
  onPaste?: (e: ClipboardEvent, cm: EditorView) => void;
  onChange?: (update: ViewUpdate) => void;
  value?: string;
  className: string;
  placeholder?: string;
  ariaLabel?: string;
  focusOnMount?: boolean;
}

export function allowNewLine(stateManager: StateManager, mod: boolean, shift: boolean) {
  if (Platform.isMobile) return !(mod || shift);
  return stateManager.getSetting('new-line-trigger') === 'enter' ? !(mod || shift) : mod || shift;
}

function getEditorAppProxy(view: KanbanView) {
  return new Proxy(view.app, {
    get(target, prop, reveiver) {
      if (prop === 'vault') {
        return new Proxy(view.app.vault, {
          get(target, prop, reveiver) {
            if (prop === 'config') {
              return new Proxy((view.app.vault as any).config, {
                get(target, prop, reveiver) {
                  if (['showLineNumber', 'foldHeading', 'foldIndent'].includes(prop as string)) {
                    return false;
                  }
                  return Reflect.get(target, prop, reveiver);
                },
              });
            }
            return Reflect.get(target, prop, reveiver);
          },
        });
      }
      return Reflect.get(target, prop, reveiver);
    },
  });
}

function getMarkdownController(
  view: KanbanView,
  getEditor: () => ObsidianEditor
): Record<any, any> {
  return {
    app: view.app,
    showSearch: noop,
    toggleMode: noop,
    onMarkdownScroll: noop,
    getMode: () => 'source',
    scroll: 0,
    editMode: null,
    get editor() {
      return getEditor();
    },
    get file() {
      return view.file;
    },
    get path() {
      return view.file.path;
    },
  };
}

function setInsertMode(cm: EditorView) {
  const vim = getVimPlugin(cm);
  if (vim) {
    (window as any).CodeMirrorAdapter?.Vim?.enterInsertMode(vim);
  }
}

function getVimPlugin(cm: EditorView): string {
  return (cm as any)?.plugins?.find((p: any) => {
    if (!p?.value) return false;
    return 'useNextTextInput' in p.value && 'waitForCopy' in p.value;
  })?.value?.cm;
}

export function MarkdownEditor({
  editorRef,
  onEnter,
  onEscape,
  onChange,
  onPaste,
  className,
  onSubmit,
  editState,
  value,
  placeholder,
  focusOnMount,
  ariaLabel,
}: MarkdownEditorProps) {
  const { view, stateManager } = useContext(KanbanContext);
  const elRef = useRef<HTMLDivElement>();
  const internalRef = useRef<EditorView>();

  // CodeMirror keeps its extensions for the lifetime of the editor.
  // Event handlers must read the latest form state without recreating it.
  const handlers = useRef({ onChange, onEnter, onEscape, onPaste });
  handlers.current = { onChange, onEnter, onEscape, onPaste };

  useEffect(() => {
    const host = elRef.current;
    const win = host.win;
    let focusTimer: number;
    let insertTimer: number;
    const app = getEditorAppProxy(view);
    let editor: any;
    const controller = getMarkdownController(view, () => editor?.editor);
    const enter = (mod: boolean, shift: boolean) => (cm: EditorView) => {
      if (cm.composing) return false;
      if (handlers.current.onEnter(cm, mod, shift)) return true;
      if ((app.vault as any).getConfig?.('smartIndentList')) {
        if (editor?.editor?.newlineAndIndentContinueMarkdownList) {
          editor.editor.newlineAndIndentContinueMarkdownList();
          return true;
        }
        const { selection, doc } = cm.state;
        const line = doc.lineAt(selection.main.head);
        if (
          selection.ranges.length === 1 &&
          selection.main.empty &&
          selection.main.head === line.to
        ) {
          const marker = nextListMarker(line.text);
          if (marker) {
            cm.dispatch(cm.state.replaceSelection('\n' + marker), {
              scrollIntoView: true,
              userEvent: 'input',
            });
            return true;
          }
        }
      }
      return insertNewline(cm);
    };
    const shared: Extension[] = [
      Prec.highest(
        keymap.of([
          { key: 'Enter', run: enter(false, false), shift: enter(false, true) },
          { key: 'Mod-Enter', run: enter(true, false), shift: enter(true, true) },
          {
            key: 'Escape',
            run: (cm) => {
              if (cm.composing) return false;
              handlers.current.onEscape(cm);
              return true;
            },
          },
        ])
      ),
      Prec.high(
        EditorView.domEventHandlers({
          paste: (event, cm) => handlers.current.onPaste?.(event, cm),
        })
      ),
    ];
    if (placeholder) shared.push(placeholderExt(placeholder));
    if (ariaLabel) shared.push(EditorView.contentAttributes.of({ 'aria-label': ariaLabel }));

    class Editor extends (view.plugin.MarkdownEditor || class {}) {
      isKanbanEditor = true;

      showTasksPluginAutoSuggest(
        cursor: EditorPosition,
        editor: ObsidianEditor,
        lineHasGlobalFilter: boolean
      ) {
        if (matchTimeTrigger(stateManager.getSetting('time-trigger'), editor, cursor)) return false;
        if (matchDateTrigger(stateManager.getSetting('date-trigger'), editor, cursor)) return false;
        if (lineHasGlobalFilter && cursor.line === 0) return true;
        return undefined;
      }

      updateBottomPadding() {}
      onUpdate(update: ViewUpdate, changed: boolean) {
        super.onUpdate(update, changed);
        handlers.current.onChange?.(update);
      }
      buildLocalExtensions(): Extension[] {
        const extensions = super.buildLocalExtensions();

        extensions.push(stateManagerField.init(() => stateManager));
        extensions.push(datePlugins);
        extensions.push(
          Prec.highest(
            EditorView.domEventHandlers({
              focus: () => {
                view.activeEditor = this.owner;
                if (Platform.isMobile) {
                  view.contentEl.addClass('is-mobile-editing');
                }

                win.clearTimeout(focusTimer);
                focusTimer = win.setTimeout(() => {
                  if (view.activeEditor !== this.owner) return;
                  this.app.workspace.activeEditor = this.owner;
                  if (Platform.isMobile) {
                    this.app.mobileToolbar.update();
                  }
                });
                return true;
              },
              blur: () => {
                win.clearTimeout(focusTimer);
                if (Platform.isMobile) {
                  view.contentEl.removeClass('is-mobile-editing');
                  this.app.mobileToolbar.update();
                }
                return true;
              },
            })
          )
        );

        return [...extensions, ...shared];
      }
    }

    if (view.plugin.MarkdownEditor) {
      try {
        editor = view.plugin.addChild(new (Editor as any)(app, host, controller));
        controller.editMode = editor;
        if (!editor.cm?.state) throw new Error('Missing CodeMirror view');
        editor.set(value || '');
      } catch (error) {
        if (editor) view.plugin.removeChild(editor);
        editor = null;
        host.replaceChildren();
        console.warn('Kanban Extended: using plain Markdown editing', error);
      }
    }
    const cm: EditorView =
      editor?.cm ||
      new EditorView({
        parent: host,
        doc: value || '',
        extensions: [
          ...shared,
          history(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          EditorView.updateListener.of((update) => handlers.current.onChange?.(update)),
        ],
      });

    internalRef.current = cm;
    if (editorRef) editorRef.current = cm;

    if (focusOnMount ?? isEditing(editState)) cm.focus();
    if (isEditing(editState)) {
      const pos = cm.posAtCoords(editState, false);
      cm.dispatch({
        userEvent: 'select.pointer',
        selection: EditorSelection.single(typeof pos === 'number' ? pos : cm.state.doc.length),
      });

      insertTimer = win.setTimeout(() => {
        setInsertMode(cm);
      });
    }

    const onShow = () => {
      elRef.current.scrollIntoView({ block: 'end' });
    };

    if (Platform.isMobile) {
      cm.dom.win.addEventListener('keyboardDidShow', onShow);
    }

    return () => {
      win.clearTimeout(focusTimer);
      win.clearTimeout(insertTimer);
      if (Platform.isMobile) {
        cm.dom.win.removeEventListener('keyboardDidShow', onShow);
        (app as any).mobileToolbar.update();
        view.contentEl.removeClass('is-mobile-editing');
      }
      if (view.activeEditor === controller) {
        view.activeEditor = null;
      }
      if (app.workspace.activeEditor === controller) {
        app.workspace.activeEditor = null;
      }
      if (editor) view.plugin.removeChild(editor);
      else cm.destroy();
      internalRef.current = null;
      if (editorRef) editorRef.current = null;
    };
  }, []);

  const cls = ['cm-table-widget'];
  if (className) cls.push(className);

  return (
    <>
      <div className={classcat(cls)} ref={elRef}></div>
      {Platform.isMobile && (
        <button
          type="button"
          onClick={() => onSubmit(internalRef.current)}
          className={classcat([c('item-submit-button'), 'mod-cta'])}
        >
          {t('Submit')}
        </button>
      )}
    </>
  );
}
