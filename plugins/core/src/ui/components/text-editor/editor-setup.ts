/**
 * @module harness-core/ui/components/text-editor/editor-setup
 * @description The CodeMirror text editor, loaded on demand.
 * @summary Wrapping, undo history, 2-column tabs, find and replace, optional line numbers and
 * Mod-s. `DcfCodeEditorComponent` of the library takes no extensions, so this builds the view
 * from the same CodeMirror packages. Colours come from the harness tokens, which follow the
 * palette. Nothing here reads a file: the caller gives the text, the label and the language.
 */

import type { Extension } from "@codemirror/state";

/** What the editor reports to its component. */
export interface TextEditorEvents {
  /** The text changed. */
  change(text: string): void;
  /** Mod-s was pressed. */
  save(): void;
  /** The selection changed; `null` when nothing is selected. */
  select?(selection: TextEditorSelection | null): void;
  /** The editable content lost the focus. */
  blur?(): void;
}

/** A selection with its lines and where its end sits inside the editor. */
export interface TextEditorSelection {
  readonly text: string;
  readonly start: number;
  readonly end: number;
  readonly left: number;
  readonly top: number;
}

/** A mounted editor. */
export interface TextEditorHandle {
  setText(text: string): void;
  /** Replaces the whole text as a value from outside: a new state with no undo history. */
  setExternalText(text: string): void;
  setDark(dark: boolean): void;
  /** Turns the text editable or read-only, without rebuilding the view. */
  setReadOnly(readOnly: boolean): void;
  /** Replaces the aria attributes of the editable content. */
  setAttributes(attributes: Readonly<Record<string, string>>): void;
  /** Replaces the placeholder of the empty document. */
  setPlaceholder(text: string): void;
  /** Replaces the extra CodeMirror extensions of the caller. */
  setExtensions(extensions: readonly Extension[]): void;
  /** Puts the lines on screen and marks them for {@link FLASH_MS}. */
  reveal(start: number, end: number): void;
  /** Current scroll offset of the editor body. */
  scrollTop(): number;
  /** Restores the scroll offset of the editor body. */
  setScrollTop(value: number): void;
  /** Document, cursor and undo history, as `state` of {@link TextEditorOptions} takes them. */
  snapshot(): { doc?: string };
  /** Puts the focus in the editable content. */
  focus(): void;
  destroy(): void;
}

/** How long revealed lines stay marked. */
export const FLASH_MS = 2400;

/** Options of {@link createTextEditor}. */
export interface TextEditorOptions {
  readonly parent: HTMLElement;
  readonly text: string;
  /** Accessible name of the editable content. */
  readonly ariaLabel?: string;
  /** Id of the editable content, which the visible label names. */
  readonly contentId?: string;
  /** Text shown while the document is empty. */
  readonly placeholder?: string;
  readonly readOnly: boolean;
  readonly dark: boolean;
  /** Whether line numbers are drawn; on by default. */
  readonly lineNumbers?: boolean;
  /** Whether long lines wrap; on by default. */
  readonly wrap?: boolean;
  /** A path whose extension picks JavaScript or TypeScript when no language is given. */
  readonly path?: string;
  /**
   * Language extensions resolved from the `languages` extra; absent falls back
   * to JavaScript or TypeScript by the extension of `path`.
   */
  readonly language?: readonly Extension[];
  /** Extra CodeMirror extensions of the caller (decorations, keymaps, autocomplete), applied at mount. */
  readonly extensions?: readonly Extension[];
  /** A {@link TextEditorHandle.snapshot} to start from instead of `text`. */
  readonly state?: { readonly doc?: string };
  readonly events: TextEditorEvents;
}

/**
 * @description Mount an editor in an element
 * @param {TextEditorOptions} options - element, text and callbacks.
 * @returns {Promise<TextEditorHandle>} the mounted editor.
 * @function createTextEditor
 */
