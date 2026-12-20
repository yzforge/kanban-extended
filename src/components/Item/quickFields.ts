import { Menu, Notice } from 'obsidian';
import type { StateManager } from 'src/StateManager';
import { addIsoDays, getLocalTodayIso } from 'src/helpers/taskMetadata';
import { bi } from 'src/lang/helpers';

import type { Item } from '../types';

export function showFieldMenu(
  event: MouseEvent,
  manager: StateManager,
  item: Item,
  field: 'date' | 'priority',
  edit: () => void
) {
  event.stopPropagation();
  const apply = (patch: Parameters<StateManager['updateItemMetadata']>[1]) => {
    const current = manager.findTask(item.id);
    if (!current || current.item.data.titleRaw !== item.data.titleRaw) {
      new Notice(bi('任务已变更，请重新选择', 'Task changed. Please try again.'));
      return;
    }
    manager.updateItemMetadata(current.path, patch);
  };
  const menu = new Menu();
  if (field === 'priority') {
    for (const level of manager.getPriorityLevels()) {
      menu.addItem((i) =>
        i
          .setTitle([level.id, level.label].filter(Boolean).join(' · '))
          .setChecked(item.data.metadata.priority === level.id)
          .onClick(() => apply({ priority: level.id }))
      );
    }
    menu.addItem((i) =>
      i.setTitle(bi('未分级', 'Ungraded')).onClick(() => apply({ priority: null }))
    );
  } else {
    const start = item.data.metadata.startDateStr;
    const presets: [number, string][] = [
      [0, bi('今天', 'Today')],
      [1, bi('明天', 'Tomorrow')],
      [7, bi('一周后', 'In one week')],
    ];
    for (const [days, label] of presets) {
      const due = addIsoDays(getLocalTodayIso(), days);
      menu.addItem((i) =>
        i
          .setTitle(bi('截止于', 'Due ') + label)
          .setDisabled(!!start && start > due)
          .setChecked(due === item.data.metadata.dueDateStr)
          .onClick(() => apply({ dueDateStr: due }))
      );
    }
    menu.addItem((i) =>
      i
        .setTitle(bi('清除日期', 'Clear dates'))
        .onClick(() => apply({ startDateStr: null, dueDateStr: null }))
    );
  }
  menu.addSeparator();
  menu.addItem((i) => i.setTitle(bi('编辑全部属性…', 'Edit all fields…')).onClick(edit));
  menu.showAtMouseEvent(event);
}
