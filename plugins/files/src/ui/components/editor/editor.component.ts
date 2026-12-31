/**
 * @module harness-files/ui/components/editor/editor.component
 * @description Editor of one workspace file (`ngx-decaf-harness-file-editor`).
 * @summary The shared `ngx-decaf-harness-text-editor` gives CodeMirror, Ctrl/Cmd+S, the Edit and
 * Preview switch and the dark palette; this component keeps what belongs to a file: unsaved, saving,
 * saved and failed states, the Preview of Markdown, JSON Lines, HTML and the installed sheets
 * preview, quotes and the scroll position kept between Preview and Edit. Unsaved text stays with its
 * file in the memory of the page (`helpers/buffers`), with undo and cursor, and a draft in browser
 * storage covers a reload. The files setting `askUnsaved` (off by default) decides whether closing
 * asks to discard. A save carries the version the text was read with; a `409` asks before
 * overwriting, and a file deleted meanwhile is created again.
 * @class DcfHarnessFileEditorComponent
 * @category Harness Files
 */
import { NgStyle, NgTemplateOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  TemplateRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  OnInit,
  output,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  DcfButtonComponent,
  DcfIconComponent,
  DcfTranslatePipe,
  Dynamic,
  presentModalConfirm,
  DcfTooltipDirective,
} from "@decaf-ts/for-angular";
import { DomSanitizer, type SafeResourceUrl } from "@angular/platform-browser";
import { TranslateService } from "@ngx-translate/core";
import { DcfHarnessTextEditorComponent, HarnessFilePreviewComponent, filePreviewKind } from "@decaf-ts/harness-core/ui";
import type { TextEditorSelection } from "@decaf-ts/harness-core/ui";
import { harnessErrorMessage } from "@decaf-ts/harness-core/ui/common";
import { linesOfSelection, quoteText } from "../../../shared/quotes";
import type { QuoteLines } from "../../../shared/quotes";
import { WORKSPACE_FILES_CHAT } from "../../transport/chat";
import { clearDraft, readDraft, writeDraft } from "../../helpers/draft-backup";
import { dropFileBuffer, fileBuffer, keepFileBuffer } from "../../helpers/buffers";

import { DOCUMENT_FRAME_TIMEOUT_MS, documentExtraFiles } from "../../helpers/document-frame";
import type { DocumentCodeFile } from "../../helpers/document-frame";
import { WORKSPACE_FILES_EXTRAS } from "../../transport/extras.transport";
import { DcfHarnessFileFrameComponent } from "../frame/frame.component";
import { mediaTypeOf, resolveWorkspaceLink } from "../../helpers/markdown-media";
import { WORKSPACE_FILES_TRANSPORT } from "../../transport/workspace.transport";
import type { WorkspaceFilesContent } from "../../../shared/workspace-files";
import { dcfHarnessFileEditorTheme } from "./theme";
import type { IDcfHarnessFileEditorTheme } from "./theme";

/** How long after a keystroke the draft is written. */
const DRAFT_THROTTLE_MS = 1000;

/** Scroll offset of each file's preview and editor while the page lives (AC 241). */
const SCROLL_MEMORY = new Map<string, { preview?: number; edit?: number }>();

/** The file the editor shows, as the content route answers it. */
export type FileEditorContent = Required<Pick<WorkspaceFilesContent, "content" | "version" | "writable">>;

/** What the callers and specs of the editor drive on the mounted view. */
interface FileEditorView {
  setText(text: string): void;
  reveal(start: number, end: number): void;
  scrollTop(): number;
  setScrollTop(value: number): void;
  snapshot(): { doc?: string };
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-file-editor",
  standalone: true,
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DcfButtonComponent,
    DcfIconComponent,
    DcfHarnessFileFrameComponent,
    DcfHarnessTextEditorComponent,
    DcfTranslatePipe,
    HarnessFilePreviewComponent,
    NgStyle,
    NgTemplateOutlet,
    DcfTooltipDirective,
  ],
  templateUrl: "./editor.component.html",
  styleUrl: "./editor.component.scss",
})
export class DcfHarnessFileEditorComponent implements OnInit {
  /** Tailwind class slots. */
  readonly theme: IDcfHarnessFileEditorTheme = dcfHarnessFileEditorTheme;
  private readonly transport = inject(WORKSPACE_FILES_TRANSPORT);
  private readonly translate = inject(TranslateService);
  private readonly injector = inject(EnvironmentInjector);
  private readonly extras = inject(WORKSPACE_FILES_EXTRAS);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly textEditor = viewChild<DcfHarnessTextEditorComponent>(DcfHarnessTextEditorComponent);

