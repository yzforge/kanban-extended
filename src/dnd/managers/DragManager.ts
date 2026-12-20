import EventEmitter from 'eventemitter3';
import { Notice } from 'obsidian';
import { bi } from 'src/lang/helpers';
import { RefObject, useCallback, useContext, useRef } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import { handleDragOrPaste } from 'src/components/Item/helpers';

import { DndManagerContext } from '../components/context';
import { Coordinates, Entity, Hitbox, Side } from '../types';
import { rafThrottle } from '../util/animation';
import { createHTMLDndEntity } from '../util/createHTMLDndEntity';
import {
  adjustHitboxForMovement,
  distanceBetween,
  getBestIntersect,
  getScrollIntersection,
} from '../util/hitbox';

export interface DragEventData {
  dragEntity?: Entity;
  dragEntityId?: string;
  dragEntityMargin?: Hitbox;
  dragOrigin?: Coordinates;
  dragOriginHitbox?: Hitbox;
  dragPosition?: Coordinates;
  primaryIntersection?: Entity;
  scrollIntersections?: [Entity, number][];
}

export interface ScrollEventData extends DragEventData {
  scrollEntity: Entity;
  scrollEntityId: string;
  scrollEntitySide: Side;
  scrollStrength: number;
}

function findIntersectingEntities(
  dragHitbox: Hitbox,
  hitboxes: Hitbox[],
  entities: Entity[]
): Entity[] {
  const [ax0, ay0, ax1, ay1] = dragHitbox;
  const hits: Entity[] = [];
  for (let i = 0; i < hitboxes.length; i++) {
    const [bx0, by0, bx1, by1] = hitboxes[i];
    if (ax0 <= bx1 && ax1 >= bx0 && ay0 <= by1 && ay1 >= by0) {
      hits.push(entities[i]);
    }
  }
  return hits;
}

export class DragManager {
  win: Window;
  emitter: EventEmitter;
  hitboxEntities: Map<string, Entity>;
  scrollEntities: Map<string, Entity>;

  dragEntity?: Entity;
  dragEntityId?: string;
  dragEntityMargin?: Hitbox;
  dragOrigin?: Coordinates;
  dragOriginHitbox?: Hitbox;
  dragPosition?: Coordinates;

  primaryIntersection?: Entity;
  scrollIntersection?: [Entity, number];

  isHTMLDragging: boolean = false;
  dragOverTimeout: number = 0;

  constructor(
    win: Window,
    emitter: EventEmitter,
    hitboxEntities: Map<string, Entity>,
    scrollEntities: Map<string, Entity>
  ) {
    this.win = win;
    this.hitboxEntities = hitboxEntities;
    this.scrollEntities = scrollEntities;
    this.emitter = emitter;
  }

  getDragEventData() {
    return {
      dragEntity: this.dragEntity,
      dragEntityId: this.dragEntityId,
      dragEntityMargin: this.dragEntityMargin,
      dragOrigin: this.dragOrigin,
      dragOriginHitbox: this.dragOriginHitbox,
      dragPosition: this.dragPosition,
      primaryIntersection: this.primaryIntersection,
      scrollIntersection: this.scrollIntersection,
    };
  }

  dragStart(e: PointerEvent, referenceElement?: HTMLElement) {
    const id =
      referenceElement?.dataset.hitboxid || (e.currentTarget as HTMLElement).dataset.hitboxid;

    if (!id) return;

    const styles = getComputedStyle(referenceElement || (e.currentTarget as HTMLElement));

    this.dragEntityId = id;
    this.dragOrigin = { x: e.pageX, y: e.pageY };
    this.dragPosition = { x: e.pageX, y: e.pageY };
    this.dragEntity = this.hitboxEntities.get(id);
    this.dragOriginHitbox = this.dragEntity?.getHitbox();
    this.dragEntityMargin = [
      parseFloat(styles.marginLeft) || 0,
      parseFloat(styles.marginTop) || 0,
      parseFloat(styles.marginRight) || 0,
      parseFloat(styles.marginBottom) || 0,
    ];

    this.emitter.emit('dragStart', this.getDragEventData());
  }

  dragStartHTML(e: DragEvent, viewId: string) {
    this.isHTMLDragging = true;
    const entity = createHTMLDndEntity(e.pageX, e.pageY, [], viewId, e.view);

    this.dragEntityId = entity.entityId;
    this.dragOrigin = { x: e.pageX, y: e.pageY };
    this.dragPosition = { x: e.pageX, y: e.pageY };
    this.dragEntity = entity;
    this.dragOriginHitbox = entity.getHitbox();
    this.dragEntityMargin = [0, 0, 0, 0];

    this.emitter.emit('dragStart', this.getDragEventData());
  }

