export type CanvasLayoutDirection = 'right' | 'down';

export interface CanvasNode {
  id: string;
  type: 'text' | 'file' | 'link' | 'group';
  text?: string;
  file?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color?: string;
  [key: string]: unknown;
}

export interface CanvasEdge {
  id: string;
  fromNode: string;
  fromSide?: 'top' | 'right' | 'bottom' | 'left';
  toNode: string;
  toSide?: 'top' | 'right' | 'bottom' | 'left';
  toEnd?: 'none' | 'arrow';
  color?: string;
  label?: string;
  [key: string]: unknown;
}

export interface CanvasDocument {
  [key: string]: unknown;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
}

export interface OutlineTreeNode {
  text: string;
  children: OutlineTreeNode[];
}

export interface CanvasLinkSpan {
  start: number;
  end: number;
  raw: string;
  target: string;
  isStandalone: boolean;
  standaloneAlias: string | null;
}

const STANDALONE_CANVAS_WIKI_RE = /^\[\[([^\]|]+\.canvas)(?:\|([^\]]+))?\]\]$/i;
const STANDALONE_CANVAS_MD_RE = /^\[([^\]]+)\]\(([^)]+\.canvas)\)$/i;
const INLINE_CANVAS_LINK_RE =
  /\[\[([^\]|]+\.canvas)(?:\|([^\]]+))?\]\]|\[([^\]]+)\]\(([^)]+\.canvas)\)/gi;

function splitFirstLine(content: string): [string, string] {
  const idx = content.search(/\r?\n/);
  if (idx === -1) return [content, ''];
  return [content.slice(0, idx), content.slice(idx)];
}

