/**
 * @module harness-ui/workspaces/harness-workspace-chat/harness-workspace-chat.component
 * @description Chat of the workspace page: conversation plus composer.
 * @summary Projects the shared {@link AgentChatService} transcript into the library chat conversation and
 * message components and hosts the library chat composer below it: drafts, send and stop go through
 * {@link WorkspaceService}; the attachment pill, attach, context-meter and model selectors project into
 * the composer top and start slots, and the approval selector and microphone into its end slot; the `@`
 * workspace path picker loads the Files plugin index once per session, ranks candidates with the dsh
 * rules, forwards keyboard intents and inserts plain-text `@relative` references into the draft.
 * The layout follows the dsh chat region: the root is a width query container with the transcript column
 * centered at `clamp(680px, 64cqw, 880px)` and the composer card capped at `768px` and centered in the
 * region.
 * @class HarnessWorkspaceChatComponent
 * @memberOf module:harness-ui/workspaces/harness-workspace-chat/harness-workspace-chat.component
 */
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnInit,
  computed,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { Router } from "@angular/router";
import { DcfButtonComponent, Dynamic } from "@decaf-ts/for-angular";
import {
  AgentChatService,
  DcfChatAttachmentInputComponent,
  DcfChatIconComponent,
  DcfChatAttachmentPreviewComponent,
  DcfChatComposerComponent,
  DcfChatContextMeterComponent,
  DcfChatConversationComponent,
  DcfChatGreetingComponent,
  DcfChatMessageActionsComponent,
  DcfChatMessageComponent,
  DcfChatMicButtonComponent,
  DcfChatModelSelectorComponent,
  DcfChatThinkingMessageComponent,
  formatMessageTimestamp,
} from "@harness/agent";
import { DcfTranslatePipe, NgxTranslateService } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { AgentChatMessageView, AgentChatModel, AgentChatStagedAttachment } from "@harness/agent";
import {
  MAX_CANDIDATES,
  activeAtQuery,
  candidateRows,
  protectPastedMentions,
  rankEntries,
} from "@decaf-ts/for-angular/files";
import { HarnessAtFilePickerComponent } from "../../chat/harness-at-file-picker/harness-at-file-picker.component";
import type { HarnessAtFileCandidate } from "../../chat/harness-at-file-picker/harness-at-file-picker.component";
import { HARNESS_WORKSPACE_API } from "../workspace-api";
import type { HarnessFileEntry, HarnessWorkspaceIndex } from "../workspace-api";
import { WorkspaceService } from "../workspace.service";
import { HarnessWorkspaceApprovalSelectorComponent } from "../harness-workspace-approval-selector/harness-workspace-approval-selector.component";
import {
  harnessWorkspaceAttachmentInputTheme,
  harnessWorkspaceChatTheme,
  harnessWorkspaceComposerTheme,
  harnessWorkspaceCodeBlockTheme,
  harnessWorkspaceConversationTheme,
  harnessWorkspaceGreetingTheme,
  harnessWorkspaceMarkdownTheme,
  harnessWorkspaceMessageActionsTheme,
  harnessWorkspaceMessageTheme,
  harnessWorkspaceThinkingTheme,
  harnessWorkspaceToolTheme,
} from "./theme";
import type { IHarnessWorkspaceChatTheme } from "./theme";

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-chat",
  standalone: true,
  imports: [
    DcfChatConversationComponent,
    DcfChatGreetingComponent,
    DcfChatMessageActionsComponent,
    DcfChatMessageComponent,
    DcfChatThinkingMessageComponent,
    DcfChatComposerComponent,
    DcfChatIconComponent,
    DcfButtonComponent,
    DcfChatAttachmentInputComponent,
    DcfChatAttachmentPreviewComponent,
    DcfChatContextMeterComponent,
    DcfChatMicButtonComponent,
    DcfChatModelSelectorComponent,
    DcfTranslatePipe,
    HarnessAtFilePickerComponent,
    HarnessWorkspaceApprovalSelectorComponent,
  ],
  templateUrl: "./harness-workspace-chat.component.html",
  styleUrl: "./harness-workspace-chat.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceChatComponent implements OnInit {
  /** Tailwind class slots of the component. */
  readonly theme: IHarnessWorkspaceChatTheme = harnessWorkspaceChatTheme;
  /** Conversation theme override carrying the transparent reference transcript surface. */
  protected readonly conversationTheme = harnessWorkspaceConversationTheme;
  /** Message theme override carrying the user bubble and plain assistant text. */
  protected readonly messageTheme = harnessWorkspaceMessageTheme;
  /** Markdown theme override carrying the reference typography and block measures. */
  protected readonly markdownTheme = harnessWorkspaceMarkdownTheme;
  /** Code-block theme override carrying the reference card and token colours. */
  protected readonly codeBlockTheme = harnessWorkspaceCodeBlockTheme;
  /** Tool-row theme override carrying the reference row and expanded body classes. */
  protected readonly toolTheme = harnessWorkspaceToolTheme;
  /** Greeting theme override carrying the centred empty-session heading. */
  protected readonly greetingTheme = harnessWorkspaceGreetingTheme;
  /** Thinking theme override carrying the compact inline status row. */
  protected readonly thinkingTheme = harnessWorkspaceThinkingTheme;
  /** Message actions theme override carrying the 28 px ghost copy button. */
  protected readonly messageActionsTheme = harnessWorkspaceMessageActionsTheme;
  /** Composer theme override carrying the harness card look. */
  protected readonly composerTheme = harnessWorkspaceComposerTheme;
  /** Attachment-input theme override for the 28 px ghost-circle attach button. */
  protected readonly attachmentInputTheme = harnessWorkspaceAttachmentInputTheme;
  /** Context reading of the open session, or `null` when no session is open. */
  protected readonly contextReading = computed(() =>
    this.page.activeSessionId() ? this.page.contextReading() : null
  );

  /** Shared chat state provided at the application root. */
  private readonly chat = inject(AgentChatService);
  private readonly translateService = inject(TranslateService, { optional: true });
  private readonly translate = inject(NgxTranslateService, { optional: true });
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  /** Shared state of the Workspace page slots. */
  protected readonly page = inject(WorkspaceService);
  private readonly composer = viewChild(DcfChatComposerComponent);
  private readonly picker = viewChild(HarnessAtFilePickerComponent);

  /** Transcript messages. */
  protected readonly messages = this.chat.messages;
  /** Whether a response is running. */
  protected readonly running = this.chat.running;
  /** Last surfaced error, or `null`. */
  protected readonly error = this.chat.error;
  /** Whether the last transcript message is an error row (hides the top banner). */
  protected readonly lastMessageIsError = computed(() => {
    const messages = this.messages();
    return messages.length > 0 && messages[messages.length - 1].role === "error";
  });
  /** Id of the last assistant message (copy actions are visible at rest on it). */
  protected readonly lastAssistantId = computed<string | null>(() => {
    const messages = this.messages();
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === "assistant") return messages[index].id;
    }
    return null;
  });
  /** Thinking placeholder shows while a turn runs and no assistant text has streamed yet. */
  protected readonly showThinking = computed(() => {
    if (!this.running()) return false;
    const messages = this.messages();
    let start = 0;
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      if (messages[index].role === "user") {
        start = index + 1;
        break;
      }
    }
    return !messages.slice(start).some(
      (message) =>
        message.role === "assistant" &&
        (((message.content ?? "").trim().length > 0) ||
          (message.parts ?? []).some(
            (part) => part.kind === "text" && part.text.trim().length > 0
          ))
    );
  });
  /** Composer draft text. */
  protected readonly draft = signal("");
  /** Files staged with the left attach button, sent with the next message. */
  protected readonly attachments = signal<AgentChatStagedAttachment[]>([]);
  private attachmentSequence = 0;
  /** Models offered by the provider catalogue. */
  protected readonly models = this.page.models;
  /** Selected model. */
  protected readonly selectedModel = this.page.selectedModel;
  /** Selected reasoning effort id, or `null` for the provider default. */
  protected readonly selectedEffort = this.page.selectedEffort;

  /** Whether the Files plugin is enabled and its settings allow `@path` mentions. */
  protected readonly atFileEnabled = signal(false);
  /** Whether pasted `@` tokens stay plain text. */
  protected readonly ignorePastedMentions = signal(true);
  /** Active `@` query without the leading `@`, or `null` when the picker is closed. */
  protected readonly atQuery = signal<string | null>(null);
  /** Indexed workspace entries for the current session. */
  private readonly atEntries = signal<readonly HarnessFileEntry[]>([]);
  /** Whether the workspace index was truncated by the server cap. */
  protected readonly atTruncated = signal(false);
  /** Whether the index request is in flight. */
  protected readonly atLoading = signal(false);
  /** Last index error message, if any. */
  protected readonly atError = signal<string | null>(null);
  /** Highlighted picker row. */
  protected readonly atActiveIndex = signal(0);

  /** Ranked and display-ready candidates for the active query. */
  protected readonly atCandidates = computed<readonly HarnessAtFileCandidate[]>(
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

  ngOnInit(): void {
    void this.loadAtFileAvailability();
  }

  /** Keeps the draft in sync with the textarea. */
  handleDraftChange(value: string): void {
    this.draft.set(value);
  }

  /** Sends the trimmed prompt with the curated model selection and the staged attachments. */
  async handleSend(message: string): Promise<void> {
    const staged = this.attachments();
    this.attachments.set([]);
    await this.page.sendMessage(message, staged);
  }

  /** Stages the files picked with the attach button. */
  protected handleFilesSelected(files: File[]): void {
    const staged = files.map<AgentChatStagedAttachment>((file) => ({
      id: `attachment:${++this.attachmentSequence}`,
      name: file.name,
      mime: file.type || "application/octet-stream",
      size: file.size,
      file,
    }));
    this.attachments.update((current) => [...current, ...staged]);
  }

  /** Drops one staged attachment. */
  protected handleRemoveAttachment(id: string): void {
    this.attachments.update((current) =>
      current.filter((attachment) => attachment.id !== id)
    );
  }

  /** Selects the model and resets the effort to the model default. */
  protected handleModelChange(model: AgentChatModel): void {
    this.page.selectModel(model);
  }

  /** Opens the providers settings page; the model panel closes before navigating. */
  protected handleManageProviders(): void {
    void this.router.navigateByUrl('/settings/providers');
  }

  /** Selects the reasoning effort, or `undefined` for the provider default. */
  protected handleEffortChange(effort: string | undefined): void {
    this.page.selectEffort(effort ?? null);
  }

  /** Stops the active run. */
  async handleStop(): Promise<void> {
    await this.chat.cancel();
  }

  /**
   * @description Translate a known error message key, or return the raw text unchanged
   * @summary Turn-level failures carry plain provider text; interrupted-turn rows carry a
   * translation key, which is resolved here for the error block.
   * @param {string} content Raw error message or known key.
   * @returns {string} Display text.
   */
  protected errorText(content: string): string {
    if (!content.startsWith("harness.")) return content;
    const translated = this.translate?.instant(content);
    return translated && translated !== content ? translated : content;
  }

  /**
   * @description Retry the failed turn by resending the last user message
   * @summary Drops the failed turn through {@link AgentChatService.editMessage}, which
   * re-sends the last user prompt through the transport.
   * @returns Nothing.
   */
  protected retryFailedTurn(): void {
    const messages = this.messages();
    for (let index = messages.length - 1; index >= 0; index -= 1) {
      const message = messages[index];
      if (message.role !== "user") continue;
      void this.chat.editMessage(message.id, message.content).catch((error: unknown) => {
        this.chat.error.set(error instanceof Error ? error.message : String(error));
      });
      return;
    }
  }

  /**
   * @description Action-row classes for one transcript message
   * @summary User rows and older assistant turns reveal on hover/focus; the last
   * assistant turn shows its copy action at rest and hides it only while streaming
   * (the timestamp stays hover/focus-only through its own slot).
   * @param {AgentChatMessageView} message Transcript entry.
   * @returns {string} Tailwind classes for the action row.
   */
  protected actionRowClass(message: AgentChatMessageView): string {
    if (message.role === "user") return this.theme.userActions;
    return message.id === this.lastAssistantId() && !this.isStreamingMessage(message)
      ? this.theme.assistantActionsVisible
      : this.theme.assistantActions;
  }

  /**
   * @description Whether an assistant message is actively streaming in the current run
   * @summary Gates the SDK message `streaming` flag on the chat `running` state so a
   * cancelled or stopped turn clears the inline streaming caret immediately.
   * @param {AgentChatMessageView} message Transcript entry.
   * @returns {boolean} `true` while the message streams in a running chat.
   */
  protected isStreamingMessage(message: AgentChatMessageView): boolean {
    return message.role === "assistant" && (message.streaming ?? false) && this.running();
  }

  /**
   * @description Whether a transcript entry has visible content to render
   * @summary Assistant messages that carry only hidden reasoning (or no content at all)
   * are omitted until visible text or tool parts arrive.
   * @param {AgentChatMessageView} message Transcript entry.
   * @returns {boolean} `true` when the entry should render.
   */
  protected shouldRenderMessage(message: AgentChatMessageView): boolean {
    if (message.role !== "assistant") return true;
    const parts = message.parts ?? [];
    if (parts.length === 0) return (message.content ?? "").trim().length > 0;
    return parts.some((part) =>
      part.kind === "text"
        ? part.text.trim().length > 0
        : part.kind !== "reasoning"
    );
  }

  /**
   * @description Format one message timestamp for the conversation hover row
   * @summary Shares {@link formatMessageTimestamp} with the message component, using the
   * active translation for the yesterday word and the current locale.
   * @param {string | null | undefined} value ISO timestamp or a missing value.
   * @returns {string} The display string, or `''` when missing or unparsable.
   */
  protected timestampOf(value: string | null | undefined): string {
    const yesterdayKey = 'component.agent.message.yesterday';
    const translated = this.translate?.instant(yesterdayKey);
    const yesterday = translated && translated !== yesterdayKey ? translated : undefined;
    const current = this.translateService as { currentLang?: string } | null;
    return formatMessageTimestamp(value, {
      locale: current?.currentLang || undefined,
      ...(yesterday ? { yesterday } : {}),
    });
  }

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
  private async loadAtFileAvailability(): Promise<void> {
    try {
      const pluginEnabled = await this.api.isPluginEnabled("files");
      if (!pluginEnabled) {
        this.atFileEnabled.set(false);
        this.atQuery.set(null);
        this.atActiveIndex.set(0);
        return;
      }
      const settings = await this.api.filesSettings({ quiet: true }).catch(() => null);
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
    const key = this.chat.sessionId;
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
      return await this.api.filesSearch(sessionId, { quiet: true });
    } catch (error) {
      if (!errorMessageOf(error).includes("Unknown session")) throw error;
      return this.api.filesSearch(undefined, { quiet: true });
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
    return this.host.nativeElement.querySelector<HTMLTextAreaElement>(
      "ngx-decaf-text-area textarea"
    );
  }
}

/** Extracts a readable message from an unknown rejection. */
function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  if (error && typeof error === "object") {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string" && message.trim().length > 0)
      return message;
  }
  return String(error);
}