  private readonly chat = inject(WORKSPACE_FILES_CHAT, { optional: true });

  /** What the host puts before the editor's controls in the header row: the path. */
  readonly leading = input<TemplateRef<unknown> | null>(null);
  /** What the host puts after them: refresh, tree control and close. */
  readonly trailing = input<TemplateRef<unknown> | null>(null);
  /** Whether the save button is left out of the bar; Ctrl+S still saves. */
  readonly hideSave = input(false);
  /** A link of the preview names another file of the workspace. */
  readonly openPath = output<string>();
  /** Lines to put on screen and mark, from the host's open request. */
  readonly reveal = input<QuoteLines | null>(null);
  /** Selection offered to the conversation, with where to draw the button. */
  protected readonly selection = signal<
    (Pick<TextEditorSelection, "text" | "left" | "top"> & { lines?: QuoteLines }) | null
  >(null);
  /** Whether the host takes quotes. */
  protected readonly canQuote = !!(this.chat?.addQuote || this.chat?.addText);

  /** Workspace of the file. */
  readonly workspaceId = input.required<string>();
  /** Workspace-relative path. */
  readonly path = input.required<string>();
  /** Root that keys the draft. */
  readonly root = input("");
  /** Text, version and writability read from the server. */
  readonly file = input.required<FileEditorContent>();

  private destroyed = false;
  private draftTimer: ReturnType<typeof setTimeout> | null = null;

  /** Editor text. */
  readonly text = signal("");
  private readonly savedText = signal("");
  /** Cursor and undo history of an unsaved text, given to the editor when it mounts. */
  protected readonly editorState = signal<{ doc?: string } | undefined>(undefined);
  private version = "";
  /** Whether the text differs from the saved one. */
  readonly dirty = computed(() => this.text() !== this.savedText());
  protected readonly status = signal<"" | "saving" | "saved" | "failed">("");
  protected readonly failure = signal("");
  protected readonly writable = computed(() => this.file().writable);
  /** How the file previews: Markdown, a sandboxed HTML page or records; `null` edits only. */
  protected readonly previewKind = computed(() => {
    const path = this.path();
    if (filePreviewKind(path) === "markdown") return "markdown";
    if (/\.(jsonl|ndjson)$/i.test(path)) return "jsonl";
    if (/\.(csv|tsv)$/i.test(path) && this.sheetsInstalled()) return "sheets";
    return /\.html?$/i.test(path) && this.transport.preview ? "html" : null;
  });
  private readonly sanitizer = inject(DomSanitizer);
  /** Address of the sandboxed HTML preview of the saved file. */
  protected readonly frameUrl = signal<SafeResourceUrl | null>(null);
  /** Changes with each save, so the HTML preview asks for the new file. */
  private readonly saved = signal(0);
  private readonly imageUrls: string[] = [];
  protected readonly previewing = signal(false);
  /** Whether the sheets extra is installed, so CSV and TSV files offer the table preview. */
  protected readonly sheetsInstalled = signal(false);
  /** Code of the sheets extra handed to the frame. */
  protected readonly sheetsFiles = signal<readonly DocumentCodeFile[]>([]);
  /** UTF-8 bytes of the current text handed to the sheets frame; `null` until the code is there. */
  protected readonly sheetsBytes = signal<ArrayBuffer | null>(null);
  /** Why the table preview could not load, or `null`. */
  protected readonly sheetsError = signal<string | null>(null);

  private readonly onUnload = (): void => this.flushDraft();
  /** Whether the person agreed to throw the unsaved text away. */
  private agreed = false;
  /** Whether the first look at the preview kind was given; then the file opens as preview unless it had unsaved text. */
  private firstPreview = true;
  private restoredFromBuffer = false;
  /** Whether the editor of the file was mounted and its first steps ran. */
  private started = false;
  /** Whether the extras list answered, so the preview kind is final. */
  private readonly extrasKnown = signal(false);
  /** Fixed at start: the inputs may already name another file when this one is destroyed. */
  private key = "";
  /** Key of the buffer once the file is mounted. */
  private readonly shared = signal("");
  /** The mounted editor view of the shared text editor, once CodeMirror is there. */
  private readonly view: FileEditorView = {
    setText: (text) => this.textEditor()?.setText(text),
    reveal: (start, end) => this.textEditor()?.reveal(start, end),
    scrollTop: () => this.textEditor()?.scrollTop() ?? 0,
    setScrollTop: (value) => this.textEditor()?.setScrollTop(value),
    snapshot: () => this.textEditor()?.snapshot() ?? { doc: this.text() },
  };

