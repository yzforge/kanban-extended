import { showFieldMenu } from './quickFields';
import classcat from 'classcat';
import { EditorView } from '@codemirror/view';
import { memo } from 'preact/compat';
import {
  Dispatch,
  StateUpdater,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
} from 'preact/hooks';
import { StateManager } from 'src/StateManager';
import { useNestedEntityPath } from 'src/dnd/components/Droppable';
import { Path } from 'src/dnd/types';
import {
  formatCardTitleForDisplay,
  formatDateBadgeText,
  getDateUrgency,
  getPriorityToneClass,
  getSemanticTagTone,
  taskBody,
} from 'src/helpers/taskMetadata';
import {
  getLinkedProjectCanvas,
  getLinkedTaskNote,
  missingLinks,
  showAttachments,
  openExistingVaultFile,
} from 'src/helpers/taskNoteService';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { getTaskStatusDone, toggleTaskString } from 'src/parsers/helpers/inlineMetadata';

import { MarkdownEditor, allowNewLine } from '../Editor/MarkdownEditor';
import { Icon } from '../Icon/Icon';
import {
  MarkdownClonedPreviewRenderer,
  MarkdownRenderer,
} from '../MarkdownRenderer/MarkdownRenderer';
import { KanbanContext, SearchContext } from '../context';
import { c, useGetDateColorFn, useGetTagColorFn } from '../helpers';
import { EditState, EditingState, Item, isEditing } from '../types';
import { DateAndTime, RelativeDate } from './DateAndTime';
import { InlineMetadata } from './InlineMetadata';
import {
  constructDatePicker,
  constructMenuDatePickerOnChange,
  constructMenuTimePickerOnChange,
  constructTimePicker,
} from './helpers';

export function useDatePickers(item: Item, explicitPath?: Path) {
  const { stateManager, boardModifiers } = useContext(KanbanContext);
  const path = explicitPath || useNestedEntityPath();

  return useMemo(() => {
    const onEditDate = (e: MouseEvent) => {
      constructDatePicker(
        e.view,
        stateManager,
        { x: e.clientX, y: e.clientY },
        constructMenuDatePickerOnChange({
          stateManager,
          boardModifiers,
          item,
          hasDate: true,
          path,
        }),
        item.data.metadata.date?.toDate()
      );
    };

    const onEditTime = (e: MouseEvent) => {
      constructTimePicker(
        e.view, // Preact uses real events, so this is safe
        stateManager,
        { x: e.clientX, y: e.clientY },
        constructMenuTimePickerOnChange({
          stateManager,
          boardModifiers,
          item,
          hasTime: true,
          path,
        }),
        item.data.metadata.time
      );
    };

    return {
      onEditDate,
      onEditTime,
    };
  }, [boardModifiers, path, item, stateManager]);
}

export interface ItemContentProps {
  item: Item;
  setEditState: Dispatch<StateUpdater<EditState>>;
  searchQuery?: string;
  showMetadata?: boolean;
  editState: EditState;
  isStatic: boolean;
  onOpenQuickEdit?: () => void;
}

function checkCheckbox(stateManager: StateManager, title: string, checkboxIndex: number) {
  let count = 0;

  const lines = title.split(/\n\r?/g);
  const results: string[] = [];

  lines.forEach((line) => {
    if (count > checkboxIndex) {
      results.push(line);
      return;
    }

    const match = line.match(/^(\s*>)*(\s*[-+*]\s+?\[)([^\]])(\]\s+)/);

    if (match) {
      if (count === checkboxIndex) {
        const updates = toggleTaskString(line, stateManager.file);
        if (updates) {
          results.push(updates);
        } else {
          const check = match[3] === ' ' ? getTaskStatusDone() : ' ';
          const m1 = match[1] ?? '';
          const m2 = match[2] ?? '';
          const m4 = match[4] ?? '';
          results.push(m1 + m2 + check + m4 + line.slice(match[0].length));
        }
      } else {
        results.push(line);
      }
      count++;
      return;
    }

    results.push(line);
  });

  return results.join('\n');
}

