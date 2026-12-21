import { App, Modal, Notice, TFile, TFolder, Vault, normalizePath } from 'obsidian';
import { boardName } from 'src/helpers/boardName';
import { bi, t } from 'src/lang/helpers';
import { getBasicFrontmatter } from 'src/parsers/common';

export class NewBoardModal extends Modal {
  constructor(
    app: App,
    private parent: TFolder,
    private openBoard: (file: TFile) => Promise<void>
  ) {
    super(app);
  }

  onOpen() {
    const { vault } = this.app;
    this.titleEl.setText(t('Create new board'));
    const form = this.contentEl.createEl('form', { cls: 'kp-new-board' });
    const title = form.createEl('label', { text: bi('看板名称', 'Board name') });
    const name = title.createEl('input', { type: 'text', placeholder: t('Untitled Kanban') });
    const location = form.createEl('label', { text: bi('保存位置', 'Save to') });
    const folder = location.createEl('select', { cls: 'dropdown' });
    const root = vault.getRoot();
    const subFolders: TFolder[] = [];
    Vault.recurseChildren(root, (f) => {
      if (f instanceof TFolder && !f.isRoot()) {
        subFolders.push(f);
      }
    });
    subFolders.sort((a, b) => a.path.localeCompare(b.path));
    const folders = [root, ...subFolders];
    for (const f of folders) {
      folder.createEl('option', {
        value: f.path,
        text: f.isRoot() ? bi('库根目录', 'Vault root') : f.path,
      });
    }
    folder.value = this.parent.path;
    const feedback = form.createDiv({ cls: 'kp-form-error', attr: { role: 'alert' } });
    const actions = form.createDiv({ cls: 'modal-button-container' });
    const cancel = actions.createEl('button', { type: 'button', text: t('Cancel') });
    const create = actions.createEl('button', {
      type: 'submit',
      cls: 'mod-cta',
      text: bi('创建', 'Create'),
    });
    cancel.onclick = () => this.close();
    form.oninput = () => feedback.empty();
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (create.disabled) return;
      const base = boardName(name.value);
      if (!base) {
        feedback.setText(
          bi(
            '请输入有效名称，文件夹请在下方选择。',
            'Enter a valid file name without a folder path.'
          )
        );
        name.focus();
        return;
      }
      const target = folders.find((f) => f.path === folder.value);
      if (!target || (!target.isRoot() && vault.getAbstractFileByPath(target.path) !== target)) {
        feedback.setText(bi('请重新选择文件夹。', 'Choose an existing folder.'));
        return;
      }
      const path = normalizePath(target.path + '/' + base + '.md');
      if (vault.getAbstractFileByPath(path)) {
        feedback.setText(
          bi('已有同名文件，请换个名称。', 'File already exists. Choose another name.')
        );
        name.select();
        return;
      }
      create.disabled = true;
      let file: TFile;
      try {
        file = await vault.create(path, getBasicFrontmatter());
      } catch {
        create.disabled = false;
        feedback.setText(
          bi(
            '创建失败，请检查名称和文件夹权限。',
            'Could not create the board. Check the name and folder permissions.'
          )
        );
        return;
      }
      this.close();
      try {
        await this.openBoard(file);
      } catch {
        new Notice(bi('已创建，请手动打开 ', 'Board created. Open it manually at ') + file.path);
      }
    };
    name.focus();
  }

  onClose() {
    this.contentEl.empty();
  }
}
