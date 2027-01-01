/**
 * @module harness-core/ui/components/text-editor
 * @description Shared text editor (`ngx-decaf-harness-text-editor`): CodeMirror with undo, find and
 * replace, Mod-s, dark palette, and an Edit/Preview switch for Markdown.
 * @summary It is a form field: the label names the editable content, an error marks it
 * `aria-invalid` and `aria-describedby`. CodeMirror loads on demand; without a language source the
 * text stays plain. A value that arrives from outside never moves the cursor of who is typing: an
 * echo of what was typed never replaces the document.
 */
import { NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  TemplateRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  AngularEngineKeys,
  DcfButtonComponent,
  DcfLabelComponent,
  DcfTranslatePipe,
  Dynamic,
  NgxMediaService,
  generateRandomValue,
  mergeTheme,
} from "@decaf-ts/for-angular";
import type { IDecafComponent } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { Extension } from "@codemirror/state";
import { DcfHarnessMarkdownComponent } from "../markdown/markdown.component";
import { createTextEditor } from "./editor-setup";
import type { TextEditorHandle, TextEditorSelection } from "./editor-setup";
import { HARNESS_EDITOR_LANGUAGES } from "./languages";
import { harnessTextEditorTheme } from "./theme";
import type { IHarnessTextEditorTheme, TextEditorHeight } from "./theme";

/** Virtual paths of the language keys that pick a grammar by extension. */
const VIRTUAL_PATHS: Readonly<Record<string, string>> = {
  markdown: "editor.md",
  md: "editor.md",
  json: "editor.json",
  jsonl: "editor.jsonl",
  html: "editor.html",
  css: "editor.css",
  js: "editor.js",
  jsx: "editor.jsx",
  ts: "editor.ts",
  tsx: "editor.tsx",
};

/** What the Edit and Preview switch chooses. */
export type TextEditorMode = "edit" | "preview";

/**
 * @description Shared text editor (`ngx-decaf-harness-text-editor`)
 * @class DcfHarnessTextEditorComponent
 * @category Harness UI
 */