export function Tags({
  tags,
  searchQuery,
  alwaysShow,
}: {
  tags?: string[];
  searchQuery?: string;
  alwaysShow?: boolean;
}) {
  const { stateManager } = useContext(KanbanContext);
  const getTagColor = useGetTagColorFn(stateManager);
  const search = useContext(SearchContext);
  const shouldShow = stateManager.useSetting('move-tags') || alwaysShow;

  if (!tags.length || !shouldShow) return null;

  return (
    <div className={c('item-tags')}>
      {tags.map((tag, i) => {
        const tagColor = getTagColor(tag);

        return (
          <a
            href={tag}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();

              const tagAction = stateManager.getSetting('tag-action');
              if (search && tagAction === 'kanban') {
                if (search.toggleTag) {
                  search.toggleTag(tag);
                } else {
                  search.search(tag, true);
                }
                return;
              }

              (stateManager.app as any).internalPlugins
                .getPluginById('global-search')
                .instance.openGlobalSearch(`tag:${tag}`);
            }}
            key={i}
            className={classcat([
              'tag',
              c('item-tag'),
              !tagColor && `kp-tag-tone-${getSemanticTagTone(tag)}`,
              {
                'is-search-match': !!searchQuery && tag.toLocaleLowerCase().contains(searchQuery),
              },
            ])}
            style={
              tagColor && {
                '--tag-color': tagColor.color,
                '--tag-background': tagColor.backgroundColor,
              }
            }
          >
            <span>{tag[0]}</span>
            {tag.slice(1)}
          </a>
        );
      })}
    </div>
  );
}

