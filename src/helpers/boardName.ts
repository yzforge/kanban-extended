// Board titles are file names. Folder selection is separate and never parsed from a title.
export function boardName(input: string): string | null {
  const name = input.trim().replace(/\.md$/i, '').trim();
  return !name || name.startsWith('.') || name.endsWith('.') || /[\\/:*?"<>|\n\r\t]/.test(name)
    ? null
    : name;
}
