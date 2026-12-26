import { useLayoutEffect, useRef } from 'preact/hooks';

const CHECKBOX_LINE_RE = /^(\s*[-+*]\s+\[)([^\]])(\]\s+)(.*)$/;
const EMBED_IMG_RE = /^!\[\[([^\]|]+\.(?:png|jpe?g|gif|webp|svg))(?:\|[^\]]*)?\]\]$/i;
const PLACEHOLDER_IMG_DATA_URI =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="240" height="96"><rect width="240" height="96" rx="6" fill="#e2e8f0"/><text x="120" y="54" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#475569">image preview</text></svg>'
  );

function renderSimpleMarkdown(text) {
  if (
    !text ||
    (!text.includes('\n') && !CHECKBOX_LINE_RE.test(text) && !EMBED_IMG_RE.test(text.trim()))
  ) {
    return text;
  }
  const lines = text.split(/\r?\n/);
  const blocks = [];
  let taskItems = [];
  let checkboxIndex = 0;

  const flushTasks = (keyPrefix) => {
    if (!taskItems.length) return;
    blocks.push(
      <ul key={keyPrefix} className="contains-task-list">
        {taskItems}
      </ul>
    );
    taskItems = [];
  };

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) {
      flushTasks(`tl-${idx}`);
      return;
    }
    const cbMatch = line.match(CHECKBOX_LINE_RE);
    if (cbMatch) {
      const checked = cbMatch[2] !== ' ';
      const currentIdx = checkboxIndex++;
      taskItems.push(
        <li key={`li-${idx}`} className={checked ? 'task-list-item is-checked' : 'task-list-item'}>
          <input
            type="checkbox"
            className="task-list-item-checkbox"
            data-checkbox-index={String(currentIdx)}
            checked={checked}
            readOnly
          />
          <span>{cbMatch[4]}</span>
        </li>
      );
      return;
    }
    flushTasks(`tl-${idx}`);
    const imgMatch = trimmed.match(EMBED_IMG_RE);
    if (imgMatch) {
      blocks.push(
        <span key={`img-${idx}`} className="internal-embed image-embed is-loaded">
          <img src={PLACEHOLDER_IMG_DATA_URI} alt={imgMatch[1]} />
        </span>
      );
      return;
    }
    blocks.push(<p key={`p-${idx}`}>{line}</p>);
  });

  flushTasks('tl-end');
  return blocks;
}

// Stand-ins for Obsidian's Markdown preview and CodeMirror host, not for board logic.
export function MarkdownRenderer({ className, markdownString, onPointerUp }) {
  return (
    <div className={className} onPointerUp={onPointerUp}>
      {renderSimpleMarkdown(markdownString)}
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
  ariaLabel,
  onEnter,
  onEscape,
  onChange,
}) {
  const input = useRef();
  const makeState = (el) => ({
    doc: {
      length: el.value.length,
      toString: () => el.value,
      lineAt: (pos) => {
        const start = el.value.lastIndexOf('\n', Math.max(0, pos - 1)) + 1;
        const nextNl = el.value.indexOf('\n', start);
        const end = nextNl === -1 ? el.value.length : nextNl;
        return { text: el.value.slice(start, end) };
      },
    },
    selection: {
      main: { head: el.selectionStart ?? el.value.length },
    },
  });
  useLayoutEffect(() => {
    const el = input.current;
    if (editorRef)
      editorRef.current = {
        focus: () => el.focus(),
        get state() {
          return makeState(el);
        },
        dispatch: ({ changes }) => {
          if (changes && typeof changes.insert === 'string') {
            el.value =
              el.value.slice(0, changes.from) + changes.insert + el.value.slice(changes.to);
          }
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
      aria-label={ariaLabel}
      ref={input}
      defaultValue={value}
      onInput={() => onChange?.({ docChanged: true, state: makeState(input.current) })}
      onKeyDown={(e) => {
        if (e.isComposing) return;
        if (e.key === 'Escape') onEscape?.();
        if (
          e.key === 'Enter' &&
          onEnter?.({ state: makeState(input.current) }, e.metaKey || e.ctrlKey, e.shiftKey)
        )
          e.preventDefault();
      }}
    />
  );
}
