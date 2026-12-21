import classcat from 'classcat';
import {
  JSX,
  memo,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'preact/compat';
import { Droppable, useNestedEntityPath } from 'src/dnd/components/Droppable';
import { DndManagerContext } from 'src/dnd/components/context';
import { useDragHandle } from 'src/dnd/managers/DragManager';
import {
  createOrOpenTaskCanvas,
  createOrOpenTaskDetailNote,
  getLinkedProjectCanvas,
  getLinkedTaskNote,
} from 'src/helpers/taskNoteService';
import { frontmatterKey } from 'src/parsers/common';

import { KanbanContext, SearchContext } from '../context';
import { c } from '../helpers';
import { EditState, EditingState, Item, isEditing } from '../types';
import { ItemCheckbox } from './ItemCheckbox';
import { ItemContent } from './ItemContent';
import { useItemMenu } from './ItemMenu';
import { ItemMenuButton } from './ItemMenuButton';
import { ItemMetadata } from './MetadataTable';
import { getItemClassModifiers } from './helpers';

export interface DraggableItemProps {
  item: Item;
  itemIndex: number;
  isStatic?: boolean;
  shouldMarkItemsComplete?: boolean;
}

export interface ItemInnerProps {
  item: Item;
  isStatic?: boolean;
  shouldMarkItemsComplete?: boolean;
  isMatch?: boolean;
  searchQuery?: string;
}

const ItemInner = memo(function ItemInner({
  item,
  shouldMarkItemsComplete,
  isMatch,
  searchQuery,
  isStatic,
}: ItemInnerProps) {
  const { stateManager, boardModifiers, openTaskModal } = useContext(KanbanContext);
  const [editState, setEditState] = useState<EditState>(EditingState.cancel);

  const dndManager = useContext(DndManagerContext);

  useEffect(() => {
    const handler = () => {
      if (isEditing(editState)) setEditState(EditingState.cancel);
    };

    dndManager.dragManager.emitter.on('dragStart', handler);
    return () => {
      dndManager.dragManager.emitter.off('dragStart', handler);
    };
  }, [dndManager, editState]);

  useEffect(() => {
    if (item.data.forceEditMode) {
      setEditState({ x: 0, y: 0 });
    }
  }, [item.data.forceEditMode]);

  const path = useNestedEntityPath();

  const onOpenQuickEdit = useCallback(() => {
    if (openTaskModal && path.length >= 2) {
      openTaskModal({
        mode: 'edit',
        laneIndex: path[0],
        path,
        item,
      });
    } else {
      setEditState({ x: 0, y: 0 });
    }
  }, [openTaskModal, path, item, setEditState]);

  const hasLinkedNote = !isStatic && !!getLinkedTaskNote(stateManager, item);
  const linkedCanvas = !isStatic ? getLinkedProjectCanvas(stateManager, item.data.titleRaw) : null;
  const hasLinkedCanvas = !!linkedCanvas;
  const indicatorCount = (hasLinkedNote ? 1 : 0) + (hasLinkedCanvas ? 1 : 0);

  const onCreateOrOpenNote = useCallback(() => {
    if (path.length < 2) return;
    const laneTitle = stateManager.state?.children?.[path[0]]?.data.title;
    void createOrOpenTaskDetailNote({
      stateManager,
      boardModifiers,
      item,
      path,
      laneTitle,
    });
  }, [stateManager, boardModifiers, item, path]);

  const onCreateOrOpenCanvas = useCallback(() => {
    if (path.length < 2) return;
    const laneTitle = stateManager.state?.children?.[path[0]]?.data.title;
    void createOrOpenTaskCanvas({
      stateManager,
      boardModifiers,
      item,
      path,
      laneTitle,
    });
  }, [stateManager, boardModifiers, item, path]);

  const showItemMenu = useItemMenu({
    boardModifiers,
    item,
    setEditState: setEditState,
    openQuickEdit: onOpenQuickEdit,
    stateManager,
    path,
  });

  const onContextMenu: JSX.MouseEventHandler<HTMLDivElement> = useCallback(
    (e) => {
      if (isEditing(editState)) return;
      if (
        e.targetNode.instanceOf(HTMLAnchorElement) &&
        (e.targetNode.hasClass('internal-link') || e.targetNode.hasClass('external-link'))
      ) {
        return;
      }
      showItemMenu(e);
    },
    [showItemMenu, editState]
  );

  const onDoubleClick: JSX.MouseEventHandler<HTMLDivElement> = useCallback(
    (e) => {
      if (isStatic || isEditing(editState)) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest('a, input, button, details, .clickable-icon')
      ) {
        return;
      }
      if (e.shiftKey || !openTaskModal) {
        setEditState({ x: e.clientX, y: e.clientY });
      } else {
        onOpenQuickEdit();
      }
    },
    [isStatic, editState, openTaskModal, setEditState, onOpenQuickEdit]
  );

  const ignoreAttr = useMemo(() => {
    if (isEditing(editState)) {
      return {
        'data-ignore-drag': true,
      };
    }

    return {};
  }, [editState]);

  return (
    <div
      // eslint-disable-next-line react/no-unknown-property -- Preact uses native onDblClick event prop
      onDblClick={onDoubleClick}
      onContextMenu={onContextMenu}
      className={c('item-content-wrapper')}
      {...ignoreAttr}
    >
      <div
        className={classcat([
          c('item-title-wrapper'),
          {
            'kp-has-one-indicator': indicatorCount === 1,
            'kp-has-two-indicators': indicatorCount === 2,
          },
        ])}
        {...ignoreAttr}
      >
        <ItemCheckbox
          boardModifiers={boardModifiers}
          item={item}
          path={path}
          shouldMarkItemsComplete={shouldMarkItemsComplete}
          stateManager={stateManager}
        />
        <ItemContent
          item={item}
          searchQuery={isMatch ? searchQuery : undefined}
          setEditState={setEditState}
          editState={editState}
          isStatic={isStatic}
          onOpenQuickEdit={onOpenQuickEdit}
        />
        <ItemMenuButton
          editState={editState}
          setEditState={setEditState}
          showMenu={showItemMenu}
          onQuickEdit={onOpenQuickEdit}
          onCreateOrOpenNote={onCreateOrOpenNote}
          hasLinkedNote={hasLinkedNote}
          onCreateOrOpenCanvas={onCreateOrOpenCanvas}
          hasLinkedCanvas={hasLinkedCanvas}
        />
      </div>
      <ItemMetadata searchQuery={isMatch ? searchQuery : undefined} item={item} />
    </div>
  );
});

