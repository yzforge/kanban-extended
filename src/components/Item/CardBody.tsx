import classcat from 'classcat';
import { Notice } from 'obsidian';
import { memo, useCallback, useContext, useEffect, useMemo, useState } from 'preact/compat';
import type { Path } from 'src/dnd/types';
import {
  normalizeBodyForRender,
  summarizeCardBody,
  toggleBodyCheckbox,
} from 'src/helpers/cardBody';
import { localCheckboxes } from 'src/helpers/renderMarkdown';
import { taskBody } from 'src/helpers/taskMetadata';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { getTaskStatusDone, toggleTaskString } from 'src/parsers/helpers/inlineMetadata';

import { Icon } from '../Icon/Icon';
import {
  MarkdownClonedPreviewRenderer,
  MarkdownRenderer,
} from '../MarkdownRenderer/MarkdownRenderer';
import { KanbanContext } from '../context';
import { c } from '../helpers';
import { Item } from '../types';

export interface CardBodyProps {
  item: Item;
  searchQuery?: string;
  isStatic?: boolean;
  compact?: boolean;
}

export const CardBody = memo(function CardBody({
  item,
  searchQuery,
  isStatic = false,
  compact = false,
}: CardBodyProps) {
  const { stateManager, boardModifiers } = useContext(KanbanContext);
  const displaySetting = stateManager.useSetting('card-body-display') || 'expanded';
  const [isOpen, setIsOpen] = useState<boolean>(displaySetting !== 'collapsed');

  useEffect(() => {
    setIsOpen(displaySetting !== 'collapsed');
  }, [displaySetting]);

  const body = taskBody(item.data.titleRaw);
  const trimmedBody = body.trim();
  const locale = getLocaleCode();

  const summary = useMemo(
    () => (trimmedBody ? summarizeCardBody(body, locale) : null),
    [body, trimmedBody, locale]
  );

  const renderedMarkdown = useMemo(
    () => (trimmedBody ? normalizeBodyForRender(body) : ''),
    [body, trimmedBody]
  );

  const toggleCheckboxTarget = useCallback(
    (target: HTMLElement | null, e: Event) => {
      if (isStatic || !target || !target.classList.contains('task-list-item-checkbox')) {
        return;
      }
      if (target.dataset.src || target.closest('.markdown-embed')) {
        return;
      }

      const rawIdx = target.dataset.checkboxIndex;
      if (rawIdx === undefined) return;
      const checkboxIndex = parseInt(rawIdx, 10);
      if (Number.isNaN(checkboxIndex)) return;

      e.stopPropagation();
      const container = target.closest('.kp-card-body-markdown');
      const controls = container ? localCheckboxes(container) : [];
      const live = stateManager.findTask(item.id);
      if (
        !live ||
        live.item.data.titleRaw !== item.data.titleRaw ||
        controls.length !== summary?.subtasks.total ||
        controls[checkboxIndex] !== target
      ) {
        new Notice(
          bi(
            '无法定位子任务，请打开任务正文编辑。',
            'Cannot identify the subtask. Edit the task description.'
          )
        );
        return;
      }

      const updatedRaw = toggleBodyCheckbox(
        item.data.titleRaw,
        checkboxIndex,
        getTaskStatusDone(),
        (line) => toggleTaskString(line, stateManager.file)
      );
      if (updatedRaw === item.data.titleRaw) return;

      const updatedItem = stateManager.updateItemContent(live.item, updatedRaw);
      boardModifiers.updateItem(live.path, updatedItem);
    },
    [isStatic, item, summary, stateManager, boardModifiers]
  );

  const onPointerUp = useCallback(
    (e: PointerEvent) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      toggleCheckboxTarget(e.target as HTMLElement | null, e);
    },
    [toggleCheckboxTarget]
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return;
      const target = e.target as HTMLElement | null;
      if (target?.classList.contains('task-list-item-checkbox')) {
        e.preventDefault();
        toggleCheckboxTarget(target, e);
      }
    },
    [toggleCheckboxTarget]
  );

  if (!trimmedBody || !summary) return null;

  const { subtasks, hasImage, previewLine } = summary;
  const allSubtasksDone = subtasks.total > 0 && subtasks.completed === subtasks.total;
  const bodyEntityId = `${item.id}:body`;

  return (
    <div
      className={classcat([
        'kp-card-body',
        {
          'is-open': isOpen,
          'is-collapsed': !isOpen,
          'is-compact': compact,
        },
      ])}
      data-ignore-drag={true}
    >
      {isOpen ? (
        <>
          <div className="kp-card-body-content" onKeyDown={onKeyDown as any}>
            {isStatic ? (
              <MarkdownClonedPreviewRenderer
                entityId={bodyEntityId}
                className={classcat([c('item-markdown'), 'kp-card-body-markdown'])}
                markdownString={renderedMarkdown}
                searchQuery={searchQuery}
              />
            ) : (
              <MarkdownRenderer
                entityId={bodyEntityId}
                className={classcat([c('item-markdown'), 'kp-card-body-markdown'])}
                markdownString={renderedMarkdown}
                searchQuery={searchQuery}
                onPointerUp={onPointerUp as any}
              />
            )}
          </div>
          {!isStatic && (
            <div className="kp-card-body-footer">
              {subtasks.total > 0 && (
                <span
                  className={classcat(['kp-subtask-progress', { 'is-done': allSubtasksDone }])}
                  title={bi(
                    `子任务进度：${subtasks.completed}/${subtasks.total}`,
                    `Subtasks: ${subtasks.completed}/${subtasks.total}`
                  )}
                >
                  <Icon name="lucide-check-square" />
                  <span>
                    {subtasks.completed}/{subtasks.total}
                  </span>
                </span>
              )}
              <button
                type="button"
                className="kp-card-body-collapse-btn"
                aria-expanded="true"
                aria-label={bi('收起任务正文', 'Collapse card description')}
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
              >
                <Icon name="lucide-chevron-up" />
                <span>{bi('收起', 'Collapse')}</span>
              </button>
            </div>
          )}
        </>
      ) : (
        <button
          type="button"
          className="kp-card-body-toggle"
          aria-expanded="false"
          aria-label={bi('展开任务正文', 'Expand card description')}
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(true);
          }}
        >
          <Icon name="lucide-chevron-right" />
          {subtasks.total > 0 && (
            <span className={classcat(['kp-subtask-progress', { 'is-done': allSubtasksDone }])}>
              <Icon name="lucide-check-square" />
              <span>
                {subtasks.completed}/{subtasks.total}
              </span>
            </span>
          )}
          {hasImage && (
            <span className="kp-card-body-media-icon" aria-hidden="true">
              <Icon name="lucide-image" />
            </span>
          )}
          <span className="kp-card-body-preview-line">{previewLine}</span>
        </button>
      )}
    </div>
  );
});

