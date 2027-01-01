/**
 * @module harness-prompt-studio/ui/components/variable-popover/variable-extension
 * @description CodeMirror extensions of Prompt Studio blocks: variable highlight, pointing and
 * focusing a variable, and the variable-name offers while typing `{{`.
 * @summary Uses the shared scanner, so what is highlighted, what is completed and what is
 * substituted cannot disagree. CodeMirror loads on demand; the extension reads the latest
 * variables through the source the caller gives and `refresh` repaints the marks when they change.
 */
import type { Extension } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import { extractTemplateVarSpans } from "../../../shared/template";
import {
  harnessPromptStudioVariablePopoverTheme,
  type PromptStudioVariableInfo,
  type PromptStudioVariableOffer,
  type PromptStudioVariableScope,
} from "./theme";

/** Where the typed `{{` began, for completing the chosen name. */
export interface PromptStudioSuggestion {
  readonly prefix: string;
  readonly from: number;
  readonly to: number;
  readonly names: readonly PromptStudioVariableOffer[];
  /** Index of the offer the arrow keys currently point at. */
  readonly active: number;
}

/** What the extensions read and report back to the block component. */
export interface PromptStudioVariableSource {
  /** Value and scope of a known variable, or `null` when neither scope declares it. */
  resolve(name: string): PromptStudioVariableInfo | null;
  /** Prompt and project variable names offered while typing. */
  names(): readonly PromptStudioVariableOffer[];
  /** Pointer or cursor is over a variable, or left it (`null`). */
  hover(variable: PromptStudioVariableInfo | null): void;
  /** The person pressed a highlighted variable. */
  activate(variable: PromptStudioVariableInfo): void;
  /** Offers of names while typing `{{`, or `null` when there is nothing to offer. */
  suggest(suggestion: PromptStudioSuggestion | null): void;
  /** Ctrl or Cmd + Enter: saves the variant without typing a newline. */
  save?(): void;
  /** Ctrl or Cmd + Shift + Enter: saves and adds a text block after this one. */
  saveAndAdd?(): void;
}

/** The mounted extensions and the two actions the block component calls into them. */
export interface PromptStudioVariableExtensions {
  readonly extensions: Extension[];
  /** Repaints the highlights after a change of the prompt or project variables. */
  refresh(): void;
  /** Completes the open suggestion with the chosen variable name. */
  accept(name: string): boolean;
}

/**
 * @description Scope of a variable found in a text
 * @summary A known project variable keeps its scope; anything else (a prompt one or one not
 * declared yet) counts as prompt scope.
 * @param {string} name - variable name.
 * @param {Pick<PromptStudioVariableSource, "resolve">} source - resolves the variables.
 * @return {PromptStudioVariableScope} the scope of the highlight.
 * @function scopeOfVariable
 */
export function scopeOfVariable(
  name: string,
  source: Pick<PromptStudioVariableSource, "resolve">
): PromptStudioVariableScope {
  return source.resolve(name)?.scope ?? "prompt";
}

/**
 * @description Build the variable extensions of one editor, loading CodeMirror on demand
 * @param {PromptStudioVariableSource} source - reads the variables and reports interactions.
 * @return {Promise<PromptStudioVariableExtensions>} extensions, `refresh` and `accept`.
 * @function promptStudioVariableExtensions
 */
