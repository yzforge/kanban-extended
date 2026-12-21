<div align="center">

# Kanban Extended

**面向个人开发者的单文件 Obsidian 项目管理插件 —— 一份纯 Markdown 文件，实时联动看板、二维优先级泳道、可编辑表格与轻量时间轴。**

[![Release](https://img.shields.io/github/v/release/yzforge/kanban-extended?style=flat-square&color=6366f1)](https://github.com/yzforge/kanban-extended/releases)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5%2B-7c3aed?style=flat-square)](https://obsidian.md)
[![License: GPL v3](https://img.shields.io/badge/License-GPL--3.0-10b981?style=flat-square)](./LICENSE.md)

[English](./README.md) &nbsp;·&nbsp; **简体中文**

[核心特性](#核心特性) &nbsp;·&nbsp; [Markdown 语法](#单文件-markdown-语法约定) &nbsp;·&nbsp; [安装方式](#安装方式) &nbsp;·&nbsp; [本地开发](#本地开发) &nbsp;·&nbsp; [开源协议](#致谢与开源协议)

</div>

---

**Kanban Extended** 是一款面向个人开发者的单文件轻量 Obsidian 项目管理插件——基于同一份干净可读的纯 Markdown 文件，同时派生 **现代看板 + 二维优先级泳道 + 可编辑表格 + 轻量时间轴** 四种视图。

本项目基于 [mgmeyers](https://github.com/mgmeyers) 原创的开源插件 [`obsidian-kanban`](https://github.com/community-archive/obsidian-kanban)（GPL-3.0）进行二次开发与深度精简。

> [!IMPORTANT]
> 本插件与原版 **Kanban**（`obsidian-kanban`）都会接管 `kanban-plugin: board` 视图。启用 **Kanban Extended** 前请先**停用原版 Kanban 插件**；你已有的所有看板 `.md` 文件无需迁移即可直接打开。

---

## 核心特性

- **单文件纯 Markdown 底线**
  - 1 个项目 = 1 个干净的 `.md` 文件，不引入全局索引、不写入机器噪音 ID，100% 向后兼容原版 `obsidian-kanban` 文件（`kanban-plugin: board`）。
  - 关闭插件后依然是清爽可读的纯文本待办清单。
- **同文件四视图实时联动**
  - **看板视图（Board）**：现代胶囊卡片（优先级徽章、日期区间/逾期高亮、语义色标签）、快捷编辑弹窗、列/卡拖拽，以及移入/移出「已完成」列自动同步勾选状态。
  - **二维优先级泳道（Swimlane）**：紧凑型「状态列 × 自定义优先级行（默认 `P0` / `P1` / `P2` / `P3` / `未分级`）」矩阵，支持隐藏空泳道（拖拽时自动展开落点）、行折叠、丝滑二维拖拽与 `80%–110%` 画布缩放。
  - **表格视图（Table）**：支持按优先级/截止日/状态/标题排序，行内直接修改状态、优先级、起止日期与标签，顶部提供快速新建栏。
  - **轻量时间轴（Lite Timeline）**：零重型依赖的按日/按周排期视图；鼠标拖动任务条平移日期、拖动左右边缘拉伸起止日；无日期碎活收拢在底部可折叠「未排期任务」抽屉，不强迫给每条碎活填日期。
- **项目便签视图（Notes）**
  - 作为第 5 个主视图直接集成在左上角视图切换栏（`看板 / 泳道 / 表格 / 时间轴 | 便签`），以宽屏多列卡片墙展示技术坑点、架构备忘与灵感碎片；保存在同一 `.md` 文件末尾的 `***` → `## 便签` 无勾选列表中，不污染任务进度、泳道、表格与时间轴。
  - 支持行内编辑、按需 **「创建详情文档」** 到同级 `notes/` 子文件夹（右侧分屏打开写长文与贴图，删文件自动恢复纯文本）、一键 **「转为任务」**，并可在列 `⋯` 菜单中确认后 **「迁入项目便签」**。
- **自定义优先级体系**
  - 支持全局默认与单看板独立覆盖，自由配置 1–8 个优先级：内置 `P0–P3`、`高/中/低`、`High/Medium/Low` 一键预设，可自定义标签名、说明文字、排序及 7 种主题安全语义色。
- **项目进度总览 & 快捷筛选**
  - 顶部统一展示完成进度（`已完成 / 总数`、进度条）、临期（≤2天）与已逾期数量，支持关键字搜索、优先级筛选与标签多选筛选。
- **任务按需创建详情 `.md` 文档**
  - 日常碎活保持单行极简；复杂需求一键点击「创建详情文档」，自动在当前看板同级 `tasks/` 子文件夹下生成 `.md` 文档、无损写回双链（保留 `#P0`、`@{日期}`、`#标签`、`^block-id`），并在右侧分屏打开对照编辑。
- **可视化归档管理抽屉**
  - 随时查看已归档任务，支持单条/批量还原到指定状态列，或单条彻底删除 / 二次确认清空归档。
- **中英文界面自动切换**
  - 自动跟随 Obsidian 语言设置（中文 Obsidian 显示中文，英文及其他语言 Obsidian 显示英文）。

---

## 1.3.2 看板操作

- 新增列单独占一步撤销。撤销后，各窗格原有的折叠列保持不变，还可以继续撤销更早的任务修改。
- 任务弹窗用高亮和勾号标出与截止日期匹配的快捷选项。手动修改、清除或交换日期时，选中状态随之更新。

- 新建或编辑便签时，按 Enter 保存，按 Shift + Enter 换行。中文输入法选词时的回车不会保存。
- 多行便签转为任务后，点击卡片上的正文摘要即可展开，在「编辑任务」里修改正文。首次使用默认方式创建详情文档时会复制正文。之后看板与详情文档独立编辑，已有文档和自定义模板不变。
- 表格默认按看板顺序显示，改状态后会暂时保留行位置，切换视图后按最新列顺序显示。点击表头可随时按指定字段排序。
- 快速排期会预览实际日期。「本周剩余」从今天排到周日，周日选择「本周截止」仅设置当天截止。

- 新建看板时先填写名称并选择保存位置。从文件夹菜单创建时，默认选中该文件夹。同名文件会保留。
- 新增列或在相邻列的左侧、右侧插入时，输入列名后按 Enter 创建，按 Esc 取消。用 `待验收 (4)` 可以设置列容量。
- 拖动卡片时，插入线标出落点。拖到最后一张卡片下方可追加到列底，按 Esc 可取消拖动。也可以打开卡片菜单，选择「移动至状态列」。
- 在表格里改状态后会沿用当前排序并短暂高亮该行。如果筛选条件隐藏了这项任务，会显示提示。
- 时间轴用菱形标记单个截止日，用横条表示日期区间。悬停可查看具体日期和持续天数。

## 常用操作

- 点击顶部的已完成、未完成、逾期或临期数量筛选任务，再点一次取消。便签有独立的搜索框。在窄分屏中，打开更多菜单可使用收起的操作。
- 点击卡片上的优先级或日期徽章即可调整。新建任务时，可直接输入 `整理反馈 #P1 #前端 @{2026-12-21}`。单个日期表示截止日。
- 在便签中点击「转为任务」使用默认列，点旁边的箭头选择其他列。卡片菜单可以把单个任务转为便签。整列转为便签前会询问确认，便签不保留勾选状态。
- 置顶便签在 Markdown 中以 `- 📌 内容` 保存。已有的同格式条目也会被识别为置顶。切换视图会在当前窗格保留便签草稿，关闭窗格前请保存。
- 退出文字编辑后，用 `Cmd/Ctrl + Z` 或工具栏的「撤销」回退当前看板的修改，最多保留 30 步。同一文件的窗格共享撤销记录。重新载入文件、改变看板设置或跨看板拖动会清除记录。撤销不会删除单独生成的详情文档。

## 单文件 Markdown 语法约定

| 字段 | 语法 | 说明 |
| --- | --- | --- |
| 状态 | `## 状态列标题` | 沿用原版列标题 |
| 完成态 | `- [ ]` / `- [x]` | 标准 Markdown 复选框 |
| 优先级 | `#P0` / `#P1` / `#P2` / `#P3`（可自定义） | 支持 1–8 级自定义标签名与排序，解析不区分大小写；省略则归为「未分级」 |
| 仅截止日期 | `@{YYYY-MM-DD}` | 100% 沿用原版日期语法 |
| 起止日期区间 | `@{YYYY-MM-DD..YYYY-MM-DD}` | 可选区间语法，供表格与时间轴使用 |
| 普通标签 | `#后端`、`#Bug`、`#文档` 等 | 渲染为语义色胶囊 |
| 项目便签 | `***` 下的 `## 便签` + `- 内容` | 存在同一文件的普通无勾选列表，展示于便签视图且不计入任务总数 |

### 示例文件

````markdown
---
kanban-plugin: board
---

## 待办

- [ ] 实现 Markdown 与 PDF 导出功能 #P1 @{2026-12-17..2026-12-21} #后端
- [ ] 修复深色模式下按钮样式错位 #P2 @{2026-12-20} #前端
- [ ] 补充 README 启动说明

## 进行中

- [ ] 实现用户登录与权限校验接口 #P0 @{2026-12-13..2026-12-16} #后端
- [ ] 修复接口超时重试偶发死锁问题 #P0 @{2026-12-12} #后端 #Bug

## 已完成

- [x] 初始化仓库与开发环境 #P0 @{2026-12-10..2026-12-12} #部署

***

## 便签

- 跨容器挂载模型权重时记得 `chmod -R a+rX` 防权限报错
- 第一版训练数据先只支持 `.jsonl`，后续再扩展 `.csv` 与 `.parquet`

%% kanban:settings
```json
{"kanban-plugin":"board","view-mode":"swimlane","hide-empty-swimlanes":true}
```
%%
````

---

## 安装方式

> **从本仓库的 1.0.0 升级？** 先停用旧插件，再按新 ID 安装 Kanban Extended。如需沿用全局设置，启用前将旧插件目录中的 `data.json` 复制到新目录。看板笔记沿用原有 Markdown 格式。

### 方式一：Obsidian 官方社区插件市场（上架后推荐）
1. 打开 **设置 → 第三方插件 → 浏览**。
2. 搜索 **Kanban Extended** 并安装启用。

### 方式二：通过 BRAT 安装（推荐抢先体验）
1. 安装 [BRAT](https://github.com/TfTHacker/obsidian42-brat) 插件。
2. 在 BRAT 设置中点击 **Add Beta plugin**，输入 `yzforge/kanban-extended` 即可自动拉取更新。

### 方式三：手动安装
1. 前往 [GitHub Releases](https://github.com/yzforge/kanban-extended/releases) 下载最新版的 `main.js`、`manifest.json`、`styles.css`。
2. 放入 `<你的仓库>/.obsidian/plugins/kanban-extended/` 目录。
3. 重载 Obsidian 并在插件列表中启用 **Kanban Extended**。

---

## 本地开发

```bash
npm run setup
npm test          # 运行单元测试及后台界面测试
npm run typecheck # 运行 TypeScript 类型检查
npm run build     # 构建生产产物 main.js 与 styles.css
```

一键部署到本地 Obsidian 仓库：

```bash
OBSIDIAN_PLUGIN_DIR="/path/to/vault/.obsidian/plugins/kanban-extended" npm run build:deploy
```

请使用 `.nvmrc` 指定的 Node 和 `package.json` 指定的配套 npm。项目通过 `npm ci` 按锁文件安装依赖。升级依赖时请单独核对锁文件差异。

### 后台界面测试

`npm run test:visual` 单独检查界面，`npm run test:unit` 只跑单元测试。`npm test`、`npm run build` 和正式发布均自动执行界面检查。发布脚本只运行一次界面测试，失败即中止。开发时保存文件不会启动测试或发布。

首次运行需联网下载匹配锁文件的 Chromium 无头内核。测试只使用一个工作进程，页面离线运行。报告在 `visual-results/report/index.html`，截图在 `visual-results/runs/`，失败时还保留操作轨迹。下次运行会替换上次结果。推送到 main 或创建、更新 PR 会触发 GitHub Actions，测试报告保留 7 天。

使用虚构的 [Markdown 看板](tests/visual/sample.md) 测试真实组件、样式、拖放和序列化。三种窗口尺寸覆盖五个视图，检查交互、布局及同次运行中来回切换视图后的看板像素一致性。没有跨系统的像素基准。Obsidian 的编辑器、菜单、主题变量和磁盘存储由测试环境模拟，无法验证原生快捷键冲突、第三方主题或真实文件同步。

### 维护者发布

用 `git config --local kanbanExtended.pluginDir "/path/to/vault/.obsidian/plugins/kanban-extended"` 指定已安装插件的目录，在当前仓库启用[发布流程](AGENTS.md)。维护者需要已登录且可访问 Actions、发布和构建证明的 GitHub CLI。

1. 运行 `npm run bump -- X.Y.Z`，检查四个版本文件，在 `main` 分支暂存本轮改动。
2. 运行 `npm run release -- "提交说明"`。脚本按锁文件全新安装依赖，测试并构建，把三个产物的 SHA-256 摘要写入 `release-checksums.json`，再提交并一起推送主分支及本次标签。
3. Actions 重新构建，摘要全部一致才发布。本地脚本等待成功，下载发行文件，核对内容及来源证明对应的提交和标签，备份旧程序后仅安装这三个文件。方便时重载 Obsidian。
4. 若发布成功但安装中断，在同一标签对应的提交运行 `npm run release:install` 重试。若本地产物已变动，先执行 `npm run setup && npm run build`。仅本地验证时用 `build:deploy`。

---

## 致谢与开源协议

本项目遵循 **GNU General Public License v3.0（GPL-3.0）** 开源协议，详见 [LICENSE.md](./LICENSE.md)。

- **上游致谢**：本项目基于 **mgmeyers** 开发的 [`obsidian-kanban`](https://github.com/community-archive/obsidian-kanban)（GPL-3.0）进行衍生开发。
- **主要二次开发内容（2026，by yzforge）**：
  - 新增 `#P0`–`#P3` 优先级与 `@{start..due}` 起止日期区间无损解析/写回与单元测试；
  - 新增顶部进度总览条、临期/逾期提示、优先级与标签多选筛选及快捷编辑弹窗；
  - 新增紧凑型二维优先级泳道视图、行内可编辑表格视图与零依赖轻量交互时间轴视图；
  - 新增任务按需创建同级 `tasks/` 详情 `.md` 文档与可视化归档抽屉；
  - 新增中英文自动切换并优化设置面板；
  - 精简冗余依赖与遗留代码，生产包体缩减近 47%。
