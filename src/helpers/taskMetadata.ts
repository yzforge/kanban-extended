import {
  detachCanvasLinkFromNote,
  findCanvasLinkSpan,
  stripTrailingCanvasLink,
} from './noteCanvas.ts';

export type PriorityLevel = string;

export type PriorityColorKey = 'red' | 'orange' | 'yellow' | 'green' | 'blue' | 'purple' | 'gray';

export const PRIORITY_COLOR_KEYS: readonly PriorityColorKey[] = [
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'gray',
] as const;

export interface PriorityConfigItem {
  id: string;
  label: string;
  color: PriorityColorKey;
}

export const DEFAULT_PRIORITY_LEVELS: readonly PriorityConfigItem[] = [
  { id: 'P0', label: '紧急', color: 'red' },
  { id: 'P1', label: '高优', color: 'orange' },
  { id: 'P2', label: '常规', color: 'blue' },
  { id: 'P3', label: '低优', color: 'gray' },
] as const;

export const DEFAULT_PRIORITY_LEVELS_EN: readonly PriorityConfigItem[] = [
  { id: 'P0', label: 'Critical', color: 'red' },
  { id: 'P1', label: 'High', color: 'orange' },
  { id: 'P2', label: 'Normal', color: 'blue' },
  { id: 'P3', label: 'Low', color: 'gray' },
] as const;

export const SIMPLE_PRIORITY_LEVELS_ZH: readonly PriorityConfigItem[] = [
  { id: '高', label: '高优先级', color: 'red' },
  { id: '中', label: '中优先级', color: 'orange' },
  { id: '低', label: '低优先级', color: 'blue' },
] as const;

export const SIMPLE_PRIORITY_LEVELS_EN: readonly PriorityConfigItem[] = [
  { id: 'High', label: 'High', color: 'red' },
  { id: 'Medium', label: 'Medium', color: 'orange' },
  { id: 'Low', label: 'Low', color: 'blue' },
] as const;

export const PRIORITY_LEVELS: readonly PriorityLevel[] = ['P0', 'P1', 'P2', 'P3'] as const;

export function getDefaultPriorityLevels(locale: 'zh' | 'en' = 'zh'): PriorityConfigItem[] {
  const source = locale === 'en' ? DEFAULT_PRIORITY_LEVELS_EN : DEFAULT_PRIORITY_LEVELS;
  return source.map((item) => ({ ...item }));
}

export function sanitizePriorityId(raw: string | null | undefined): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[\u2000-\u206F\u2E00-\u2E7F'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\\s\n\r/]+/g, '');
}

export function sanitizePriorityConfig(
  raw: unknown,
  fallbackLocale: 'zh' | 'en' = 'zh'
): PriorityConfigItem[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return getDefaultPriorityLevels(fallbackLocale);
  }
  const seen = new Set<string>();
  const out: PriorityConfigItem[] = [];
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Partial<PriorityConfigItem>;
    const id = sanitizePriorityId(obj.id);
    if (!id) continue;
    const lower = id.toLocaleLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    const color: PriorityColorKey = PRIORITY_COLOR_KEYS.includes(obj.color as PriorityColorKey)
      ? (obj.color as PriorityColorKey)
      : 'blue';
    out.push({
      id,
      label: typeof obj.label === 'string' ? obj.label.trim() : '',
      color,
    });
    if (out.length >= 8) break;
  }
  return out.length > 0 ? out : getDefaultPriorityLevels(fallbackLocale);
}

