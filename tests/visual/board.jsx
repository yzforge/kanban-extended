import EventEmitter from 'eventemitter3';
import { TFile } from 'obsidian';
import { render } from 'preact';

import { createApp } from '../../src/DragDropApp';
import { KanbanView } from '../../src/KanbanView';
import { StateManager } from '../../src/StateManager';

// Only the host lifecycle and disk boundary are replaced. Use the plugin's
// actual portal, view settings, switching, drag manager and Markdown round-trip.
window.mountBoard = async (markdown) => {
  const leaf = { id: 'fixture' };
  const app = (window.app = {
    plugins: { plugins: {}, enabledPlugins: new Set() },
    internalPlugins: { plugins: {} },
    vault: { getAbstractFileByPath: () => null, getConfig: () => false },
    metadataCache: { getFirstLinkpathDest: () => null },
    workspace: { editorSuggest: { suggests: [] }, activeLeaf: leaf, requestSaveLayout() {} },
  });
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
  render(createApp(window, plugin), document.getElementById('app'));
};
