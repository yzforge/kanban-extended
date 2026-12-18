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
  - 支持行内编辑、按需 **「创建详情文档」** 到同级 `notes/` 子文件夹（右侧分屏打开写长文与贴图，删文件自动恢复纯文本）、一键 **「转为任务」**，并可在列 `⋯` 菜单中一键 **「迁入项目便签」**。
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

## 单文件 Markdown 语法约定

| 字段 | 语法 | 说明 |
| --- | --- | --- |
| 状态 | `## 状态列标题` | 沿用原版列标题 |
| 完成态 | `- [ ]` / `- [x]` | 标准 Markdown 复选框 |
| 优先级 | `#P0` / `#P1` / `#P2` / `#P3`（可自定义） | 支持 1–8 级自定义标签名与排序，解析不区分大小写；省略则归为「未分级」 |
| 仅截止日期 | `@{YYYY-MM-DD}` | 100% 沿用原版日期语法 |
| 起止日期区间 | `@{YYYY-MM-DD..YYYY-MM-DD}` | 可选区间语法，供表格与时间轴使用 |
| 普通标签 | `#后端`、`#Bug`、`#文档` 等 | 渲染为语义色胶囊 |
| 项目便签 | `***` 下的 `## 便签` + `- 内容` | 存在同一文件的普通无勾选列表，展示于右侧便签抽屉且不计入任务总数 |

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
npm install
npm test          # 运行单元测试
npm run typecheck # 运行 TypeScript 类型检查
npm run build     # 构建生产产物 main.js 与 styles.css
```

一键部署到本地 Obsidian 仓库：

```bash
OBSIDIAN_PLUGIN_DIR="/path/to/vault/.obsidian/plugins/kanban-extended" npm run build:deploy
```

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