export const DraggableItem = memo(function DraggableItem(props: DraggableItemProps) {
  const elementRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const search = useContext(SearchContext);

  const { itemIndex, ...innerProps } = props;

  const bindHandle = useDragHandle(measureRef, measureRef);

  const isMatch = search?.query ? innerProps.item.data.titleSearch.includes(search.query) : false;
  const classModifiers: string[] = getItemClassModifiers(innerProps.item);

  return (
    <div
      ref={(el) => {
        measureRef.current = el;
        bindHandle(el);
      }}
      data-item-id={props.item.id}
      className={c('item-wrapper')}
    >
      <div
        ref={elementRef}
        className={classcat([
          c('item'),
          ...classModifiers,
          {
            'is-completed': innerProps.item.data.checked,
            [`kp-has-priority-${innerProps.item.data.metadata.priority?.toLowerCase()}`]:
              !!innerProps.item.data.metadata.priority,
          },
        ])}
      >
        {props.isStatic ? (
          <ItemInner
            {...innerProps}
            isMatch={isMatch}
            searchQuery={search?.query}
            isStatic={true}
          />
        ) : (
          <Droppable
            elementRef={elementRef}
            measureRef={measureRef}
            id={props.item.id}
            index={itemIndex}
            data={props.item}
          >
            <ItemInner {...innerProps} isMatch={isMatch} searchQuery={search?.query} />
          </Droppable>
        )}
      </div>
    </div>
  );
});

interface ItemsProps {
  isStatic?: boolean;
  items: Item[];
  shouldMarkItemsComplete: boolean;
}

export const Items = memo(function Items({ isStatic, items, shouldMarkItemsComplete }: ItemsProps) {
  const search = useContext(SearchContext);
  const { view } = useContext(KanbanContext);
  const boardView = view.useViewState(frontmatterKey);

  return (
    <>
      {items.map((item, i) => {
        return search?.isFiltering && !search.items.has(item) ? null : (
          <DraggableItem
            key={boardView + item.id}
            item={item}
            itemIndex={i}
            shouldMarkItemsComplete={shouldMarkItemsComplete}
            isStatic={isStatic}
          />
        );
      })}
    </>
  );
});
