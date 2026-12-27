import update from 'immutability-helper';
import { Content, List, Parent, Root } from 'mdast';
import { ListItem } from 'mdast-util-from-markdown/lib';
import { toString } from 'mdast-util-to-string';
import { stringifyYaml } from 'obsidian';
import { KanbanSettings } from 'src/Settings';
import { StateManager } from 'src/StateManager';
import { generateInstanceId } from 'src/components/helpers';
import {
  Board,
  BoardTemplate,
  Item,
  ItemData,
  ItemTemplate,
  Lane,
  LaneTemplate,
  ProjectNote,
} from 'src/components/types';
import { laneTitleWithMaxItems } from 'src/helpers';
import { normalizePriority, parseDateRangeString } from 'src/helpers/taskMetadata';
import { defaultSort } from 'src/helpers/util';
import { bi, t } from 'src/lang/helpers';
import { visit } from 'unist-util-visit';

import { archiveString, completeString, settingsToCodeblock } from '../common';
import { DateNode, FileNode, TimeNode, ValueNode } from '../extensions/types';
import {
  ContentBoundary,
  getNextOfType,
  getNodeContentBoundary,
  getPrevSibling,
  getStringFromBoundary,
} from '../helpers/ast';
import { hydrateItem, preprocessTitle } from '../helpers/hydrateBoard';
import { extractInlineFields, taskFields } from '../helpers/inlineMetadata';
import {
  addBlockId,
  bodyIndentOf,
  dedentNewLines,
  defaultBodyIndent,
  executeDeletion,
  indentNewLines,
  markRangeForDeletion,
  parseLaneTitle,
  removeBlockId,
  replaceBrs,
  replaceNewLines,
} from '../helpers/parser';
import { parseFragment } from '../parseMarkdown';

interface TaskItem extends ListItem {
  checkChar?: string;
}

