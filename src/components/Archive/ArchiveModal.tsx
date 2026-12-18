import classcat from 'classcat';
import { memo, useEffect, useMemo, useState } from 'preact/compat';
import { StateManager } from 'src/StateManager';
import {
  formatDateBadgeText,
  getPriorityToneClass,
  getSemanticTagTone,
  stripAllMetadataForDisplay,
} from 'src/helpers/taskMetadata';
import { bi, getLocaleCode } from 'src/lang/helpers';
import { defaultDateTrigger } from 'src/settingHelpers';

import { Icon } from '../Icon/Icon';
import { Board } from '../types';

export interface ArchiveModalProps {
  boardData: Board;
  stateManager: StateManager;
  onClose: () => void;
}

export const ArchiveModal = memo(function ArchiveModal({
  boardData,
  stateManager,
  onClose,
}: ArchiveModalProps) {
  const lanes = boardData.children;
  const archive = boardData.data.archive || [];
  const dateTrigger = (stateManager.getSetting('date-trigger') as string) || defaultDateTrigger;
  const priorityLevels = stateManager.getPriorityLevels();

  const defaultLaneIndex = useMemo(() => {
    if (!lanes.length) return 0;
    const completedIdx = lanes.findIndex(
      (l) => l.data.shouldMarkItemsComplete || /^(已完成|完成|done|completed)$/i.test(l.data.title.trim())
    );
    return completedIdx >= 0 ? completedIdx : lanes.length - 1;
  }, [lanes]);

  const [targetLaneIndex, setTargetLaneIndex] = useState<number>(defaultLaneIndex);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    activeWindow.addEventListener('keydown', onKeyDown, true);
    return () => activeWindow.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  const safeLaneIndex = Math.max(0, Math.min(targetLaneIndex, Math.max(0, lanes.length - 1)));

  return (
    <div
      className="kp-modal-backdrop"
      data-ignore-drag={true}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="kp-modal kp-archive-modal"
        role="dialog"
        aria-modal="true"
        aria-label={bi('已归档任务', 'Archived tasks')}
      >
        <div className="kp-modal-header">
          <div className="kp-archive-header-title">
            <Icon name="lucide-archive" />
            <h3 className="kp-modal-title">
              {bi(`已归档任务（${archive.length}）`, `Archived Tasks (${archive.length})`)}
            </h3>
          </div>
          <button
            type="button"
            className="kp-modal-close clickable-icon"
            aria-label={bi('关闭', 'Close')}
            onClick={onClose}
          >
            <Icon name="lucide-x" />
          </button>
        </div>

        <div className="kp-archive-toolbar">
          <div className="kp-archive-target-picker">
            <span className="kp-archive-label">{bi('还原至状态列:', 'Restore to list:')}</span>
            <select
              className="kp-archive-select dropdown"
              value={safeLaneIndex}
              disabled={lanes.length === 0}
              onChange={(e) => setTargetLaneIndex(Number((e.target as HTMLSelectElement).value))}
            >
              {lanes.map((lane, idx) => (
                <option key={lane.id} value={idx}>
                  {lane.data.title}
                </option>
              ))}
            </select>
          </div>

          {archive.length > 0 && (
            <div className="kp-archive-bulk-actions">
              <button
                type="button"
                className="kp-btn-secondary kp-btn-sm"
                disabled={lanes.length === 0}
                onClick={() => {
                  stateManager.restoreAllArchivedItems(safeLaneIndex);
                  onClose();
                }}
              >
                {bi('全部还原', 'Restore all')}
              </button>
              {confirmClear ? (
                <button
                  type="button"
                  className="kp-btn-danger kp-btn-sm"
                  onClick={() => {
                    stateManager.clearArchive();
                    setConfirmClear(false);
                    onClose();
                  }}
                >
                  {bi('确认清空？', 'Confirm clear?')}
                </button>
              ) : (
                <button
                  type="button"
                  className="kp-btn-secondary kp-btn-sm"
                  onClick={() => setConfirmClear(true)}
                >
                  {bi('清空归档', 'Clear archive')}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="kp-archive-list">
          {archive.length === 0 ? (
            <div className="kp-archive-empty">{bi('当前没有已归档的任务', 'No archived tasks')}</div>
          ) : (
            archive.map((item, idx) => {
              const titleText =
                stripAllMetadataForDisplay(item.data.titleRaw, dateTrigger, priorityLevels) ||
                item.data.titleRaw;
              const priority = item.data.metadata.priority;
              const dateText = formatDateBadgeText(
                item.data.metadata.startDateStr,
                item.data.metadata.dueDateStr,
                undefined,
                getLocaleCode()
              );
              const tags = item.data.metadata.tags || [];

              return (
                <div key={`${item.id}-${idx}`} className="kp-archive-item">
                  <div className="kp-archive-item-main">
                    <div className="kp-archive-item-title">{titleText}</div>
                    {(priority || dateText || tags.length > 0) && (
                      <div className="kp-archive-item-meta">
                        {priority && (
                          <span
                            className={classcat([
                              'kp-pill',
                              'kp-priority-pill',
                              getPriorityToneClass(priority, priorityLevels),
                            ])}
                          >
                            {priority}
                          </span>
                        )}
                        {dateText && <span className="kp-pill kp-date-pill">{dateText}</span>}
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className={classcat([
                              'kp-tl-tag-chip',
                              `kp-tag-tone-${getSemanticTagTone(tag)}`,
                            ])}
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="kp-archive-item-actions">
                    <button
                      type="button"
                      className="kp-btn-secondary kp-btn-sm"
                      disabled={lanes.length === 0}
                      onClick={() => stateManager.restoreArchivedItem(idx, safeLaneIndex)}
                    >
                      {bi('还原', 'Restore')}
                    </button>
                    <button
                      type="button"
                      className="kp-archive-delete-btn clickable-icon"
                      aria-label={bi('彻底删除', 'Delete permanently')}
                      onClick={() => stateManager.deleteArchivedItem(idx)}
                    >
                      <Icon name="lucide-trash-2" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
});
