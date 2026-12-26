import { fromMarkdown } from 'mdast-util-from-markdown';
import { visit } from 'unist-util-visit';

import { stripCanvasLinkForDisplay } from './noteCanvas.ts';
import type { PriorityConfigItem } from './taskMetadata.ts';
import {
  DEFAULT_PRIORITY_LEVELS,
  extractOrdinaryTagsFromRawTitle,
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

  const tree = fromMarkdown(markdown);
  visit(tree, (node, _, parent) => {
    const pos = node.position;
    if (!pos) return;
    if (
      node.type === 'code' ||
      (node.type === 'html' && parent?.type !== 'paragraph' && node.value.startsWith('<!--'))
    ) {
      lines.fill('', pos.start.line - 1, pos.end.line);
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
    const markers = lines[i].match(/%%/g);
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

  if (nonEmpty.every((line) => line.startsWith('\t'))) {
    let minTabs = Infinity;
    for (const line of nonEmpty) {
      const m = line.match(/^\t+/);
      if (m) minTabs = Math.min(minTabs, m[0].length);
    }
    if (minTabs > 0 && Number.isFinite(minTabs)) {
      const prefix = '\t'.repeat(minTabs);
      return lines.map((line) => (line.startsWith(prefix) ? line.slice(minTabs) : line)).join('\n');
    }
  }

  if (nonEmpty.every((line) => line.startsWith(' '))) {
    let minSpaces = Infinity;
    for (const line of nonEmpty) {
      const m = line.match(/^ +/);
      if (m) minSpaces = Math.min(minSpaces, m[0].length);
    }
    if (minSpaces > 0 && Number.isFinite(minSpaces)) {
      const prefix = ' '.repeat(minSpaces);
      return lines
        .map((line) => (line.startsWith(prefix) ? line.slice(minSpaces) : line))
        .join('\n');
    }
  }

  return lines.join('\n');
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

/**
 * Extracts clean editable text (plain title on line 1 + full multi-line body)
 * for inline card editing, hiding #priority, @{dates}, #tags, ^block-id,
 * standalone detail-note link syntax, and trailing .canvas links.
 */
export function extractCleanInlineEditText(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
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
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const trimmedAll = editedText.replace(/\s+$/, '');
  if (!trimmedAll.trim()) return originalTitleRaw;

  const newline = originalTitleRaw.includes('\r\n') ? '\r\n' : '\n';
  const [origFirstLine] = splitTitleAndBody(originalTitleRaw);
  const origCleanFirst = extractCleanInlineEditText(origFirstLine, dateTrigger, priorities);
  const [editedFirstRaw, editedBodyRaw] = splitTitleAndBody(trimmedAll);
  const editedFirstTrimmed = editedFirstRaw.trim();
  const nextBody = editedBodyRaw.replace(/\r?\n/g, newline);

  if (!editedFirstTrimmed) return originalTitleRaw;

  // Byte-for-byte lossless on line 1 when only the body was edited
  if (editedFirstTrimmed === origCleanFirst) {
    return nextBody ? `${origFirstLine}${newline}${nextBody}` : origFirstLine;
  }

  const typed = readTaskFields(editedFirstTrimmed, dateTrigger, priorities);
  const existingTags = extractOrdinaryTagsFromRawTitle(originalTitleRaw, dateTrigger, priorities);
  const mergedTags = typed.tags.length
    ? [
        ...existingTags,
        ...typed.tags.filter(
          (tag) => !existingTags.some((e) => e.toLocaleLowerCase() === tag.toLocaleLowerCase())
        ),
      ]
    : undefined;

  const cleanNewTitle = stripStructuredMetadataFromFirstLine(
    editedFirstTrimmed,
    dateTrigger,
    true,
    priorities
  ).trim();

  let titleFirstLine = cleanNewTitle || origCleanFirst;
  const detailTarget = extractStandaloneTaskLinkTarget(originalTitleRaw, dateTrigger, priorities);
  if (detailTarget) {
    // A standalone detail link cannot contain another link in its alias.
    if (/\[\[|\]\(/.test(titleFirstLine)) return originalTitleRaw;
    const origBodyFirst = stripCanvasLinkForDisplay(
      stripStructuredMetadataFromFirstLine(origFirstLine, dateTrigger, true, priorities)
    ).trim();
    const mdLinkMatch = origBodyFirst.match(/^\[[^\]]+\]\(([^)]+)\)$/);
    if (mdLinkMatch) {
      titleFirstLine = `[${sanitizeLinkDisplayAlias(titleFirstLine)}](${mdLinkMatch[1]})`;
    } else {
      titleFirstLine = `[[${detailTarget}|${sanitizeLinkDisplayAlias(titleFirstLine)}]]`;
    }
  }

  const head = updateTaskRawTitle(
    origFirstLine,
    {
      titleFirstLine,

      ...(typed.priority ? { priority: typed.priority } : {}),
      ...(typed.startDateStr || typed.dueDateStr
        ? { startDateStr: typed.startDateStr, dueDateStr: typed.dueDateStr }
        : {}),
      ...(mergedTags ? { tags: mergedTags } : {}),
    },
    dateTrigger,
    priorities
  );
  return nextBody ? head + newline + nextBody : head;
}

const NON_EMPTY_LIST_LINE_RE =
  /^\s*(?:>\s*)*(?:[-+*]\s+\[[^\]]\]\s+\S|[-+*]\s+(?!\[[^\]]\]\s*$)\S|\d+[.)]\s+\S)/;

/**
 * Returns true when pressing Enter on a non-empty Markdown list / checklist line
 * should continue the list rather than immediately committing the card edit.
 */
export function shouldContinueListOnEnter(lineText: string): boolean {
  return NON_EMPTY_LIST_LINE_RE.test(lineText);
}

// The title and body can change independently in another pane. Merge at those
// boundaries only. A conflicting edit must leave the editor and draft intact.
export function mergeInlineDraft(
  baseline: string,
  current: string,
  draft: string,
  trigger = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): { raw: string } | { error: 'empty' | 'link' | 'conflict' } {
  const parts = (text: string) => splitTitleAndBody(text.replace(/\r\n/g, '\n'));
  const [baseTitle, baseBody] = parts(extractCleanInlineEditText(baseline, trigger, priorities));
  const [liveTitle, liveBody] = parts(extractCleanInlineEditText(current, trigger, priorities));
  const [title, body] = parts(draft);
  const changedTitle = title.trim() !== baseTitle;
  const changedBody = body !== baseBody;
  if (changedTitle && !title.trim()) return { error: 'empty' };
  if (
    (changedTitle && liveTitle !== baseTitle && liveTitle !== title.trim()) ||
    (changedBody && liveBody !== baseBody && liveBody !== body)
  ) {
    return { error: 'conflict' };
  }
  if (!changedTitle) {
    if (!changedBody) return { raw: current };
    const [head] = splitTitleAndBody(current);
    const newline = current.includes('\r\n') ? '\r\n' : '\n';
    return { raw: body.trim() ? head + newline + body.replace(/\n/g, newline) : head };
  }
  if (extractStandaloneTaskLinkTarget(current, trigger, priorities) && /\[\[|\]\(/.test(title)) {
    return { error: 'link' };
  }
  const nextBody = changedBody ? body : liveBody;
  return { raw: mergeCleanInlineEditText(current, title + '\n' + nextBody, trigger, priorities) };
}