@Dynamic()
@Component({
  selector: "ngx-decaf-harness-text-editor",
  standalone: true,
  imports: [
    DcfButtonComponent,
    DcfHarnessMarkdownComponent,
    DcfLabelComponent,
    DcfTranslatePipe,
    NgTemplateOutlet,
  ],
  templateUrl: "./text-editor.component.html",
  styleUrl: "./text-editor.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessTextEditorComponent implements IDecafComponent {
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly media = inject(NgxMediaService);
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly languages = inject(HARNESS_EDITOR_LANGUAGES);
  private readonly mount = viewChild.required<ElementRef<HTMLElement>>("mount");
  private readonly previewBox = viewChild<ElementRef<HTMLElement>>("previewBox");

  /** Theme override, merged one level over the default slots. */
  readonly theme = input<Partial<IHarnessTextEditorTheme>>();
  protected readonly resolvedTheme = computed<IHarnessTextEditorTheme>(() =>
    mergeTheme<IHarnessTextEditorTheme>(harnessTextEditorTheme, this.theme())
  );
  /** Caller-provided classes. */
  readonly className = input("");
  /** Unique component instance id. */
  readonly uid = input(`dcf-harness-text-editor-${generateRandomValue()}`);
  /** Application locale. */
  readonly locale = model("");
  /** Whether the component is refreshing. */
  readonly refreshing = model(false);
  /** Whether the component follows the dark palette of the media service. */
  readonly enableDarkMode = input(true);
  /** Test id of the whole field. */
  readonly testId = input("text-editor");

  /** Text of the editor. */
  readonly value = model("");
  /** Names the document on screen: a new one always starts a new state, with no undo history. */
  readonly documentId = input("");
  /** Whether the field cannot be changed. */
  readonly disabled = input(false);
  /** Whether the text can be read but not changed. */
  readonly readOnly = input(false);
  /** A path whose extension picks the grammar and names the editable content. */
  readonly path = input("");
  /** A language key (`markdown`, `plain`, `ts`, ...) when there is no path. */
  readonly language = input("");
  /** Extra CodeMirror extensions of the caller (decorations, keymaps, autocomplete), applied at mount. */
  readonly extensions = input<readonly Extension[]>([]);
  /** Label of the field, as text or translation key. */
  readonly label = input("");
  /** Whether the label carries the required mark. */
  readonly required = input(false);
  /** Text shown while the editor is empty. */
  readonly placeholder = input("");
  /** Why the value was refused; drawn under the box. */
  readonly error = input("");
  /** Help drawn under the box. */
  readonly help = input("");
  /** Height of the box. */
  readonly height = input<TextEditorHeight>("md");
  /** Whether the person may drag the box taller. */
  readonly resizable = input(false);
  /** Whether line numbers are drawn. */
  readonly lineNumbers = input(false);
  /** Whether long lines wrap. */
  readonly wrap = input(true);
  /** Whether the Edit and Preview switch is drawn; by default for Markdown. */
  readonly previewable = input<boolean | undefined>(undefined);
  /** Edit or Preview. */
  readonly mode = model<TextEditorMode>("edit");
  /** Preview drawn in place of the default Markdown reader. */
  readonly previewTemplate = input<TemplateRef<{ $implicit: string }> | null>(null);
  /** Template put before the label in the label line, with the controls after it. */
  readonly leading = input<TemplateRef<unknown> | null>(null);
  /** Cursor and undo history to start from, when the caller kept one. */
  readonly state = input<{ readonly doc?: string } | undefined>(undefined);
  /** Accessible name of the editable content, when the label is not its name. */
  readonly ariaLabel = input("");
  /** Starts the `data-testid` of the Edit and Preview buttons. */
  readonly modeTestId = input("text-editor-mode");

  /** Value changed. */
  readonly valueChange = output<string>();
  /** Mod-s was pressed. */
  readonly save = output<void>();
  /** The selection changed; `null` when nothing is selected. */
  readonly selectEvent = output<TextEditorSelection | null>();
  /** The editor lost the focus, with the text it holds. */
  readonly blurEvent = output<string>();

  /** Whether the editor mounted. */
  readonly ready = signal(false);
  /** Translation keys of the modes. */
  protected readonly modes = [
    { id: "edit", label: "harness.textEditor.edit" },
    { id: "preview", label: "harness.textEditor.preview" },
  ] as const;

  protected readonly inputId = computed(() => `${this.uid()}-input`);
  protected readonly errorId = computed(() => `${this.uid()}-error`);
  protected readonly helpId = computed(() => `${this.uid()}-help`);
  /** Whether the field has the Edit and Preview switch. */
  protected readonly showModes = computed(
    () => this.previewable() ?? (this.language() === "markdown" || /\.md$/i.test(this.path()))
  );
  protected readonly previewing = computed(() => this.showModes() && this.mode() === "preview");
  protected readonly boxClass = computed(() =>
    [
      this.resolvedTheme().frame,
      this.resolvedTheme().heights[this.height()],
      this.error() ? this.resolvedTheme().invalid : "",
      this.resizable() && !this.previewing() ? this.resolvedTheme().resizable : "",
    ]
      .filter(Boolean)
      .join(" ")
  );

  private editor: TextEditorHandle | null = null;
  private text = "";
  private currentDocument = "";
  private destroyed = false;
  private finalSnapshot: { doc?: string } | undefined;
  private finalScrollTop: number | undefined;

  constructor() {
    effect(() => {
      const dark = this.enableDarkMode() && this.media.isDarkModeSignal();
      untracked(() => this.media.toggleClass(this.host, AngularEngineKeys.DARK_PALETTE_CLASS, dark));
    });
    // A value from outside (another agent, a discard, a buffer of another tab) reaches the editor;
    // the echo of what was typed is skipped so the cursor never moves.
    effect(() => {
      const next = this.value() ?? "";
      const document = this.documentId();
      untracked(() => {
        if (!this.editor) return;
        if (document !== this.currentDocument) {
          this.currentDocument = document;
          this.text = next;
          this.editor.setExternalText(next);
          return;
        }
        if (next === this.text) return;
        this.text = next;
        this.editor.setExternalText(next);
      });
    });
    effect(() => {
      const dark = this.media.isDarkModeSignal();
      untracked(() => this.editor?.setDark(dark));
    });
    effect(() => {
      const readOnly = this.readOnly() || this.disabled();
      untracked(() => this.editor?.setReadOnly(readOnly));
    });
    effect(() => {
      const attrs = this.contentAttributes();
      untracked(() => this.editor?.setAttributes(attrs));
    });
    effect(() => {
      const placeholder = this.placeholder();
      untracked(() => this.editor?.setPlaceholder(placeholder));
    });
    effect(() => {
      const extensions = this.extensions();
      untracked(() => this.editor?.setExtensions(extensions));
    });
    afterNextRender(() => void this.mountEditor());
    inject(DestroyRef).onDestroy(() => {
      // Hand over what belongs to the file before the view goes: cursor, undo history and scroll.
      if (this.editor) {
        this.finalSnapshot = this.editor.snapshot();
        this.finalScrollTop = this.editor.scrollTop();
      }
      this.destroyed = true;
      this.editor?.destroy();
      this.editor = null;
    });
  }

  /** Accessible name of the editable content. */
  private accessibleName(): string {
    if (this.ariaLabel()) return this.ariaLabel();
    if (this.label()) return this.translate?.instant(this.label()) ?? this.label();
    if (this.path()) return this.path();
    return this.placeholder();
  }

  /** Attributes of the editable content, kept current with the label and the error. */
  private contentAttributes(): Record<string, string> {
    const described = [this.error() ? this.errorId() : "", this.help() ? this.helpId() : ""]
      .filter(Boolean)
      .join(" ");
    return {
      ...(this.accessibleName() ? { "aria-label": this.accessibleName() } : {}),
      ...(this.error() ? { "aria-invalid": "true" } : {}),
      ...(described ? { "aria-describedby": described } : {}),
    };
  }

  private async mountEditor(): Promise<void> {
    const language = this.language();
    const target = this.path() || (language === "plain" ? "" : (VIRTUAL_PATHS[language] ?? (language ? `editor.${language}` : "")));
    const resolved = target ? await this.languages.extensionsFor(target).catch(() => []) : [];
    if (this.destroyed) return;
    const text = this.value() ?? "";
    const editor = await createTextEditor({
      parent: this.mount().nativeElement,
      text,
      contentId: this.inputId(),
      ariaLabel: this.accessibleName(),
      placeholder: this.placeholder(),
      readOnly: this.readOnly() || this.disabled(),
      dark: untracked(() => this.media.isDarkModeSignal()),
      lineNumbers: this.lineNumbers(),
      wrap: this.wrap(),
      path: target,
      language: resolved,
      extensions: this.extensions(),
      state: this.state()?.doc === text ? this.state() : undefined,
      events: {
        change: (text) => {
          this.text = text;
          this.valueChange.emit(text);
        },
        save: () => this.save.emit(),
        select: (found) => this.selectEvent.emit(found),
        blur: () => this.blurEvent.emit(this.text),
      },
    });
    if (this.destroyed) {
      editor.destroy();
      return;
    }
    this.editor = editor;
    // The value, document, read-only state and palette may have changed while CodeMirror was loading.
    this.text = text;
    this.currentDocument = this.documentId();
    const latest = this.value() ?? "";
    if (latest !== this.text) {
      this.text = latest;
      editor.setExternalText(latest);
    }
    editor.setReadOnly(this.readOnly() || this.disabled());
    editor.setDark(untracked(() => this.media.isDarkModeSignal()));
    editor.setAttributes(this.contentAttributes());
    editor.setPlaceholder(this.placeholder());
    // The extensions may have arrived while CodeMirror was loading: apply the latest ones now.
    editor.setExtensions(untracked(() => this.extensions()));
    this.ready.set(true);
  }

  /** Whether the underlying CodeMirror view is mounted. */
  hasEditor(): boolean {
    return this.editor !== null;
  }

  /** Replaces the whole text, as an undoable change. */
  setText(text: string): void {
    this.editor?.setText(text);
  }

  /** Puts the given lines on screen, marks them and scrolls to them. */
  reveal(start: number, end: number): void {
    this.editor?.reveal(start, end);
  }

  /** Current scroll offset of the editor body. */
  scrollTop(): number {
    return this.editor?.scrollTop() ?? this.finalScrollTop ?? 0;
  }

  /** Restores the scroll offset of the editor body. */
  setScrollTop(value: number): void {
    this.editor?.setScrollTop(value);
  }

  /** Current scroll offset of the preview. */
  previewScrollTop(): number {
    return this.previewBox()?.nativeElement.scrollTop ?? 0;
  }

  /** Restores the scroll offset of the preview. */
  setPreviewScrollTop(value: number): void {
    const box = this.previewBox()?.nativeElement;
    if (box) box.scrollTop = value;
  }

  /** Document, cursor and undo history. */
  snapshot(): { doc?: string } {
    return this.editor?.snapshot() ?? this.finalSnapshot ?? { doc: this.value() };
  }

  /** Puts the focus in the editable content (or in the preview). */
  focus(): void {
    if (this.previewing()) this.previewBox()?.nativeElement.focus();
    else this.editor?.focus();
  }

  /** Chooses Edit or Preview; the modes are off while the field is disabled. */
  protected selectMode(mode: TextEditorMode): void {
    if (this.disabled()) return;
    this.mode.set(mode);
  }
}
