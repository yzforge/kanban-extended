import { App, FuzzySuggestModal, Modal, Notice, TFile } from 'obsidian';
import type { StateManager } from 'src/StateManager';
import { bi } from 'src/lang/helpers';

import { resolveTarget } from './boardFiles';
import { BoardLink, applyLinkEdits, boardLinks } from './boardLinks';

export function chooseAction(app: App, title: string, message: string, options: string[]) {
  return new Promise<number>((resolve) => {
    const modal = new Modal(app);
    modal.titleEl.setText(title);
    modal.contentEl.createEl('p', { text: message });
    const row = modal.contentEl.createDiv({ cls: 'modal-button-container' });
    [...options, bi('取消', 'Cancel')].forEach((text, index) => {
      const button = row.createEl('button', { text });
      button.onclick = () => {
        resolve(index < options.length ? index : -1);
        modal.close();
      };
    });
    modal.onClose = () => resolve(-1);
    modal.open();
  });
}

export function selectAttachment(app: App, files: TFile[], onPick: (file: TFile) => void) {
  class Picker extends FuzzySuggestModal<TFile> {
    getItems() {
      return files;
    }
    getItemText(file: TFile) {
      return file.path;
    }
    onChooseItem(file: TFile) {
      onPick(file);
    }
  }
  const picker = new Picker(app);
  picker.setPlaceholder(bi('搜索已有文档或白板…', 'Search notes and canvases…'));
  picker.open();
}

export function checkBoardLinks(m: StateManager) {
  const missing = boardLinks(m).filter((link) => !link.file);
  if (!missing.length) {
    new Notice(bi('未发现缺失的关联文件', 'No missing attachments found.'));
    return;
  }
  const modal = new Modal(m.app);
  modal.titleEl.setText(bi('检查关联文件', 'Check linked files'));
  modal.contentEl.createEl('p', {
    text: bi(
      '以下文件暂时找不到。请先等待同步完成。解除关联只修改看板，不会删除文件。',
      'These files could not be found. Wait for sync to finish. Unlinking changes only the board and never deletes files.'
    ),
  });
  const selected = new Set(missing);
  function apply(links: BoardLink[], destination?: TFile) {
    const edits = links
      .filter((l) => !resolveTarget(m, l.target, l.kind))
      .map((link) => ({ link, destination }));
    if (!applyLinkEdits(m, edits))
      new Notice(bi('文件或看板已变化，请重新检查', 'Files or board changed. Check again.'));
  }

  for (const link of missing) {
    const row = modal.contentEl.createDiv({ cls: 'ke-link-review-row' });
    const input = row.createEl('input', { type: 'checkbox' });
    input.checked = true;
    const label = row.createEl('label', { text: link.title });
    label.prepend(input);
    const info = label.ownerDocument.createElement('small');
    const type = 'content' in link.source ? bi('便签', 'Note') : bi('任务', 'Task');
    info.textContent = type + ' · ' + link.target;
    label.append(info);
    input.onchange = () => {
      if (input.checked) selected.add(link);
      else selected.delete(link);
      refresh();
    };
    row.createEl('button', { text: bi('重新关联', 'Relink') }).onclick = () => {
      const files = m.app.vault.getFiles().filter((f) => f !== m.file && f.extension === link.kind);
      if (!files.length) {
        new Notice(bi('没有可关联的文件', 'No matching files.'));
        return;
      }
      modal.close();
      selectAttachment(m.app, files, (file) => {
        if (m.app.vault.getAbstractFileByPath(file.path) === file && file.extension === link.kind)
          apply([link], file);
      });
    };
  }
  const actions = modal.contentEl.createDiv({ cls: 'modal-button-container' });
  actions.createEl('button', { text: bi('取消', 'Cancel') }).onclick = () => modal.close();
  const unlink = actions.createEl('button', { cls: 'mod-cta' });
  function refresh() {
    unlink.disabled = selected.size === 0;
    unlink.textContent = bi('解除选中关联', 'Unlink selected') + ' (' + selected.size + ')';
  }
  refresh();
  unlink.onclick = () => {
    modal.close();
    apply([...selected]);
  };
  modal.open();
}
