// Let the native textarea handle newlines and the IME handle candidate selection.
export function handleNoteKey(e: KeyboardEvent, save: () => void, cancel?: () => void) {
  if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return;
  if (e.key === 'Escape' && cancel) {
    e.preventDefault();
    e.stopPropagation();
    cancel();
    return;
  }
  if (e.key !== 'Enter' || e.shiftKey || e.altKey) return;
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) save();
}
