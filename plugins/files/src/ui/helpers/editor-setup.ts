/**
 * @module harness-files/ui/helpers/editor-setup
 * @description CodeMirror editor of a workspace file, through the shared text editor of the core plugin.
 * @summary Keeps the old file-shaped API over `createTextEditor`: the path names the editable content
 * and picks JavaScript or TypeScript when no language is given.
 */
import { createTextEditor, FLASH_MS } from "@decaf-ts/harness-core/ui";
import type { Extension } from "@codemirror/state";
import type { TextEditorEvents, TextEditorHandle, TextEditorSelection } from "@decaf-ts/harness-core/ui";

/** What the editor reports to its component. */
export type FileEditorEvents = TextEditorEvents;

/** A selection with its lines and where its end sits inside the editor. */
export type FileEditorSelection = TextEditorSelection;

/** A mounted editor. */
export type FileEditorHandle = TextEditorHandle;

/** How long revealed lines stay marked. */
export { FLASH_MS };

/** Options of {@link createFileEditor}. */
export interface FileEditorOptions {
  readonly parent: HTMLElement;
  readonly path: string;
  readonly text: string;
  readonly readOnly: boolean;
  readonly dark: boolean;
  readonly events: FileEditorEvents;
  /** Language extensions resolved from the `languages` extra; absent falls back to JavaScript or TypeScript by the extension. */
  readonly language?: readonly Extension[];
  /** A {@link FileEditorHandle.snapshot} to start from instead of `text`. */
  readonly state?: { readonly doc?: string };
}

/**
 * @description Mount an editor of a workspace file in an element
 * @param {FileEditorOptions} options - element, file and callbacks.
 * @returns {Promise<FileEditorHandle>} the mounted editor.
 * @function createFileEditor
 */
export async function createFileEditor(options: FileEditorOptions): Promise<FileEditorHandle> {
  return createTextEditor({
    parent: options.parent,
    text: options.text,
    ariaLabel: options.path,
    path: options.path,
    readOnly: options.readOnly,
    dark: options.dark,
    language: options.language,
    state: options.state,
    events: options.events,
  });
}
