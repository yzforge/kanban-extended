import { TFile } from 'obsidian';
import type { StateManager } from 'src/StateManager';
import type { Item, ProjectNote } from 'src/components/types';
import { defaultDateTrigger } from 'src/settingHelpers';

import { LinkKind, attachmentLink, resolveTarget, targetPath } from './boardFiles';
import { findCanvasLinkSpan } from './noteCanvas';
import {
  extractStandaloneNoteLinkTarget,
  stripStructuredMetadataFromFirstLine,
  unlinkProjectNoteContent,
} from './taskMetadata';

type Source = Item | ProjectNote;
export interface BoardLink {
  source: Source;
  kind: LinkKind;
  target: string;
  token: string;
  alias: string;
  title: string;
  standalone: boolean;
  start: number;
  file: TFile | null;
}

function raw(source: Source) {
  return 'content' in source ? source.content : source.data.titleRaw;
}

// Only the title and its optional trailing canvas belong to the board.
// Keep offsets into the original line so a change never rebuilds metadata or body text.
export function boardLinks(m: StateManager) {
  const links: BoardLink[] = [];
  const trigger = m.getSetting('date-trigger') || defaultDateTrigger;
  const levels = m.getPriorityLevels();
  function read(source: Source) {
    const line = raw(source).split(/\r?\n/, 1)[0];
    if (!line.includes('[')) return;
    const heading =
      'content' in source
        ? line.trim()
        : stripStructuredMetadataFromFirstLine(line, trigger, true, levels);
    const canvas = findCanvasLinkSpan(heading);
    const suffix = canvas && canvas.end === heading.length ? canvas : null;
    const label = suffix ? heading.slice(0, suffix.start).trimEnd() : heading;
    const md = findCanvasLinkSpan(label) ? null : extractStandaloneNoteLinkTarget(label);
    const title = (md ? unlinkProjectNoteContent(label) : label) || suffix?.standaloneAlias;
    function add(kind: LinkKind, token: string, target: string, alias: string) {
      const start = kind === 'canvas' ? line.lastIndexOf(token) : line.indexOf(token);
      if (start < 0 || !alias || !target.split('#')[0]) return;
      links.push({
        source,
        kind,
        target,
        token,
        alias,
        title,
        standalone: token === heading,
        start,
        file: resolveTarget(m, target, kind),
      });
    }
    if (md) add('md', label, md, title);
    if (suffix && !/^(?:[a-z][\w+.-]*:|\/\/)/i.test(suffix.target))
      add('canvas', suffix.raw, suffix.target, findCanvasLinkSpan(suffix.raw)?.standaloneAlias);
  }
  for (const lane of m.state.children) lane.children.forEach(read);
  (m.state.data.notes || []).forEach(read);
  return links;
}

export interface LinkEdit {
  link: BoardLink;
  destination?: TFile;
}

// Replace from right to left. When a dialog has gone stale, the original
// source object is no longer in the board and its edits are ignored.
export function applyLinkEdits(m: StateManager, edits: LinkEdit[]) {
  if (!edits.length || !m.getAView()) return false;
  const replacements = new Map<Source, string>();
  for (const { link, destination } of edits.sort((a, b) => b.link.start - a.link.start)) {
    const { source, token, start, alias, target, kind } = link;
    const text = replacements.get(source) ?? raw(source);
    const fragment = target.includes('#') ? target.slice(target.indexOf('#')) : '';
    const replacement = destination
      ? attachmentLink(destination.path, alias, token.startsWith('[['), fragment)
      : kind === 'md' || link.standalone
        ? alias
        : '';
    const before = text.slice(0, start);
    replacements.set(
      source,
      (replacement ? before : before.trimEnd()) + replacement + text.slice(start + token.length)
    );
  }
  const board = m.state;
  let changed = false;
  const children = board.children.map((lane) => {
    let dirty = false;
    const items = lane.children.map((item) => {
      const next = replacements.get(item);
      if (!next || next === raw(item)) return item;
      dirty = changed = true;
      return m.updateItemContent(item, next);
    });
    return dirty ? { ...lane, children: items } : lane;
  });
  const notes = (board.data.notes || []).map((note) => {
    const content = replacements.get(note);
    if (!content || content === note.content) return note;
    changed = true;
    return { ...note, content };
  });
  return changed && m.setState({ ...board, children, data: { ...board.data, notes } });
}

