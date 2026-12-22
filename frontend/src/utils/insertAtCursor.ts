/** Inserta en un editor donde estaba el cursor o, si no estaba en él, al final. */
export function insertAtCursor(editor: HTMLElement | null, html: string) {
  if (!editor) return;
  editor.focus();
  const selection = window.getSelection();
  let range = selection?.rangeCount ? selection.getRangeAt(0) : null;
  if (!range || !editor.contains(range.commonAncestorContainer)) {
    range = document.createRange();
    range.selectNodeContents(editor);
    range.collapse(false);
  }
  range.deleteContents();
  const holder = document.createElement('template');
  holder.innerHTML = html;
  const last = holder.content.lastChild;
  range.insertNode(holder.content);
  if (last) range.setStartAfter(last);
  range.collapse(true);
  selection?.removeAllRanges();
  selection?.addRange(range);
}
