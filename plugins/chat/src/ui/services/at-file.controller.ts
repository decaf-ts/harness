/**
 * @module harness-chat/ui/services/at-file.controller
 * @description The `@` mentions of the composer: the agents above the files, their keys and the pasted tokens.
 */
import { ElementRef, computed, effect, inject, signal, untracked, type WritableSignal } from "@angular/core";
import { DcfHarnessChatComposerComponent } from "../components/composer/composer.component";
import {
  HARNESS_PROVIDERS_API,
  MAX_CANDIDATES,
  activeAtQuery,
  candidateRows,
  mentionDrillToken,
  protectPastedMentions,
  rankEntries,
} from "@decaf-ts/harness-core/ui/common";
import { DcfHarnessChatAtFilePickerComponent } from "../components/at-file-picker/at-file-picker.component";
import type {
  HarnessAtAgentCandidate,
  HarnessAtFileCandidate,
  HarnessAtMentionCandidate,
} from "../components/at-file-picker/at-file-picker.component";
import type { HarnessFileEntry, HarnessWorkspaceIndex } from "@decaf-ts/harness-core/ui/common";
import { errorMessageOf } from "../helpers/error-message";
import {
  canMentionPath,
  knownPathMap,
  type KnownDraftPath,
} from "../helpers/draft-mentions";
import { DcfHarnessComposerInsertService } from "@decaf-ts/harness-core/ui/common";
import type { HarnessChatHost } from "../components/chat/host";
import {
  HARNESS_CHAT_AGENTS,
  type HarnessChatAgent,
} from "../tokens/agent-mentions.tokens";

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
 * @description State and actions of the `@` menu of one chat: the agents above the files, their keys and pasted tokens
 * @class DcfHarnessChatAtFileController
 */
