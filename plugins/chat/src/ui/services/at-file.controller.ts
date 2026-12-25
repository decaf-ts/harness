/**
 * @module harness-chat/ui/services/at-file.controller
 * @description The `@path` mentions of the composer: the file search, its keys and the pasted tokens.
 */
import { ElementRef, computed, signal, type WritableSignal } from "@angular/core";
import { DcfHarnessChatComposerComponent } from "../components/composer/composer.component";
import {
  MAX_CANDIDATES,
  activeAtQuery,
  candidateRows,
  protectPastedMentions,
  rankEntries,
} from "@harness/files";
import { DcfHarnessChatAtFilePickerComponent } from "../components/at-file-picker/at-file-picker.component";
import type { HarnessAtFileCandidate } from "../components/at-file-picker/at-file-picker.component";
import type { HarnessFileEntry, HarnessWorkspaceIndex } from "@harness/ui";
import { errorMessageOf } from "../helpers/error-message";
import type { HarnessChatHost } from "../components/chat/host";

/** The parts of the chat the file mentions read and write. */
export interface AtFileView {
  host(): HarnessChatHost;
  sessionId(): string;
  readonly draft: WritableSignal<string>;
  composer(): DcfHarnessChatComposerComponent | undefined;
  picker(): DcfHarnessChatAtFilePickerComponent | undefined;
  readonly elementRef: ElementRef<HTMLElement>;
}

/**
 * @description State and actions of the `@` file search of one chat
 * @class DcfHarnessChatAtFileController
 */
export class DcfHarnessChatAtFileController {
  private readonly host = () => this.view.host();
  private readonly composer = () => this.view.composer();
  private readonly picker = () => this.view.picker();
  private get draft(): WritableSignal<string> {
    return this.view.draft;
  }
  private get elementRef(): ElementRef<HTMLElement> {
    return this.view.elementRef;
  }

