import { fromMarkdown } from 'mdast-util-from-markdown';
import { visit } from 'unist-util-visit';

import { stripCanvasLinkForDisplay } from './noteCanvas.ts';
import type { PriorityConfigItem } from './taskMetadata.ts';
import {
  DEFAULT_PRIORITY_LEVELS,
  extractStandaloneTaskLinkTarget,
  readTaskFields,
  sanitizeLinkDisplayAlias,
  stripStructuredMetadataFromFirstLine,
  taskBody,
  unlinkProjectNoteContent,
  updateTaskRawTitle,
} from './taskMetadata.ts';

export interface CardBodySubtasks {
  total: number;
  completed: number;
}

export interface CardBodySummary {
  subtasks: CardBodySubtasks;
  hasImage: boolean;
  previewLine: string;
}

const WIKI_IMAGE_RE = /!\[\[[^\]|]+\.(?:png|jpe?g|gif|webp|svg|bmp|avif|heic)(?:\|[^\]]*)?\]\]/i;
const MD_IMAGE_RE = /!\[[^\]]*\]\([^)]+\)/;

// Parse the very same Markdown sent to the renderer. Dedenting changes columns,
// never line numbers. Keep offsets relative to the end of the original line.
function scanBody(body: string) {
  const markdown = normalizeBodyForRender(body);
  const lines = markdown.split('\n');
  const tasks: Array<{ line: number; column: number; checked: boolean }> = [];
  if (!markdown) return { lines, tasks };

  const commentLines = lines.slice();
  const tree = fromMarkdown(markdown);
  visit(tree, (node, _, parent) => {
    const pos = node.position;
    if (!pos) return;
    if (
      node.type === 'code' ||
      (node.type === 'html' && parent?.type !== 'paragraph' && node.value.startsWith('<!--'))
    ) {
      lines.fill('', pos.start.line - 1, pos.end.line);
      commentLines.fill('', pos.start.line - 1, pos.end.line);
    } else if (node.type === 'inlineCode' || node.type === 'html') {
      // Mask literals for comment detection only. Retain source columns for toggles.
      for (let line = pos.start.line; line <= pos.end.line; line++) {
        const source = commentLines[line - 1];
        const from = line === pos.start.line ? pos.start.column - 1 : 0;
        const to = line === pos.end.line ? pos.end.column - 1 : source.length;
        commentLines[line - 1] = source.slice(0, from) + ' '.repeat(to - from) + source.slice(to);
      }
    }
    if (node.type !== 'listItem' || node.children[0]?.type !== 'paragraph') return;
    const { line, column } = pos.start;
    const text = lines[line - 1].slice(column - 1);
    const match = /^((?:[-+*]|\d+[.)])[ \t]+\[)([^\]])\](?:[ \t]+|$)/.exec(text);
    if (match)
      tasks.push({
        line: line - 1,
        column: column - 1 + match[1].length,
        checked: match[2] !== ' ',
      });
  });

  // Obsidian hides multi-line %% comments even when they contain list items.
  let comment = false;
  for (let i = 0; i < lines.length; i++) {
    const markers = commentLines[i].replace(/\\./g, '  ').match(/%%/g);
    if (comment || (markers && lines[i].trimStart().startsWith('%%'))) lines[i] = '';
    if (markers && markers.length % 2) comment = !comment;
  }
  return { lines, tasks: tasks.filter((task) => lines[task.line]) };
}

function counts({ tasks }: ReturnType<typeof scanBody>): CardBodySubtasks {
  return { total: tasks.length, completed: tasks.filter((task) => task.checked).length };
}

export function parseBodySubtasks(body: string): CardBodySubtasks {
  return counts(scanBody(body));
}

export function toggleBodyCheckbox(
  titleRaw: string,
  checkboxIndex: number,
  doneChar: string = 'x',
  customToggleLine?: (line: string) => string | null
): string {
  const body = taskBody(titleRaw);
  return (
    titleRaw.slice(0, titleRaw.length - body.length) +
    toggleMarkdownCheckbox(body, checkboxIndex, doneChar, customToggleLine)
  );
}

export function toggleMarkdownCheckbox(
  body: string,
  checkboxIndex: number,
  doneChar: string,
  customToggleLine?: (line: string) => string | null
): string {
  const { lines, tasks } = scanBody(body);
  const task = tasks[checkboxIndex];
  if (!task) return body;
  const rawLines = body.split('\n');
  const raw = rawLines[task.line].replace(/\r$/, '');
  const offset = raw.length - lines[task.line].length + task.column;
  if (raw[offset - 1] !== '[' || raw[offset + 1] !== ']') return body;
  const updated =
    customToggleLine?.(raw) ||
    raw.slice(0, offset) + (task.checked ? ' ' : doneChar) + raw.slice(offset + 1);
  rawLines[task.line] = updated + rawLines[task.line].slice(raw.length);
  return rawLines.join('\n');
}

