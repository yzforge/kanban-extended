<div align="center">

# Kanban Extended

**Single-file Markdown project management for Obsidian — Board, 2D Priority Swimlanes, Inline Table, and Lite Timeline on one clean `.md` file.**

[![Release](https://img.shields.io/github/v/release/yzforge/kanban-extended?style=flat-square&color=6366f1)](https://github.com/yzforge/kanban-extended/releases)
[![Obsidian](https://img.shields.io/badge/Obsidian-1.5%2B-7c3aed?style=flat-square)](https://obsidian.md)
[![License: GPL v3](https://img.shields.io/badge/License-GPL--3.0-10b981?style=flat-square)](./LICENSE.md)
[![Ko-fi](https://img.shields.io/badge/Ko--fi-Support-ff5e5b?style=flat-square&logo=ko-fi&logoColor=white)](https://ko-fi.com/notyetbut)

**English** &nbsp;·&nbsp; [简体中文](./README_zh.md)

[Features](#key-features) &nbsp;·&nbsp; [Markdown Syntax](#markdown-syntax) &nbsp;·&nbsp; [Installation](#installation) &nbsp;·&nbsp; [Development](#development) &nbsp;·&nbsp; [License](#attribution--license)

</div>

---

**Kanban Extended** is a lightweight, single-file Markdown project management plugin for Obsidian — combining a modern **Kanban Board**, **2D Priority Swimlanes**, **Inline-Editable Table**, and **Lite Timeline** on top of one clean, human-readable `.md` file.

Built as an actively maintained derivative of [`obsidian-kanban`](https://github.com/community-archive/obsidian-kanban) (originally created by [mgmeyers](https://github.com/mgmeyers)).

> [!IMPORTANT]
> Both **Kanban Extended** and the original **Kanban** (`obsidian-kanban`) register views for `kanban-plugin: board`. Please **disable the original Kanban plugin** before enabling Kanban Extended. All your existing board `.md` files will open directly in Kanban Extended with zero migration required.

---

## Key Features

- **100% Pure Markdown & Single-File Philosophy**
  - One project = one clean `.md` file. No hidden database index, no noisy machine IDs, using the Markdown format of `obsidian-kanban` files (`kanban-plugin: board`).
  - Disable the plugin at any time and your file stays a clean, readable Markdown checklist.
- **Four Synchronized Views on the Same File**
  - **Board**: Modern card pills (priority, date range, semantic tags), quick-edit modal, drag-and-drop cards/columns, and automatic checkbox sync when moving tasks into or out of Done.
  - **2D Priority Swimlanes (`Status × Priority`)**: Compact matrix with customizable priority rows (default `P0` / `P1` / `P2` / `P3` / `Ungraded`), collapsible/hidden empty rows (auto-expanding while dragging), smooth Pointer Events 2D drag-and-drop, and optional canvas zoom (`80%–110%`).
  - **Table View**: Inline editing for completion, status, priority, start/due dates, and tags, multi-column sorting (priority, due date, status, title), plus a top quick-add bar.
  - **Lite Timeline**: Zero-bloat Day/Week Gantt-like timeline for dated tasks only — drag bars to shift dates, drag edges to resize start/due dates, with undated tasks tucked into a collapsible drawer so small chores are never forced onto a schedule.
- **Project Notes View (`Notes`)**
  - Dedicated 5th tab in the top-left view switcher displaying a responsive multi-column card wall for technical memos, design decisions, and scratchpad ideas — stored cleanly in the same `.md` file under `***` → `## Notes` as plain bullets (excluded from task progress, swimlanes, table, and timeline).
  - Supports inline editing, on-demand **Create detail note** into a unified sibling `docs/` folder (opens in a right split pane for long specs and images, auto-unlinks if deleted), **Native `.canvas` Whiteboards** (one-click blank per-note canvas or project-wide ideas canvas with rightward/downward layout & incremental sync), one-click **Convert to Task**, and **Move cards to project notes** in any list menu.
- **Customizable Priority System**
  - Configure 1–8 custom priority levels globally or per-board in Settings — switch between one-click presets (`P0–P3`, `High/Medium/Low`, `高/中/低`) or define your own tag names, subtitles, order, and semantic theme-safe colors.
- **Progress Overview & Instant Filtering**
  - Top toolbar displays completion progress (`Done / Total`, progress bar), due-soon (`≤ 2 days`) and overdue counters, live keyword search, priority filters, and multi-select tag filters.
- **On-Demand Task Detail Notes (`.md`)**
  - Keep lightweight chores as single lines; for complex tasks, click **Create detail note** to automatically create `<board-folder>/docs/<task-name>.md`, link it losslessly back into the task (preserving `#P0`, `@{dates}`, `#tags`, and `^block-id`), and open it in a right split pane.
- **Visual Archive Drawer**
  - View archived tasks, restore one or all tasks to any status list, or permanently delete/clear archive entries.
- **Automatic English & Simplified Chinese UI**
  - Automatically follows your Obsidian language setting (Simplified Chinese for Chinese Obsidian; English for English and other locales).

---

## Markdown cards in 1.5.x

- Unsaved inline drafts survive moves and view changes within the same open pane. Save or copy a conflicting draft before closing the pane or reloading the plugin.
- Board and swimlane cards show Markdown descriptions, images and checklists. Click a description badge in the table or timeline to edit the full task. Choose the default expanded or collapsed state in settings.
- Double-click a card to edit it inline. Shift-double-click opens the task dialog. On desktop, the default inline shortcuts are Enter to save and Shift+Enter or Cmd/Ctrl+Enter for a new line. On a nonempty list item, Enter inserts a line. With Obsidian’s smart list indentation enabled, the editor continues the list. The fallback editor adds the next marker at the end of the item. If you set Enter to insert a line, use Shift+Enter to save. In the dialog description, Cmd/Ctrl+Enter submits the form.
- When two panes edit the same part of a task, the inline draft stays open. Copy it before reopening the task. On a card linked to a detail note, put additional links in the description or unlink the note before adding links to the title.
- **Upgrading an existing board** — Only the first line sets the parent task's priority, tags and dates. This also applies to older cards with `<br>` line breaks. If a task becomes unscheduled, move its date to the first line. Subtask dates can stay in the description.
- The plugin language can follow Obsidian or use Chinese or English. Both `**完成**` and `**Complete**` remain valid completion markers. If the embedded editor is unavailable, the task editor falls back to plain Markdown.

## Linked files and project canvases in 1.4.0

- Tasks and notes can have a detail note and a blank canvas. Click the title to open the detail note first, or use the individual icons. Manage links from the task menu or note link button. Unlinking keeps the file.
- New files go into `docs/` next to the board. Use `{board}/docs` for separate folders per board. A blank setting defaults to `docs/`. Previous folder preferences are ignored. Existing files stay in place. Resolve name collisions by linking the existing file or creating a numbered copy.
- In Notes, create `<board>-ideas.canvas`, then use **Append new notes** to add new outline branches. Existing nodes, positions and edges stay intact. Choose whether to add or skip changed branches with matching titles. Edits and deletions do not automatically propagate to the canvas.
- Deleting a detail note or canvas unlinks that attachment from tasks and notes. Titles, body text, metadata and other attachments stay intact. Links follow file and folder moves. Undo restores a batch of link changes on the board only. It cannot recover a deleted file.
- Recent file events are kept in memory for the current plugin session. Closed boards reconcile on reopen. Missing files or matching filenames alone never trigger a cleanup.
- For older or uncertain links, wait for sync to finish, then open **⋯ → Check linked files**. Relink individual entries or unlink the selected entries together. Neither action deletes files.

## Working with boards in 1.3.2

- Adding a list takes one undo step. Undo restores folded lists in each pane and keeps earlier edits available to undo.
- The task dialog highlights the matching due date shortcut with a check mark. Changing, clearing or swapping dates updates the selection.

- In Notes, press Enter to save or Shift + Enter to insert a line break. Confirming an IME candidate does not save the note.
- Expand a card's description to read the lines below its title. Use Edit task to change them. Creating a default detail note copies the description once. The two copies can then be edited independently. Existing files and custom templates are left alone.
- With default table ordering, changing status keeps the row in place until you switch views or choose a sort field.
- Quick scheduling previews the dates. Rest of week runs from today through Sunday. On Sunday this sets only a due date.

- Choose a name and folder before creating a board. Starting from a folder selects it by default. Existing files are never overwritten.
- Add a list or insert one on either side of a neighbouring list. Type a name and press Enter to create it or Escape to cancel. To set a limit, use a name like `Review (4)`.
- The insertion line marks the drop position, including the space below the last card. Escape cancels a drag. You can also use **Move to list** in a card’s menu.
- In the table, changing status keeps the current sort and briefly highlights the moved row. A notice explains when the active filters hide it.
- In the timeline a diamond marks a due date and a bar spans a date range. Hover for the dates and duration.

## Everyday shortcuts

- Click a completed, open, overdue or due-soon count to filter tasks. Click again to clear that filter. Notes have their own search. In narrow panes, check the overflow menu for collapsed actions.
- Click a priority or date badge to edit it. Type `Review feedback #P1 #frontend @{2026-12-21}` when creating a task. A single date is a due date.
- Convert a note to a task in the default column, or use the adjacent arrow to choose a column. Move one card back to Notes from its menu. Moving a whole column asks for confirmation because notes have no checkbox state.
- Pinned notes use `- 📌 text` in Markdown. Existing bullets in the same format are treated as pinned. Note drafts survive view changes in the current pane. Save them before closing it.
- Outside text editors, use `Cmd/Ctrl + Z` or Undo in the toolbar to undo up to 30 changes. Panes showing the same file share this history. Reloading the file, changing board settings or dragging between boards clears it. Undo leaves separate detail files intact.

## Markdown Syntax

Kanban Extended uses clean, human-readable extensions on top of standard `obsidian-kanban` Markdown:

| Field | Syntax | Notes |
| --- | --- | --- |
| Status | `## Heading` | Standard Kanban column heading |
| Completion | `- [ ]` / `- [x]` | Standard Markdown task checkbox |
| Priority | `#P0` / `#P1` / `#P2` / `#P3` (customizable) | Configurable tag names & count (1–8 levels); case-insensitive when parsing; omit for Ungraded |
| Due date only | `@{YYYY-MM-DD}` | 100% compatible with original `obsidian-kanban` |
| Start & due range | `@{YYYY-MM-DD..YYYY-MM-DD}` | Optional date range for Timeline & Table views |
| Tags | `#backend`, `#bug`, `#docs`, etc. | Rendered as semantic color pills |
| Project Notes | `***` followed by `## Notes` + `- memo` | Stored in the same file as plain bullets; shown in the Notes view and excluded from task counts |

### Example `.md` File

````markdown
---
kanban-plugin: board
---

## Todo

- [ ] Implement Markdown & PDF export #P1 @{2026-12-17..2026-12-21} #backend
- [ ] Polish dark mode button alignment #P2 @{2026-12-20} #frontend
- [ ] Update README quickstart

## In Progress

- [ ] Implement user auth & permission checks #P0 @{2026-12-13..2026-12-16} #backend
- [ ] Fix retry deadlock on request timeout #P0 @{2026-12-12} #backend #bug

## Done

- [x] Initialize repository & CI setup #P0 @{2026-12-10..2026-12-12} #deploy

***

## Notes

- Remember to run `chmod -R a+rX` when mounting model weights across containers
- First release uses JSONL dataset format; CSV/Parquet can follow later

%% kanban:settings
```json
{"kanban-plugin":"board","view-mode":"swimlane","hide-empty-swimlanes":true}
```
%%
````

---

## Installation

> **Upgrading from this repository’s 1.0.0 release?** Disable the old plugin before installing Kanban Extended under its new ID. To carry over global settings, copy `data.json` from the old plugin folder to the new folder before enabling it. Your board files use the same Markdown format.

### Option 1: Obsidian Community Plugins (Recommended)
1. Open **Settings → Community plugins → Browse**.
2. Search for **Kanban Extended**.
3. Click **Install**, then **Enable**.

### Option 2: BRAT (Beta Reviewer's Auto-update Tool)
1. Install the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin.
2. Open BRAT settings → **Add Beta plugin**.
3. Enter `yzforge/kanban-extended` and click **Add Plugin**.

### Option 3: Manual Installation
1. Download `main.js`, `manifest.json`, and `styles.css` from the latest [GitHub Release](https://github.com/yzforge/kanban-extended/releases).
2. Place them into `<your-vault>/.obsidian/plugins/kanban-extended/`.
3. Reload Obsidian and enable **Kanban Extended** under **Settings → Community plugins**.

---

## Development

```bash
npm run setup
npm test          # Run unit and headless UI tests
npm run typecheck # Run TypeScript check
npm run build     # Build production main.js & styles.css
```

Local vault deploy helper:

```bash
OBSIDIAN_PLUGIN_DIR="/path/to/vault/.obsidian/plugins/kanban-extended" npm run build:deploy
```

Select the exact Node version in `.nvmrc` with the bundled npm listed in `package.json`.
The project uses `npm ci` with the committed lockfile. Change dependencies deliberately and review the lockfile diff.

### Headless UI checks

Run `npm run test:visual` for the browser suite or `npm run test:unit` for unit tests alone. The browser suite runs automatically during `npm test`, `npm run build` and the release pipeline. Releases stop on test failure. Saving a file in watch mode does not start a browser or publish a build.

The first run downloads the pinned Chromium headless shell. One worker runs offline pages with disposable contexts. See `visual-results/report/index.html` for the latest report and `visual-results/runs/` for screenshots and failure traces. The next run replaces them. GitHub Actions runs on main pushes and pull requests and retains reports for seven days.

The [synthetic board](tests/visual/sample.md) exercises real views, styles, drag handlers and Markdown round trips. Tests cover five views at three viewport sizes, layout assertions and a same-run pixel comparison after changing views. There is no cross-platform screenshot baseline. Host editors, menus, theme variables and storage are simulated. Native hotkey conflicts, custom themes and vault sync require separate validation.

### Maintainer release

Set the existing installation once using `git config --local kanbanExtended.pluginDir "/path/to/vault/.obsidian/plugins/kanban-extended"`. This opts the local checkout into [the release routine](AGENTS.md). The maintainer needs GitHub CLI with access to Actions, releases and attestations.

1. Run `npm run bump -- X.Y.Z` and review all four version files. Stage the intended changes on `main`.
2. Run `npm run release -- "commit message"`. The command clean-installs, tests and builds, records the three SHA-256 digests in `release-checksums.json`, then commits and pushes the branch and version tag together.
3. Actions verifies the digests before publishing. The local command waits, downloads the release, checks the bytes and signed provenance against the commit and tag, backs up the installed program under the Git directory and installs only those three files. Reload Obsidian when convenient.
4. If the release succeeded but installation was interrupted, run `npm run release:install` from the same tagged commit. Restore local build outputs first with `npm run setup && npm run build` if needed. For local-only testing use `build:deploy`.

---

## Support

Kanban Extended is free and open-source. If it saves you time in your daily workflow and you'd like to support ongoing maintenance and development:

- [Support on Ko-fi](https://ko-fi.com/notyetbut) (International)
- [Support on Afdian / 爱发电](https://ifdian.net/a/notyetbut) (China)

Starring the repository, reporting bugs, or sharing ideas in Issues is also hugely appreciated!

---

## Attribution & License

This project is licensed under the **GNU General Public License v3.0 (GPL-3.0)** — see [LICENSE.md](./LICENSE.md) for the full text.

- **Upstream Origin**: Derived from [`obsidian-kanban`](https://github.com/community-archive/obsidian-kanban) by **mgmeyers** (GPL-3.0).
- **Major Modifications (2026, by yzforge)**:
  - Added structured `#P0`–`#P3` priority & `@{start..due}` date-range parser/serializer with round-trip safety tests;
  - Added unified toolbar with project progress bar, urgency badges, and priority/tag filters;
  - Added compact 2D Priority Swimlane matrix (`SwimlaneBoard`), inline-editable Table view (`KanbanExtendedTableView`), and zero-dependency interactive Lite Timeline (`TimelineView`);
  - Added on-demand task detail `.md` note creation into sibling `docs/` folder and visual Archive Drawer (`ArchiveModal`);
  - Added automatic English & Simplified Chinese UI localization;
  - Slimmed codebase & bundle size by ~47% (removed legacy read-only table, `obsidian-dataview`, `choices.js`, `rrule`, duplicate `moment`, and unused locales).
