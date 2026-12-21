import { App, FuzzySuggestModal, Modal, TFile } from 'obsidian';
import { bi } from 'src/lang/helpers';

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