export function getPriorityColorKey(
  priority: PriorityLevel | null | undefined,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): PriorityColorKey | 'none' {
  if (!priority) return 'none';
  const lower = priority.trim().replace(/^#+/, '').toLocaleLowerCase();
  const hit = priorities.find((p) => p.id.toLocaleLowerCase() === lower);
  return hit ? hit.color : 'none';
}

export function getPriorityToneClass(
  priority: PriorityLevel | null | undefined,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  return `kp-tone-${getPriorityColorKey(priority, priorities)}`;
}

export const DEFAULT_PRESET_TAGS: readonly string[] = [
  '#后端',
  '#Bug',
  '#文档',
  '#优化',
  '#部署',
  '#前端',
] as const;

export const DEFAULT_PRESET_TAGS_EN: readonly string[] = [
  '#backend',
  '#bug',
  '#docs',
  '#perf',
  '#deploy',
  '#frontend',
] as const;

export function getDefaultPresetTags(locale: 'zh' | 'en' = 'zh'): readonly string[] {
  return locale === 'en' ? DEFAULT_PRESET_TAGS_EN : DEFAULT_PRESET_TAGS;
}

export type SemanticTagTone = 'backend' | 'bug' | 'docs' | 'arch' | 'ops' | 'frontend' | 'default';

export type SemanticStatusTone =
  'idea' | 'todo' | 'doing' | 'verify' | 'blocked' | 'done' | 'default';

export function getSemanticStatusTone(laneTitle: string | null | undefined): SemanticStatusTone {
  if (!laneTitle) return 'default';
  const key = laneTitle.trim().toLocaleLowerCase();
  if (!key) return 'default';

  // Only infer an unmarked finish column from a whole status, never "未完成" or "Not done".
  if (
    /^(已完成|完成|done|completed|closed|released|已上线)$/i.test(
      key.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')
    )
  )
    return 'done';
  if (/(阻塞|挂起|暂停|blocked|hold|paused)/.test(key)) return 'blocked';
  if (/(待验证|验证|测试|待发布|评审|review|verify|testing|qa|staging)/.test(key)) return 'verify';
  if (/(进行中|开发中|处理中|doing|in\s*progress|wip|active)/.test(key)) return 'doing';
  if (/(待办|准备|计划|todo|to\s*do|ready|next)/.test(key)) return 'todo';
  if (/(想法|需求池|灵感|backlog|idea|ideas|inbox)/.test(key)) return 'idea';
  return 'default';
}

export function isCompletedLane(
  laneTitle: string | null | undefined,
  shouldMarkItemsComplete?: boolean
): boolean {
  if (shouldMarkItemsComplete) return true;
  return getSemanticStatusTone(laneTitle) === 'done';
}

export interface LaneStatusDescriptor {
  title: string;
  shouldMarkItemsComplete?: boolean;
}

/**
 * Finds the index of the board's completed lane (e.g. "已完成" / "Done" or marked complete).
 */
export function findCompletedLaneIndex(lanes: readonly LaneStatusDescriptor[]): number {
  const markedIdx = lanes.findIndex((l) => !!l.shouldMarkItemsComplete);
  if (markedIdx >= 0) return markedIdx;
  return lanes.findIndex((l) => isCompletedLane(l.title, l.shouldMarkItemsComplete));
}

/**
 * Finds the best active (non-completed) lane when unchecking a completed task:
 * prefers "doing" ("进行中"/"In Progress"), then "todo" ("待办"/"Todo"),
 * then the nearest non-completed lane.
 */
export function findReopenLaneIndex(
  lanes: readonly LaneStatusDescriptor[],
  currentLaneIndex: number
): number {
  const doingIdx = lanes.findIndex(
    (l) =>
      !isCompletedLane(l.title, l.shouldMarkItemsComplete) &&
      getSemanticStatusTone(l.title) === 'doing'
  );
  if (doingIdx >= 0) return doingIdx;

  const todoIdx = lanes.findIndex(
    (l) =>
      !isCompletedLane(l.title, l.shouldMarkItemsComplete) &&
      getSemanticStatusTone(l.title) === 'todo'
  );
  if (todoIdx >= 0) return todoIdx;

  for (let i = currentLaneIndex - 1; i >= 0; i--) {
    if (!isCompletedLane(lanes[i].title, lanes[i].shouldMarkItemsComplete)) return i;
  }

  return lanes.findIndex((l) => !isCompletedLane(l.title, l.shouldMarkItemsComplete));
}

export function sanitizeTaskNoteFileName(
  titleRaw: string,
  dateTrigger: string = '@',
  locale: 'zh' | 'en' = 'zh',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const clean = stripAllMetadataForDisplay(titleRaw, dateTrigger, priorities)
    .replace(/[\\/:*?"<>|#^[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return locale === 'en' ? 'Untitled Task' : '未命名任务';
  return clean.length > 80 ? clean.slice(0, 80).trim() : clean;
}

function splitCanvasLinkFromLine(firstLine: string) {
  const span = findCanvasLinkSpan(firstLine);
  if (!span) return { baseLine: firstLine, canvasSuffix: '' };
  const { rest, standaloneAlias } = stripTrailingCanvasLink(firstLine);
  return { baseLine: standaloneAlias || rest, canvasSuffix: ' ' + span.raw };
}

export function sanitizeProjectNoteFileName(content: string, locale: 'zh' | 'en' = 'zh'): string {
  const [firstLine] = splitFirstLine(content);
  const { baseLine } = splitCanvasLinkFromLine(firstLine);
  const plain = baseLine
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, (_, target: string) =>
      (target.split('#')[0].split('/').pop() || target).replace(/\.md$/i, '')
    )
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[\\/:*?"<>|#^[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!plain) return locale === 'en' ? 'Untitled Note' : '未命名便签';
  return plain.length > 80 ? plain.slice(0, 80).trim() : plain;
}

export function sanitizeLinkDisplayAlias(text: string): string {
  return text
    .replace(/\|/g, '｜')
    .replace(/\[/g, '(')
    .replace(/\]/g, ')')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Extracts the link target when the first line of a project note is a standalone
 * WikiLink ([[target]] / [[target|alias]]) or Markdown link ([label](target)).
 * Ignores any trailing .canvas link so .md and .canvas links coexist cleanly.
 */
export function extractStandaloneNoteLinkTarget(content: string): string | null {
  const [firstLine] = splitFirstLine(content);
  const { baseLine } = splitCanvasLinkFromLine(firstLine);
  const trimmed = baseLine.trim();
  if (!trimmed) return null;

  const wikiMatch = trimmed.match(/^\[\[([^\]|]+)(?:\|[^\]]+)?\]\]$/);
  if (wikiMatch) {
    const target = wikiMatch[1].trim();
    if (
      !target ||
      /\.(canvas|png|jpe?g|gif|svg|webp|pdf|mp[34]|wav|zip|mov)$/i.test(target.split('#')[0])
    )
      return null;
    return target;
  }

  const mdMatch = trimmed.match(/^\[[^\]]+\]\(([^)]+)\)$/);
  if (mdMatch) {
    const rawTarget = mdMatch[1].trim();
    if (/^(?:[a-z][\w+.-]*:|\/\/)/i.test(rawTarget) || !/\.md$/i.test(rawTarget.split('#')[0]))
      return null;
    try {
      return decodeURIComponent(rawTarget);
    } catch {
      return rawTarget;
    }
  }

  return null;
}

/**
 * Replaces the first line body of a project note with a clickable detail-note link
 * while preserving any trailing .canvas link and multi-line body below the first line.
 */
export function linkProjectNoteContent(content: string, markdownLink: string): string {
  const [firstLine, rest] = splitFirstLine(content);
  const { canvasSuffix } = splitCanvasLinkFromLine(firstLine);
  return markdownLink.trim() + canvasSuffix + rest;
}

/**
 * Unwraps a standalone project-note detail link on the first line back to plain text,
 * preserving any trailing .canvas link and subsequent lines.
 */
export function unlinkProjectNoteContent(content: string): string {
  const [firstLine, rest] = splitFirstLine(content);
  const { baseLine, canvasSuffix } = splitCanvasLinkFromLine(firstLine);
  const trimmed = baseLine.trim();
  if (!trimmed) return content;

  let plainTitle: string | null = null;

  const wikiMatch = trimmed.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
  if (wikiMatch) {
    const target = wikiMatch[1].trim();
    if (/\.canvas$/i.test(target)) return content;
    const alias = wikiMatch[2]?.trim();
    if (alias) {
      plainTitle = alias;
    } else {
      const base = target.split('#')[0].split('/').pop() || target;
      plainTitle = base.replace(/\.md$/i, '').trim();
    }
  } else {
    const mdMatch = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (
      mdMatch &&
      !/^https?:\/\//i.test(mdMatch[2].trim()) &&
      !/\.canvas$/i.test(mdMatch[2].trim())
    ) {
      plainTitle = mdMatch[1].trim();
    }
  }

  if (!plainTitle) return content;
  return plainTitle + canvasSuffix + rest;
}