export async function createTextEditor(options: TextEditorOptions): Promise<TextEditorHandle> {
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
  const { EditorView, keymap, lineNumbers, drawSelection, highlightActiveLine, placeholder } = view;
  const script = options.path ? /\.([cm]?[jt]sx?)$/i.exec(options.path)?.[1]?.toLowerCase() : undefined;
  const palette = new Compartment();
  const attributes = new Compartment();
  const placeholderSlot = new Compartment();
  const extra = new Compartment();
  const editable = new Compartment();
  let currentExtensions: readonly Extension[] = options.extensions ?? [];
  let currentReadOnly = options.readOnly;
  let currentDark = options.dark;
  let currentPlaceholder = options.placeholder ?? "";
  let currentAttributes: Readonly<Record<string, string>> = {};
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
  const contentAttributes = (extra: Readonly<Record<string, string>>): Record<string, string> => ({
    ...(options.contentId ? { id: options.contentId } : {}),
    ...(options.ariaLabel ? { "aria-label": options.ariaLabel } : {}),
    ...extra,
  });
  const placeholderExtension = (text: string): Extension[] =>
    text ? [placeholder(text)] : [];
  const buildExtensions = (): Extension[] => [
    ...(options.lineNumbers === false ? [] : [lineNumbers()]),
    commands.history(),
    drawSelection(),
    highlightActiveLine(),
    ...(options.wrap === false ? [] : [EditorView.lineWrapping]),
    EditorState.tabSize.of(2),
    language.indentOnInput(),
    language.bracketMatching(),
    search.search({ top: true }),
    flash,
    ...(options.language ??
      (script
        ? [js.javascript({ typescript: script.includes("t"), jsx: script.endsWith("x") })]
        : [])),
    extra.of(currentExtensions),
    keymap.of([
      { key: "Mod-s", preventDefault: true, run: () => (options.events.save(), true) },
      ...search.searchKeymap,
      ...commands.defaultKeymap,
      ...commands.historyKeymap,
    ]),
    editable.of(EditorState.readOnly.of(currentReadOnly)),
    attributes.of(EditorView.contentAttributes.of(contentAttributes(currentAttributes))),
    placeholderSlot.of(placeholderExtension(currentPlaceholder)),
    palette.of(colours(currentDark)),
    EditorView.theme({
      "&": { height: "100%", fontSize: "12px", backgroundColor: token("card-background"), color: token("fg") },
      "&.cm-focused": { outline: "none" },
      ".cm-scroller": { overflow: "auto" },
      // Every element: the app sets its own font on descendants.
      ".cm-scroller, .cm-scroller *": {
        fontFamily: "var(--dcf-harness-font-mono, ui-monospace, SFMono-Regular, Menlo, monospace)",
      },
      ".cm-content": { caretColor: token("fg") },
      ".cm-cursor": { borderLeftColor: token("fg") },
      ".cm-gutters": { backgroundColor: token("card-background"), color: token("fg-muted"), border: "none" },
      ".cm-activeLine": { backgroundColor: token("interactive-hover") },
      ".cm-flash": { backgroundColor: token("interactive-active") },
      ".cm-panels": { backgroundColor: token("bg-2"), color: token("fg") },
      ".cm-panel.cm-search input.cm-textfield": {
        backgroundColor: token("card-background"),
        border: `1px solid ${token("color-border")}`,
      },
      ".cm-panel.cm-search button.cm-button": {
        backgroundImage: "none",
        backgroundColor: token("interactive-hover"),
        border: `1px solid ${token("color-border")}`,
        color: token("fg"),
      },
    }),
    EditorView.domEventHandlers({
      blur: () => {
        options.events.blur?.();
        return false;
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
  const initialExtensions = buildExtensions();
  const editor = new EditorView({
    parent: options.parent,
    // The element can still be detached from the page here (a tab being mounted); without
    // this the editor's styles would go into that fragment and be lost.
    root: options.parent.ownerDocument,
    state: options.state
      ? EditorState.fromJSON(options.state, { extensions: initialExtensions }, { history: commands.historyField })
      : EditorState.create({ doc: options.text, extensions: initialExtensions }),
  });
  return {
    snapshot: () => editor.state.toJSON({ history: commands.historyField }) as { doc?: string },
    setText: (text) =>
      editor.dispatch({ changes: { from: 0, to: editor.state.doc.length, insert: text } }),
    setExternalText: (text) =>
      editor.setState(EditorState.create({ doc: text, extensions: buildExtensions() })),
    setDark: (dark) => {
      currentDark = dark;
      editor.dispatch({ effects: palette.reconfigure(colours(dark)) });
    },
    setReadOnly: (readOnly) => {
      currentReadOnly = readOnly;
      editor.dispatch({ effects: editable.reconfigure(EditorState.readOnly.of(readOnly)) });
    },
    setAttributes: (extra) => {
      currentAttributes = extra;
      editor.dispatch({
        effects: attributes.reconfigure(
          EditorView.contentAttributes.of(contentAttributes(extra))
        ),
      });
    },
    setPlaceholder: (text) => {
      currentPlaceholder = text;
      editor.dispatch({
        effects: placeholderSlot.reconfigure(placeholderExtension(text)),
      });
    },
    setExtensions: (extensions) => {
      currentExtensions = extensions;
      editor.dispatch({ effects: extra.reconfigure([...extensions]) });
    },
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
    focus: () => editor.focus(),
    destroy: () => {
      clearTimeout(timer);
      editor.destroy();
    },
  };
}