function safeDecodeUri(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function findInlineCodeRanges(line: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const re = /`+[^`]*`+/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    ranges.push([m.index, m.index + m[0].length]);
  }
  return ranges;
}

function isInsideRanges(idx: number, ranges: Array<[number, number]>): boolean {
  return ranges.some(([start, end]) => idx >= start && idx < end);
}

function removeSpanFromLine(line: string, start: number, end: number): string {
  const before = line.slice(0, start);
  const after = line.slice(end);
  if (!before.trim()) return after.trimStart();
  if (!after.trim()) return before.trimEnd();
  return `${before.trimEnd()} ${after.trimStart()}`;
}

/**
 * Finds the last .canvas WikiLink or Markdown link on a single line (ignoring inline code spans).
 * Works whether the link is at line end (project notes) or before #priority/@{date}/#tags (tasks).
 */
export function findCanvasLinkSpan(firstLine: string): CanvasLinkSpan | null {
  const trimmed = firstLine.trim();
  if (!trimmed) return null;

  const standaloneWiki = trimmed.match(STANDALONE_CANVAS_WIKI_RE);
  if (standaloneWiki) {
    const target = standaloneWiki[1].trim();
    const alias =
      standaloneWiki[2]?.trim() ||
      (target.split('/').pop() || target).replace(/\.canvas$/i, '').trim();
    const start = firstLine.indexOf(trimmed);
    return {
      start,
      end: start + trimmed.length,
      raw: trimmed,
      target,
      isStandalone: true,
      standaloneAlias: alias,
    };
  }

  const standaloneMd = trimmed.match(STANDALONE_CANVAS_MD_RE);
  if (standaloneMd && !/^https?:\/\//i.test(standaloneMd[2].trim())) {
    const start = firstLine.indexOf(trimmed);
    return {
      start,
      end: start + trimmed.length,
      raw: trimmed,
      target: safeDecodeUri(standaloneMd[2].trim()),
      isStandalone: true,
      standaloneAlias: standaloneMd[1].trim(),
    };
  }

  const codeRanges = findInlineCodeRanges(firstLine);
  INLINE_CANVAS_LINK_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  let lastValid: CanvasLinkSpan | null = null;
  while ((match = INLINE_CANVAS_LINK_RE.exec(firstLine)) !== null) {
    if (firstLine[match.index - 1] === '!' || isInsideRanges(match.index, codeRanges)) continue;
    if (match[1]) {
      lastValid = {
        start: match.index,
        end: match.index + match[0].length,
        raw: match[0],
        target: match[1].trim(),
        isStandalone: false,
        standaloneAlias: null,
      };
    } else if (match[4] && !/^https?:\/\//i.test(match[4].trim())) {
      lastValid = {
        start: match.index,
        end: match.index + match[0].length,
        raw: match[0],
        target: safeDecodeUri(match[4].trim()),
        isStandalone: false,
        standaloneAlias: null,
      };
    }
  }
  return lastValid;
}

export function stripTrailingCanvasLink(firstLine: string): {
  rest: string;
  target: string | null;
  isStandalone: boolean;
  standaloneAlias: string | null;
} {
  const span = findCanvasLinkSpan(firstLine);
  if (!span) {
    return { rest: firstLine.trim(), target: null, isStandalone: false, standaloneAlias: null };
  }
  if (span.isStandalone) {
    return {
      rest: '',
      target: span.target,
      isStandalone: true,
      standaloneAlias: span.standaloneAlias,
    };
  }
  return {
    rest: removeSpanFromLine(firstLine, span.start, span.end).trim(),
    target: span.target,
    isStandalone: false,
    standaloneAlias: null,
  };
}

export function extractCanvasLinkTarget(content: string): string | null {
  const [firstLine] = splitFirstLine(content);
  return findCanvasLinkSpan(firstLine)?.target ?? null;
}

export function attachCanvasLinkToNote(content: string, markdownLink: string): string {
  const [firstLine, restLines] = splitFirstLine(content);
  const parsed = stripTrailingCanvasLink(firstLine);
  const link = markdownLink.trim();
  if (!link) return content;

  if (parsed.isStandalone) {
    return [parsed.standaloneAlias, link].filter(Boolean).join(' ') + restLines;
  }

  const base = parsed.rest.trim();
  const nextFirst = base ? `${base} ${link}` : link;
  return nextFirst + restLines;
}

export function detachCanvasLinkFromNote(
  content: string,
  matchesTarget?: (target: string) => boolean
): string {
  const [firstLine, restLines] = splitFirstLine(content);
  const span = findCanvasLinkSpan(firstLine);
  if (!span) return content;
  if (matchesTarget && !matchesTarget(span.target)) return content;

  if (span.isStandalone) {
    return (span.standaloneAlias || '') + restLines;
  }

  return removeSpanFromLine(firstLine, span.start, span.end) + restLines;
}

export function stripCanvasLinkForDisplay(content: string): string {
  const [firstLine, restLines] = splitFirstLine(content);
  const parsed = stripTrailingCanvasLink(firstLine);
  if (!parsed.target) return content.trim();
  if (parsed.isStandalone) {
    return ((parsed.standaloneAlias || '') + restLines).trim();
  }
  return (parsed.rest + restLines).trim();
}

/**
 * Parses a project note into an outline tree:
 * - Line 1 (stripped of any trailing .canvas link) becomes the root node.
 * - Indented or top-level Markdown bullet lines below line 1 become child branches.
 * - Plain non-bullet continuation lines stay attached to their current node's text.
 */
export function parseNoteOutlineTree(content: string): OutlineTreeNode | null {
  const cleaned = stripCanvasLinkForDisplay(content);
  if (!cleaned) return null;

  const lines = cleaned.split(/\r?\n/);
  const rootText = lines[0].trim();
  if (!rootText) return null;

  const root: OutlineTreeNode = { text: rootText, children: [] };
  const stack: Array<{ indent: number; node: OutlineTreeNode }> = [{ indent: -1, node: root }];

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i];
    if (!rawLine.trim()) continue;

    const expanded = rawLine.replace(/\t/g, '  ');
    const bulletMatch = expanded.match(/^( *)(?:[-*+]|\d+\.)\s+(.*)$/);
    if (bulletMatch) {
      const indent = bulletMatch[1].length;
      const itemText = bulletMatch[2].trim();
      if (!itemText) continue;

      while (stack.length > 1 && stack[stack.length - 1].indent >= indent) {
        stack.pop();
      }
      const child: OutlineTreeNode = { text: itemText, children: [] };
      stack[stack.length - 1].node.children.push(child);
      stack.push({ indent, node: child });
    } else {
      // Plain continuation line belongs to the most recent node
      const current = stack[stack.length - 1].node;
      current.text = `${current.text}\n${rawLine.trim()}`;
    }
  }

  return root;
}

function visualLineLength(str: string): number {
  let len = 0;
  for (const ch of str) {
    // Wide CJK / full-width glyphs take ~1.8x ASCII width
    len += ch.charCodeAt(0) > 255 ? 1.85 : 1;
  }
  return len;
}

function estimateNodeSize(text: string, depth: number): { width: number; height: number } {
  const plain = text
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
  const lines = plain.split(/\r?\n/);
  const maxLineLen = lines.reduce((acc, l) => Math.max(acc, visualLineLength(l)), 0);

  const width =
    depth === 0
      ? Math.round(Math.max(220, Math.min(320, maxLineLen * 9 + 48)))
      : Math.round(Math.max(200, Math.min(300, maxLineLen * 8.5 + 44)));

  const charsPerLine = Math.max(14, Math.floor((width - 36) / 8.5));
  let totalWrappedLines = 0;
  for (const l of lines) {
    totalWrappedLines += Math.max(1, Math.ceil(Math.max(1, visualLineLength(l)) / charsPerLine));
  }

  const height = Math.round(Math.max(60, Math.min(280, totalWrappedLines * 24 + 34)));
  return { width, height };
}

function createIdAllocator(existingIds: Iterable<string> = []): () => string {
  const used = new Set<string>(existingIds);
  let seq = 1;
  return () => {
    for (let guard = 0; guard < 1_000_000; guard++) {
      // Deterministic 16-char lowercase hex compatible with Obsidian JSON Canvas 1.0
      const hashA = ((seq * 2654435761) >>> 0).toString(16).padStart(8, '0');
      const hashB = (((seq ^ 0x9e3779b9) * 2246822519) >>> 0).toString(16).padStart(8, '0');
      const candidate = (hashA + hashB).slice(0, 16);
      seq++;
      if (!used.has(candidate)) {
        used.add(candidate);
        return candidate;
      }
    }
    return String(seq++).padStart(16, '0');
  };
}

interface MeasuredNode {
  text: string;
  depth: number;
  width: number;
  height: number;
  subtreeWidth: number;
  subtreeHeight: number;
  children: MeasuredNode[];
}

const RIGHT_GAP_X = 88;
const RIGHT_GAP_Y = 24;
const DOWN_GAP_X = 32;
const DOWN_GAP_Y = 76;

function measureTree(
  tree: OutlineTreeNode,
  direction: CanvasLayoutDirection,
  depth: number
): MeasuredNode {
  const { width, height } = estimateNodeSize(tree.text, depth);
  const children = tree.children.map((c) => measureTree(c, direction, depth + 1));

  if (children.length === 0) {
    return {
      text: tree.text,
      depth,
      width,
      height,
      subtreeWidth: width,
      subtreeHeight: height,
      children,
    };
  }

  if (direction === 'right') {
    const childrenHeight =
      children.reduce((sum, c) => sum + c.subtreeHeight, 0) + RIGHT_GAP_Y * (children.length - 1);
    const maxChildWidth = children.reduce((max, c) => Math.max(max, c.subtreeWidth), 0);
    return {
      text: tree.text,
      depth,
      width,
      height,
      subtreeWidth: width + RIGHT_GAP_X + maxChildWidth,
      subtreeHeight: Math.max(height, childrenHeight),
      children,
    };
  }

  // direction === 'down'
  const childrenWidth =
    children.reduce((sum, c) => sum + c.subtreeWidth, 0) + DOWN_GAP_X * (children.length - 1);
  const maxChildHeight = children.reduce((max, c) => Math.max(max, c.subtreeHeight), 0);
  return {
    text: tree.text,
    depth,
    width,
    height,
    subtreeWidth: Math.max(width, childrenWidth),
    subtreeHeight: height + DOWN_GAP_Y + maxChildHeight,
    children,
  };
}

function emitMeasuredTree(params: {
  measured: MeasuredNode;
  direction: CanvasLayoutDirection;
  originX: number;
  originY: number;
  allocId: () => string;
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  parentId?: string;
}): { id: string; width: number; height: number } {
  const { measured, direction, originX, originY, allocId, nodes, edges, parentId } = params;
  const id = allocId();

  let x = originX;
  let y = originY;

  if (direction === 'right') {
    y = Math.round(originY + (measured.subtreeHeight - measured.height) / 2);
  } else {
    x = Math.round(originX + (measured.subtreeWidth - measured.width) / 2);
  }

  const node: CanvasNode = {
    id,
    type: 'text',
    text: measured.text,
    x,
    y,
    width: measured.width,
    height: measured.height,
  };
  if (measured.depth === 0) {
    node.color = '6';
  }
  nodes.push(node);

  if (parentId) {
    edges.push({
      id: allocId(),
      fromNode: parentId,
      fromSide: direction === 'right' ? 'right' : 'bottom',
      toNode: id,
      toSide: direction === 'right' ? 'left' : 'top',
      toEnd: 'arrow',
    });
  }

  if (measured.children.length > 0) {
    if (direction === 'right') {
      const childrenTotalH =
        measured.children.reduce((s, c) => s + c.subtreeHeight, 0) +
        RIGHT_GAP_Y * (measured.children.length - 1);
      let cursorY = Math.round(originY + (measured.subtreeHeight - childrenTotalH) / 2);
      const childX = x + measured.width + RIGHT_GAP_X;

      for (const child of measured.children) {
        emitMeasuredTree({
          measured: child,
          direction,
          originX: childX,
          originY: cursorY,
          allocId,
          nodes,
          edges,
          parentId: id,
        });
        cursorY += child.subtreeHeight + RIGHT_GAP_Y;
      }
    } else {
      const childrenTotalW =
        measured.children.reduce((s, c) => s + c.subtreeWidth, 0) +
        DOWN_GAP_X * (measured.children.length - 1);
      let cursorX = Math.round(originX + (measured.subtreeWidth - childrenTotalW) / 2);
      const childY = y + measured.height + DOWN_GAP_Y;

      for (const child of measured.children) {
        emitMeasuredTree({
          measured: child,
          direction,
          originX: cursorX,
          originY: childY,
          allocId,
          nodes,
          edges,
          parentId: id,
        });
        cursorX += child.subtreeWidth + DOWN_GAP_X;
      }
    }
  }

  return { id, width: measured.subtreeWidth, height: measured.subtreeHeight };
}

export function buildProjectIdeasCanvas(
  projectTitle: string,
  noteContents: readonly string[],
  direction: CanvasLayoutDirection = 'right'
): CanvasDocument {
  const children: OutlineTreeNode[] = [];
  for (const content of noteContents) {
    const parsed = parseNoteOutlineTree(content);
    if (parsed) children.push(parsed);
  }

  const root: OutlineTreeNode = {
    text: projectTitle.trim() || 'Project Notes',
    children,
  };

  const measured = measureTree(root, direction, 0);
  const nodes: CanvasNode[] = [];
  const edges: CanvasEdge[] = [];
  const allocId = createIdAllocator();

  emitMeasuredTree({
    measured,
    direction,
    originX: 0,
    originY: 0,
    allocId,
    nodes,
    edges,
  });

  return { nodes, edges };
}

// Match complete outlines one-to-one. A child, file node or unrelated text
// elsewhere on the canvas cannot stand in for a project note.
function normalizeNodeText(text: string): string {
  return text
    .normalize('NFC')
    .trim()
    .replace(/\[\[([^\]|]+)\|([^\]]+)\]\]/g, '$2')
    .replace(/\[\[([^\]]+)\]\]/g, (_, path: string) => path.split('/').pop().replace(/\.md$/i, ''))
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
}

export function appendMissingNotesToCanvas(
  existingCanvas: CanvasDocument,
  noteContents: readonly string[],
  direction: CanvasLayoutDirection = 'right',
  projectTitle?: string,
  includeAmbiguous = false
) {
  const existingNodes = [...existingCanvas.nodes];
  const existingEdges = [...existingCanvas.edges];
  const usedIds = new Set<string>();
  const nodes = new Map(existingNodes.map((n) => [n.id, n]));
  const children = new Map<string, string[]>();
  const incoming = new Set<string>();
  for (const edge of existingEdges) {
    const list = children.get(edge.fromNode) || [];
    list.push(edge.toNode);
    children.set(edge.fromNode, list);
    incoming.add(edge.toNode);
    usedIds.add(edge.id);
  }
  const roots = existingNodes.filter(
    (n) =>
      n.type === 'text' &&
      (projectTitle ? n.text === projectTitle : n.color === '6') &&
      !incoming.has(n.id)
  );
  const root = roots.length === 1 ? roots[0] : null;
  if (!root)
    return {
      canvas: existingCanvas,
      addedCount: 0,
      skippedCount: 0,
      conflicts: [] as string[],
      missingRoot: true,
    };

  // Intern subtrees locally. Never persist plugin IDs. Hand-drawn cross-links
  // and cycles are allowed; a changed outline requires a user decision.
  const signatures = new Map<string, number>();
  function signature(text: string, branches: number[]) {
    const key = JSON.stringify([normalizeNodeText(text), branches.sort((a, b) => a - b)]);
    if (!signatures.has(key)) signatures.set(key, signatures.size + 1);
    return signatures.get(key);
  }
  const cache = new Map<string, number>();
  function nodeKey(id: string, depth = 0): number {
    if (cache.has(id)) return cache.get(id);
    const node = nodes.get(id);
    if (!node || node.type !== 'text' || depth > 256) return 0;
    cache.set(id, 0);
    const key = signature(
      node.text,
      (children.get(id) || []).map((child) => nodeKey(child, depth + 1))
    );
    cache.set(id, key);
    return key;
  }
  function treeKey(tree: OutlineTreeNode): number {
    return signature(tree.text, tree.children.map(treeKey));
  }
  const counts = new Map<number, number>();
  const headings = new Map<string, number>();
  const heading = (text: string) => normalizeNodeText(text).split(/\r?\n/, 1)[0];
  for (const id of new Set(children.get(root.id) || [])) {
    const node = nodes.get(id);
    if (node?.type !== 'text') continue;
    const title = heading(node.text);
    const key = nodeKey(id);
    headings.set(title, (headings.get(title) || 0) + 1);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const missingTrees: OutlineTreeNode[] = [];
  let skippedCount = 0;
  for (const content of noteContents) {
    const tree = parseNoteOutlineTree(content);
    if (!tree) continue;
    const key = treeKey(tree);
    if (!counts.get(key)) {
      missingTrees.push(tree);
      continue;
    }
    counts.set(key, counts.get(key) - 1);
    const title = heading(tree.text);
    headings.set(title, headings.get(title) - 1);
    skippedCount++;
  }
  const conflicts: string[] = [];
  const additions = missingTrees.filter((tree) => {
    const title = heading(tree.text);
    if (!headings.get(title)) return true;
    conflicts.push(title);
    return includeAmbiguous;
  });

  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const node of existingNodes) {
    if (typeof node.id === 'string') usedIds.add(node.id);
    if (typeof node.x === 'number' && typeof node.width === 'number') {
      maxX = Math.max(maxX, node.x + node.width);
    }
    if (typeof node.y === 'number' && typeof node.height === 'number') {
      maxY = Math.max(maxY, node.y + node.height);
    }
  }

  const allocId = createIdAllocator(usedIds);
  let cursorX =
    direction === 'down' ? Math.round(maxX + 96) : Math.round(root.x + root.width + RIGHT_GAP_X);
  let cursorY =
    direction === 'down' ? Math.round(root.y + root.height + DOWN_GAP_Y) : Math.round(maxY + 80);

  for (const tree of additions) {
    const measured = measureTree(tree, direction, 1);
    emitMeasuredTree({
      measured,
      direction,
      originX: cursorX,
      originY: cursorY,
      allocId,
      nodes: existingNodes,
      edges: existingEdges,
      parentId: root.id,
    });

    if (direction === 'right') {
      cursorY += measured.subtreeHeight + 32;
    } else {
      cursorX += measured.subtreeWidth + 48;
    }
  }

  return {
    canvas: { ...existingCanvas, nodes: existingNodes, edges: existingEdges },
    addedCount: additions.length,
    skippedCount,
    conflicts,
    missingRoot: false,
  };
}

export function serializeCanvasDocument(doc: CanvasDocument): string {
  return JSON.stringify(doc, null, 2) + '\n';
}

export function parseCanvasDocument(raw: string): CanvasDocument | null {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const { nodes = [], edges = [] } = parsed;
    if (!Array.isArray(nodes) || !Array.isArray(edges)) return null;
    const ids = new Set<string>();
    for (const node of nodes) {
      if (
        !node ||
        typeof node.id !== 'string' ||
        !node.id ||
        ids.has(node.id) ||
        ![node.x, node.y, node.width, node.height].every(Number.isFinite) ||
        node.width <= 0 ||
        node.height <= 0 ||
        !['text', 'group', 'link', 'file'].includes(node.type) ||
        (node.type === 'text' && typeof node.text !== 'string') ||
        (node.type === 'file' && typeof node.file !== 'string') ||
        (node.type === 'link' && typeof node.url !== 'string')
      )
        return null;
      ids.add(node.id);
    }
    const edgeIds = new Set<string>();
    for (const edge of edges) {
      if (
        !edge ||
        typeof edge.id !== 'string' ||
        !edge.id ||
        ids.has(edge.id) ||
        edgeIds.has(edge.id) ||
        !ids.has(edge.fromNode) ||
        !ids.has(edge.toNode)
      )
        return null;
      edgeIds.add(edge.id);
    }
    return { ...parsed, nodes, edges };
  } catch {
    return null;
  }
}
