/**
 * @module harness-agents/ui/testing/editor
 * @description Drives the shared text editor in the screen specs: its text, typing and leaving it.
 */
import { EditorView } from "@codemirror/view";

/** The CodeMirror view of the editor with the given test id. */
export function editorOf(testId: string): EditorView {
  const dom = document.querySelector<HTMLElement>(`[data-testid="${testId}"] .cm-editor`);
  if (!dom) throw new Error(`No text editor mounted at ${testId}`);
  const view = EditorView.findFromDOM(dom);
  if (!view) throw new Error(`No CodeMirror view at ${testId}`);
  return view;
}

/** Text of the editor with the given test id. */
export function editorText(testId: string): string {
  return editorOf(testId).state.doc.toString();
}

/** Replaces the whole text of the editor, as typing would. */
export function typeInto(testId: string, text: string): void {
  const view = editorOf(testId);
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text } });
}

/** Gives the editor the focus and takes it away, which commits the text. */
export function leaveEditor(testId: string): void {
  const content = editorOf(testId).contentDOM;
  content.focus();
  content.blur();
}

/** jsdom has no layout; CodeMirror measures text ranges. Call before mounting an editor. */
export function patchRanges(): void {
  Range.prototype.getClientRects ??= () => [] as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect ??= () => new DOMRect();
}