export function listItemToItemData(
  stateManager: StateManager,
  md: string,
  item: TaskItem,
  indent?: string
) {
  const moveTags = stateManager.getSetting('move-tags');
  const moveDates = stateManager.getSetting('move-dates');
  const priorityLevels = stateManager.getPriorityLevels();

  const startNode = item.children.first();
  const endNode = item.children.last();

  // A Setext underline can turn the first paragraph into a heading. Read
  // the outer marker from its own source position, independently of the AST
  // child type. Never remove a second checkbox belonging to the title.
  const offset = item.position.start.offset;
  const end = endNode?.position.end.offset ?? item.position.end.offset;
  const marker = /^(?:[-*+]|\d+[.)])[ \t]+\[([^\]\n])\](?:[ \t]+|(?=\n|$))/.exec(
    md.slice(offset, end)
  );
  const checkChar = marker?.[1] ?? (item.checked ? item.checkChar || ' ' : ' ');
  const start = marker
    ? offset + marker[0].length
    : startNode?.type === 'paragraph'
      ? getNodeContentBoundary(startNode).start
      : (startNode?.position.start.offset ?? end);
  const itemBoundary: ContentBoundary = { start, end };
  let itemContent = getStringFromBoundary(md, itemBoundary);

  const bodyIndent = indent ?? bodyIndentOf(itemContent);
  const original = itemContent;
  // Only HTML line breaks represent legacy card separators. Leave literal
  // <br> inside code untouched and keep offsets relative to the source AST.
  const breaks: number[] = [];
  if (itemContent.includes('<br>')) {
    visit(item, 'html', (node) => {
      if (node.value === '<br>') breaks.push(node.position.start.offset - start);
    });
  }
  for (const offset of breaks.reverse()) {
    itemContent = itemContent.slice(0, offset) + '\n' + itemContent.slice(offset + 4);
  }
  const firstLine = itemContent.split(/\r?\n/, 1)[0];
  const blockId = firstLine.trimEnd().match(/\s+\^([a-zA-Z0-9-]+)$/)?.[1];
  let title = removeBlockId(firstLine.trimEnd());
  let titleSearch = '';

  visit(
    item,
    ['text', 'wikilink', 'embedWikilink', 'image', 'inlineCode', 'code', 'hashtag'],
    (node: any, i, parent) => {
      if (node.type === 'hashtag') {
        if (!parent.children.first()?.value?.startsWith('```')) {
          titleSearch += ' #' + node.value;
        }
      } else {
        titleSearch += node.value || node.alt || '';
      }
    }
  );

  const titleRaw = dedentNewLines(title + itemContent.slice(firstLine.length), bodyIndent);
  // Preserve source spellings that cannot be reconstructed from the editable
  // text, e.g. lazy continuations, legacy breaks and Markdown hard breaks.
  const keepSource =
    breaks.length ||
    firstLine.trimEnd() !== firstLine ||
    (original.includes('\n') &&
      (!bodyIndent ||
        original
          .split('\n')
          .slice(1)
          .some((line) => line && !line.trim())));
  const itemData: ItemData = {
    titleRaw,
    bodyIndent,
    sourceContent: keepSource ? original : undefined,
    blockId,
    title: '',
    titleSearch,
    titleSearchRaw: titleSearch,
    metadata: {
      dateStr: undefined,
      date: undefined,
      startDateStr: null,
      dueDateStr: null,
      startDate: null,
      dueDate: null,
      priority: null,
      time: undefined,
      timeStr: undefined,
      tags: [],
      fileAccessor: undefined,
      file: undefined,
      fileMetadata: undefined,
      fileMetadataOrder: undefined,
    },
    checked: checkChar !== ' ',
    checkChar,
  };

  visit(
    item,
    (node) => {
      return node.type !== 'paragraph';
    },
    (node, i, parent) => {
      const genericNode = node as ValueNode;
      if (node.position?.end?.offset > start + title.length) return true;

      if (
        genericNode.type === 'hashtag' &&
        !(parent.children.first() as any)?.value?.startsWith('```')
      ) {
        const parsedPriority = normalizePriority(genericNode.value, priorityLevels);
        if (parsedPriority) {
          if (!itemData.metadata.priority) {
            itemData.metadata.priority = parsedPriority;
          }
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start,
            end: node.position.end.offset - itemBoundary.start,
          });
          return true;
        }

        if (!itemData.metadata.tags) {
          itemData.metadata.tags = [];
        }

        itemData.metadata.tags.push('#' + genericNode.value);

        if (moveTags) {
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start,
            end: node.position.end.offset - itemBoundary.start,
          });
        }
        return true;
      }

      if (genericNode.type === 'date' || genericNode.type === 'dateLink') {
        const rawDate = (genericNode as DateNode).date;
        itemData.metadata.dateStr = rawDate;
        const parsedRange = parseDateRangeString(rawDate);
        itemData.metadata.startDateStr = parsedRange.startDateStr;
        itemData.metadata.dueDateStr = parsedRange.dueDateStr;

        if (moveDates) {
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start,
            end: node.position.end.offset - itemBoundary.start,
          });
        }
        return true;
      }

      if (genericNode.type === 'time') {
        itemData.metadata.timeStr = (genericNode as TimeNode).time;
        if (moveDates) {
          title = markRangeForDeletion(title, {
            start: node.position.start.offset - itemBoundary.start,
            end: node.position.end.offset - itemBoundary.start,
          });
        }
        return true;
      }

      if (
        itemData.metadata.fileAccessor ||
        !['wikilink', 'link', 'embedWikilink', 'embedLink'].includes(genericNode.type)
      )
        return true;
      const fileNode = genericNode as FileNode;
      const accessor = fileNode.fileAccessor;
      if (!accessor || /\.canvas$/i.test(accessor.target)) return true;
      itemData.metadata.fileAccessor = accessor;
      if (genericNode.type === 'wikilink' || genericNode.type === 'link') {
        itemData.metadata.fileMetadata = fileNode.fileMetadata;
        itemData.metadata.fileMetadataOrder = fileNode.fileMetadataOrder;
      }
      return true;
    }
  );

  itemData.title = preprocessTitle(stateManager, executeDeletion(title)).trim();
  const inlineFields = extractInlineFields(itemData.title, true);

  if (inlineFields?.length) {
    const inlineMetadata = (itemData.metadata.inlineMetadata = inlineFields);

    const moveTaskData = stateManager.getSetting('move-task-metadata');
    const moveMetadata = stateManager.getSetting('inline-metadata-position') !== 'body';

    if (moveTaskData || moveMetadata) {
      let title = itemData.title;
      for (const item of [...inlineMetadata].reverse()) {
        const isTask = taskFields.has(item.key);

        if (isTask && !moveTaskData) continue;
        if (!isTask && !moveMetadata) continue;

        title = title.slice(0, item.start) + title.slice(item.end);
      }

      itemData.title = title;
    }
  }

  itemData.metadata.tags?.sort(defaultSort);

  return itemData;
}

const PIN_PREFIX = '📌 ';
const NOTES_HEADING_RE = /^(便签|备忘|项目便签|notes|note|memo|project notes)$/i;

