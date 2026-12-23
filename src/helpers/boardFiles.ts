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

export type LinkKind = 'md' | 'canvas';

export function targetPath(target: string, kind: LinkKind) {
  const path = target.split('#')[0].trim();
  return path && kind === 'md' && !/\.md$/i.test(path) ? path + '.md' : path;
}

export function resolveTarget(manager: StateManager, target: string, kind: LinkKind): TFile | null {
  if (!target) return null;
  const { vault, metadataCache } = manager.app;
  const full = targetPath(target, kind);
  if (!full) return null;
  const qualified = full.includes('/') && !/^\.\.?\//.test(full);
  // Never silently switch an explicit vault path to a same-named file elsewhere.
  const exact = () => vault.getAbstractFileByPath(normalizePath(full));
  const cached = () => metadataCache.getFirstLinkpathDest(target.split('#')[0], manager.file.path);
  const file = qualified ? exact() : cached() || exact();
  if (!(file instanceof TFile) || !file.path.toLowerCase().endsWith('.' + kind)) return null;
  return vault.getAbstractFileByPath(file.path) === file ? file : null;
}

// Keep the user's link style, but never let "shortest path" obscure the
// attachment's identity when another project later adds a file of the same name.
export function attachmentLink(path: string, alias: string, wiki: boolean, fragment = '') {
  if (wiki && !/[[\]|#]/.test(path))
    return '[[' + path + fragment + (alias ? '|' + alias : '') + ']]';
  const encoded = path
    .split('/')
    .map(encodeURIComponent)
    .join('/')
    .replace(/\(/g, '%28')
    .replace(/\)/g, '%29');
  return '[' + alias + '](' + encoded + fragment + ')';
}
