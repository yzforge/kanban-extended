import type { KanbanExtendedViewMode } from '../Settings';
import { bi, t } from '../lang/helpers';

export const VIEW_TABS: Array<{
  id: KanbanExtendedViewMode;
  labelZh: string;
  labelEn: string;
  icon: string;
  isSeparated?: boolean;
}> = [
  { id: 'board', labelZh: '看板', labelEn: 'Board', icon: 'lucide-trello' },
  { id: 'swimlane', labelZh: '泳道', labelEn: 'Swimlane', icon: 'lucide-layout-grid' },
  { id: 'table', labelZh: '表格', labelEn: 'Table', icon: 'lucide-table' },
  { id: 'timeline', labelZh: '时间轴', labelEn: 'Timeline', icon: 'lucide-gantt-chart' },
  { id: 'notes', labelZh: '便签', labelEn: 'Notes', icon: 'lucide-sticky-note', isSeparated: true },
];

export function viewCommands() {
  return [
    ...VIEW_TABS.map(({ id, labelZh, labelEn, icon }) => ({
      id,
      icon,
      name: bi('切换至' + labelZh, 'View as ' + labelEn),
    })),
    { id: 'list' as const, icon: 'lucide-server', name: t('View as list') },
  ];
}
