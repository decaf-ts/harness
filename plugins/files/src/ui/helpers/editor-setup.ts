/**
 * @module harness-files/ui/helpers/editor-setup
 * @description The CodeMirror editor of a workspace file, loaded on demand.
 * @summary Line numbers, wrapping, undo history, 2-column tabs, find and replace and
 * Mod-s. `DcfCodeEditorComponent` of the library takes no extensions, so this
 * builds the view from the same CodeMirror packages. Colours come from the
 * harness tokens, which follow the palette.
 */

import type { Extension } from "@codemirror/state";

/** What the editor reports to its component. */
export interface FileEditorEvents {
  /** The text changed. */
  change(text: string): void;
  /** Mod-s was pressed. */
  save(): void;
  /** The selection changed; `null` when nothing is selected. */
  select?(selection: FileEditorSelection | null): void;
}

/** A selection with its lines and where its end sits inside the editor. */
export interface FileEditorSelection {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly top: number;
}

/** A mounted editor. */
export interface FileEditorHandle {
  setText(text: string): void;
  setDark(dark: boolean): void;
  /** Puts the lines on screen and marks them for {@link FLASH_MS}. */
  reveal(start: number, end: number): void;
  /** Current scroll offset of the editor body. */
  scrollTop(): number;
  /** Restores the scroll offset of the editor body. */
  setScrollTop(value: number): void;
  /** Document, cursor and undo history, as `state` of {@link FileEditorOptions} takes them. */
  snapshot(): { doc?: string };
  destroy(): void;
}

/** How long revealed lines stay marked. */
export const FLASH_MS = 2400;

/** Options of {@link createFileEditor}. */
export interface FileEditorOptions {
  readonly parent: HTMLElement;
  readonly path: string;
  readonly text: string;
  readonly readOnly: boolean;
  readonly dark: boolean;
  readonly events: FileEditorEvents;
  /**
   * Language extensions resolved from the `languages` extra; absent falls back
   * to JavaScript or TypeScript by the file extension.
   */
  readonly language?: readonly Extension[];
  /** A {@link FileEditorHandle.snapshot} to start from instead of `text`. */
  readonly state?: { readonly doc?: string };
}

/**
 * @description Mount an editor in an element
 * @param {FileEditorOptions} options - element, file and callbacks.
 * @returns {Promise<FileEditorHandle>} the mounted editor.
 */
