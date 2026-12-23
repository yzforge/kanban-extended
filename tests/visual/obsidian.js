import { createElement, icons } from 'lucide';

export { default as moment } from 'moment';
export { load as parseYaml, dump as stringifyYaml } from 'js-yaml';
export const getLanguage = () => document.documentElement.lang;
export const normalizePath = (path) => path;
export const Platform = { isDesktop: true, isMacOS: true };
export class PluginSettingTab {}
export class Modal {
  constructor() {
    this.el = document.createElement('dialog');
    this.titleEl = {
      setText: (t) => {
        this.el.textContent = t;
      },
    };
    const elements = (parent) => ({
      createEl(tag, opts = {}) {
        const el = document.createElement(tag);
        el.textContent = opts.text || '';
        el.className = opts.cls || '';
        if (opts.type) el.type = opts.type;
        parent.append(el);
        return el;
      },
      createDiv(opts) {
        return elements(this.createEl('div', opts));
      },
    });
    this.contentEl = elements(this.el);
  }
  open() {
    document.body.append(this.el);
    this.el.showModal();
  }
  close() {
    this.el.remove();
    this.onClose?.();
  }
}
export class FuzzySuggestModal extends Modal {
  setPlaceholder() {}
  open() {
    for (const file of this.getItems()) {
      this.contentEl.createEl('button', { text: this.getItemText(file) }).onclick = () => {
        this.onChooseItem(file);
        this.close();
      };
    }
    super.open();
  }
}
export class TextFileView {}
export class MarkdownView {}
export class TFile {}
export class TFolder {}
export class Menu {
  items = [];
  addSeparator() {
    return this;
  }
  addItem(configure) {
    const item = {
      setTitle(title) {
        this.title = title;
        return this;
      },
      setIcon() {
        return this;
      },
      setDisabled(disabled) {
        this.disabled = disabled;
        return this;
      },
      setChecked() {
        return this;
      },
      setSubmenu() {
        const submenu = new Menu();
        this.action = (e) => submenu.showAtMouseEvent(e);
        return submenu;
      },
      onClick(callback) {
        this.action = callback;
        return this;
      },
    };
    configure(item);
    this.items.push(item);
    return this;
  }
  showAtMouseEvent(e) {
    this.showAtPosition({ x: e.clientX, y: e.clientY });
  }
  showAtPosition({ x, y }) {
    const menu = document.createElement('div');
    Object.assign(menu.style, {
      position: 'fixed',
      top: y + 'px',
      left: x + 'px',
      zIndex: 100,
      display: 'grid',
    });
    for (const item of this.items) {
      const button = document.createElement('button');
      button.textContent = item.title;
      button.disabled = !!item.disabled;
      button.onclick = (e) => {
        menu.remove();
        item.action(e);
      };
      menu.append(button);
    }
    document.body.append(menu);
  }
}
export class Notice {
  constructor(text) {
    document.getElementById('notice').textContent = text;
  }
}
export function setIcon(el, name) {
  const id = name.replace(/^lucide-/, '').replace(/(^|-)(\w)/g, (_, sep, c) => c.toUpperCase());
  const icon = icons[id];
  if (icon) el.replaceChildren(createElement(icon, { class: 'svg-icon' }));
}
export function debounce(fn, timeout) {
  let timer;
  const cancel = () => clearTimeout(timer);
  return Object.assign(
    (...args) => {
      cancel();
      timer = setTimeout(() => fn(...args), timeout);
    },
    { cancel }
  );
}

window.activeWindow = window;
window.activeDocument = document;
Object.defineProperties(Node.prototype, {
  win: { get: () => window },
  doc: { get: () => document },
  instanceOf: {
    value(type) {
      return this instanceof type;
    },
  },
});
Object.defineProperties(Array.prototype, {
  first: {
    value() {
      return this[0];
    },
  },
  last: {
    value() {
      return this.at(-1);
    },
  },
  contains: { value: Array.prototype.includes },
});
export class Vault {}
export class Setting {}
export class Keymap {}
export const getLinkpath = (text) => text.split('#')[0];
export const parseLinktext = (text) => ({ path: getLinkpath(text), subpath: '' });
export const htmlToMarkdown = () => {
  throw new Error('HTML paste requires Obsidian');
};
Object.defineProperty(Event.prototype, 'targetNode', {
  get() {
    return this.target;
  },
});
HTMLElement.prototype.onNodeInserted = function (fn) {
  if (this.isConnected) queueMicrotask(fn);
};
Object.defineProperty(Array.prototype, 'remove', {
  value(item) {
    const i = this.indexOf(item);
    if (i !== -1) this.splice(i, 1);
  },
});
HTMLElement.prototype.addClass = function (name) {
  this.classList.add(name);
};
HTMLElement.prototype.removeClass = function (name) {
  this.classList.remove(name);
};
HTMLElement.prototype.hasClass = function (name) {
  return this.classList.contains(name);
};
