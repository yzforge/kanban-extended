import { App, Setting, TFile, TFolder, Vault } from 'obsidian';

import { KanbanSettings, SettingsManager } from './Settings';
import { getTemplatePlugins } from './components/helpers';
import { t } from './lang/helpers';

export const defaultDateTrigger = '@';
export const defaultTimeTrigger = '@@';
export const defaultMetadataPosition = 'body';

export interface SelectChoice {
  value: string;
  label: string;
}

export function getFolderChoices(app: App): SelectChoice[] {
  const folderList: SelectChoice[] = [];

  Vault.recurseChildren(app.vault.getRoot(), (f) => {
    if (f instanceof TFolder) {
      folderList.push({
        value: f.path,
        label: f.path,
      });
    }
  });

  return folderList.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
}

export function getTemplateChoices(app: App, folderStr?: string): SelectChoice[] {
  const fileList: SelectChoice[] = [];

  let folder = folderStr ? app.vault.getAbstractFileByPath(folderStr) : null;

  if (!folder || !(folder instanceof TFolder)) {
    folder = app.vault.getRoot();
  }

  Vault.recurseChildren(folder as TFolder, (f) => {
    if (f instanceof TFile) {
      fileList.push({
        value: f.path,
        label: f.basename,
      });
    }
  });

  return fileList.sort((a, b) => a.label.localeCompare(b.label, 'zh-CN'));
}

export function getListOptions(app: App) {
  const { templateFolder, templatesEnabled, templaterPlugin } = getTemplatePlugins(app);

  const templateFiles = getTemplateChoices(app, templateFolder);
  const vaultFolders = getFolderChoices(app);

  let templateWarning = '';

  if (!templatesEnabled && !templaterPlugin) {
    templateWarning = t('Note: No template plugins are currently enabled.');
  }

  return {
    templateFiles,
    vaultFolders,
    templateWarning,
  };
}

interface CreateSearchSelectParams {
  choices: SelectChoice[];
  key: keyof KanbanSettings;
  warningText?: string;
  local: boolean;
  placeHolderStr: string;
  manager: SettingsManager;
}

export function createSearchSelect({
  choices,
  key,
  warningText,
  local,
  placeHolderStr,
  manager,
}: CreateSearchSelectParams) {
  return (setting: Setting) => {
    const [value, globalValue] = manager.getSetting(key, local);

    setting.addDropdown((dropdown) => {
      const globalMatch =
        typeof globalValue === 'string' && globalValue
          ? choices.find((c) => c.value === globalValue)
          : undefined;

      dropdown.addOption(
        '',
        globalMatch ? `${globalMatch.label}（${t('default')}）` : placeHolderStr
      );

      for (const item of choices) {
        if (globalMatch && item.value === globalMatch.value) continue;
        dropdown.addOption(item.value, item.label);
      }

      if (typeof value === 'string' && choices.some((c) => c.value === value)) {
        dropdown.setValue(value);
      } else {
        dropdown.setValue('');
      }

      dropdown.onChange((val) => {
        if (val) {
          manager.applySettingsUpdate({
            [key]: { $set: val },
          });
        } else {
          manager.applySettingsUpdate({
            $unset: [key],
          });
        }
      });
    });

    if (warningText) {
      setting.descEl.createDiv({}, (div) => {
        div.createEl('strong', { text: warningText });
      });
    }
  };
}