export function buildDefaultProjectNoteContent(params: {
  boardBasename: string;
  boardLink?: string;
}): string {
  const sourceTarget = params.boardLink || params.boardBasename;
  return ['---', `source: "[[${sourceTarget}]]"`, '---', ''].join('\n');
}

/**
 * Formats a task or project-note Markdown string for clean card display:
 * - Always removes any trailing .canvas link on line 1 so raw "导图" / "Canvas" link text never clutters cards.
 * - When unwrapStandaloneMdLink is true, unwraps a standalone first-line .md WikiLink/Markdown link
 *   into crisp plain text (while preserving mid-sentence inline prose links untouched).
 */
export function formatCardTitleForDisplay(
  markdown: string,
  options: { unwrapStandaloneMdLink?: boolean } = {}
): string {
  const [firstLine, rest] = splitFirstLine(markdown);
  const { baseLine } = splitCanvasLinkFromLine(firstLine);
  let displayFirst = baseLine.trimEnd();

  if (options.unwrapStandaloneMdLink) {
    const trimmed = displayFirst.trim();
    const wikiMatch = trimmed.match(/^\[\[([^\]|]+)(?:\|([^\]]+))?\]\]$/);
    if (wikiMatch && !/\.canvas$/i.test(wikiMatch[1].trim())) {
      const target = wikiMatch[1].trim();
      const alias = wikiMatch[2]?.trim();
      displayFirst =
        alias || (target.split('#')[0].split('/').pop() || target).replace(/\.md$/i, '').trim();
    } else {
      const mdMatch = trimmed.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (
        mdMatch &&
        !/^https?:\/\//i.test(mdMatch[2].trim()) &&
        !/\.canvas$/i.test(mdMatch[2].trim())
      ) {
        displayFirst = mdMatch[1].trim();
      }
    }
  }

  return displayFirst + rest;
}

/**
 * Replaces only the task title body on the first line with a Markdown/WikiLink,
 * strictly preserving priority (#P0-#P3), dates (@{...}), ordinary tags (#...),
 * block-ids (^id), and any indented multi-line content.
 */
export function linkTaskTitleInRawTitle(
  titleRaw: string,
  markdownLink: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const [firstLine, rest] = splitFirstLine(titleRaw);
  const priority = extractPriorityFromRawTitle(firstLine, dateTrigger, priorities);
  const dates = extractDateRangeFromRawTitle(firstLine, dateTrigger, priorities);
  const tags = extractOrdinaryTagsFromRawTitle(firstLine, dateTrigger, priorities);
  const blockIdMatch = firstLine.match(/(\s+\^[a-zA-Z0-9-]+)$/);
  const blockIdSuffix = blockIdMatch ? blockIdMatch[1] : '';
  const body = stripStructuredMetadataFromFirstLine(
    firstLine,
    dateTrigger,
    true,
    priorities
  ).trim();
  const { canvasSuffix: existingCanvasSuffix } = splitCanvasLinkFromLine(body);
  const nextHasCanvasSuffix = !!findCanvasLinkSpan(markdownLink.trim());

  let rebuilt = markdownLink.trim();
  if (existingCanvasSuffix && !nextHasCanvasSuffix) {
    rebuilt += existingCanvasSuffix;
  }
  if (blockIdSuffix) {
    rebuilt += blockIdSuffix;
  }

  rebuilt = setPriorityInRawTitle(rebuilt, priority, dateTrigger, priorities);
  rebuilt = setDateRangeInRawTitle(
    rebuilt,
    dates.startDateStr,
    dates.dueDateStr,
    dateTrigger,
    priorities
  );
  rebuilt = setTagsInRawTitle(rebuilt, tags, dateTrigger, priorities);

  return rebuilt + rest;
}

/**
 * Attaches (or replaces) a .canvas WikiLink/Markdown link on a task's first line right after
 * the title/detail-note body, preserving priority (#P0-#P3), dates (@{...}), ordinary tags (#...),
 * block-ids (^id), and indented multi-line body.
 */
export function attachCanvasLinkToTaskRawTitle(
  titleRaw: string,
  canvasMarkdownLink: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const link = canvasMarkdownLink.trim();
  if (!link) return titleRaw;

  const [firstLine, rest] = splitFirstLine(titleRaw);
  const priority = extractPriorityFromRawTitle(firstLine, dateTrigger, priorities);
  const dates = extractDateRangeFromRawTitle(firstLine, dateTrigger, priorities);
  const tags = extractOrdinaryTagsFromRawTitle(firstLine, dateTrigger, priorities);
  const blockIdMatch = firstLine.match(/(\s+\^[a-zA-Z0-9-]+)$/);
  const blockIdSuffix = blockIdMatch ? blockIdMatch[1] : '';

  const body = stripStructuredMetadataFromFirstLine(
    firstLine,
    dateTrigger,
    true,
    priorities
  ).trim();
  const { baseLine } = splitCanvasLinkFromLine(body);
  const cleanBase = baseLine.trim();

  let rebuilt = cleanBase ? `${cleanBase} ${link}` : link;
  if (blockIdSuffix) {
    rebuilt += blockIdSuffix;
  }

  rebuilt = setPriorityInRawTitle(rebuilt, priority, dateTrigger, priorities);
  rebuilt = setDateRangeInRawTitle(
    rebuilt,
    dates.startDateStr,
    dates.dueDateStr,
    dateTrigger,
    priorities
  );
  rebuilt = setTagsInRawTitle(rebuilt, tags, dateTrigger, priorities);

  return rebuilt + rest;
}

/**
 * Extracts the link target if a task's first line body (excluding priority, dates, tags, block-id,
 * and any .canvas link) is a standalone WikiLink or Markdown link to a detail note.
 */
