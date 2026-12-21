import { useLayoutEffect, useRef } from 'preact/hooks';

// Stand-ins for Obsidian's Markdown preview and CodeMirror host, not for board logic.
export function MarkdownRenderer({ className, markdownString, onPointerUp }) {
  return (
    <div className={className} onPointerUp={onPointerUp}>
      {markdownString}
    </div>
  );
}
export const MarkdownClonedPreviewRenderer = MarkdownRenderer;
export class BasicMarkdownRenderer {}
export const allowNewLine = (manager, mod, shift) =>
  manager.getSetting('new-line-trigger') === 'enter' ? !(mod || shift) : mod || shift;

export function MarkdownEditor({
  editorRef,
  focusOnMount,
  value,
  className,
  placeholder,
  onEnter,
  onEscape,
  onChange,
}) {
  const input = useRef();
  useLayoutEffect(() => {
    const el = input.current;
    if (editorRef)
      editorRef.current = {
        focus: () => el.focus(),
        state: {
          get doc() {
            return el.value;
          },
        },
      };
    if (focusOnMount) el.focus();
    return () => {
      if (editorRef) editorRef.current = null;
    };
  }, []);
  return (
    <textarea
      className={className}
      placeholder={placeholder}
      ref={input}
      defaultValue={value}
      onInput={() => onChange?.({ docChanged: true })}
      onKeyDown={(e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') onEscape?.();
        if (e.key === 'Enter' && onEnter?.(editorRef.current, e.metaKey || e.ctrlKey, e.shiftKey))
          e.preventDefault();
      }}
    />
  );
}
