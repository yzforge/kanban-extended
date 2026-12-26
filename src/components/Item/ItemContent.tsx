import classcat from 'classcat';
import { memo } from 'preact/compat';
import { useCallback, useContext, useMemo, useRef } from 'preact/hooks';
import { useNestedEntityPath } from 'src/dnd/components/Droppable';
import { Path } from 'src/dnd/types';
import { toggleMarkdownCheckbox } from 'src/helpers/cardBody';
import {
  formatCardTitleForDisplay,
  formatDateBadgeText,
  getDateUrgency,
  getPriorityToneClass,
  getSemanticTagTone,
} from 'src/helpers/taskMetadata';
import {
  getLinkedProjectCanvas,
  getLinkedTaskNote,
  openExistingVaultFile,
} from 'src/helpers/taskNoteService';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { getTaskStatusDone, toggleTaskString } from 'src/parsers/helpers/inlineMetadata';

import { MarkdownEditor } from '../Editor/MarkdownEditor';
import { Icon } from '../Icon/Icon';
import {
  MarkdownClonedPreviewRenderer,
  MarkdownRenderer,
} from '../MarkdownRenderer/MarkdownRenderer';
import { KanbanContext, SearchContext } from '../context';
import { c, useGetDateColorFn, useGetTagColorFn } from '../helpers';
import { Item } from '../types';
import { CardBody } from './CardBody';
import { DateAndTime, RelativeDate } from './DateAndTime';
import { InlineMetadata } from './InlineMetadata';
import {
  constructDatePicker,
  constructMenuDatePickerOnChange,
  constructMenuTimePickerOnChange,
  constructTimePicker,
} from './helpers';
import { showFieldMenu } from './quickFields';
import type { useInlineCardEditor } from './useInlineCardEditor';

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
  inline: ReturnType<typeof useInlineCardEditor>;
  searchQuery?: string;
  showMetadata?: boolean;
  isStatic: boolean;
  onOpenQuickEdit?: () => void;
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
  inline,
  searchQuery,
  showMetadata = true,
  isStatic,
  onOpenQuickEdit,
}: ItemContentProps) {
  const { stateManager, filePath, boardModifiers } = useContext(KanbanContext);
  const getDateColor = useGetDateColorFn(stateManager);
  const pointerDownPosRef = useRef<{ x: number; y: number } | null>(null);
  const priorityLevels = stateManager.getPriorityLevels();

  const { onEditDate, onEditTime } = useDatePickers(item);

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

  const onCheckboxContainerClick = useCallback(
    (e: PointerEvent) => {
      const target = e.target as HTMLElement;

      if (
        isStatic ||
        !target.hasClass('task-list-item-checkbox') ||
        target.dataset.src ||
        target.closest('.markdown-embed') ||
        target.dataset.checkboxIndex !== '0'
      )
        return;
      const live = stateManager.findTask(item.id);
      if (!live || live.item.data.titleRaw !== item.data.titleRaw) return;
      // This handler belongs exclusively to the title renderer.
      const raw = live.item.data.titleRaw;
      const head = raw.split(/\r?\n/, 1)[0];
      const checked = toggleMarkdownCheckbox(head, 0, getTaskStatusDone(), (line) =>
        toggleTaskString(line, stateManager.file)
      );
      if (checked === head) return;
      boardModifiers.updateItem(
        live.path,
        stateManager.updateItemContent(live.item, checked + raw.slice(head.length))
      );
    },
    [isStatic, boardModifiers, stateManager, item]
  );

  const isInlineEditing = !isStatic && !!inline.editorProps;
  const linkedNote = !isStatic ? getLinkedTaskNote(stateManager, item) : null;
  const linkedCanvas = !isStatic ? getLinkedProjectCanvas(stateManager, item.data.titleRaw) : null;
  const primaryLinkedFile = linkedNote || linkedCanvas;
  const displayTitle = formatCardTitleForDisplay(item.data.title);
  const priority = item.data.metadata.priority;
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
      {isInlineEditing ? (
        <div
          ref={inline.clickOutsideRef}
          className={classcat([c('item-input-wrapper'), 'kp-inline-editor-wrap'])}
          data-ignore-drag={true}
        >
          <MarkdownEditor {...inline.editorProps} />
        </div>
      ) : (
        <>
          <div
            className={classcat([
              'kp-item-title-row',
              { 'has-linked-detail': !!primaryLinkedFile },
            ])}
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
          <CardBody item={item} searchQuery={searchQuery} isStatic={isStatic} />
        </>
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