  /** Whether the Files plugin is enabled and its settings allow `@path` mentions. */
  readonly atFileEnabled = signal(false);
  /** Whether pasted `@` tokens stay plain text. */
  readonly ignorePastedMentions = signal(true);
  /** Active `@` query without the leading `@`, or `null` when the picker is closed. */
  readonly atQuery = signal<string | null>(null);
  /** Indexed workspace entries for the current session. */
  private readonly atEntries = signal<readonly HarnessFileEntry[]>([]);
  /** Whether the workspace index was truncated by the server cap. */
  readonly atTruncated = signal(false);
  /** Whether the index request is in flight. */
  readonly atLoading = signal(false);
  /** Last index error message, if any. */
  readonly atError = signal<string | null>(null);
  /** Highlighted picker row. */
  readonly atActiveIndex = signal(0);
  /** Ranked and display-ready candidates for the active query. */
  readonly atCandidates = computed<readonly HarnessAtFileCandidate[]>(
    () => {
      const query = this.atQuery();
      if (query === null) return [];
      return candidateRows(
        rankEntries(this.atEntries(), query, MAX_CANDIDATES)
      ).map((row) => ({
        relative: row.entry.relative,
        kind: row.kind,
        name: row.name,
        ...(row.description ? { description: row.description } : {}),
      }));
    }
  );
  private loadedIndexKey: string | null = null;
  private indexPromise: Promise<void> | null = null;
  /** Tracks the active `@` query and lazily loads the workspace index. */
  handleAtQuery(query: string | null): void {
    this.atQuery.set(query);
    this.atActiveIndex.set(0);
    if (query !== null && this.atFileEnabled()) {
      void this.loadIndex();
    }
  }
  /** Moves the active picker row with wrap-around. */
  handleAtNavigate(delta: number): void {
    const length = this.atCandidates().length;
    if (length === 0) return;
    this.atActiveIndex.update((index) => (index + delta + length) % length);
  }
  /** Accepts the active picker row. */
  handleAtPick(): void {
    this.picker()?.pickActive();
  }
  /** Closes the picker without accepting a candidate. */
  handleAtDismiss(): void {
    this.atQuery.set(null);
    this.atActiveIndex.set(0);
  }
  /** Inserts the picked reference into the composer draft and closes the picker. */
  handlePick(candidate: HarnessAtFileCandidate): void {
    this.composer()?.acceptAtFileReference(candidate.relative, candidate.kind);
    this.atQuery.set(null);
    this.atActiveIndex.set(0);
  }
  /** Replaces the active token with `@relative/` and keeps the picker open inside the folder. */
  handleNavigate(candidate: HarnessAtFileCandidate): void {
    if (candidate.kind !== "dir") return;
    const textarea = this.textareaElement();
    const text = this.draft();
    const caret = textarea?.selectionStart ?? text.length;
    const token =
      activeAtQuery(text, caret) ?? activeAtQuery(text, text.length);
    if (!token) return;
    const replacement = `@${candidate.relative}/`;
    const nextCaret = token.start + replacement.length;
    if (!textarea) {
      const next =
        text.slice(0, token.start) + replacement + text.slice(token.end);
      this.composer()?.setDraft(next);
      return;
    }
    textarea.focus();
    textarea.setSelectionRange(token.start, token.end);
    this.composer()?.insertAtCursor(replacement);
    textarea.setSelectionRange(nextCaret, nextCaret);
  }
  /** Handles Tab and ArrowRight intents the library composer leaves to the host. */
  handleKeydown(event: KeyboardEvent): void {
    if (
      event.defaultPrevented ||
      event.isComposing ||
      !this.atFileEnabled() ||
      this.atQuery() === null
    )
      return;
    if (!(event.target instanceof HTMLTextAreaElement)) return;
    if (event.key === "Tab") {
      const active = this.activeCandidate();
      if (!active) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.shiftKey) {
        this.handleAtDismiss();
        return;
      }
      if (active.kind === "dir") {
        this.handleNavigate(active);
        return;
      }
      this.handlePick(active);
      return;
    }
    if (
      event.key !== "ArrowRight" ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey
    )
      return;
    const active = this.activeCandidate();
    if (!active || active.kind !== "dir") return;
    if (event.target.selectionStart !== event.target.selectionEnd) return;
    const token = activeAtQuery(this.draft(), event.target.selectionStart);
    if (!token || token.end !== event.target.selectionStart) return;
    event.preventDefault();
    event.stopPropagation();
    this.handleNavigate(active);
  }
  /** Protects pasted `@` tokens with the invisible pasted-mention marker. */
  handlePaste(event: ClipboardEvent): void {
    if (!this.atFileEnabled() || !this.ignorePastedMentions()) return;
    const text = event.clipboardData?.getData("text/plain") ?? "";
    if (!text.includes("@")) return;
    const protectedText = protectPastedMentions(text);
    if (protectedText === text) return;
    event.preventDefault();
    this.composer()?.insertAtCursor(protectedText);
  }
  /** Resolves plugin availability and the files settings enabled flag. */
  async loadAtFileAvailability(): Promise<void> {
    try {
      const settings = await this.host().loadFileSettings();
      const enabled = settings !== null && settings.enabled !== false;
      this.ignorePastedMentions.set(settings?.ignorePastedMentions !== false);
      this.atFileEnabled.set(enabled);
      if (!enabled) {
        this.atQuery.set(null);
        this.atActiveIndex.set(0);
      }
    } catch {
      this.atFileEnabled.set(false);
    }
  }
  /** Loads the workspace index once per session and retries after a failed request. */
  private loadIndex(): Promise<void> {
    const key = this.view.sessionId();
    if (this.loadedIndexKey === key) return Promise.resolve();
    if (this.indexPromise) return this.indexPromise;
    this.atLoading.set(true);
    this.atError.set(null);
    const pending = this.fetchIndex(key)
      .then((index) => {
        this.atEntries.set(Array.isArray(index.files) ? index.files : []);
        this.atTruncated.set(index.truncated === true);
        this.loadedIndexKey = key;
      })
      .catch((error: unknown) => {
        this.atError.set(errorMessageOf(error));
        this.atEntries.set([]);
      })
      .finally(() => {
        this.atLoading.set(false);
        if (this.indexPromise === pending) this.indexPromise = null;
      });
    this.indexPromise = pending;
    return pending;
  }
  /** Requests the session index and falls back to the configured workspace before the session exists. */
  private async fetchIndex(sessionId: string): Promise<HarnessWorkspaceIndex> {
    try {
      return await this.host().loadFileIndex(sessionId);
    } catch (error) {
      if (!errorMessageOf(error).includes("Unknown session")) throw error;
      return this.host().loadFileIndex();
    }
  }
  private activeCandidate(): HarnessAtFileCandidate | null {
    const candidates = this.atCandidates();
    if (candidates.length === 0) return null;
    const index = Math.min(
      Math.max(this.atActiveIndex(), 0),
      candidates.length - 1
    );
    return candidates[index] ?? null;
  }
  private textareaElement(): HTMLTextAreaElement | null {
    return this.elementRef.nativeElement.querySelector<HTMLTextAreaElement>(
      "ngx-decaf-text-area textarea"
    );
  }

  /** @param {AtFileView} view - the parts of the chat the mentions read and write. */
  constructor(private readonly view: AtFileView) {}
}