  dragMove(e: PointerEvent) {
    this.dragPosition = { x: e.pageX, y: e.pageY };
    this.emitter.emit('dragMove', this.getDragEventData());
    this.calculateDragIntersect();
  }

  dragMoveHTML(e: DragEvent) {
    this.dragPosition = { x: e.pageX, y: e.pageY };
    this.emitter.emit('dragMove', this.getDragEventData());
    this.calculateDragIntersect();
  }

  dragEnd(cancel = false) {
    if (!cancel && !this.primaryIntersection && this.dragEntity?.getData().type === 'item') {
      new Notice(bi(
        '未移到有效落点。请将卡片拖到目标列的插入线处，或用卡片菜单移动。',
        'No drop target. Drop on an insertion line or move the card from its menu.'
      ), 3000);
    }
    if (cancel && this.primaryIntersection) {
      this.emitter.emit('dragLeave', this.getDragEventData(), this.primaryIntersection.entityId);
      this.primaryIntersection = undefined;
    }
    this.emitter.emit('dragEnd', this.getDragEventData());
    this.dragEntityMargin = undefined;
    this.dragEntity = undefined;
    this.dragEntityId = undefined;
    this.dragOrigin = undefined;
    this.dragOriginHitbox = undefined;
    this.dragPosition = undefined;
    this.scrollIntersection = undefined;
    this.primaryIntersection = undefined;
  }

  dragEndHTML(e: DragEvent, viewId: string, content: string[], isLeave?: boolean) {
    this.isHTMLDragging = false;
    if (!isLeave) {
      this.dragEntity = createHTMLDndEntity(e.pageX, e.pageY, content, viewId, e.view);
      this.emitter.emit('dragEnd', this.getDragEventData());
    }

    this.dragEntityMargin = undefined;
    this.dragEntity = undefined;
    this.dragEntityId = undefined;
    this.dragOrigin = undefined;
    this.dragOriginHitbox = undefined;
    this.dragPosition = undefined;
    this.scrollIntersection = undefined;
    this.primaryIntersection = undefined;

    if (isLeave) {
      this.emitter.emit('dragEnd', this.getDragEventData());
    }
  }

  onHTMLDragLeave(callback: () => void) {
    this.win.clearTimeout(this.dragOverTimeout);
    this.dragOverTimeout = this.win.setTimeout(callback, 351);
  }

  calculateDragIntersect() {
    if (!this.dragEntity || !this.dragPosition || !this.dragOrigin || !this.dragOriginHitbox) {
      return;
    }

    const { type, win } = this.dragEntity.getData();

    const hitboxEntities: Entity[] = [];
    const hitboxHitboxes: Hitbox[] = [];
    const scrollEntities: Entity[] = [];
    const scrollHitboxes: Hitbox[] = [];

    this.hitboxEntities.forEach((entity) => {
      const data = entity.getData();

      if (win === data.win && (data.accepts.includes(type) || data.acceptsSort?.includes(type))) {
        hitboxEntities.push(entity);
        hitboxHitboxes.push(entity.getHitbox());
      }
    });

    this.scrollEntities.forEach((entity) => {
      const data = entity.getData();

      if (win === data.win && data.accepts.includes(type)) {
        scrollEntities.push(entity);
        scrollHitboxes.push(entity.getHitbox());
      }
    });

    if (hitboxEntities.length === 0 && scrollEntities.length === 0) {
      return;
    }

    const dragHitbox = adjustHitboxForMovement(
      this.dragOriginHitbox,
      this.dragOrigin,
      this.dragPosition
    );

    const isScrolling = this.handleScrollIntersect(
      dragHitbox,
      this.dragEntity,
      scrollHitboxes,
      scrollEntities
    );

    if (!isScrolling) {
      this.handleHitboxIntersect(dragHitbox, this.dragEntity, hitboxHitboxes, hitboxEntities);
    }
  }

