import EventEmitter from 'eventemitter3';
import { TFile, TFolder } from 'obsidian';
import { render } from 'preact';

import { createApp } from '../../src/DragDropApp';
import { KanbanView } from '../../src/KanbanView';
import { StateManager } from '../../src/StateManager';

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
  const plugin = {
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
    () => ({})
  );
  plugin.stateManagers.set(view.file, manager);
  await initialized;
  if (manager.hasError()) throw new Error(JSON.stringify(manager.state.data.errors));
  window.boardMarkdown = () => view.data;
  window.removeAttachment = (path) => {
    fileContents.delete(path);
    files.delete(path);
    manager.links.record(path);
    manager.reconcileLinks();
  };
  render(createApp(window, plugin), document.getElementById('app'));
};
