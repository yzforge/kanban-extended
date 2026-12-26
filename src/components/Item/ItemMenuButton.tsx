import classcat from 'classcat';
import Preact from 'preact/compat';
import { Dispatch, StateUpdater } from 'preact/hooks';
import { bi, t } from 'src/lang/helpers';

import { Icon } from '../Icon/Icon';
import { c } from '../helpers';
import { EditState, EditingState, isEditing } from '../types';

interface ItemMenuButtonProps {
  editState: EditState;
  setEditState: Dispatch<StateUpdater<EditState>>;
  onSave: () => void;
  showMenu: (e: MouseEvent, internalLinkPath?: string) => void;
  onQuickEdit?: () => void;
  onCreateOrOpenNote?: () => void;
  hasLinkedNote?: boolean;
  onCreateOrOpenCanvas?: () => void;
  hasLinkedCanvas?: boolean;
}

export const ItemMenuButton = Preact.memo(function ItemMenuButton({
  editState,
  setEditState,
  onSave,
  showMenu,
  onQuickEdit,
  onCreateOrOpenNote,
  hasLinkedNote,
  onCreateOrOpenCanvas,
  hasLinkedCanvas,
}: ItemMenuButtonProps) {
  const ignoreAttr = Preact.useMemo(() => {
    if (editState) {
      return {
        'data-ignore-drag': true,
      };
    }

    return {};
  }, [editState]);

  const hasIndicators = !isEditing(editState) && (!!hasLinkedNote || !!hasLinkedCanvas);

  return (
    <div
      {...ignoreAttr}
      className={classcat([
        c('item-postfix-button-wrapper'),
        { 'has-linked-indicators': hasIndicators },
      ])}
    >
      {isEditing(editState) ? (
        <>
          <button
            type="button"
            data-ignore-drag={true}
            onPointerDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              onSave();
            }}
            className={`${c('item-postfix-button')} ${c('ignore-click-outside')} is-enabled clickable-icon`}
            aria-label={bi('保存卡片', 'Save card')}
          >
            <Icon name="lucide-check" />
          </button>
          <button
            type="button"
            data-ignore-drag={true}
            onPointerDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.stopPropagation();
              setEditState(EditingState.cancel);
            }}
            className={`${c('item-postfix-button')} ${c('ignore-click-outside')} is-enabled clickable-icon`}
            aria-label={t('Cancel')}
          >
            <Icon name="lucide-x" />
          </button>
        </>
      ) : (
        <>
          {onCreateOrOpenNote && (
            <button
              type="button"
              data-ignore-drag={true}
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                onCreateOrOpenNote();
              }}
              className={classcat([
                c('item-postfix-button'),
                'clickable-icon',
                { 'is-linked-indicator': !!hasLinkedNote },
              ])}
              aria-label={
                hasLinkedNote
                  ? bi('打开任务详情文档', 'Open task detail note')
                  : bi('创建任务详情文档 (.md)', 'Create task detail note (.md)')
              }
            >
              <Icon name={hasLinkedNote ? 'lucide-file-text' : 'lucide-file-plus-2'} />
            </button>
          )}
          {onCreateOrOpenCanvas && (
            <button
              type="button"
              data-ignore-drag={true}
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                onCreateOrOpenCanvas();
              }}
              className={classcat([
                c('item-postfix-button'),
                'is-canvas',
                'clickable-icon',
                { 'is-linked-indicator': !!hasLinkedCanvas },
              ])}
              aria-label={
                hasLinkedCanvas
                  ? bi('打开白板导图', 'Open canvas')
                  : bi('创建白板导图 (.canvas)', 'Create canvas (.canvas)')
              }
            >
              <Icon name="lucide-workflow" />
            </button>
          )}
          {onQuickEdit && (
            <button
              type="button"
              data-ignore-drag={true}
              onPointerDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                onQuickEdit();
              }}
              className={`${c('item-postfix-button')} clickable-icon`}
              aria-label={bi('编辑任务属性', 'Edit task properties')}
            >
              <Icon name="lucide-pencil" />
            </button>
          )}
          <button
            type="button"
            data-ignore-drag={true}
            onPointerDown={(e) => e.preventDefault()}
            onClick={showMenu as any}
            className={`${c('item-postfix-button')} clickable-icon`}
            aria-label={bi('更多操作与移动至状态列', 'More options and move to list')}
          >
            <Icon name="lucide-more-vertical" />
          </button>
        </>
      )}
    </div>
  );
});