/**
 * Dedents uniform leading whitespace shared across all non-empty lines of a card body
 * for Markdown rendering, preserving relative nesting of sublists and avoiding
 * accidental indented code blocks.
 */
export function normalizeBodyForRender(body: string): string {
  if (!body) return '';
  const lines = body.split(/\r?\n/);
  const nonEmpty = lines.filter((line) => line.trim().length > 0);
  if (nonEmpty.length === 0) return '';

  const unit = nonEmpty[0][0];
  if (unit !== ' ' && unit !== '\t') return lines.join('\n');
  let width = Infinity;
  for (const line of nonEmpty) {
    let n = 0;
    while (n < width && line[n] === unit) n++;
    if (!n) return lines.join('\n');
    width = n;
  }
  const prefix = unit.repeat(width);
  return lines.map((line) => (line.startsWith(prefix) ? line.slice(width) : line)).join('\n');
}

/**
 * Detects whether a card body contains embedded images (![[...]] or ![alt](url)),
 * ignoring fenced code blocks.
 */
function isImageLine(line: string) {
  return WIKI_IMAGE_RE.test(line) || MD_IMAGE_RE.test(line);
}

export function hasBodyImage(body: string): boolean {
  return scanBody(body).lines.some(isImageLine);
}

export function summarizeCardBody(body: string, locale: 'zh' | 'en' = 'zh'): CardBodySummary {
  const scan = scanBody(body);
  const subtasks = counts(scan);
  const hasImage = scan.lines.some(isImageLine);
  const imageLabel = locale === 'en' ? '[Image]' : '[图片]';
  let previewLine = '';

  for (const rawLine of scan.lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const cleaned = trimmed
      .replace(/^[-+*]\s+\[[^\]]\]\s+/, '')
      .replace(/^[-+*]\s+/, '')
      .replace(WIKI_IMAGE_RE, imageLabel)
      .replace(MD_IMAGE_RE, imageLabel)
      .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
      .replace(/\[\[([^\]]+)\]\]/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_~`]+/g, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (cleaned) {
      previewLine = cleaned;
      break;
    }
  }

  if (!previewLine) {
    previewLine = hasImage ? imageLabel : locale === 'en' ? 'Card details' : '查看正文';
  }

  return { subtasks, hasImage, previewLine };
}

function splitTitleAndBody(raw: string): [string, string] {
  const nlMatch = raw.match(/\r?\n/);
  if (!nlMatch || nlMatch.index === undefined) return [raw, ''];
  return [raw.slice(0, nlMatch.index), raw.slice(nlMatch.index + nlMatch[0].length)];
}

interface InlineOptions {
  trigger?: string;
  priorities?: readonly PriorityConfigItem[];
}

/**
 * Extracts clean editable text (plain title on line 1 + full multi-line body)
 * for inline card editing, hiding #priority, @{dates}, #tags, ^block-id,
 * standalone detail-note link syntax, and trailing .canvas links.
 */
export function extractCleanInlineEditText(
  titleRaw: string,
  { trigger: dateTrigger = '@', priorities = DEFAULT_PRIORITY_LEVELS }: InlineOptions = {}
): string {
  const stripped = stripCanvasLinkForDisplay(
    stripStructuredMetadataFromFirstLine(titleRaw, dateTrigger, true, priorities)
  ).trim();
  const cleanFirstLine = extractStandaloneTaskLinkTarget(titleRaw, dateTrigger, priorities)
    ? unlinkProjectNoteContent(stripped)
    : stripped;
  const body = taskBody(titleRaw);
  return body ? `${cleanFirstLine}\n${body}` : cleanFirstLine;
}

/**
 * Merges clean inline-edited text back into the original raw task Markdown,
 * losslessly preserving priority, dates, tags, standalone detail-note links,
 * trailing .canvas links, and ^block-id.
 */
export function mergeCleanInlineEditText(
  originalTitleRaw: string,
  editedText: string,
  options: InlineOptions = {}
): string {
  const merged = mergeInlineDraft(
    originalTitleRaw,
    originalTitleRaw,
    editedText.trimEnd(),
    options
  );
  return 'raw' in merged ? merged.raw : originalTitleRaw;
}

// The host normally handles continuation. Plain CodeMirror needs a marker
// only at the end of a nonempty list item, with completed boxes reset.
export function nextListMarker(line: string): string | null {
  const match = /^([ \t]*(?:>[ \t]*)*)([-+*]|(\d+)([.)]))([ \t]+)(\S.*)$/.exec(line);
  if (!match) return null;
  const [, indent, bullet, digits, delimiter, space, text] = match;
  const box = /^\[[^\]]\]([ \t]+|$)/.exec(text);
  if (box && !text.slice(box[0].length).trim()) return null;
  const marker = digits
    ? String(Number(digits) + 1).padStart(digits.length, '0') + delimiter
    : bullet;
  return indent + marker + space + (box ? '[ ]' + box[1] : '');
}

/**
 * Returns true when pressing Enter on a non-empty Markdown list / checklist line
 * should continue the list rather than immediately committing the card edit.
 */
export function shouldContinueListOnEnter(lineText: string): boolean {
  return nextListMarker(lineText) !== null;
}

// The title and body can change independently in another pane. Merge at those
// boundaries only. A conflicting edit must leave the editor and draft intact.
export function mergeInlineDraft(
  baseline: string,
  current: string,
  draft: string,
  options: InlineOptions = {}
): { raw: string } | { error: 'empty' | 'link' | 'conflict' } {
  const { trigger = '@', priorities = DEFAULT_PRIORITY_LEVELS } = options;
  const parts = (text: string) => splitTitleAndBody(text.replace(/\r\n/g, '\n'));
  const [baseTitle, baseBody] = parts(extractCleanInlineEditText(baseline, options));
  const [liveTitle, liveBody] = parts(extractCleanInlineEditText(current, options));
  const [title, body] = parts(draft);
  const input = title.trim();
  if (!input && baseTitle) return { error: 'empty' };
  const draftTitle =
    stripStructuredMetadataFromFirstLine(input, trigger, true, priorities).trim() || baseTitle;
  const changedTitle = draftTitle !== baseTitle;
  const changedBody = body !== baseBody;
  if (
    (changedTitle && liveTitle !== baseTitle && liveTitle !== draftTitle) ||
    (changedBody && liveBody !== baseBody && liveBody !== body)
  ) {
    return { error: 'conflict' };
  }
  const newline = current.includes('\r\n') ? '\r\n' : '\n';
  const [head] = splitTitleAndBody(current);
  const nextBody = changedBody ? body : liveBody;
  const withBody = (line: string) =>
    nextBody.trim() ? line + newline + nextBody.replace(/\n/g, newline) : line;
  if (input === baseTitle) return { raw: changedBody ? withBody(head) : current };

  // Omitted fields are hidden by the editor, not deletions. A date range is
  // one field because entering a single deadline also clears the start date.
  const fields = (text: string) => readTaskFields(text, trigger, priorities);
  const base = fields(baseline);
  const live = fields(current);
  const typed = fields(input);
  const hasDate = !!(typed.startDateStr || typed.dueDateStr);
  const sameDates = (a: typeof base, b: typeof base) =>
    a.startDateStr === b.startDateStr && a.dueDateStr === b.dueDateStr;
  if (
    (typed.priority && live.priority !== base.priority && typed.priority !== live.priority) ||
    (hasDate && !sameDates(live, base) && !sameDates(typed, live))
  ) {
    return { error: 'conflict' };
  }
  const tags = live.tags.slice();
  for (const tag of typed.tags) {
    const matches = (existing: string) => existing.toLowerCase() === tag.toLowerCase();
    if (!tags.some(matches)) {
      if (base.tags.some(matches)) return { error: 'conflict' };
      tags.push(tag);
    }
  }
  // Metadata-only edits must not revert a concurrent rename or rebuild a hidden link.
  let titleFirstLine = draftTitle;
  const target = extractStandaloneTaskLinkTarget(head, trigger, priorities);
  if (changedTitle && target) {
    if (/\[\[|\]\(/.test(draftTitle)) return { error: 'link' };
    const linked = stripCanvasLinkForDisplay(
      stripStructuredMetadataFromFirstLine(head, trigger, true, priorities)
    ).trim();
    const mdLink = linked.match(/^\[[^\]]+\]\(([^)]+)\)$/);
    const alias = sanitizeLinkDisplayAlias(draftTitle);
    titleFirstLine = mdLink
      ? '[' + alias + '](' + mdLink[1] + ')'
      : '[[' + target + '|' + alias + ']]';
  }
  const merged = updateTaskRawTitle(
    head,
    {
      ...(changedTitle ? { titleFirstLine } : {}),
      ...(typed.priority ? { priority: typed.priority } : {}),
      ...(hasDate ? { startDateStr: typed.startDateStr, dueDateStr: typed.dueDateStr } : {}),
      ...(typed.tags.length ? { tags } : {}),
    },
    trigger,
    priorities
  );
  return { raw: withBody(merged) };
}
