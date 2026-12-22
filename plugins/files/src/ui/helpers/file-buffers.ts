/**
 * @module harness-files/ui/helpers/file-buffers
 * @description Unsaved editor text, kept outside the editor component.
 * @summary As in an IDE: a file changed and not saved stays so through any change of tab, session,
 * workspace or route, with its undo history and cursor. Held in the memory of the page, keyed by
 * `<workspace root>::<path>`; while any text is unsaved the browser warns before the page goes.
 */
import { signal } from "@angular/core";
import { moveDrafts } from "./draft-backup";

/** The editor text of one file next to what was last read or saved. */
export interface FileBuffer {
  readonly text: string;
  readonly saved: string;
  /** Version the saved text was read with: a save against another one is refused. */
  readonly version: string;
  /** Editor state (document, cursor, undo history) taken when the editor went away. */
  readonly state?: { readonly doc?: string };
}

const buffers = signal<ReadonlyMap<string, FileBuffer>>(new Map());

const unsaved = (buffer: FileBuffer | undefined): boolean => !!buffer && buffer.text !== buffer.saved;

function warn(event: Event): void {
  event.preventDefault();
}

function change(edit: (next: Map<string, FileBuffer>) => void): void {
  buffers.update((all) => {
    const next = new Map(all);
    edit(next);
    return next;
  });
  if (typeof window === "undefined") return;
  if ([...buffers()].some(([, buffer]) => unsaved(buffer))) window.addEventListener("beforeunload", warn);
  else window.removeEventListener("beforeunload", warn);
}

/** The buffer of a file, if one was edited. Reactive. */
export function fileBuffer(key: string): FileBuffer | undefined {
  return buffers().get(key);
}

/** Whether a file has text that is not saved. Reactive. */
export function isFileUnsaved(key: string): boolean {
  return unsaved(buffers().get(key));
}

/** Whether a file, or any file of a folder, has text that is not saved. */
export function hasUnsavedText(key: string): boolean {
  return [...buffers()].some(([other, buffer]) => (other === key || other.startsWith(`${key}/`)) && unsaved(buffer));
}

/** Keeps the text of a file; fields not given stay. */
export function keepFileBuffer(key: string, buffer: FileBuffer): void {
  change((all) => all.set(key, { ...all.get(key), ...buffer }));
}

/** Forgets the text of a file. */
export function dropFileBuffer(key: string): void {
  if (buffers().has(key)) change((all) => all.delete(key));
}

/**
 * @description Takes the text of a renamed file or folder along, or forgets a deleted one
 * @summary Covers files whose tab is closed, and their drafts in browser storage.
 * @param {string} from - `<workspace root>::<path>` of the file or folder.
 * @param {string | null} to - its new key, or `null` when it was deleted.
 * @returns {void}
 */
export function moveFileText(from: string, to: string | null): void {
  const under = (key: string): boolean => key === from || key.startsWith(`${from}/`);
  change((all) => {
    for (const [key, buffer] of [...all]) {
      if (!under(key)) continue;
      all.delete(key);
      if (to !== null) all.set(to + key.slice(from.length), buffer);
    }
  });
  moveDrafts(under, (key) => (to === null ? null : to + key.slice(from.length)));
}