export interface CardBodyBadgeProps {
  item: Item;
  path: Path;
}

export const CardBodyBadge = memo(function CardBodyBadge({ item, path }: CardBodyBadgeProps) {
  const { openTaskModal } = useContext(KanbanContext);
  const body = taskBody(item.data.titleRaw);
  const trimmed = body.trim();
  const locale = getLocaleCode();

  const summary = useMemo(
    () => (trimmed ? summarizeCardBody(body, locale) : null),
    [body, trimmed, locale]
  );

  if (!trimmed || !summary) return null;

  const { subtasks, hasImage, previewLine } = summary;
  const allDone = subtasks.total > 0 && subtasks.completed === subtasks.total;
  const tooltip =
    subtasks.total > 0
      ? bi(
          `子任务 ${subtasks.completed}/${subtasks.total} · 点击查看正文`,
          `Subtasks ${subtasks.completed}/${subtasks.total} · Click to view details`
        )
      : hasImage
        ? bi('包含图片或说明 · 点击查看', 'Includes image/notes · Click to view')
        : bi(`正文：${previewLine} · 点击查看`, `Notes: ${previewLine} · Click to view`);

  return (
    <button
      type="button"
      className={classcat([
        'kp-body-indicator-badge',
        {
          'has-subtasks': subtasks.total > 0,
          'is-done': allDone,
        },
      ])}
      aria-label={tooltip}
      onClick={(e) => {
        e.stopPropagation();
        openTaskModal?.({ mode: 'edit', item, path, laneIndex: path[0], focusTitle: false });
      }}
    >
      {subtasks.total > 0 ? (
        <>
          <Icon name="lucide-check-square" />
          <span>
            {subtasks.completed}/{subtasks.total}
          </span>
        </>
      ) : hasImage ? (
        <Icon name="lucide-image" />
      ) : (
        <Icon name="lucide-align-left" />
      )}
    </button>
  );
});