function isArchiveLane(child: Content, children: Content[], currentIndex: number) {
  if (child.type !== 'heading') {
    return false;
  }

  const headingText = toString(child, { includeImageAlt: false }).trim();
  if (headingText !== t('Archive') && headingText !== 'Archive' && headingText !== '归档') {
    return false;
  }

  const prev = getPrevSibling(children, currentIndex);

  return prev && prev.type === 'thematicBreak';
}

function isNotesSection(child: Content, children: Content[], currentIndex: number) {
  if (child.type !== 'heading') {
    return false;
  }

  const headingText = toString(child, { includeImageAlt: false }).trim();
  if (!NOTES_HEADING_RE.test(headingText)) {
    return false;
  }

  const prev = getPrevSibling(children, currentIndex);

  return prev && prev.type === 'thematicBreak';
}

function listItemToProjectNote(md: string, item: ListItem): ProjectNote | null {
  const startNode = item.children.first();
  const endNode = item.children.last();
  if (!startNode || !endNode) return null;

  const start =
    startNode.type === 'paragraph'
      ? getNodeContentBoundary(startNode).start
      : startNode.position.start.offset;
  const end =
    endNode.type === 'paragraph'
      ? getNodeContentBoundary(endNode).end
      : endNode.position.end.offset;

  const raw = getStringFromBoundary(md, { start, end });
  const content = dedentNewLines(replaceBrs(raw))
    .replace(/^\[[ xX]\]\s+/, '')
    .trim();
  if (!content) return null;

  return {
    id: generateInstanceId(),
    content: content.startsWith(PIN_PREFIX) ? content.slice(PIN_PREFIX.length) : content,
    pinned: content.startsWith(PIN_PREFIX),
  };
}

export function astToUnhydratedBoard(
  stateManager: StateManager,
  settings: KanbanSettings,
  frontmatter: Record<string, any>,
  root: Root,
  md: string
): Board {
  const lanes: Lane[] = [];
  const archive: Item[] = [];
  const notes: ProjectNote[] = [];
  let notesHeading: string;
  let archiveHeading: string;
  root.children.forEach((child, index) => {
    if (child.type === 'heading') {
      const isArchive = isArchiveLane(child, root.children, index);
      const isNotes = !isArchive && isNotesSection(child, root.children, index);
      const headingBoundary = getNodeContentBoundary(child as Parent);
      const title = getStringFromBoundary(md, headingBoundary);

      let completionMarker: string;

      const list = getNextOfType(root.children, index, 'list', (child) => {
        if (child.type === 'heading') return false;

        if (child.type === 'paragraph') {
          const childStr = toString(child);

          if (childStr.startsWith('%% kanban:settings')) {
            return false;
          }

          if (childStr === 'Complete' || childStr === '完成') {
            completionMarker = md.slice(child.position.start.offset, child.position.end.offset);
            return true;
          }
        }

        return true;
      });

      if (isArchive) {
        archiveHeading = title;
        if (list) {
          archive.push(
            ...(list as List).children.map((listItem) => {
              return {
                ...ItemTemplate,
                id: generateInstanceId(),
                data: listItemToItemData(stateManager, md, listItem),
              };
            })
          );
        }

        return;
      }

      if (isNotes) {
        notesHeading = title;
        if (list) {
          (list as List).children.forEach((listItem) => {
            const note = listItemToProjectNote(md, listItem);
            if (note) notes.push(note);
          });
        }

        return;
      }

      if (!list) {
        lanes.push({
          ...LaneTemplate,
          children: [],
          id: generateInstanceId(),
          data: {
            ...parseLaneTitle(title),
            shouldMarkItemsComplete: !!completionMarker,
            completionMarker,
          },
        });
      } else {
        lanes.push({
          ...LaneTemplate,
          children: (list as List).children.map((listItem) => {
            const data = listItemToItemData(stateManager, md, listItem);
            return {
              ...ItemTemplate,
              id: generateInstanceId(),
              data,
            };
          }),
          id: generateInstanceId(),
          data: {
            ...parseLaneTitle(title),
            shouldMarkItemsComplete: !!completionMarker,
            completionMarker,
          },
        });
      }
    }
  });

  return {
    ...BoardTemplate,
    id: stateManager.file.path,
    children: lanes,
    data: {
      settings,
      frontmatter,
      archive,
      archiveHeading,
      notesHeading,
      notes,
      isSearching: false,
      errors: [],
    },
  };
}

function parseItemFragment(
  stateManager: StateManager,
  checkChar: string,
  content: string,
  indent: string
) {
  const md = '- [' + checkChar + '] ' + content;
  const ast = parseFragment(stateManager, md);
  return listItemToItemData(stateManager, md, (ast.children[0] as List).children[0], indent);
}