export class DcfHarnessChatAtFileController {
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly agentSource = inject(HARNESS_CHAT_AGENTS, { optional: true });
  private readonly providersApi = inject(HARNESS_PROVIDERS_API, { optional: true });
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
  private readonly filesEnabled = signal(false);
  /** Callable agents from the chat source; empty until the agents plugin binds and loads one. */
  private readonly agents = computed<readonly HarnessChatAgent[]>(
    () => this.agentSource?.agents() ?? []
  );
  private agentsPending: Promise<void> | null = null;
  /** Providers whose models run their own tools; the Agents group stays out there. */
  private readonly ownToolsProviders = signal<ReadonlySet<string>>(new Set());
  private readonly ownTools = computed(() => {
    const providerId = this.host().selectedModel()?.providerId;
    return !!providerId && this.ownToolsProviders().has(providerId);
  });
  /** Whether the `@` menu has paths or agents to offer. */
  readonly atFileEnabled = computed(
    () => this.filesEnabled() || (!this.ownTools() && this.agents().length > 0)
  );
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
  /** Id of the picker listbox while it is mounted, for the textarea combobox attributes. */
  readonly pickerListId = computed(() => this.picker()?.listId() ?? null);
  /** Id of the active picker option while it is mounted. */
  readonly activeOptionId = computed(() => this.picker()?.activeOptionId() ?? null);
  /** Agent candidates matching the active query, above the files. */
  private readonly agentCandidates = computed<readonly HarnessAtAgentCandidate[]>(() => {
    const query = this.atQuery();
    if (query === null || this.ownTools()) return [];
    const needle = query.trim().toLowerCase().replace(/^agent:/, "");
    return this.agents()
      .filter((agent) => {
        if (!needle) return true;
        return (
          agent.callName.toLowerCase().includes(needle) ||
          agent.name.toLowerCase().includes(needle) ||
          (agent.description ?? "").toLowerCase().includes(needle)
        );
      })
      .map((agent) => ({
        kind: "agent" as const,
        callName: agent.callName,
        name: agent.name,
        ...(agent.description ? { description: agent.description } : {}),
      }));
  });
  /** File and folder candidates matching the active query. */
  private readonly fileCandidates = computed<readonly HarnessAtFileCandidate[]>(() => {
    const query = this.atQuery();
    if (query === null || !this.filesEnabled()) return [];
    return candidateRows(
      rankEntries(
        this.atEntries().filter((entry) => canMentionPath(entry.relative)),
        query,
        MAX_CANDIDATES
      )
    ).map((row) => ({
      relative: row.entry.relative,
      kind: row.kind,
      name: row.name,
      ...(row.description ? { description: row.description } : {}),
    }));
  });
  /** Ranked and display-ready candidates for the active query, agents above files. */
  readonly atCandidates = computed<readonly HarnessAtMentionCandidate[]>(() => [
    ...this.agentCandidates(),
    ...this.fileCandidates(),
  ]);
  /** Paths picked or entered from the `@` menu, kept when the index is truncated. */
  private readonly picked = signal<ReadonlyMap<string, "file" | "dir">>(new Map());
  /** Known workspace paths, from the loaded index and the menu picks. */
  readonly knownEntries = computed<readonly KnownDraftPath[]>(() => {
    const entries = new Map<string, "file" | "dir">(
      this.atEntries().map((entry) => [entry.relative, entry.kind])
    );
    for (const [relative, kind] of this.picked()) entries.set(relative, kind);
    return Array.from(entries, ([relative, kind]) => ({ relative, kind }));
  });
  private readonly knownMap = computed(() => knownPathMap(this.knownEntries()));
  private loadedIndexKey: string | null = null;
  private pendingIndexKey: string | null = null;
  private indexPromise: Promise<void> | null = null;
  /** Tracks the active `@` query and lazily loads the agents and the workspace index. */
  handleAtQuery(query: string | null): void {
    this.atQuery.set(query);
    this.atActiveIndex.set(0);
    if (query !== null) {
      if (this.filesEnabled()) void this.loadIndex();
      if (this.agentSource && !this.agentSource.loaded()) void this.loadAgents();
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
    this.composer()?.clearAtQuery();
    this.atQuery.set(null);
    this.atActiveIndex.set(0);
  }
  /** Inserts the picked agent or reference into the composer draft and closes the picker. */
  handlePick(candidate: HarnessAtMentionCandidate): void {
    if (candidate.kind === "agent") {
      this.composer()?.acceptAtAgentReference(candidate.callName);
    } else {
      this.rememberPick(candidate);
      this.composer()?.acceptAtFileReference(candidate.relative, candidate.kind);
    }
    this.atQuery.set(null);
    this.atActiveIndex.set(0);
  }
  /** Replaces the active token with the drilled folder spelling (`@relative/`, or `@"relative/` with the quote left open while typing inside) and keeps the picker open. */
  handleNavigate(candidate: HarnessAtMentionCandidate): void {
    if (candidate.kind !== "dir") return;
    this.rememberPick(candidate);
    const textarea = this.textareaElement();
    const text = this.draft();
    const caret = textarea?.selectionStart ?? text.length;
    const token =
      activeAtQuery(text, caret) ?? activeAtQuery(text, text.length);
    if (!token) return;
    const replacement = mentionDrillToken(candidate.relative);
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
  /** Opens one file mention in the Files tab; folders are not file tabs. */
  openMention(relative: string): void {
    if (this.knownMap().get(relative) !== "file") return;
    this.composerInsert.openFile(relative);
  }

  private rememberPick(candidate: HarnessAtFileCandidate): void {
    if (this.picked().get(candidate.relative) === candidate.kind) return;
    this.picked.update((current) => new Map(current).set(candidate.relative, candidate.kind));
  }

  /** Session key that scopes the loaded index. */
  private sessionKey(): string {
    return this.host().sessionId() ?? this.view.sessionId();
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
      if (!active) {
        if (this.atLoading()) {
          event.preventDefault();
          event.stopPropagation();
        }
        return;
      }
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
  /** Resolves the files availability and the files settings enabled flag. */
  async loadAtFileAvailability(): Promise<void> {
    await Promise.all([
      this.loadFileAvailability(),
      this.loadAgents(),
      this.loadOwnToolsProviders(),
    ]);
  }
  private async loadFileAvailability(): Promise<void> {
    try {
      const settings = await this.host().loadFileSettings();
      const enabled = settings !== null && settings.enabled !== false;
      this.ignorePastedMentions.set(settings?.ignorePastedMentions !== false);
      this.filesEnabled.set(enabled);
      if (!enabled && !this.atFileEnabled()) {
        this.atQuery.set(null);
        this.atActiveIndex.set(0);
      }
    } catch {
      this.filesEnabled.set(false);
    }
  }
  /** Loads the callable agents through the source the agents plugin binds. */
  private loadAgents(): Promise<void> {
    const source = this.agentSource;
    if (!source || source.loaded()) return Promise.resolve();
    if (this.agentsPending) return this.agentsPending;
    const pending = source
      .load()
      .then(() => undefined)
      .catch(() => undefined)
      .finally(() => {
        if (this.agentsPending === pending) this.agentsPending = null;
      });
    this.agentsPending = pending;
    return pending;
  }
  /** Reads which providers run their own tools, so their conversations hide the Agents group. */
  private async loadOwnToolsProviders(): Promise<void> {
    const api = this.providersApi;
    if (!api) return;
    try {
      const providers = await api.aiProviders();
      this.ownToolsProviders.set(
        new Set(
          providers
            .filter((provider) => provider.ownTools === true)
            .map((provider) => provider.id)
        )
      );
    } catch {
      this.ownToolsProviders.set(new Set());
    }
  }
  /** Loads the workspace index once per session and retries after a failed request. */
  private loadIndex(): Promise<void> {
    const key = this.sessionKey();
    if (this.loadedIndexKey === key) return Promise.resolve();
    if (this.pendingIndexKey === key && this.indexPromise) return this.indexPromise;
    if (this.loadedIndexKey !== null && this.loadedIndexKey !== key) {
      this.atEntries.set([]);
      this.atTruncated.set(false);
      this.picked.set(new Map());
      this.loadedIndexKey = null;
    }
    this.atLoading.set(true);
    this.atError.set(null);
    this.pendingIndexKey = key;
    const pending = this.fetchIndex(key)
      .then((index) => {
        if (this.sessionKey() !== key) return;
        this.atEntries.set(Array.isArray(index.files) ? index.files : []);
        this.atTruncated.set(index.truncated === true);
        this.loadedIndexKey = key;
      })
      .catch((error: unknown) => {
        if (this.sessionKey() !== key) return;
        this.atError.set(errorMessageOf(error));
        this.atEntries.set([]);
      })
      .finally(() => {
        if (this.pendingIndexKey === key) {
          this.atLoading.set(false);
          this.pendingIndexKey = null;
        }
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
  private activeCandidate(): HarnessAtMentionCandidate | null {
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
  constructor(private readonly view: AtFileView) {
    effect(() => {
      const source = this.agentSource;
      const loaded = source?.loaded() ?? true;
      const draft = this.draft();
      untracked(() => {
        if (source && !loaded) void this.loadAgents();
        if (!draft.includes("@") || !this.filesEnabled()) return;
        const key = this.sessionKey();
        if (this.loadedIndexKey === key) return;
        void this.loadIndex();
      });
    });
  }
}