export async function promptStudioVariableExtensions(
  source: PromptStudioVariableSource
): Promise<PromptStudioVariableExtensions> {
  const [{ StateField, StateEffect }, { Decoration, EditorView, ViewPlugin, keymap }] =
    await Promise.all([import("@codemirror/state"), import("@codemirror/view")]);
  const views = new Set<EditorView>();
  let pending: {
    view: EditorView;
    prefix: string;
    from: number;
    to: number;
    names: readonly PromptStudioVariableOffer[];
    active: number;
  } | null = null;
  const refreshEffect = StateEffect.define<null>();

  const infoFor = (name: string): PromptStudioVariableInfo =>
    source.resolve(name) ?? { name, scope: "prompt", value: "" };

  const nameAt = (doc: { toString(): string }, position: number): string | null => {
    for (const span of extractTemplateVarSpans(doc.toString())) {
      if (position >= span.start && position <= span.end) return span.name;
    }
    return null;
  };

  const build = (doc: { toString(): string }) =>
    Decoration.set(
      extractTemplateVarSpans(doc.toString()).map((span) =>
        Decoration.mark({
          class:
            scopeOfVariable(span.name, source) === "project"
              ? harnessPromptStudioVariablePopoverTheme.projectMark
              : harnessPromptStudioVariablePopoverTheme.promptMark,
        }).range(span.start, span.end)
      ),
      true
    );

  const decorations = StateField.define({
    create: (editorState) => build(editorState.doc),
    update: (value, transaction) => {
      if (transaction.docChanged) return build(transaction.state.doc);
      if (transaction.effects.some((effect) => effect.is(refreshEffect))) {
        return build(transaction.state.doc);
      }
      return value;
    },
    provide: (field) => EditorView.decorations.from(field),
  });

  const leave = (): void => source.hover(null);
  class Tracker {
    constructor(readonly editor: EditorView) {
      views.add(editor);
      editor.dom.addEventListener("mouseleave", leave);
    }
    destroy(): void {
      views.delete(this.editor);
      this.editor.dom.removeEventListener("mouseleave", leave);
    }
  }

  const notify = (): void => {
    if (!pending || !pending.names.length) {
      source.suggest(null);
      return;
    }
    source.suggest({
      prefix: pending.prefix,
      from: pending.from,
      to: pending.to,
      names: pending.names,
      active: pending.active,
    });
  };

  const move = (step: number): boolean => {
    if (!pending || !pending.names.length) return false;
    const count = pending.names.length;
    pending.active = (pending.active + step + count) % count;
    notify();
    return true;
  };

  const closeSuggestion = (): void => {
    if (!pending) return;
    pending = null;
    source.suggest(null);
  };

  const extensions: Extension[] = [
    decorations,
    ViewPlugin.fromClass(Tracker),
    keymap.of([
      {
        key: "Shift-Mod-Enter",
        run: () => {
          source.saveAndAdd?.();
          return true;
        },
      },
      {
        key: "Mod-Enter",
        run: () => {
          source.save?.();
          return true;
        },
      },
      { key: "ArrowDown", run: () => move(1) },
      { key: "ArrowUp", run: () => move(-1) },
      {
        key: "Enter",
        run: () => {
          if (!pending || !pending.names.length) return false;
          const offer = pending.names[pending.active] ?? pending.names[0];
          return offer ? accept(offer.name) : false;
        },
      },
      {
        key: "Escape",
        run: () => {
          if (!pending) return false;
          closeSuggestion();
          return true;
        },
      },
    ]),
    EditorView.domEventHandlers({
      mousemove: (event: MouseEvent, editor: EditorView) => {
        const position = editor.posAtCoords({ x: event.clientX, y: event.clientY });
        if (position === null) return false;
        const name = nameAt(editor.state.doc, position);
        source.hover(name ? infoFor(name) : null);
        return false;
      },
      click: (event: MouseEvent, editor: EditorView) => {
        const position = editor.posAtCoords({ x: event.clientX, y: event.clientY });
        if (position === null) return false;
        const name = nameAt(editor.state.doc, position);
        if (name) source.activate(infoFor(name));
        return false;
      },
    }),
    EditorView.updateListener.of((update) => {
      if (!views.has(update.view)) return;
      if (update.selectionSet || update.docChanged) {
        const selection = update.state.selection.main;
        if (selection.empty) {
          const name = nameAt(update.state.doc, selection.head);
          if (name) source.hover(infoFor(name));
          else if (update.selectionSet) source.hover(null);
        }
      }
      if (!update.docChanged) return;
      const head = update.state.selection.main.head;
      const line = update.state.doc.lineAt(head);
      const before = update.state.doc.sliceString(line.from, head);
      const open = /\{\{([A-Za-z_][A-Za-z0-9_]*)?$/.exec(before);
      if (!open) {
        if (pending) {
          pending = null;
          source.suggest(null);
        }
        return;
      }
      const prefix = open[1] ?? "";
      const names = source.names().filter((offer) => offer.name.startsWith(prefix));
      pending = {
        view: update.view,
        prefix,
        from: line.from + (open.index ?? 0),
        to: head,
        names,
        active: 0,
      };
      notify();
    }),
  ];

  function accept(name: string): boolean {
    if (!pending) return false;
    const target = pending;
    pending = null;
    source.suggest(null);
    target.view.dispatch({
      changes: { from: target.from, to: target.to, insert: `{{${name}}}` },
      selection: { anchor: target.from + name.length + 4 },
    });
    return true;
  }

  return {
    extensions,
    refresh(): void {
      for (const editor of views) {
        editor.dispatch({ effects: refreshEffect.of(null) });
      }
    },
    accept,
  };
}