  handleScrollIntersect(
    dragHitbox: Hitbox,
    dragEntity: Entity,
    hitboxes: Hitbox[],
    hitboxEntities: Entity[]
  ) {
    const scrollHits: Entity[] = findIntersectingEntities(dragHitbox, hitboxes, hitboxEntities);

    const scrollIntersection = getScrollIntersection(scrollHits, dragHitbox, dragEntity);

    if (
      this.scrollIntersection &&
      (!scrollIntersection || scrollIntersection[0] !== this.scrollIntersection[0])
    ) {
      const [scrollEntity, scrollStrength] = this.scrollIntersection;
      const scrollEntityData = scrollEntity.getData();
      const scrollEntityId = scrollEntity.entityId;
      const scrollEntitySide = scrollEntityData.side;

      this.emitter.emit(
        'endDragScroll',
        {
          ...this.getDragEventData(),
          scrollEntity,
          scrollEntityId,
          scrollEntitySide,
          scrollStrength,
        },
        scrollEntityId
      );

      this.scrollIntersection = undefined;
    }

    if (
      scrollIntersection &&
      (!this.scrollIntersection || this.scrollIntersection[0] !== scrollIntersection[0])
    ) {
      const [scrollEntity, scrollStrength] = scrollIntersection;
      const scrollEntityData = scrollEntity.getData();
      const scrollEntityId = scrollEntity.entityId;
      const scrollEntitySide = scrollEntityData.side;

      this.emitter.emit(
        'beginDragScroll',
        {
          ...this.getDragEventData(),
          scrollEntity,
          scrollEntityId,
          scrollEntitySide,
          scrollStrength,
        },
        scrollEntityId
      );

      this.scrollIntersection = scrollIntersection;
    } else if (
      scrollIntersection &&
      this.scrollIntersection &&
      scrollIntersection[0] === this.scrollIntersection[0]
    ) {
      const [scrollEntity, scrollStrength] = scrollIntersection;
      const scrollEntityData = scrollEntity.getData();
      const scrollEntityId = scrollEntity.entityId;
      const scrollEntitySide = scrollEntityData.side;

      this.emitter.emit(
        'updateDragScroll',
        {
          ...this.getDragEventData(),
          scrollEntity,
          scrollEntityId,
          scrollEntitySide,
          scrollStrength,
        },
        scrollEntityId
      );

      this.scrollIntersection = scrollIntersection;
    }

    return !!scrollIntersection;
  }

  handleHitboxIntersect(
    dragHitbox: Hitbox,
    dragEntity: Entity,
    hitboxes: Hitbox[],
    hitboxEntities: Entity[]
  ) {
    const hits: Entity[] = findIntersectingEntities(dragHitbox, hitboxes, hitboxEntities);

    // A tall card can still overlap the last task when the pointer is already in the append area.
    const pointer = this.dragPosition;
    const tail =
      pointer &&
      dragEntity.getData().type === 'item' &&
      hits.find((entity) => {
        if (entity.getData().type !== 'placeholder') return false;
        const [left, top, right, bottom] = entity.getHitbox();
        return pointer.x >= left && pointer.x <= right && pointer.y >= top && pointer.y <= bottom;
      });
    const primaryIntersection = tail || getBestIntersect(hits, dragHitbox, dragEntity);

    if (this.primaryIntersection && this.primaryIntersection !== primaryIntersection) {
      this.emitter.emit('dragLeave', this.getDragEventData(), this.primaryIntersection.entityId);
      this.primaryIntersection = undefined;
    }

    if (primaryIntersection && this.primaryIntersection !== primaryIntersection) {
      this.emitter.emit(
        'dragEnter',
        {
          ...this.getDragEventData(),
          primaryIntersection,
        },
        primaryIntersection.entityId
      );
      this.primaryIntersection = primaryIntersection;
    }
  }
}