  /** The editor view, or `null` until it is mounted. */
  protected get editor(): FileEditorView | null {
    // `ready()` stays true after the editor is destroyed, so the snapshot and scroll it handed
    // over before destroying are still read here.
    return this.started && this.textEditor()?.ready() ? this.view : null;
  }

  constructor() {
    window.addEventListener("beforeunload", this.onUnload);
    inject(DestroyRef).onDestroy(() => {
      window.removeEventListener("beforeunload", this.onUnload);
      this.saveScroll();
      // Text whose buffer is gone (file renamed or deleted) is not written back.
      if (this.dirty() && !untracked(() => fileBuffer(this.key))) this.dropDraftTimer();
      this.flushDraft();
      if (untracked(() => fileBuffer(this.key))) this.keepState();
      this.destroyed = true;
      for (const url of this.imageUrls) URL.revokeObjectURL(url);
    });
    effect(() => {
      this.saved();
      if (this.previewKind() !== "html" || !this.previewing()) return;
      untracked(() => void this.loadFrame());
    });
    effect(() => {
      this.text();
      if (this.previewKind() !== "sheets" || !this.previewing()) return;
      untracked(() => void this.loadSheets());
    });
    effect(() => {
      const path = this.path();
      untracked(() => this.moveDraft(path));
    });
    // The same file open in another tab or session changes the one buffer.
    effect(() => {
      const buffer = fileBuffer(this.shared());
      if (!buffer) return;
      untracked(() => {
        this.version = buffer.version;
        this.savedText.set(buffer.saved);
        if (buffer.text === this.text()) return;
        this.text.set(buffer.text);
        this.editor?.setText(buffer.text);
      });
    });
    effect(() => {
      const lines = this.reveal();
      if (lines) untracked(() => this.showLines(lines));
    });
    // A file that previews opens in Preview once the extras said what previews; never over a
    // revealed line, a restored draft or a change of the person.
    effect(() => {
      if (!this.extrasKnown() || !this.firstPreview) return;
      this.firstPreview = false;
      untracked(() => {
        if (!this.restoredFromBuffer && this.previewKind() !== null) this.previewing.set(true);
      });
    });
    // Once CodeMirror of the shared editor is mounted: scroll, reveal and the draft of the file.
    effect(() => {
      if (this.started && this.textEditor()?.ready()) untracked(() => this.afterMount());
    });
    afterNextRender(() => void this.loadExtrasState());
  }

  ngOnInit(): void {
    const file = this.file();
    this.key = `${this.root() || this.workspaceId()}::${this.path()}`;
    this.version = file.version;
    // The editor joins lines with "\n"; the server writes them back as the file had them.
    const text = file.content.replace(/\r\n?/g, "\n");
    // Unsaved text of this file wins over what was just read; it keeps its own version, so a
    // change on disk is reported by the save.
    let buffer = untracked(() => fileBuffer(this.key));
    if (buffer && (buffer.text === buffer.saved || buffer.text === text)) {
      dropFileBuffer(this.key);
      buffer = undefined;
    }
    if (buffer) this.version = buffer.version;
    this.savedText.set(buffer?.saved ?? text);
    this.text.set(buffer?.text ?? text);
    this.editorState.set(buffer?.state?.doc === buffer?.text ? buffer?.state : undefined);
    this.shared.set(this.key);
    this.restoredFromBuffer = !!buffer;
    this.started = true;
  }

  /** First steps once the editor view is mounted: scroll, revealed lines and an offered draft. */
  private afterMount(): void {
    if (this.offered) return;
    this.offered = true;
    this.restoreScroll();
    const lines = this.reveal();
    if (lines) this.showLines(lines);
    if (!this.restoredFromBuffer) void this.offerDraft();
  }

  private offered = false;

  /** Switches between Preview and Edit, keeping the scroll of each mode (AC 241). */
  protected handleMode(preview: boolean): void {
    this.firstPreview = false;
    if (this.previewing() === preview) return;
    this.saveScroll();
    this.previewing.set(preview);
    setTimeout(() => this.restoreScroll());
  }

  /** Scrollable box of the preview: the preview surface when there is one. */
  private previewScroller(): HTMLElement | null {
    const root = this.element.nativeElement;
    return (
      root.querySelector<HTMLElement>('[data-testid="harness-file-preview-surface"]') ??
      root.querySelector<HTMLElement>("ngx-decaf-harness-file-preview")
    );
  }

