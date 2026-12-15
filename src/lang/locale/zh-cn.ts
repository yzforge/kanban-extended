// 简体中文（全量中文化）
import { Lang } from './en';

const lang: Lang = {
  // main.ts
  'Open as kanban board': '以看板视图打开',
  'Create new board': '创建新看板',
  'Archive completed cards in active board': '归档当前看板中已完成的卡片',
  'Error: current file is not a Kanban board': '错误：当前文件不是看板文件',
  'Convert empty note to Kanban': '将空白笔记转换为看板',
  'Error: cannot create Kanban, the current note is not empty':
    '错误：无法转换，当前笔记不是空白文件',
  'New kanban board': '新建看板',
  'Untitled Kanban': '未命名看板',
  'Toggle between Kanban and markdown mode': '在看板与 Markdown 源码模式之间切换',

  'View as board': '以看板视图查看',
  'View as list': '以列表视图查看',
  'View as table': '以表格视图查看',
  'Board view': '切换看板视图',

  // KanbanView.tsx
  'Open as markdown': '以 Markdown 源码打开',
  'Open board settings': '打开看板设置',
  'Archive completed cards': '归档已完成卡片',
  'Something went wrong': '出了点问题',
  'You may wish to open as markdown and inspect or edit the file.':
    '建议切换至 Markdown 源码模式检查或编辑此文件。',
  'Are you sure you want to archive all completed cards on this board?':
    '确定要归档当前看板中所有已完成的卡片吗？',

  // parser.ts
  Complete: '完成',
  Archive: '归档',
  'Invalid Kanban file: problems parsing frontmatter':
    '无效的看板文件：解析 frontmatter 元数据时出错',
  "I don't know how to interpret this line:": '无法解析以下行内容：',
  Untitled: '未命名',

  // settingHelpers.ts
  'Note: No template plugins are currently enabled.': '提示：当前未启用任何模板插件。',
  default: '默认',
  'Search...': '搜索……',

  // Settings.ts
  'New line trigger': '换行快捷键',
  'Select whether Enter or Shift+Enter creates a new line. The opposite of what you choose will create and complete editing of cards and lists.':
    '选择使用 Enter 还是 Shift + Enter 换行；另一个按键将用于创建或保存卡片与列表。',
  'Shift + Enter': 'Shift + Enter',
  Enter: 'Enter',
  'Prepend / append new cards': '新卡片插入位置',
  'This setting controls whether new cards are added to the beginning or end of the list.':
    '控制新建卡片默认添加到列表顶部还是底部。',
  Prepend: '顶部（展开输入框）',
  'Prepend (compact)': '顶部（紧凑按钮）',
  Append: '底部',
  'These settings will take precedence over the default Kanban board settings.':
    '当前看板的独立设置将覆盖插件全局默认设置。',
  'Set the default Kanban board settings. Settings can be overridden on a board-by-board basis.':
    '配置全局默认看板设置，每个看板文件均可按需单独覆盖。',
  'Note template': '笔记模板',
  'This template will be used when creating new notes from Kanban cards.':
    '从看板卡片新建笔记时使用的模板文件。',
  'No template': '不使用模板',
  'Note folder': '新建笔记存放目录',
  'Notes created from Kanban cards will be placed in this folder. If blank, they will be placed in the default location for this vault.':
    '从卡片创建的新笔记将保存到该文件夹；留空则使用 Obsidian 库的默认新建目录。',
  'Default folder': '默认目录',
  'List width': '列表宽度',
  'Expand lists to full width in list view': '在列表视图中将列宽展开至 100%',
  'Enter a number to set the list width in pixels.': '输入数字设置每个状态列的宽度（单位：像素）。',
  'Maximum number of archived cards': '最大归档卡片数',
  "Archived cards can be viewed in markdown mode. This setting will begin removing old cards once the limit is reached. Setting this value to -1 will allow a board's archive to grow infinitely.":
    '已归档卡片保存在 Markdown 底部。超过上限后将自动移除最早的归档；设为 -1 表示不限制数量。',
  'Display card checkbox': '显示卡片勾选框',
  'When toggled, a checkbox will be displayed with each card':
    '开启后，每张任务卡片左侧都会显示完成勾选框。',
  'Reset to default': '恢复默认',
  'Date & Time': '日期与时间',
  'Date trigger': '日期触发符号',
  'When this is typed, it will trigger the date selector':
    '编辑卡片时输入该符号可触发日期选择器（默认为 @）。',
  'Time trigger': '时间触发符号',
  'When this is typed, it will trigger the time selector':
    '编辑卡片时输入该符号可触发时间选择器（默认为 @@）。',
  'Date format': '日期保存格式',
  'This format will be used when saving dates in markdown.':
    '日期写回 Markdown 文件时使用的格式（推荐保持 YYYY-MM-DD）。',
  'For more syntax, refer to': '更多格式语法请参考',
  'format reference': 'Moment 格式文档',
  'Your current syntax looks like this': '当前格式预览',
  'Time format': '时间格式',
  'Date display format': '日期显示格式',
  'This format will be used when displaying dates in Kanban cards.':
    '看板卡片上展示日期时使用的格式。',
  'Show relative date': '显示相对日期',
  "When toggled, cards will display the distance between today and the card's date. eg. 'In 3 days', 'A month ago'. Relative dates will not be shown for dates from the Tasks and Dataview plugins.":
    '开启后卡片将显示距离今天的相对时间（如「3 天后」「昨天」）；不包含 Tasks/Dataview 插件日期。',

  'Move dates to card footer': '将日期折叠至卡片底部胶囊',
  "When toggled, dates will be displayed in the card's footer instead of the card's body.":
    '开启后，日期将从正文中折叠并展示在卡片底部胶囊区。',
  'Move tags to card footer': '将标签折叠至卡片底部胶囊',
  "When toggled, tags will be displayed in the card's footer instead of the card's body.":
    '开启后，普通标签将从正文中折叠并展示在卡片底部胶囊区。',
  'Move task data to card footer': '将 Tasks 插件字段移至卡片底部',
  "When toggled, task data (from the Tasks plugin) will be displayed in the card's footer instead of the card's body.":
    '开启后，Tasks 插件的元数据字段将展示在卡片底部。',
  'Inline metadata position': '行内元数据（Dataview）显示位置',
  'Controls where the inline metadata (from the Dataview plugin) will be displayed.':
    '控制 Dataview 行内字段在卡片中的展示位置。',
  'Card body': '卡片正文内',
  'Card footer': '卡片底部',
  'Merge with linked page metadata': '合并至关联页面元数据表',

  'Hide card counts in list titles': '隐藏列标题中的任务计数',
  'When toggled, card counts are hidden from the list title':
    '开启后，状态列标题旁不再显示任务总数。',
  'Link dates to daily notes': '将日期链接到日记',
  'When toggled, dates will link to daily notes. Eg. [[2021-04-26]]':
    '开启后，单日日期将以双链形式链接至日记（如 [[2026-12-14]]）。',
  'Add date and time to archived cards': '归档时自动记录归档时间',
  'When toggled, the current date and time will be added to the card title when it is archived. Eg. - [ ] 2021-05-14 10:00am My card title':
    '开启后，归档卡片时会自动写入当前日期和时间。',
  'Add archive date/time after card title': '将归档时间追加在标题末尾',
  'When toggled, the archived date/time will be added after the card title, e.g.- [ ] My card title 2021-05-14 10:00am. By default, it is inserted before the title.':
    '开启后归档时间会放在卡片标题后面；默认插入在标题前面。',
  'Archive date/time separator': '归档时间分隔符',
  'This will be used to separate the archived date/time from the title':
    '用于分隔归档日期时间与卡片标题的字符。',
  'Archive date/time format': '归档日期时间格式',
  'Kanban Plugin': 'Kanban Extended 设置',
  'Tag click action': '点击标签时的行为',
  'Search Kanban Board': '在当前看板内筛选',
  'Search Obsidian Vault': '打开 Obsidian 全局搜索',
  'This setting controls whether clicking the tags displayed below the card title opens the Obsidian search or the Kanban board search.':
    '控制点击卡片底部标签胶囊时，是在当前看板内搜索还是打开 Obsidian 全局搜索。',
  'Tag colors': '自定义标签配色',
  'Set colors for tags displayed in cards.': '为特定 #标签 配置卡片上的文字色与背景色。',
  'Linked Page Metadata': '关联笔记属性展示',
  'Inline Metadata': '行内元数据（Dataview / Tasks）',
  'Display metadata for the first note linked within a card. Specify which metadata keys to display below. An optional label can be provided, and labels can be hidden altogether.':
    '展示卡片中首个双链笔记的 Frontmatter 属性。可在下方添加需要显示的属性键名与自定义名称。',
  'Board Header Buttons': '右上角面板工具按钮',
  'Calendar: first day of week': '日历每周起始日',
  'Override which day is used as the start of the week': '自定义日期选择器中每周的第一天。',
  Sunday: '星期日',
  Monday: '星期一',
  Tuesday: '星期二',
  Wednesday: '星期三',
  Thursday: '星期四',
  Friday: '星期五',
  Saturday: '星期六',
  'Background color': '背景颜色',
  Tag: '标签',
  'Text color': '文字颜色',
  'Date is': '日期条件',
  Today: '今天',
  'After now': '晚于当前',
  'Before now': '早于当前',
  'Between now and': '距离当前以内',
  'Display date colors': '自定义日期配色规则',
  'Set colors for dates displayed in cards based on the rules below.':
    '按自定义时间规则设置卡片上传统日期的文字色与背景色。',
  'Add date color': '添加日期配色规则',

  // MetadataSettings.tsx
  'Metadata key': '属性键名',
  'Display label': '显示名称',
  'Hide label': '隐藏名称',
  'Drag to rearrange': '拖动调整顺序',
  Delete: '删除',
  'Add key': '添加属性键',
  'Add tag': '添加标签',
  'Field contains markdown': '内容按 Markdown 渲染',
  'Tag sort order': '标签排序顺序',
  'Set an explicit sort order for the specified tags.':
    '自定义卡片底部标签的固定显示顺序。',

  // TagColorSettings.tsx
  'Add tag color': '添加标签配色',

  // components/Table.tsx
  List: '状态列',
  Card: '任务',
  Date: '日期',
  Tags: '标签',

  Priority: '优先级',
  Start: '开始日期',
  Created: '创建日期',
  Scheduled: '计划日期',
  Due: '截止日期',
  Cancelled: '取消日期',
  Recurrence: '重复规则',
  'Depends on': '依赖项',
  ID: '编号',

  // components/Item/Item.tsx
  'More options': '更多操作',
  Cancel: '取消',
  Done: '完成',
  Save: '保存',

  // components/Item/ItemContent.tsx
  today: '今天',
  yesterday: '昨天',
  tomorrow: '明天',
  'Change date': '修改日期',
  'Change time': '修改时间',

  // components/Item/ItemForm.tsx
  'Card title...': '输入任务标题……',
  'Add card': '添加卡片',
  'Add a card': '添加卡片',

  // components/Item/ItemMenu.ts
  'Edit card': '行内源码编辑',
  'New note from card': '将卡片转为独立笔记',
  'Archive card': '归档卡片',
  'Delete card': '删除卡片',
  'Edit date': '编辑日期',
  'Add date': '添加日期',
  'Remove date': '移除日期',
  'Edit time': '编辑时间',
  'Add time': '添加时间',
  'Remove time': '移除时间',
  'Duplicate card': '复制卡片',
  'Split card': '按行拆分为多张卡片',
  'Copy link to card': '复制卡片块链接',
  'Insert card before': '在上方插入卡片',
  'Insert card after': '在下方插入卡片',
  'Add label': '添加标签',
  'Move to top': '移至列顶',
  'Move to bottom': '移至列底',
  'Move to list': '移动至状态列',

  // components/Lane/LaneForm.tsx
  'Enter list title...': '输入状态列名称……',
  'Mark cards in this list as complete': '将此列中的卡片自动标记为已完成',
  'Add list': '添加列',
  'Add a list': '新建状态列',

  // components/Lane/LaneHeader.tsx
  'Move list': '移动列',
  Close: '关闭',

  // components/Lane/LaneMenu.tsx
  'Are you sure you want to delete this list and all its cards?':
    '确定要删除该状态列及其中的所有任务卡片吗？',
  'Yes, delete list': '确认删除列',
  'Are you sure you want to archive this list and all its cards?':
    '确定要归档该状态列及其中的所有任务卡片吗？',
  'Yes, archive list': '确认归档列',
  'Are you sure you want to archive all cards in this list?':
    '确定要归档该状态列中的所有任务卡片吗？',
  'Yes, archive cards': '确认归档卡片',
  'Edit list': '编辑列设置',
  'Archive cards': '归档本列卡片',
  'Archive list': '归档整列',
  'Delete list': '删除整列',
  'Insert list before': '在左侧插入列',
  'Insert list after': '在右侧插入列',
  'Sort by card text': '按任务标题排序',
  'Sort by date': '按日期排序',
  'Sort by tags': '按标签排序',
  'Sort by': '排序方式',

  // components/helpers/renderMarkdown.ts
  'Unable to find': '未找到目标文件',
  'Open in default app': '使用系统默认应用打开',

  // components/Editor/MarkdownEditor.tsx
  Submit: '提交',
};

export default lang;