interface Snapshot {
  cursor: number;
  paths: Map<string, string>;
  pending: Map<string, string>;
}

function key(link: BoardLink) {
  return link.kind + ':' + link.target;
}

// Session only. A closed board consumes observed events on its next open,
// never by rewriting the file behind the editor's back. No persistent index.
export class BoardLinks {
  private snapshots = new WeakMap<TFile, Snapshot>();
  private changes: { from: string; to?: string }[] = [];
  private cursor = 0;
  schedule: () => void = () => {};

  record(from: string, to?: string) {
    this.changes.push({ from: from.normalize('NFC'), to: to?.normalize('NFC') });
    if (this.changes.length > 512) this.changes.shift();
    this.cursor++;
    this.schedule();
  }

  remember(m: StateManager) {
    const previous = this.snapshots.get(m.file);
    // Keep the pre-delete paths intact until the batch is consumed.
    if ((previous?.cursor ?? 0) !== this.cursor) return;
    this.capture(m, boardLinks(m));
  }

  private capture(
    m: StateManager,
    links: BoardLink[],
    pending = this.snapshots.get(m.file)?.pending
  ) {
    const waiting = new Map<string, string>();
    const paths = new Map<string, string>();
    for (const link of links) {
      if (link.file) paths.set(key(link), link.file.path.normalize('NFC'));
      else if (pending?.has(key(link))) waiting.set(key(link), pending.get(key(link)));
    }
    this.snapshots.set(m.file, { cursor: this.cursor, paths, pending: waiting });
  }

  reconcile(m: StateManager) {
    const before = this.snapshots.get(m.file);
    const links = boardLinks(m);
    const count = this.cursor - (before?.cursor ?? 0);
    const edits: LinkEdit[] = [];
    const pending = new Map<string, string>();
    // If the history overflowed, don't replay a partial rename chain.
    if ((count || before?.pending.size) && count <= this.changes.length) {
      const events = this.changes.slice(this.changes.length - count);
      for (const link of links) {
        const waiting = before?.pending.get(key(link));
        const prior = waiting || before?.paths.get(key(link));
        const explicit = targetPath(link.target, link.kind).normalize('NFC');
        if (!prior && (!explicit.includes('/') || /^\.\.?\//.test(explicit))) continue;
        const original = prior || explicit;
        let path = original;
        for (const { from, to } of events) {
          // A folder event alone cannot prove an already-missing child ever existed.
          if (path !== from && (!prior || !path.startsWith(from + '/'))) continue;
          if (!to) {
            path = '';
            break;
          }
          path = to + path.slice(from.length);
        }
        if (path === original && !waiting) continue;
        // Sync and atomic saves may replace a file at the same path.
        if (waiting ? link.file : m.app.vault.getAbstractFileByPath(original)) continue;
        if (!path) {
          if (!link.file || prior) edits.push({ link });
          continue;
        }
        const destination = m.app.vault.getAbstractFileByPath(path);
        if (
          destination instanceof TFile &&
          destination.path.toLowerCase().endsWith('.' + link.kind)
        )
          edits.push({ link, destination });
        else if (!destination && path.toLowerCase().endsWith('.' + link.kind))
          pending.set(key(link), path);
      }
    }
    const refresh = links.some((l) => before?.paths.get(key(l)) !== l.file?.path.normalize('NFC'));
    this.capture(m, links, pending);
    if (!applyLinkEdits(m, edits) && refresh) m.softRefresh();
  }
}