  private scrollEntry(): { preview?: number; edit?: number } {
    const key = this.key || `${this.root() || this.workspaceId()}::${this.path()}`;
    let entry = SCROLL_MEMORY.get(key);
    if (!entry) {
      entry = {};
      SCROLL_MEMORY.set(key, entry);
    }
    return entry;
  }

  /** Remembers where the mode on screen is scrolled. */
  private saveScroll(): void {
    const entry = this.scrollEntry();
    if (this.previewing()) {
      const box = this.previewScroller();
      if (box) entry.preview = box.scrollTop;
    } else if (this.editor) {
      entry.edit = this.editor.scrollTop();
    }
  }

  /** Puts the mode on screen back where it was left. */
  private restoreScroll(): void {
    if (this.destroyed) return;
    const entry = SCROLL_MEMORY.get(this.key);
    if (!entry) return;
    if (this.previewing()) {
      const box = this.previewScroller();
      if (box) box.scrollTop = entry.preview ?? 0;
    } else if (this.editor) {
      this.editor.setScrollTop(entry.edit ?? 0);
    }
  }

  private async loadFrame(): Promise<void> {
    try {
      const found = await this.transport.preview?.(this.workspaceId(), this.path());
      // The address is one this server just issued; the frame is sandboxed without its origin.
      if (found) this.frameUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(found.url));
    } catch (error) {
      this.failure.set(harnessErrorMessage(error));
      this.status.set("failed");
    }
  }

  /** Reads whether the sheets extra is installed. */
  private async loadExtrasState(): Promise<void> {
    if (typeof this.extras.list !== "function") {
      this.extrasKnown.set(true);
      return;
    }
    try {
      const list = await this.extras.list();
      this.sheetsInstalled.set(
        list.some((extra) => extra.id === "sheets" && extra.state === "installed")
      );
    } catch {
      this.sheetsInstalled.set(false);
    } finally {
      this.extrasKnown.set(true);
    }
  }

  private sheetsFilesLoaded = false;

  /** Loads the sheets code and the text bytes for the sandboxed table preview, within 30 s. */
  private async loadSheets(): Promise<void> {
    this.sheetsError.set(null);
    const signal = AbortSignal.timeout(DOCUMENT_FRAME_TIMEOUT_MS);
    try {
      if (!this.sheetsFilesLoaded) {
        const names = documentExtraFiles("sheets");
        const files = await Promise.all(
          names.map((name) =>
            this.extras.file("sheets", name, signal).then((blob) => blob.text())
          )
        );
        if (this.destroyed) return;
        this.sheetsFilesLoaded = true;
        this.sheetsFiles.set(
          names.map((name, index) => ({ name, source: files[index] as string }))
        );
      }
      this.sheetsBytes.set(
        new TextEncoder().encode(this.text()).slice().buffer as ArrayBuffer
      );
    } catch (error: unknown) {
      if (this.destroyed) return;
      this.sheetsError.set(
        signal.aborted
          ? this.translate.instant("harness.files.document.timeout")
          : harnessErrorMessage(error)
      );
    }
  }

  /** Downloads the current text when the table preview failed. */
  protected handleDownload(): void {
    if (typeof document === "undefined" || typeof URL === "undefined") return;
    const url = URL.createObjectURL(
      new Blob([this.text()], { type: "text/plain;charset=utf-8" })
    );
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = this.path().slice(this.path().lastIndexOf("/") + 1);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  /** Loads a relative image of the Markdown file through the confined download. */
  protected readonly resolveImage = async (source: string): Promise<string | null> => {
    const path = resolveWorkspaceLink(this.path(), source);
    if (!path) return null;
    const blob = await this.transport.download(this.workspaceId(), path);
    const url = URL.createObjectURL(new Blob([blob], { type: mediaTypeOf(path) ?? "" }));
    this.imageUrls.push(url);
    return url;
  };

  protected handleLink(href: string): void {
    const path = resolveWorkspaceLink(this.path(), href);
    if (path) this.openPath.emit(path);
  }

  private showLines(lines: QuoteLines): void {
    if (!this.editor) return;
    this.firstPreview = false;
    this.previewing.set(false);
    this.editor.reveal(lines.start, lines.end);
  }

  /** Offers text selected in the editor; its lines only when it occurs once. */
  protected handleSelection(found: TextEditorSelection | null): void {
    this.selection.set(
      found && {
        text: found.text,
        left: found.left,
        top: found.top,
        lines: { start: found.start, end: found.end },
      }
    );
  }

  /** Offers text selected in the preview; its lines only when it occurs once. */
  protected handlePreviewSelect(event: MouseEvent): void {
    const text = window.getSelection()?.toString() ?? "";
    if (!text.trim()) {
      this.selection.set(null);
      return;
    }
    const box = (event.currentTarget as HTMLElement).parentElement!.getBoundingClientRect();
    this.selection.set({
      text,
      lines: linesOfSelection(this.text(), text),
      left: event.clientX - box.left,
      top: event.clientY - box.top,
    });
  }

  /** Puts the selection in the composer as a quote chip (AC 253). */
  protected handleQuote(): void {
    const found = this.selection();
    if (!found) return;
    this.selection.set(null);
    const text = quoteText(this.path(), found.lines, found.text);
    if (this.chat?.addQuote) {
      this.chat.addQuote({ kind: "quote", path: this.path(), lines: found.lines, text });
    } else {
      this.chat?.addText?.(text);
    }
  }

  private async offerDraft(): Promise<void> {
    const draft = readDraft(this.draftKey());
    if (!draft || !this.writable()) return;
    if (draft.text === this.savedText()) {
      clearDraft(this.draftKey());
      return;
    }
    // With the question off the file simply opens changed again.
    const restore =
      !(await this.asks()) ||
      (await this.ask(
        draft.version === this.version ? "harness.workspaces.files.editor.restoreMessage" : "harness.workspaces.files.editor.restoreChangedMessage",
        "harness.workspaces.files.editor.restoreTitle"
      ));
    if (this.destroyed) return;
    if (!restore) {
      clearDraft(this.draftKey());
      return;
    }
    this.firstPreview = false;
    this.previewing.set(false);
    // The save must go against the version the draft was typed over, so a change on disk is asked;
    // a draft without one never matches.
    if (draft.version !== this.version) this.version = draft.version || "0".repeat(64);
    this.editor?.setText(draft.text);
  }

  /** Takes the draft along when the open file is renamed. */
  private moveDraft(path: string): void {
    const next = `${this.root() || this.workspaceId()}::${path}`;
    if (!this.key || next === this.key) return;
    this.dropDraftTimer();
    clearDraft(this.key);
    dropFileBuffer(this.key);
    this.key = next;
    if (this.dirty()) this.keep();
    this.shared.set(next);
    if (this.dirty()) writeDraft(next, this.text(), this.version);
  }

  private draftKey(): string {
    return this.key;
  }

  private keep(): void {
    keepFileBuffer(this.key, { text: this.text(), saved: this.savedText(), version: this.version });
  }

  /** Cursor and undo history of unsaved text, taken before the editor goes. */
  private keepState(): void {
    if (!this.editor || !this.dirty() || !this.key) return;
    const state = this.editor.snapshot();
    if (state.doc === this.text()) keepFileBuffer(this.key, { ...untracked(() => fileBuffer(this.key))!, state });
  }

  protected handleChange(text: string): void {
    const changed = text !== this.text();
    this.firstPreview = false;
    this.text.set(text);
    if (changed && this.key) this.keep();
    if (this.status() !== "saving") this.status.set("");
    this.draftTimer ??= setTimeout(() => this.flushDraft(), DRAFT_THROTTLE_MS);
  }

  /** Writes a pending draft now. */
  private flushDraft(): void {
    if (this.draftTimer === null) return;
    this.dropDraftTimer();
    if (this.dirty()) writeDraft(this.draftKey(), this.text(), this.version);
    else clearDraft(this.draftKey());
  }

  private dropDraftTimer(): void {
    if (this.draftTimer !== null) clearTimeout(this.draftTimer);
    this.draftTimer = null;
  }

  protected handleKeydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || !(event.ctrlKey || event.metaKey)) return;
    if (event.key.toLowerCase() !== "s") return;
    event.preventDefault();
    void this.save();
  }

  /** Saves the text with the version it was read with. */
  async save(): Promise<void> {
    if (!this.writable() || !this.dirty() || this.status() === "saving") return;
    const text = this.text();
    this.status.set("saving");
    try {
      let result;
      try {
        result = await this.transport.save(this.workspaceId(), this.path(), text, this.version);
      } catch (error) {
        if ((error as { status?: number }).status === 404) {
          result = await this.recreate(text);
        } else if ((error as { status?: number }).status !== 409) {
          throw error;
        } else {
        if (!(await this.ask("harness.workspaces.files.editor.overwriteMessage", "harness.workspaces.files.editor.overwriteTitle"))) {
          this.status.set("");
          return;
        }
        const onDisk = await this.transport.content(this.workspaceId(), this.path());
        result = await this.transport.save(this.workspaceId(), this.path(), text, onDisk.version);
        }
      }
      if (this.destroyed) {
        this.settleLate(text, result.version);
        return;
      }
      this.version = result.version;
      this.savedText.set(text);
      this.status.set("saved");
      this.saved.update((count) => count + 1);
      this.dropDraftTimer();
      this.keep();
      if (this.dirty()) writeDraft(this.draftKey(), this.text(), this.version);
      else clearDraft(this.draftKey());
    } catch (error) {
      this.failure.set(harnessErrorMessage(error));
      this.status.set("failed");
    }
  }

  /**
   * A save answered after this editor went away: only what was saved is recorded, the text
   * typed since (in another editor of the file) stays.
   */
  private settleLate(saved: string, version: string): void {
    const buffer = untracked(() => fileBuffer(this.key));
    if (!buffer) return;
    keepFileBuffer(this.key, { ...buffer, saved, version });
    if (buffer.text === saved) clearDraft(this.key);
    else writeDraft(this.key, buffer.text, version);
  }

  /** Creates again the file that is gone, with its folders, and saves the text into it. */
  private async recreate(text: string) {
    const parts = this.path().split("/");
    for (let depth = 1; depth <= parts.length; depth += 1) {
      try {
        await this.transport.create(this.workspaceId(), parts.slice(0, depth).join("/"), depth < parts.length ? "directory" : "file");
      } catch (error) {
        if ((error as { status?: number }).status !== 409) throw error;
      }
    }
    const created = await this.transport.content(this.workspaceId(), this.path());
    return this.transport.save(this.workspaceId(), this.path(), text, created.version);
  }

  /** The files setting that brings the discard question back. */
  private async asks(): Promise<boolean> {
    try {
      return (await this.transport.settings()).askUnsaved === true;
    } catch {
      // Off is the default, and it loses nothing.
      return false;
    }
  }

  /**
   * Asks whether the file may be left with unsaved text, without touching it. With the files
   * setting `askUnsaved` off nothing is asked and the text stays with the file.
   * @returns {Promise<boolean>} `true` when there is none, the setting is off or the user agrees.
   */
  async askDiscard(): Promise<boolean> {
    this.agreed = false;
    if (!this.dirty() || !(await this.asks())) return true;
    this.agreed = await this.ask("harness.workspaces.files.editor.discardMessage", "harness.workspaces.files.editor.discardTitle");
    return this.agreed;
  }

  /** Goes back to the saved text and drops the draft, only when the user agreed to it. */
  discard(): void {
    if (!this.dirty() || !this.agreed) return;
    this.agreed = false;
    const saved = this.savedText();
    this.text.set(saved);
    this.editor?.setText(saved);
    this.dropDraftTimer();
    clearDraft(this.draftKey());
    // Other editors of the same file follow.
    this.keep();
  }

  /**
   * Asks before the file is read from disk again: a reload is a wish to see the disk, so unsaved
   * text is always asked about, whatever the setting, and dropped on yes.
   * @returns {Promise<boolean>} `false` when the text stays and nothing is to be read.
   */
  async confirmReload(): Promise<boolean> {
    if (!this.dirty()) return true;
    if (!(await this.ask("harness.workspaces.files.editor.reloadMessage", "harness.workspaces.files.editor.reloadTitle"))) {
      return false;
    }
    this.agreed = true;
    this.discard();
    return true;
  }

  /**
   * Asks and, on yes, discards.
   * @returns {Promise<boolean>} whether the caller may go on.
   */
  async confirmDiscard(): Promise<boolean> {
    if (!(await this.askDiscard())) return false;
    this.discard();
    return true;
  }

  /** A decaf confirmation of one editor question. */
  protected async ask(messageKey: string, titleKey: string): Promise<boolean> {
    const text = (key: string): string => this.translate.instant(key, { path: this.path() });
    const modal = await presentModalConfirm(
      {
        title: text(titleKey),
        message: text(messageKey),
        translatable: false,
      } as unknown as Parameters<typeof presentModalConfirm>[0],
      undefined,
      this.injector
    );
    await modal.present();
    return (await modal.onDidDismiss()).role === "confirm";
  }
}