const cancelEvent = (e: TouchEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

export function useDragHandle(
  droppableElement: RefObject<HTMLElement | null>,
  handleElement: RefObject<HTMLElement | null>
) {
  const dndManager = useContext(DndManagerContext);
  const unbind = useRef(() => {});

  return useCallback((el: HTMLElement) => {
    handleElement.current = el;
    unbind.current();
    unbind.current = () => {};
    if (!el) return;

    const handle = el;
    let cancelActive: () => void;
    const onPointerDown = (e: PointerEvent) => {
      if (cancelActive || (!e.isPrimary && e.pointerType === 'touch')) return;
      if (e.defaultPrevented || !dndManager || !droppableElement.current) return;
      const droppable = droppableElement.current;

      let node = e.targetNode;
      while (node) {
        if (node.instanceOf(HTMLElement) && node.dataset.ignoreDrag) {
          return;
        }
        node = node.parentElement;
      }

      // We only care about left mouse / touch contact
      // https://developer.mozilla.org/en-US/docs/Web/API/Pointer_events#determining_button_states
      if (e.button !== 0 && e.buttons !== 1) {
        return;
      }

      const win = e.view;
      const isTouchEvent = ['pen', 'touch'].includes(e.pointerType);
      const pointerId = e.pointerId;

      if (!isTouchEvent) {
        e.stopPropagation();
        e.preventDefault();
      }

      const initialEvent = e;
      const initialPosition: Coordinates = {
        x: e.pageX,
        y: e.pageY,
      };

      let isDragging = false;
      let longPressTimeout = 0;

      if (isTouchEvent) {
        win.addEventListener('contextmenu', cancelEvent, true);

        longPressTimeout = win.setTimeout(() => {
          dndManager.dragManager.dragStart(initialEvent, droppable);
          isDragging = true;
          win.addEventListener('touchmove', cancelEvent, {
            passive: false,
          });
        }, 500);
      }

      const onMove = rafThrottle(win, (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        if (isTouchEvent) {
          if (!isDragging) {
            if (
              distanceBetween(initialPosition, {
                x: e.pageX,
                y: e.pageY,
              }) > 5
            ) {
              finish();
            }
          } else {
            dndManager.dragManager.dragMove(e);
          }
        } else {
          if (!isDragging) {
            if (
              distanceBetween(initialPosition, {
                x: e.pageX,
                y: e.pageY,
              }) > 5
            ) {
              dndManager.dragManager.dragStart(initialEvent, droppable);
              isDragging = true;
            }
          } else {
            dndManager.dragManager.dragMove(e);
          }
        }
      });

      const finish = (release?: PointerEvent) => {
        onMove.cancel();
        win.clearTimeout(longPressTimeout);
        win.removeEventListener('pointermove', onMove);
        win.removeEventListener('pointerup', onEnd);
        win.removeEventListener('pointercancel', onEnd);
        win.removeEventListener('keydown', onKey, true);
        win.removeEventListener('blur', onBlur);
        win.removeEventListener('contextmenu', cancelEvent, true);
        win.removeEventListener('touchmove', cancelEvent);
        cancelActive = undefined;
        if (!isDragging) return;
        isDragging = false;
        // A final pointermove may still be queued when the mouse is released.
        if (release) dndManager.dragManager.dragMove(release);
        dndManager.dragManager.dragEnd(!release);
      };
      const onEnd = (e: PointerEvent) => {
        if (e.pointerId === pointerId) finish(e.type === 'pointerup' ? e : undefined);
      };
      const onBlur = () => finish();
      const onKey = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          finish();
        }
      };
      cancelActive = onBlur;
      win.addEventListener('keydown', onKey, true);
      win.addEventListener('blur', onBlur);
      win.addEventListener('pointermove', onMove);
      win.addEventListener('pointerup', onEnd);
      win.addEventListener('pointercancel', onEnd);
    };

    const swallowTouchEvent = (e: TouchEvent) => {
      e.stopPropagation();
    };

    handle.addEventListener('pointerdown', onPointerDown);
    handle.addEventListener('touchstart', swallowTouchEvent);

    unbind.current = () => {
      handle.removeEventListener('pointerdown', onPointerDown);
      handle.removeEventListener('touchstart', swallowTouchEvent);
      if (!handle.isConnected) cancelActive?.();
    };
  }, []);
}

export function createHTMLDndHandlers(stateManager: StateManager) {
  const dndManager = useContext(DndManagerContext);
  const onDragOver = useCallback(
    (e: DragEvent) => {
      if (dndManager.dragManager.isHTMLDragging) {
        e.preventDefault();
        dndManager.dragManager.dragMoveHTML(e);
      } else {
        dndManager.dragManager.dragStartHTML(e, stateManager.getAView().id);
      }

      dndManager.dragManager.onHTMLDragLeave(() => {
        dndManager.dragManager.dragEndHTML(e, stateManager.getAView().id, [], true);
      });
    },
    [dndManager, stateManager]
  );

  const onDrop = useCallback(
    async (e: DragEvent) => {
      dndManager.dragManager.dragEndHTML(
        e,
        stateManager.getAView().id,
        await handleDragOrPaste(stateManager, e, activeWindow as Window & typeof globalThis),
        false
      );
    },
    [dndManager, stateManager]
  );

  return {
    onDragOver,
    onDrop,
  };
}