export function extractStandaloneTaskLinkTarget(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string | null {
  const [firstLine] = splitFirstLine(titleRaw);
  const body = stripStructuredMetadataFromFirstLine(
    firstLine,
    dateTrigger,
    true,
    priorities
  ).trim();
  return extractStandaloneNoteLinkTarget(body);
}

/**
 * Unwraps a standalone task-detail WikiLink or Markdown link on the first line back to plain text,
 * strictly preserving priority tags, dates (@{...}), ordinary tags (#...), block-ids (^id),
 * trailing .canvas links, and indented sublists. Leaves tasks whose title contains surrounding prose untouched.
 */
export function unlinkTaskTitleInRawTitle(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const [firstLine] = splitFirstLine(titleRaw);
  const body = stripStructuredMetadataFromFirstLine(
    firstLine,
    dateTrigger,
    true,
    priorities
  ).trim();
  if (!body) return titleRaw;

  if (!extractStandaloneNoteLinkTarget(body)) return titleRaw;
  return linkTaskTitleInRawTitle(titleRaw, unlinkProjectNoteContent(body), dateTrigger, priorities);
}

export function detachCanvasLinkFromTask(
  raw: string,
  trigger: string,
  levels: readonly PriorityConfigItem[],
  matches?: (target: string) => boolean
) {
  const body = stripStructuredMetadataFromFirstLine(raw, trigger, true, levels);
  const span = findCanvasLinkSpan(body);
  if (!span || (matches && !matches(span.target))) return raw;
  if (span.isStandalone) return raw.replace(span.raw, () => span.standaloneAlias);
  return detachCanvasLinkFromNote(raw, matches);
}

export function buildDefaultTaskNoteContent(params: {
  body?: string;
  title: string;
  boardBasename: string;
  boardLink?: string;
  status?: string;
  priority?: PriorityLevel | null;
  startDateStr?: string | null;
  dueDateStr?: string | null;
  tags?: string[];
  locale?: 'zh' | 'en';
}): string {
  const sourceTarget = params.boardLink || params.boardBasename;
  const fmLines: string[] = ['---', `source: "[[${sourceTarget}]]"`];
  if (params.status) fmLines.push(`status: ${params.status}`);
  if (params.priority) fmLines.push(`priority: ${params.priority}`);
  if (params.startDateStr) fmLines.push(`start: ${params.startDateStr}`);
  if (params.dueDateStr) fmLines.push(`due: ${params.dueDateStr}`);

  const cleanTags = (params.tags || []).map((t) => t.replace(/^#+/, '').trim()).filter(Boolean);
  if (cleanTags.length > 0) {
    fmLines.push('tags:');
    cleanTags.forEach((t) => fmLines.push(`  - ${t}`));
  }

  fmLines.push('---', '');

  if (params.body?.trim()) fmLines.push(params.body, '');
  return fmLines.join('\n');
}

export function getSemanticTagTone(tag: string | null | undefined): SemanticTagTone {
  if (!tag) return 'default';
  const key = tag.trim().replace(/^#+/, '').toLocaleLowerCase();
  if (!key) return 'default';

  if (/^(后端|backend|api|接口|服务|server|go|java|python|rust|db|sql)$/.test(key)) {
    return 'backend';
  }
  if (/^(bug|修复|fix|故障|缺陷|hotfix|error)$/.test(key)) {
    return 'bug';
  }
  if (/^(文档|doc|docs|readme|笔记|说明|wiki|规范)$/.test(key)) {
    return 'docs';
  }
  if (/^(优化|重构|架构|性能|设计|arch|refactor|perf)$/.test(key)) {
    return 'arch';
  }
  if (/^(部署|运维|数据库|测试|ci|cd|devops|infra|docker|k8s)$/.test(key)) {
    return 'ops';
  }
  if (/^(前端|ui|ux|样式|页面|frontend|fe|css|web)$/.test(key)) {
    return 'frontend';
  }
  return 'default';
}

export function parsePresetTagsInput(
  raw: string | string[] | null | undefined,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string[] {
  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(/[\s,，、;；\n]+/)
      : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of list) {
    const norm = normalizeOrdinaryTag(entry, priorities);
    if (!norm) continue;
    const lower = norm.toLocaleLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      out.push(norm);
    }
  }
  return out;
}

export function mergeBoardAndPresetTags(
  boardTags: readonly string[],
  presetTags: readonly string[] = DEFAULT_PRESET_TAGS,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const raw of [...presetTags, ...boardTags]) {
    const norm = normalizeOrdinaryTag(raw, priorities);
    if (!norm) continue;
    const lower = norm.toLocaleLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      merged.push(norm);
    }
  }
  return merged;
}

export const PRIORITY_LABELS: Record<PriorityLevel | 'NONE', string> = {
  P0: 'P0 紧急',
  P1: 'P1 高优',
  P2: 'P2 常规',
  P3: 'P3 低优',
  NONE: '未分级',
};

export const PRIORITY_LABELS_EN: Record<PriorityLevel | 'NONE', string> = {
  P0: 'P0 Critical',
  P1: 'P1 High',
  P2: 'P2 Normal',
  P3: 'P3 Low',
  NONE: 'Ungraded',
};

export function getPriorityLabel(
  priority: PriorityLevel | 'NONE' | null | undefined,
  locale: 'zh' | 'en' = 'zh'
): string {
  const key = priority ?? 'NONE';
  return locale === 'en' ? PRIORITY_LABELS_EN[key] : PRIORITY_LABELS[key];
}

export interface ParsedDateRange {
  startDateStr: string | null;
  dueDateStr: string | null;
}

export type DateUrgency = 'none' | 'completed' | 'overdue' | 'due-soon' | 'normal';

export interface TokenSpan {
  start: number;
  end: number;
  raw: string;
  value: string;
}

export interface TaskMetadataUpdate {
  body?: string;
  titleFirstLine?: string;
  priority?: PriorityLevel | null;
  startDateStr?: string | null;
  dueDateStr?: string | null;
  tags?: string[];
}

export interface BoardProgressStats {
  total: number;
  completed: number;
  percent: number;
  dueSoon: number;
  overdue: number;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TAG_STOP_RE = /[\u2000-\u206F\u2E00-\u2E7F'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\\s\n\r/-]/;

export function normalizePriority(
  input: string | null | undefined,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): PriorityLevel | null {
  if (!input) return null;
  const cleaned = input.trim().replace(/^#+/, '');
  if (!cleaned) return null;
  const lower = cleaned.toLocaleLowerCase();
  const matched = priorities.find((p) => p.id.toLocaleLowerCase() === lower);
  return matched ? matched.id : null;
}

export function isPriorityTag(
  tag: string | null | undefined,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): boolean {
  return normalizePriority(tag, priorities) !== null;
}

export function isValidIsoDate(str: string | null | undefined): str is string {
  if (!str) return false;
  const match = str.trim().match(ISO_DATE_RE);
  if (!match) return false;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) return false;

  const d = new Date(Date.UTC(year, month - 1, day));
  return d.getUTCFullYear() === year && d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
}

export function parseDateRangeString(raw: string | null | undefined): ParsedDateRange {
  if (!raw) return { startDateStr: null, dueDateStr: null };
  const trimmed = raw.trim();

  if (trimmed.includes('..')) {
    const parts = trimmed.split('..').map((s) => s.trim());
    if (parts.length !== 2) {
      return { startDateStr: null, dueDateStr: null };
    }
    const [rawStart, rawDue] = parts;
    if (!isValidIsoDate(rawStart) || !isValidIsoDate(rawDue)) {
      return { startDateStr: null, dueDateStr: null };
    }
    if (rawStart > rawDue) {
      return { startDateStr: rawDue, dueDateStr: rawStart };
    }
    return { startDateStr: rawStart, dueDateStr: rawDue };
  }

  if (isValidIsoDate(trimmed)) {
    return { startDateStr: null, dueDateStr: trimmed };
  }

  return { startDateStr: null, dueDateStr: null };
}

export function formatDateRangeToken(
  startDateStr: string | null | undefined,
  dueDateStr: string | null | undefined,
  dateTrigger: string = '@'
): string {
  const start = isValidIsoDate(startDateStr) ? startDateStr.trim() : null;
  const due = isValidIsoDate(dueDateStr) ? dueDateStr.trim() : null;

  if (!start && !due) return '';
  if (!start && due) return `${dateTrigger}{${due}}`;
  if (start && !due) return `${dateTrigger}{${start}}`;

  if (start === due) {
    return `${dateTrigger}{${due}}`;
  }

  if (start > due) {
    return `${dateTrigger}{${due}..${start}}`;
  }

  return `${dateTrigger}{${start}..${due}}`;
}

export function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffIsoDays(fromIso: string, toIso: string): number {
  const [fy, fm, fd] = fromIso.split('-').map(Number);
  const [ty, tm, td] = toIso.split('-').map(Number);
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / 86400000);
}

export function addIsoDays(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const ny = utc.getUTCFullYear();
  const nm = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(utc.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function getDateUrgency(
  dueDateStr: string | null | undefined,
  isCompleted: boolean,
  todayIso: string = getLocalTodayIso()
): DateUrgency {
  if (!isValidIsoDate(dueDateStr)) return 'none';
  if (isCompleted) return 'completed';

  const diff = diffIsoDays(todayIso, dueDateStr);
  if (diff < 0) return 'overdue';
  if (diff <= 2) return 'due-soon';
  return 'normal';
}

export function formatShortDate(iso: string, currentYear?: number): string {
  const [y, m, d] = iso.split('-');
  if (currentYear !== undefined && Number(y) !== currentYear) {
    return `${y.slice(2)}-${m}-${d}`;
  }
  return `${m}-${d}`;
}

export function formatDateBadgeText(
  startDateStr: string | null | undefined,
  dueDateStr: string | null | undefined,
  currentYear: number = new Date().getFullYear(),
  locale: 'zh' | 'en' = 'zh'
): string | null {
  const start = isValidIsoDate(startDateStr) ? startDateStr : null;
  const due = isValidIsoDate(dueDateStr) ? dueDateStr : null;

  if (start && due && start !== due) {
    const startYear = Number(start.slice(0, 4));
    const dueYear = Number(due.slice(0, 4));
    const showYear = startYear !== currentYear || dueYear !== currentYear;
    return `${formatShortDate(start, showYear ? currentYear : undefined)} → ${formatShortDate(
      due,
      showYear ? currentYear : undefined
    )}`;
  }

  const single = due || start;
  if (!single) return null;
  const prefix = locale === 'en' ? 'Due' : '截止';
  return `${prefix} ${formatShortDate(single, currentYear)}`;
}

/**
 * Scans the first line of a task for metadata tokens while skipping inline code spans,
 * wikilinks ([[...]]), and markdown links ([...](...)).
 */
function scanFirstLine(
  line: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): {
  prioritySpans: TokenSpan[];
  dateSpans: TokenSpan[];
  tagSpans: TokenSpan[];
  blockIdStart: number;
  firstTrailingTagStart: number;
} {
  const prioritySpans: TokenSpan[] = [];
  const dateSpans: TokenSpan[] = [];
  const tagSpans: TokenSpan[] = [];

  const blockIdMatch = line.match(/\s+\^[a-zA-Z0-9-]+$/);
  const effectiveEnd = blockIdMatch ? blockIdMatch.index : line.length;

  let i = 0;
  const triggerPrefix = `${dateTrigger}{`;

  while (i < effectiveEnd) {
    const ch = line[i];

    // Skip inline code spans (`...` or ``...``)
    if (ch === '`') {
      let tickCount = 0;
      while (i + tickCount < effectiveEnd && line[i + tickCount] === '`') {
        tickCount++;
      }
      const closeIdx = line.indexOf('`'.repeat(tickCount), i + tickCount);
      if (closeIdx !== -1 && closeIdx < effectiveEnd) {
        i = closeIdx + tickCount;
        continue;
      }
      i += tickCount;
      continue;
    }

    // Skip wikilinks [[...]] and embed wikilinks ![[...]]
    if (ch === '[' && line[i + 1] === '[') {
      const closeIdx = line.indexOf(']]', i + 2);
      if (closeIdx !== -1 && closeIdx < effectiveEnd) {
        i = closeIdx + 2;
        continue;
      }
    }

    // Skip markdown links [text](url)
    if (ch === '[') {
      const closeBracket = line.indexOf('](', i + 1);
      if (closeBracket !== -1 && closeBracket < effectiveEnd) {
        const closeParen = line.indexOf(')', closeBracket + 2);
        if (closeParen !== -1 && closeParen < effectiveEnd) {
          i = closeParen + 1;
          continue;
        }
      }
    }

    const prevIsBoundary = i === 0 || /\s/.test(line[i - 1]);

    // Check date trigger @{...}
    if (prevIsBoundary && line.startsWith(triggerPrefix, i)) {
      const closeBrace = line.indexOf('}', i + triggerPrefix.length);
      if (closeBrace !== -1 && closeBrace < effectiveEnd) {
        const inner = line.slice(i + triggerPrefix.length, closeBrace);
        const parsed = parseDateRangeString(inner);
        if (parsed.startDateStr || parsed.dueDateStr) {
          dateSpans.push({
            start: i,
            end: closeBrace + 1,
            raw: line.slice(i, closeBrace + 1),
            value: inner.trim(),
          });
          i = closeBrace + 1;
          continue;
        }
      }
    }

    // Check hashtag (#P0..#P3 or ordinary #tag)
    if (prevIsBoundary && ch === '#') {
      let end = i + 1;
      while (end < effectiveEnd && !TAG_STOP_RE.test(line[end])) {
        end++;
      }
      // Allow nested tags with '/' or '-' for ordinary tags
      let tagEnd = end;
      while (
        tagEnd < effectiveEnd &&
        !/[\u2000-\u206F\u2E00-\u2E7F'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\\s\n\r]/.test(line[tagEnd])
      ) {
        tagEnd++;
      }
      const fullTag = line.slice(i, tagEnd);
      if (fullTag.length > 1) {
        const priority = normalizePriority(fullTag, priorities);
        if (priority) {
          prioritySpans.push({
            start: i,
            end: tagEnd,
            raw: fullTag,
            value: priority,
          });
        } else {
          tagSpans.push({
            start: i,
            end: tagEnd,
            raw: fullTag,
            value: fullTag,
          });
        }
        i = tagEnd;
        continue;
      }
    }

    i++;
  }

  // Locate where trailing ordinary tags begin (so new priority/date inserts nicely before them)
  let firstTrailingTagStart = effectiveEnd;
  const trailingText = line.slice(0, effectiveEnd).trimEnd();
  const trailingTagRe = /(?:^|\s)(#[^\s#]+)$/;
  let cursor = trailingText;
  while (cursor.length > 0) {
    const m = cursor.match(trailingTagRe);
    if (!m) break;
    const tagText = m[1];
    const tagStart = cursor.length - tagText.length;
    if (isPriorityTag(tagText, priorities)) break;
    // Ensure not inside code/link by checking balanced backticks/brackets before tagStart
    const prefix = cursor.slice(0, tagStart);
    const backticks = (prefix.match(/`/g) || []).length;
    if (backticks % 2 !== 0) break;
    firstTrailingTagStart = tagStart;
    cursor = prefix.trimEnd();
  }

  return {
    prioritySpans,
    dateSpans,
    tagSpans,
    blockIdStart: effectiveEnd,
    firstTrailingTagStart,
  };
}

function splitFirstLine(titleRaw: string): [string, string] {
  const idx = titleRaw.search(/\r?\n/);
  if (idx === -1) return [titleRaw, ''];
  return [titleRaw.slice(0, idx), titleRaw.slice(idx)];
}

// Only the first line contains task fields. Preserve indentation in nested Markdown.
export function taskBody(raw: string): string {
  return splitFirstLine(raw)[1].replace(/^\r?\n/, '');
}

function removeSpans(line: string, spans: TokenSpan[]): string {
  if (!spans.length) return line;
  const sorted = [...spans].sort((a, b) => b.start - a.start);
  let out = line;
  for (const span of sorted) {
    const before = out.slice(0, span.start);
    const after = out.slice(span.end);
    if (before.endsWith(' ') && after.startsWith(' ')) {
      out = before + after.slice(1);
    } else if (before.endsWith(' ') && after === '') {
      out = before.trimEnd();
    } else if (before === '' && after.startsWith(' ')) {
      out = after.trimStart();
    } else {
      out = before + after;
    }
  }
  return out.replace(/[ \t]{2,}/g, ' ').trim();
}

function insertTokenAt(line: string, index: number, token: string): string {
  const before = line.slice(0, index).trimEnd();
  const after = line.slice(index).trimStart();
  const parts = [before, token, after].filter((p) => p.length > 0);
  return parts.join(' ');
}

export function extractPriorityFromRawTitle(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): PriorityLevel | null {
  const [firstLine] = splitFirstLine(titleRaw);
  const { prioritySpans } = scanFirstLine(firstLine, dateTrigger, priorities);
  if (!prioritySpans.length) return null;
  return prioritySpans[0].value;
}

export function extractDateRangeFromRawTitle(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): ParsedDateRange {
  const [firstLine] = splitFirstLine(titleRaw);
  const { dateSpans } = scanFirstLine(firstLine, dateTrigger, priorities);
  if (!dateSpans.length) return { startDateStr: null, dueDateStr: null };
  return parseDateRangeString(dateSpans[0].value);
}

export function setPriorityInRawTitle(
  titleRaw: string,
  priority: PriorityLevel | null,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const [firstLine, rest] = splitFirstLine(titleRaw);
  const { prioritySpans, dateSpans, blockIdStart, firstTrailingTagStart } = scanFirstLine(
    firstLine,
    dateTrigger,
    priorities
  );

  const canonicalPriority = priority
    ? normalizePriority(priority, priorities) || sanitizePriorityId(priority)
    : null;
  let nextFirstLine: string;

  if (!canonicalPriority) {
    nextFirstLine = removeSpans(firstLine, prioritySpans);
  } else if (prioritySpans.length > 0) {
    // Replace first priority span in place and remove any duplicates
    const [first, ...duplicates] = prioritySpans;
    const withoutDupes = removeSpans(firstLine, duplicates);
    nextFirstLine =
      withoutDupes.slice(0, first.start) + `#${canonicalPriority}` + withoutDupes.slice(first.end);
  } else {
    // Insert right before date token, or before trailing ordinary tags, or before blockId
    const insertIdx =
      dateSpans.length > 0 ? dateSpans[0].start : Math.min(firstTrailingTagStart, blockIdStart);
    nextFirstLine = insertTokenAt(firstLine, insertIdx, `#${canonicalPriority}`);
  }

  return nextFirstLine + rest;
}

export function setDateRangeInRawTitle(
  titleRaw: string,
  startDateStr: string | null,
  dueDateStr: string | null,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const [firstLine, rest] = splitFirstLine(titleRaw);
  const { prioritySpans, dateSpans, blockIdStart, firstTrailingTagStart } = scanFirstLine(
    firstLine,
    dateTrigger,
    priorities
  );

  const formatted = formatDateRangeToken(startDateStr, dueDateStr, dateTrigger);
  let nextFirstLine: string;

  if (!formatted) {
    nextFirstLine = removeSpans(firstLine, dateSpans);
  } else if (dateSpans.length > 0) {
    const [first, ...duplicates] = dateSpans;
    const withoutDupes = removeSpans(firstLine, duplicates);
    nextFirstLine = withoutDupes.slice(0, first.start) + formatted + withoutDupes.slice(first.end);
  } else {
    // Insert right after priority span if present, else before trailing ordinary tags / blockId
    const insertIdx =
      prioritySpans.length > 0
        ? prioritySpans[0].end
        : Math.min(firstTrailingTagStart, blockIdStart);
    nextFirstLine = insertTokenAt(firstLine, insertIdx, formatted);
  }

  return nextFirstLine + rest;
}

export function normalizeOrdinaryTag(
  raw: string | null | undefined,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[\u2000-\u206F\u2E00-\u2E7F'!"#$%&()*+,.:;<=>?@^`{|}~[\]\\\s\n\r]/g, '');
  if (!cleaned) return null;
  if (isPriorityTag(cleaned, priorities)) return null;
  return `#${cleaned}`;
}

export function extractOrdinaryTagsFromRawTitle(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string[] {
  const [firstLine] = splitFirstLine(titleRaw);
  const { tagSpans } = scanFirstLine(firstLine, dateTrigger, priorities);
  const seen = new Set<string>();
  const result: string[] = [];
  for (const span of tagSpans) {
    const key = span.value.toLocaleLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(span.value);
    }
  }
  return result;
}

export function addTagToRawTitle(
  titleRaw: string,
  rawTag: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const tag = normalizeOrdinaryTag(rawTag, priorities);
  if (!tag) return titleRaw;

  const [firstLine, rest] = splitFirstLine(titleRaw);
  const { tagSpans, blockIdStart } = scanFirstLine(firstLine, dateTrigger, priorities);
  const lower = tag.toLocaleLowerCase();
  if (tagSpans.some((s) => s.value.toLocaleLowerCase() === lower)) {
    return titleRaw;
  }

  const nextFirstLine = insertTokenAt(firstLine, blockIdStart, tag);
  return nextFirstLine + rest;
}

export function removeTagFromRawTitle(
  titleRaw: string,
  rawTag: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const tag = normalizeOrdinaryTag(rawTag, priorities);
  if (!tag) return titleRaw;

  const [firstLine, rest] = splitFirstLine(titleRaw);
  const { tagSpans } = scanFirstLine(firstLine, dateTrigger, priorities);
  const lower = tag.toLocaleLowerCase();
  const toRemove = tagSpans.filter((s) => s.value.toLocaleLowerCase() === lower);
  if (!toRemove.length) return titleRaw;

  return removeSpans(firstLine, toRemove) + rest;
}

export function setTagsInRawTitle(
  titleRaw: string,
  nextTags: string[],
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const normalizedTarget: string[] = [];
  const targetLowerSet = new Set<string>();
  for (const raw of nextTags) {
    const norm = normalizeOrdinaryTag(raw, priorities);
    if (!norm) continue;
    const lower = norm.toLocaleLowerCase();
    if (!targetLowerSet.has(lower)) {
      targetLowerSet.add(lower);
      normalizedTarget.push(norm);
    }
  }

  const [firstLine, rest] = splitFirstLine(titleRaw);
  const { tagSpans } = scanFirstLine(firstLine, dateTrigger, priorities);

  // Remove tags no longer desired
  const toRemove = tagSpans.filter((s) => !targetLowerSet.has(s.value.toLocaleLowerCase()));
  let current = removeSpans(firstLine, toRemove) + rest;

  // Append newly added tags
  for (const tag of normalizedTarget) {
    current = addTagToRawTitle(current, tag, dateTrigger, priorities);
  }

  return current;
}

export function stripStructuredMetadataFromFirstLine(
  titleRaw: string,
  dateTrigger: string = '@',
  stripTags: boolean = false,
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const [firstLine] = splitFirstLine(titleRaw);
  const { prioritySpans, dateSpans, tagSpans } = scanFirstLine(firstLine, dateTrigger, priorities);
  const spans = stripTags
    ? [...prioritySpans, ...dateSpans, ...tagSpans]
    : [...prioritySpans, ...dateSpans];
  return removeSpans(firstLine, spans)
    .replace(/\s+\^[a-zA-Z0-9-]+$/, '')
    .trim();
}

export function stripAllMetadataForDisplay(
  titleRaw: string,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  const stripped = stripStructuredMetadataFromFirstLine(titleRaw, dateTrigger, true, priorities);
  const { baseLine } = splitCanvasLinkFromLine(stripped);
  return baseLine
    .replace(/!?\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/!?\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!?\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export function updateTaskRawTitle(
  titleRaw: string,
  updates: TaskMetadataUpdate,
  dateTrigger: string = '@',
  priorities: readonly PriorityConfigItem[] = DEFAULT_PRIORITY_LEVELS
): string {
  let result = titleRaw;
  if (updates.body !== undefined) {
    const [head] = splitFirstLine(titleRaw);
    result = updates.body.trim() ? head + '\n' + updates.body : head;
  }

  if (updates.titleFirstLine !== undefined) {
    const [firstLine, rest] = splitFirstLine(result);
    const existingPriority = extractPriorityFromRawTitle(firstLine, dateTrigger, priorities);
    const existingDates = extractDateRangeFromRawTitle(firstLine, dateTrigger, priorities);
    const existingTags = extractOrdinaryTagsFromRawTitle(firstLine, dateTrigger, priorities);
    const blockIdMatch = firstLine.match(/(\s+\^[a-zA-Z0-9-]+)$/);
    const blockIdSuffix = blockIdMatch ? blockIdMatch[1] : '';
    const existingCanvasSpan = findCanvasLinkSpan(firstLine);

    // Start from user-edited first line
    let rebuilt = updates.titleFirstLine.trim();
    if (existingCanvasSpan && !findCanvasLinkSpan(rebuilt)) {
      rebuilt = rebuilt ? `${rebuilt} ${existingCanvasSpan.raw}` : existingCanvasSpan.raw;
    }
    if (blockIdSuffix && !rebuilt.endsWith(blockIdSuffix.trim())) {
      rebuilt += blockIdSuffix;
    }

    const nextPriority = updates.priority !== undefined ? updates.priority : existingPriority;
    const nextStart =
      updates.startDateStr !== undefined ? updates.startDateStr : existingDates.startDateStr;
    const nextDue =
      updates.dueDateStr !== undefined ? updates.dueDateStr : existingDates.dueDateStr;

    rebuilt = setPriorityInRawTitle(rebuilt, nextPriority, dateTrigger, priorities);
    rebuilt = setDateRangeInRawTitle(rebuilt, nextStart, nextDue, dateTrigger, priorities);

    if (updates.tags !== undefined) {
      rebuilt = setTagsInRawTitle(rebuilt, updates.tags, dateTrigger, priorities);
    } else if (
      existingTags.length > 0 &&
      extractOrdinaryTagsFromRawTitle(rebuilt, dateTrigger, priorities).length === 0
    ) {
      // Preserve existing tags if caller stripped them before editing
      rebuilt = setTagsInRawTitle(rebuilt, existingTags, dateTrigger, priorities);
    }

    return rebuilt + rest;
  }

  if (updates.priority !== undefined) {
    result = setPriorityInRawTitle(result, updates.priority, dateTrigger, priorities);
  }

  if (updates.startDateStr !== undefined || updates.dueDateStr !== undefined) {
    const existing = extractDateRangeFromRawTitle(result, dateTrigger, priorities);
    const nextStart =
      updates.startDateStr !== undefined ? updates.startDateStr : existing.startDateStr;
    const nextDue = updates.dueDateStr !== undefined ? updates.dueDateStr : existing.dueDateStr;
    result = setDateRangeInRawTitle(result, nextStart, nextDue, dateTrigger, priorities);
  }

  if (updates.tags !== undefined) {
    result = setTagsInRawTitle(result, updates.tags, dateTrigger, priorities);
  }

  return result;
}

export function computeBoardProgress(
  items: Array<{ checked: boolean; dueDateStr?: string | null; isCompletedLane?: boolean }>,
  todayIso: string = getLocalTodayIso()
): BoardProgressStats {
  const total = items.length;
  let completed = 0;
  let dueSoon = 0;
  let overdue = 0;

  for (const item of items) {
    const isDone = item.checked || !!item.isCompletedLane;
    if (isDone) {
      completed++;
      continue;
    }
    const urgency = getDateUrgency(item.dueDateStr, false, todayIso);
    if (urgency === 'overdue') overdue++;
    else if (urgency === 'due-soon') dueSoon++;
  }

  const percent = total > 0 ? Math.round((completed / total) * 100) : 0;
  return { total, completed, percent, dueSoon, overdue };
}

export type ProgressFilter = 'done' | 'open' | 'overdue' | 'due-soon' | null;

export function matchesProgress(
  filter: ProgressFilter,
  done: boolean,
  due: string | null | undefined,
  today: string
) {
  if (!filter) return true;
  if (filter === 'open') return !done;
  if (filter === 'done') return done;
  return getDateUrgency(due, done, today) === filter;
}

export function readTaskFields(
  raw: string,
  trigger: string,
  levels: readonly PriorityConfigItem[]
) {
  return {
    priority: extractPriorityFromRawTitle(raw, trigger, levels),
    ...extractDateRangeFromRawTitle(raw, trigger, levels),
    tags: extractOrdinaryTagsFromRawTitle(raw, trigger, levels),
  };
}

export type SchedulePreset = 'today' | 'tomorrow' | 'week' | 'next';

export function scheduleRange(today: string, preset: SchedulePreset) {
  const sunday = addIsoDays(today, (7 - new Date(today + 'T00:00:00Z').getUTCDay()) % 7);
  if (preset === 'next')
    return { startDateStr: addIsoDays(sunday, 1), dueDateStr: addIsoDays(sunday, 7) };
  if (preset === 'week' && sunday !== today) return { startDateStr: today, dueDateStr: sunday };
  return { startDateStr: null, dueDateStr: preset === 'tomorrow' ? addIsoDays(today, 1) : today };
}

export function scheduleOptions(today: string, locale: 'zh' | 'en') {
  const year = today.slice(0, 4);
  const date = (iso: string) => (iso.startsWith(year) ? iso.slice(5).replace('-', '/') : iso);
  const labels =
    locale === 'zh'
      ? { today: '今天截止', tomorrow: '明天截止', week: '本周剩余', next: '下周' }
      : { today: 'Due today', tomorrow: 'Due tomorrow', week: 'Rest of week', next: 'Next week' };
  return (['today', 'tomorrow', 'week', 'next'] as const).map((preset) => {
    const range = scheduleRange(today, preset);
    const { startDateStr, dueDateStr } = range;
    const label =
      preset === 'week' && !startDateStr
        ? locale === 'zh'
          ? '本周截止'
          : 'Due this Sunday'
        : labels[preset];
    const dates = startDateStr ? date(startDateStr) + ' – ' + date(dueDateStr) : date(dueDateStr);
    return { preset, range, label: label + ' (' + dates + ')' };
  });
}
