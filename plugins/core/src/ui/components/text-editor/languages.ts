/**
 * @module harness-core/ui/components/text-editor/languages
 * @description Seam through which a plugin gives the text editor the grammars it can colour.
 * @summary The core plugin ships no grammar beyond JavaScript and TypeScript. A plugin that owns an
 * extras store (the files plugin, with the `languages` extra) answers here; without one the editor
 * keeps plain text.
 */
import { InjectionToken } from "@angular/core";
import type { Extension } from "@codemirror/state";

/** Grammars the editor may colour, by file path or language key. */
export interface HarnessEditorLanguages {
  /** CodeMirror language extensions of one path or language key; empty for plain text. */
  extensionsFor(path: string): Promise<Extension[]>;
}

export const PLAIN_LANGUAGES: HarnessEditorLanguages = {
  extensionsFor: async () => [],
};

/**
 * @description Language source of `ngx-decaf-harness-text-editor`
 * @summary `providedIn: "root"` with plain text; the files plugin replaces it when its shell is provided.
 * @const HARNESS_EDITOR_LANGUAGES
 * @type {InjectionToken<HarnessEditorLanguages>}
 */
export const HARNESS_EDITOR_LANGUAGES = new InjectionToken<HarnessEditorLanguages>(
  "HARNESS_EDITOR_LANGUAGES",
  { providedIn: "root", factory: () => PLAIN_LANGUAGES }
);