export const ItemContent = memo(function ItemContent({
  item,
  editState,
  setEditState,
  searchQuery,
  showMetadata = true,
  isStatic,
  onOpenQuickEdit,
}: ItemContentProps) {
  const { stateManager, filePath, boardModifiers } = useContext(KanbanContext);
  const getDateColor = useGetDateColorFn(stateManager);
  const titleRef = useRef<string | null>(null);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (editState === EditingState.complete) {
      if (titleRef.current !== null) {
        boardModifiers.updateItem(path, stateManager.updateItemContent(item, titleRef.current));
      }
      titleRef.current = null;
    } else if (editState === EditingState.cancel) {
      titleRef.current = null;
    }
  }, [editState, stateManager, item]);

  const path = useNestedEntityPath();
  const { onEditDate, onEditTime } = useDatePickers(item);
  const onEnter = useCallback(
    (cm: EditorView, mod: boolean, shift: boolean) => {
      if (!allowNewLine(stateManager, mod, shift)) {
        setEditState(EditingState.complete);
        return true;
      }
    },
    [stateManager]
  );

  const onWrapperClick = useCallback(
    (e: MouseEvent) => {
      if (e.targetNode.instanceOf(HTMLElement)) {
        if (e.targetNode.hasClass(c('item-metadata-date'))) {
          onEditDate(e);
        } else if (e.targetNode.hasClass(c('item-metadata-time'))) {
          onEditTime(e);
        }
      }
    },
    [onEditDate, onEditTime]
  );

  const onSubmit = useCallback(() => setEditState(EditingState.complete), []);

  const onEscape = useCallback(() => {
    setEditState(EditingState.cancel);
    return true;
  }, [item]);

  const onCheckboxContainerClick = useCallback(
    (e: PointerEvent) => {
      const target = e.target as HTMLElement;

      if (target.hasClass('task-list-item-checkbox')) {
        if (target.dataset.src) {
          return;
        }

        const checkboxIndex = parseInt(target.dataset.checkboxIndex, 10);
        const checked = checkCheckbox(stateManager, item.data.titleRaw, checkboxIndex);
        const updated = stateManager.updateItemContent(item, checked);

        boardModifiers.updateItem(path, updated);
      }
    },
    [path, boardModifiers, stateManager, item]
  );

  if (!isStatic && isEditing(editState)) {
    return (
      <div className={c('item-input-wrapper')}>
        <MarkdownEditor
          editState={editState}
          className={c('item-input')}
          onEnter={onEnter}
          onEscape={onEscape}
          onSubmit={onSubmit}
          value={item.data.titleRaw}
          onChange={(update) => {
            if (update.docChanged) {
              titleRef.current = update.state.doc.toString().trim();
            }
          }}
        />
      </div>
    );
  }

  const body = taskBody(item.data.titleRaw);
  const linkedNote = !isStatic ? getLinkedTaskNote(stateManager, item) : null;
  const linkedCanvas = !isStatic ? getLinkedProjectCanvas(stateManager, item.data.titleRaw) : null;
  const primaryLinkedFile = linkedNote || linkedCanvas;
  const missing = isStatic ? [] : missingLinks(stateManager, item, linkedNote, linkedCanvas);
  const displayTitle = formatCardTitleForDisplay(item.data.title, {
    unwrapStandaloneMdLink: !!linkedNote || !!missing.length,
  });
  const priority = item.data.metadata.priority;
  const priorityLevels = stateManager.getPriorityLevels();
  const priorityToneClass = getPriorityToneClass(priority, priorityLevels);
  const startDateStr = item.data.metadata.startDateStr;
  const dueDateStr = item.data.metadata.dueDateStr;
  const dateBadgeText = formatDateBadgeText(startDateStr, dueDateStr, undefined, getLocaleCode());
  const dateUrgency = getDateUrgency(dueDateStr, item.data.checked);
  const hasIsoDate = !!dateBadgeText;
  const tags = item.data.metadata.tags || [];
  const hasPills = !!priority || hasIsoDate || tags.length > 0;

  return (
    <div onClick={onWrapperClick} className={c('item-title')}>
      <div
        className={classcat(['kp-item-title-row', { 'has-linked-detail': !!primaryLinkedFile }])}
        onPointerDown={(e) => {
          if (!primaryLinkedFile || e.button !== 0) return;
          pointerDownPosRef.current = { x: e.clientX, y: e.clientY };
        }}
        onClick={(e) => {
          if (!primaryLinkedFile) return;
          const target = e.target as HTMLElement | null;
          if (target?.closest('a, button, input, .clickable-icon, .task-list-item-checkbox')) {
            return;
          }
          const start = pointerDownPosRef.current;
          pointerDownPosRef.current = null;
          if (start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 5) return;
          if (activeWindow.getSelection()?.toString()) return;
          e.stopPropagation();
          void openExistingVaultFile(stateManager, primaryLinkedFile);
        }}
      >
        {isStatic ? (
          <MarkdownClonedPreviewRenderer
            entityId={item.id}
            className={c('item-markdown')}
            markdownString={displayTitle}
            searchQuery={searchQuery}
            onPointerUp={onCheckboxContainerClick}
          />
        ) : (
          <MarkdownRenderer
            entityId={item.id}
            className={c('item-markdown')}
            markdownString={displayTitle}
            searchQuery={searchQuery}
            onPointerUp={onCheckboxContainerClick}
          />
        )}
      </div>
      {missing.length > 0 && (
        <button
          type="button"
          className="kp-file-warning"
          data-ignore-drag={true}
          title={missing.join(', ')}
          onClick={(e) => {
            e.stopPropagation();
            showAttachments({ stateManager, boardModifiers, item, path }, e);
          }}
        >
          {bi('修复失效链接', 'Repair link')}
        </button>
      )}
      {body.trim() && (
        <details className="kp-card-description" data-ignore-drag={true}>
          <summary aria-label={bi('展开或收起任务正文', 'Toggle task description')}>
            <span>{body.trim().split('\n', 1)[0]}</span>
            <span className="kp-collapse-label">{bi('收起正文', 'Collapse description')}</span>
          </summary>
          <div className="kp-description-text">{body}</div>
          {onOpenQuickEdit && !isStatic && (
            <button type="button" className="kp-preset-btn" onClick={onOpenQuickEdit}>
              {bi('编辑正文', 'Edit description')}
            </button>
          )}
        </details>
      )}
      {showMetadata && (
        <div className={c('item-metadata')}>
          {hasPills && (
            <div className="kp-card-pills">
              {priority && (
                <button
                  type="button"
                  data-ignore-drag={true}
                  className={classcat(['kp-pill', 'kp-priority-pill', priorityToneClass])}
                  onClick={(e) => {
                    if (!onOpenQuickEdit) return;
                    showFieldMenu(e, stateManager, item, 'priority', onOpenQuickEdit);
                  }}
                >
                  {priority}
                </button>
              )}
              {hasIsoDate && (
                <button
                  type="button"
                  data-ignore-drag={true}
                  className={classcat(['kp-pill', 'kp-date-pill', `is-${dateUrgency}`])}
                  aria-label={
                    dateUrgency === 'overdue'
                      ? bi('已逾期，点击修改日期', 'Overdue — click to edit dates')
                      : dateUrgency === 'due-soon'
                        ? bi(
                            '临期（2天内到期），点击修改日期',
                            'Due soon (within 2 days) — click to edit dates'
                          )
                        : bi('点击修改日期', 'Click to edit dates')
                  }
                  onClick={(e) => {
                    if (!onOpenQuickEdit) return;
                    showFieldMenu(e, stateManager, item, 'date', onOpenQuickEdit);
                  }}
                >
                  <Icon name="lucide-calendar" />
                  <span>{dateBadgeText}</span>
                </button>
              )}
              <Tags tags={tags} searchQuery={searchQuery} />
            </div>
          )}
          {!hasIsoDate && (
            <>
              <RelativeDate item={item} stateManager={stateManager} />
              <DateAndTime
                item={item}
                stateManager={stateManager}
                filePath={filePath}
                getDateColor={getDateColor}
              />
            </>
          )}
          <InlineMetadata item={item} stateManager={stateManager} />
        </div>
      )}
    </div>
  );
});
