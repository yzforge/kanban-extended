import { EditorView } from '@codemirror/view';
import EventEmitter from 'eventemitter3';
import { MarkdownRenderer as HostMarkdown, TFile, TFolder } from 'obsidian';
import { render } from 'preact';

import { createApp } from '../../src/DragDropApp';
import { KanbanView } from '../../src/KanbanView';
import { SettingsManager } from '../../src/Settings';
import { StateManager } from '../../src/StateManager';
import {
  constructMenuDatePickerOnChange,
  constructMenuTimePickerOnChange,
  setMenuField,
} from '../../src/components/Item/helpers';
import { BasicMarkdownRenderer } from '../../src/components/MarkdownRenderer/MarkdownRenderer.tsx';
import { getBoardModifiers } from '../../src/helpers/boardModifiers';

// Exercise the real component's CodeMirror extensions and event lifetimes.
// Only the private Obsidian parent class is simulated.
class EditorHost {
  constructor(app, parent, owner) {
    this.app = app;
    this.owner = owner;
    this.editor = {
      newlineAndIndentContinueMarkdownList: () => {
        window.nativeListCalled = true;
        this.cm.dispatch(this.cm.state.replaceSelection('\n- [ ] '));
      },
    };
    this.cm = new EditorView({
      parent,
      extensions: [
        ...this.buildLocalExtensions(),
        EditorView.updateListener.of((update) => this.onUpdate(update, update.docChanged)),
      ],
    });
    window.editorMounts++;
  }
  buildLocalExtensions() {
    return [];
  }
  onUpdate() {}
  set(text) {
    this.cm.dispatch({ changes: { from: 0, to: this.cm.state.doc.length, insert: text } });
  }
}

// Only the host lifecycle and disk boundary are replaced. Use the plugin's
// actual portal, view settings, switching, drag manager and Markdown round-trip.
window.mountBoard = async (markdown) => {
  const leaf = { id: 'fixture' };
  const files = new Map();
  window.openedFiles = [];
  const fileContents = new Map();
  const app = (window.app = {
    plugins: { plugins: {}, enabledPlugins: new Set() },
    internalPlugins: { plugins: {} },
    vault: {
      getAbstractFileByPath: (path) => files.get(path) ?? null,
      getConfig: () => false,
      createFolder: async (path) => {
        const folder = Object.assign(new TFolder(), { path, name: path.split('/').pop() || path });
        files.set(path, folder);
        return folder;
      },
      create: async (path, content) => {
        const name = path.split('/').pop() || path;
        const dot = name.lastIndexOf('.');
        const file = Object.assign(new TFile(), {
          path,
          name,
          basename: dot > 0 ? name.slice(0, dot) : name,
          extension: dot > 0 ? name.slice(dot + 1) : '',
        });
        files.set(path, file);
        fileContents.set(path, content);
        return file;
      },
      read: async (file) => fileContents.get(file.path) ?? '',
      getFiles: () => [...files.values()].filter((f) => f instanceof TFile),
      process: async (file, transform) => {
        fileContents.set(file.path, transform(fileContents.get(file.path)));
      },
    },
    metadataCache: { getFirstLinkpathDest: (path) => files.get(path) ?? null },
    fileManager: {
      generateMarkdownLink: (file, _src, _sub, alias) =>
        alias ? `[[${file.path}|${alias}]]` : `[[${file.path}]]`,
    },
    workspace: {
      editorSuggest: { suggests: [] },
      activeLeaf: leaf,
      requestSaveLayout() {},
      getLeavesOfType: () => [],
      getLeaf: (mode, direction) => ({
        openFile: async (file) => {
          window.openedFiles.push({ path: file.path, mode, direction });
        },
      }),
      setActiveLeaf() {},
    },
  });
  window.vaultFiles = () => Object.fromEntries(fileContents.entries());
  window.editorMounts = 0;
  const plugin = {
    settings: {},
    MarkdownEditor: EditorHost,
    addChild: (editor) => editor,
    removeChild: (editor) => editor.cm.destroy(),
    app,
    useKanbanViews: () => [view],
    getKanbanView: () => view,
    getStateManager: (file) => plugin.stateManagers.get(file),
    stateManagers: new Map(),
  };
  let ready;
  const initialized = new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Board failed to initialize')), 5000);
    ready = () => {
      clearTimeout(timeout);
      resolve();
    };
  });
  const view = (leaf.view = Object.assign(Object.create(KanbanView.prototype), {
    plugin,
    app,
    leaf,
    data: markdown,
    viewSettings: {},
    emitter: new EventEmitter(),
    file: Object.assign(new TFile(), { path: 'Demo.md', basename: 'Demo', name: 'Demo.md' }),
    containerEl: document.querySelector('.workspace-leaf-content'),
    contentEl: document.querySelector('.view-content'),
    async prerender() {},
    initHeaderButtons() {},
    validatePreviewCache() {},
    requestSaveToDisk() {},
    async save() {
      if (window.failNextSave) {
        window.failNextSave = false;
        throw new Error('Fixture write failed');
      }
      window.lastSavedMarkdown = this.data;
    },
    populateViewState(settings) {
      KanbanView.prototype.populateViewState.call(this, settings);
      ready();
    },
  }));
  const manager = new StateManager(
    app,
    view,
    markdown,
    () => {},
    () => plugin.settings
  );
  plugin.stateManagers.set(view.file, manager);
  await initialized;
  if (manager.hasError()) throw new Error(JSON.stringify(manager.state.data.errors));
  window.boardMarkdown = () => view.data;
  window.boardManager = manager;
  window.BasicMarkdownRenderer = BasicMarkdownRenderer;
  window.openPreferences = () => {
    const host = document.body.appendChild(document.createElement('section'));
    const preferences = new SettingsManager(
      plugin,
      {
        onSettingsChange(settings) {
          plugin.settings = settings;
          manager.forceRefresh();
        },
      },
      plugin.settings
    );
    preferences.win = window;
    const refresh = () => {
      host.replaceChildren();
      preferences.renderLanguageSetting(host, refresh);
    };
    refresh();
    return preferences;
  };
  window.removeAttachment = (path) => {
    fileContents.delete(path);
    files.delete(path);
    manager.links.record(path);
    manager.reconcileLinks();
  };
  render(createApp(window, plugin), document.getElementById('app'));
};

window.probeMenu = (type) => {
  const stateManager = window.boardManager,
    item = stateManager.state.children[0].children[0];
  const boardModifiers = getBoardModifiers(stateManager.getAView(), stateManager);
  const args = { stateManager, item, boardModifiers };
  if (type === 'removeDate') setMenuField(args, 'date', null);
  if (type === 'removeTime') setMenuField(args, 'time', null);
  if (type === 'date') constructMenuDatePickerOnChange(args)([new Date(2026, 11, 28)]);
  if (type === 'time') constructMenuTimePickerOnChange(args)('14:00');
  if (type === 'archive') {
    stateManager.getAView().plugin.settings['archive-with-date'] = true;
    stateManager.getAView().plugin.settings['append-archive-date'] = true;
    boardModifiers.archiveItem([0, 0]);
  }
  const d = (
    type === 'archive'
      ? stateManager.state.data.archive[0]
      : stateManager.state.children[0].children[0]
  ).data;
  return [d.titleRaw, d.metadata.dueDateStr, d.metadata.timeStr, window.boardMarkdown()];
};

window.HostMarkdown = HostMarkdown;