export function updateItemContent(stateManager: StateManager, oldItem: Item, newContent: string) {
  const { bodyIndent, sourceContent, checkChar, titleRaw } = oldItem.data;
  let indent = bodyIndent ?? defaultBodyIndent();
  let content = addBlockId(indentNewLines(newContent, indent), oldItem);
  // When only the first line changed, keep the original continuation
  // verbatim, including the spaces that mark a Markdown hard break.
  if (sourceContent && !sourceContent.includes('<br>')) {
    const sourceBreak = sourceContent.indexOf('\n');
    const oldBreak = titleRaw.indexOf('\n');
    const newBreak = newContent.indexOf('\n');
    if (
      sourceBreak >= 0 &&
      oldBreak >= 0 &&
      newBreak >= 0 &&
      titleRaw.slice(oldBreak) === newContent.slice(newBreak)
    ) {
      const suffix = sourceContent.slice(0, sourceBreak).trimEnd().length;
      content = content.split('\n', 1)[0] + sourceContent.slice(suffix);
      indent = bodyIndent;
    }
  }
  const itemData = parseItemFragment(stateManager, checkChar, content, indent);
  const newItem = update(oldItem, {
    data: {
      $set: itemData,
    },
  });

  try {
    hydrateItem(stateManager, newItem);
  } catch (e) {
    console.error(e);
  }

  return newItem;
}

export function newItem(
  stateManager: StateManager,
  newContent: string,
  checkChar: string,
  forceEdit?: boolean
) {
  const indent = defaultBodyIndent();
  const itemData = parseItemFragment(
    stateManager,
    checkChar,
    indentNewLines(newContent, indent),
    indent
  );
  itemData.forceEditMode = !!forceEdit;

  const newItem: Item = {
    ...ItemTemplate,
    id: generateInstanceId(),
    data: itemData,
  };

  try {
    hydrateItem(stateManager, newItem);
  } catch (e) {
    console.error(e);
  }

  return newItem;
}

export function reparseBoard(stateManager: StateManager, board: Board) {
  try {
    return update(board, {
      children: {
        $set: board.children.map((lane) => {
          return update(lane, {
            children: {
              $set: lane.children.map((item) => {
                const parsed = updateItemContent(stateManager, item, item.data.titleRaw);
                parsed.data.sourceContent = item.data.sourceContent;
                return parsed;
              }),
            },
          });
        }),
      },
    });
  } catch (e) {
    stateManager.setError(e);
    throw e;
  }
}

function itemToMd(item: Item) {
  const content =
    item.data.sourceContent ??
    addBlockId(indentNewLines(item.data.titleRaw, item.data.bodyIndent), item);
  return `- [${item.data.checkChar}] ${content}`;
}

function laneToMd(lane: Lane) {
  const lines: string[] = [];

  lines.push(`## ${replaceNewLines(laneTitleWithMaxItems(lane.data.title, lane.data.maxItems))}`);

  lines.push('');

  if (lane.data.shouldMarkItemsComplete) {
    lines.push(lane.data.completionMarker || completeString);
  }

  lane.children.forEach((item) => {
    lines.push(itemToMd(item));
  });

  lines.push('');
  lines.push('');
  lines.push('');

  return lines.join('\n');
}

function notesToMd(notes: ProjectNote[] | undefined, heading: string) {
  if (!notes?.length) return '';

  heading ||= bi('便签', 'Notes');
  const lines: string[] = [archiveString, '', `## ${heading}`, ''];

  notes.forEach((note) => {
    const trimmed = note.content.trim();
    if (trimmed) {
      lines.push('- ' + (note.pinned ? PIN_PREFIX : '') + indentNewLines(trimmed));
    }
  });

  lines.push('', '');
  return lines.join('\n');
}

function archiveToMd(archive: Item[], heading: string) {
  if (archive.length) {
    const lines: string[] = [archiveString, '', `## ${heading || t('Archive')}`, ''];

    archive.forEach((item) => {
      lines.push(itemToMd(item));
    });

    return lines.join('\n');
  }

  return '';
}

export function boardToMd(board: Board) {
  const lanes = board.children.reduce((md, lane) => {
    return md + laneToMd(lane);
  }, '');

  const frontmatter = ['---', '', stringifyYaml(board.data.frontmatter), '---', '', ''].join('\n');

  const markdown =
    frontmatter +
    lanes +
    notesToMd(board.data.notes, board.data.notesHeading) +
    archiveToMd(board.data.archive, board.data.archiveHeading) +
    settingsToCodeblock(board);
  return board.data.crlf ? markdown.replace(/\r?\n/g, '\r\n') : markdown;
}