export async function createFileEditor(options: FileEditorOptions): Promise<FileEditorHandle> {
  const [state, view, commands, language, search, js, oneDark] = await Promise.all([
    import("@codemirror/state"),
    import("@codemirror/view"),
    import("@codemirror/commands"),
    import("@codemirror/language"),
    import("@codemirror/search"),
    import("@codemirror/lang-javascript"),
    import("@codemirror/theme-one-dark"),
  ]);
  const { EditorState, Compartment, StateEffect, StateField } = state;
  const { Decoration } = view;
  const { EditorView, keymap, lineNumbers, drawSelection, highlightActiveLine } = view;
  const script = /\.([cm]?[jt]sx?)$/i.exec(options.path)?.[1]?.toLowerCase();
  const palette = new Compartment();
  const colours = (dark: boolean) =>
    language.syntaxHighlighting(
      dark ? oneDark.oneDarkHighlightStyle : language.defaultHighlightStyle,
      { fallback: true }
    );
  const token = (name: string): string => `var(--dcf-harness-${name})`;
  const mark = StateEffect.define<{ from: number; to: number } | null>();
  const flash = StateField.define({
    create: () => Decoration.none,
    update(value, transaction) {
      let next = value.map(transaction.changes);
      for (const effect of transaction.effects) {
        if (!effect.is(mark)) continue;
        const lines = [];
        const range = effect.value;
        for (let line = range?.from ?? 1; range && line <= range.to; line += 1) {
          lines.push(
            Decoration.line({ class: "cm-flash" }).range(transaction.state.doc.line(line).from)
          );
        }
        next = Decoration.set(lines);
      }
      return next;
    },
    provide: (field) => EditorView.decorations.from(field),
  });
  const extensions: Extension[] = [
    lineNumbers(),
    commands.history(),
    drawSelection(),
    highlightActiveLine(),
    EditorView.lineWrapping,
    EditorState.tabSize.of(2),
    language.indentOnInput(),
    language.bracketMatching(),
    search.search({ top: true }),
    flash,
    ...(options.language ??
      (script
        ? [js.javascript({ typescript: script.includes("t"), jsx: script.endsWith("x") })]
        : [])),
    keymap.of([
      { key: "Mod-s", preventDefault: true, run: () => (options.events.save(), true) },
      ...search.searchKeymap,
      ...commands.defaultKeymap,
      ...commands.historyKeymap,
    ]),
    EditorState.readOnly.of(options.readOnly),
    EditorView.contentAttributes.of({ "aria-label": options.path }),
    palette.of(colours(options.dark)),
    EditorView.theme({
      "&": { height: "100%", fontSize: "12px", backgroundColor: token("bg"), color: token("fg") },
      ".cm-scroller": { overflow: "auto" },
      // Every element: the app sets its own font on descendants.
      ".cm-scroller, .cm-scroller *": {
        fontFamily: "var(--dcf-harness-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
      },
      ".cm-content": { caretColor: token("fg") },
      ".cm-cursor": { borderLeftColor: token("fg") },
      ".cm-gutters": { backgroundColor: token("bg"), color: token("fg-muted"), border: "none" },
      ".cm-activeLine": { backgroundColor: token("interactive-hover") },
      ".cm-flash": { backgroundColor: token("interactive-active") },
      ".cm-panels": { backgroundColor: token("bg-2"), color: token("fg") },
      ".cm-panel.cm-search input.cm-textfield": {
        backgroundColor: token("bg"),
        border: `1px solid ${token("color-border")}`,
      },
      ".cm-panel.cm-search button.cm-button": {
        backgroundImage: "none",
        backgroundColor: token("interactive-hover"),
        border: `1px solid ${token("color-border")}`,
        color: token("fg"),
      },
    }),
    EditorView.updateListener.of((update) => {
      if (update.docChanged) options.events.change(update.state.doc.toString());
      if (!update.selectionSet) return;
      const { from, to } = update.state.selection.main;
      if (from === to) {
        options.events.select?.(null);
        return;
      }
      const doc = update.state.doc;
      const last = doc.lineAt(to);
      const found = {
        text: update.state.sliceDoc(from, to),
        start: doc.lineAt(from).number,
        // A selection ending at a line start does not include that line.
        end: to === last.from ? last.number - 1 : last.number,
      };
      // Positions are measured after the update, not inside it.
      queueMicrotask(() => {
        const end = update.view.dom.isConnected ? update.view.coordsAtPos(to) : null;
        const box = options.parent.getBoundingClientRect();
        options.events.select?.({
          ...found,
          left: end ? end.left - box.left : 0,
          top: end ? end.bottom - box.top : 0,
        });
      });
    }),
  ];
  let timer: ReturnType<typeof setTimeout> | undefined;
  const editor = new EditorView({
    parent: options.parent,
    // The element can still be detached from the page here (a tab being mounted); without
    // this the editor's styles would go into that fragment and be lost.
    root: options.parent.ownerDocument,
    state: options.state
      ? EditorState.fromJSON(options.state, { extensions }, { history: commands.historyField })
      : EditorState.create({ doc: options.text, extensions }),
  });
  return {
    snapshot: () => editor.state.toJSON({ history: commands.historyField }) as { doc?: string },
    setText: (text) =>
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } }),
    setDark: (dark) => editor.dispatch({ effects: palette.reconfigure(colours(dark)) }),
    reveal: (start, end) => {
      const last = editor.state.doc.lines;
      const from = Math.min(Math.max(start, 1), last);
      const to = Math.min(Math.max(end, from), last);
      editor.dispatch({
        effects: [
          mark.of({ from, to }),
          EditorView.scrollIntoView(editor.state.doc.line(from).from, { y: "center" }),
        ],
      });
      clearTimeout(timer);
      timer = setTimeout(() => editor.dispatch({ effects: mark.of(null) }), FLASH_MS);
    },
    scrollTop: () => editor.scrollDOM.scrollTop,
    setScrollTop: (value) => {
      editor.scrollDOM.scrollTop = value;
    },
    destroy: () => {
      clearTimeout(timer);
      editor.destroy();
    },
  };
}
