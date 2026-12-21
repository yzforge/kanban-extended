import { TFile, TFolder, normalizePath } from 'obsidian';
import type { StateManager } from 'src/StateManager';

// A single vault-relative directory for all board-owned files. Never allow
// a blank or malformed setting to escape the board folder.
export function docsPath(manager: StateManager) {
  const raw = manager.getSetting('board-docs-subfolder');
  const folder =
    typeof raw === 'string' ? raw.trim().replace(/\{board\}/g, () => manager.file.basename) : '';
  const safe =
    folder && !folder.split(/[\\/]/).some((part) => !part.trim() || /^\.{1,2}$/.test(part.trim()));
  const parent = manager.file.parent?.path || '';
  return normalizePath(
    [parent === '/' ? '' : parent, safe ? folder : 'docs'].filter(Boolean).join('/')
  );
}

export async function ensureDocs(manager: StateManager) {
  const vault = manager.app.vault;
  let current = '';
  for (const segment of docsPath(manager).split('/')) {
    current = current ? current + '/' + segment : segment;
    if (!vault.getAbstractFileByPath(current)) {
      try {
        await vault.createFolder(current);
      } catch (error) {
        if (!(vault.getAbstractFileByPath(current) instanceof TFolder)) throw error;
      }
    }
    if (!(vault.getAbstractFileByPath(current) instanceof TFolder))
      throw new Error('Invalid board directory');
  }
  return current;
}

export function resolveTarget(
  manager: StateManager,
  target: string,
  kind: 'md' | 'canvas'
): TFile | null {
  if (!target) return null;
  const { vault, metadataCache } = manager.app;
  const path = target.split('#')[0];
  if (!path) return null;
  const resolved = metadataCache.getFirstLinkpathDest(path, manager.file.path);
  const full = kind === 'md' && !/\.md$/i.test(path) ? path + '.md' : path;
  const candidate = resolved || vault.getAbstractFileByPath(normalizePath(full));
  if (!(candidate instanceof TFile) || !candidate.path.toLowerCase().endsWith('.' + kind))
    return null;
  const live = vault.getAbstractFileByPath(candidate.path);
  return live instanceof TFile ? live : null;
}

export function matchesDeleted(manager: StateManager, target: string, deleted: TFile) {
  if (!target) return false;
  const path = deleted.path.normalize('NFC');
  const kind = /\.canvas$/i.test(path) ? 'canvas' : 'md';
  const resolved = manager.app.metadataCache.getFirstLinkpathDest(
    target.split('#')[0],
    manager.file.path
  );
  if (resolved) return resolved.path.normalize('NFC') === path;
  const raw = target.normalize('NFC').split('#')[0].trim();
  if (!raw) return false;
  const name = kind === 'md' && !/\.md$/i.test(raw) ? raw + '.md' : raw;
  const parent = manager.file.path.split('/').slice(0, -1);
  const relative = [...parent];
  for (const part of name.split('/')) {
    if (part === '..') {
      if (!relative.length) return false;
      relative.pop();
    } else if (part !== '.') relative.push(part);
  }
  // Short links are ambiguous after deletion. Only use the board's own
  // directory as a fallback, never a basename anywhere in the vault.
  if (!name.includes('/')) return path === docsPath(manager).normalize('NFC') + '/' + name;
  return name === path || relative.join('/').normalize('NFC') === path;
}
