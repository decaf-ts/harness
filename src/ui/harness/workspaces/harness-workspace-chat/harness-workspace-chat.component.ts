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
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { Router } from "@angular/router";
import { DcfBadgeComponent, DcfButtonComponent, DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import {
  AgentChatService,
  DcfChatAttachmentInputComponent,
  DcfChatApprovalComponent,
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
  DcfChatNavigationComponent,
  DcfChatTelemetryComponent,
  DcfChatThinkingMessageComponent,
  formatMessageTimestamp,
  formatTokenCount,
} from "@harness/agent";
import type { TerminalInteractionSnapshot } from "@decaf-ts/for-angular/terminal";
import { DcfTranslatePipe, NgxTranslateService } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type { AgentChatMessageView, AgentChatModel, AgentChatStagedAttachment, AgentChatVisibilityMode, ChatNavigationItem } from "@harness/agent";
import {
  MAX_CANDIDATES,
  activeAtQuery,
  candidateRows,
  protectPastedMentions,
  rankEntries,
} from "@harness/files";
import { HarnessAtFilePickerComponent } from "../../chat/harness-at-file-picker/harness-at-file-picker.component";
import type { HarnessAtFileCandidate } from "../../chat/harness-at-file-picker/harness-at-file-picker.component";
import { HARNESS_WORKSPACE_API } from "../workspace-api";
import type { HarnessFileEntry, HarnessWorkspaceIndex } from "../workspace-api";
import { WorkspaceService } from "../workspace.service";
import { turnTelemetryByMessage } from "../workspace-turn-state";
import { HarnessWorkspaceApprovalSelectorComponent } from "../harness-workspace-approval-selector/harness-workspace-approval-selector.component";
import { HarnessPreferencesService } from "../../settings/harness-preferences.service";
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
    DcfChatApprovalComponent,
    DcfChatMessageActionsComponent,
    DcfChatMessageComponent,
    DcfChatThinkingMessageComponent,
    DcfChatComposerComponent,
    DcfChatIconComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfIconComponent,
    DcfChatAttachmentInputComponent,
    DcfChatAttachmentPreviewComponent,
    DcfChatContextMeterComponent,
    DcfChatMicButtonComponent,
    DcfChatModelSelectorComponent,
    DcfChatNavigationComponent,
    DcfChatTelemetryComponent,
    DcfTranslatePipe,
    HarnessAtFilePickerComponent,
    HarnessWorkspaceApprovalSelectorComponent,
  ],
  templateUrl: "./harness-workspace-chat.component.html",
  styleUrl: "./harness-workspace-chat.component.scss",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HarnessWorkspaceChatComponent implements OnInit, AfterViewInit, OnDestroy {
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

  /**
   * Footer counters of the open session. Tokens sum the provider-reported `usage` of its
   * `assistant/message` events; a zero total means nothing was reported and is hidden.
   */
  protected readonly footerCounters = computed(() => {
    const turns = this.page.turns();
    const counters = [
      { id: "turns", icon: "brand-speedtest", value: turns.length },
      { id: "input", icon: "arrow-up", value: turns.reduce((sum, turn) => sum + turn.usage.inputTokens, 0) },
      { id: "output", icon: "arrow-down", value: turns.reduce((sum, turn) => sum + turn.usage.outputTokens, 0) },
    ];
    return counters
      .filter((counter) => counter.value > 0)
      .map((counter) => ({ ...counter, label: formatTokenCount(counter.value) }));
  });

  /** Shared chat state provided at the application root. */
  private readonly chat = inject(AgentChatService);
  private readonly translateService = inject(TranslateService, { optional: true });
  private readonly translate = inject(NgxTranslateService, { optional: true });
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly router = inject(Router);
  /** Shared state of the Workspace page slots. */
  protected readonly page = inject(WorkspaceService);
  /** Oldest pending terminal approval interaction of the active session, or `null`. */
  protected readonly pendingApproval = this.page.pendingApproval;
  private readonly preferences = inject(HarnessPreferencesService);
  /** Non-empty hero headline overriding the greeting title, or `null`. */
  protected readonly greetingTitle = computed(() => {
    const headline = this.preferences.branding().heroHeadline;
    return headline.trim().length > 0 ? headline : null;
  });
  /** Non-empty hero badge shown beside the greeting title, or `null`. */
  protected readonly greetingBadge = computed(() => {
    const badge = this.preferences.branding().heroBadge;
    return badge.trim().length > 0 ? badge : null;
  });
  private readonly composer = viewChild(DcfChatComposerComponent);
  private readonly picker = viewChild(HarnessAtFilePickerComponent);
  private readonly destroyRef = inject(DestroyRef);
  private transcriptScroller: HTMLElement | null = null;
  private readonly onTranscriptScroll = (): void => {
    this.syncActiveFromScroll();
  };
  /** Active mark id of the chat navigation rail. */
  protected readonly activeNavigationId = signal<string | null>(null);
  /** Navigation items derived from the transcript user messages. */
  protected readonly navigationItems = computed<ChatNavigationItem[]>(() => {
    const items: ChatNavigationItem[] = [];
    const messages = this.messages();
    for (let index = 0; index < messages.length; index += 1) {
      const message = messages[index];
      if (message.role !== "user") continue;
      const title = normalizeNavigationText(messageTextOf(message));
      const previews: string[] = [];
      for (let next = index + 1; next < messages.length; next += 1) {
        const candidate = messages[next];
        if (candidate.role === "user") break;
        if (candidate.role !== "assistant") continue;
        const text = normalizeNavigationText(messageTextOf(candidate));
        if (text) previews.push(text);
      }
      items.push({
        id: message.id,
        title: title || message.id,
        preview: previews.join(" ").trim(),
      });
    }
    return items;
  });

  constructor() {
    effect(() => {
      this.navigationItems();
      untracked(() => queueMicrotask(() => this.syncActiveFromScroll()));
    });
    this.destroyRef.onDestroy(() => {
      this.transcriptScroller?.removeEventListener("scroll", this.onTranscriptScroll);
    });
  }

  /** Whether the session has more turns than the configured rail threshold. */
  protected readonly showTurnRail = computed(
    () => this.navigationItems().length > this.preferences.workspace().turnRailThreshold,
  );

  /** Active chat session id, used as the GenUI action scope for inline blocks. */
  protected get sessionId(): string {
    return this.chat.sessionId;
  }

  /** Transcript messages. */
  protected readonly messages = this.chat.messages;
  /** Ids of the assistant messages that a later user message follows, so there is something to roll back. */
  protected readonly rollbackTargets = computed<Set<string>>(() => {
    const messages = this.messages();
    const lastUser = messages.map((message) => message.role).lastIndexOf("user");
    return new Set(
      messages
        .slice(0, Math.max(lastUser, 0))
        .filter((message) => message.role === "assistant")
        .map((message) => message.id)
    );
  });
  /** Turn activity keyed by the user message that opened each turn. */
  protected readonly turnByMessage = computed(() => {
    const messages = this.messages().map((message) => ({
      id: message.id,
      role: message.role,
      content: messageTextOf(message),
      createdAt: message.createdAt ?? null,
    }));
    return turnTelemetryByMessage(messages, this.page.turns());
  });
  /** Whether a response is running. */
  protected readonly running = this.chat.running;
  /** Last surfaced error, or `null`. */
  protected readonly error = this.chat.error;
  /** Whether the last transcript message is an error row (hides the top banner). */
  protected readonly lastMessageIsError = computed(() => {
    const messages = this.messages();
    return messages.length > 0 && messages[messages.length - 1].role === "error";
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
    // The sidebar host is not mounted while collapsed; the chat always is, so it starts the
    // page data load. `init()` is idempotent and shared with the sidebar host.
    void this.page.init();
    void this.loadAtFileAvailability();
  }

  /** Attaches the transcript scroll listener used to track the active navigation mark. */
  ngAfterViewInit(): void {
    const scroller = this.host.nativeElement.querySelector<HTMLElement>('[data-slot="transcript"]');
    if (!scroller) return;
    this.transcriptScroller = scroller;
    scroller.addEventListener("scroll", this.onTranscriptScroll, { passive: true });
    queueMicrotask(() => this.syncActiveFromScroll());
  }

  /** Detaches the transcript scroll listener. */
  ngOnDestroy(): void {
    this.transcriptScroller?.removeEventListener("scroll", this.onTranscriptScroll);
  }

  /**
   * @description Scrolls the transcript so one navigated user message sits at the top
   * @summary Respects `prefers-reduced-motion` and marks the target active immediately; the
   * following scroll event keeps the active mark in sync.
   * @param {string} id User message id emitted by the navigation rail.
   */
  protected handleNavigateToMessage(id: string): void {
    const root = this.host.nativeElement;
    const target = root.querySelector<HTMLElement>(anchorSelector(id));
    const scroller =
      this.transcriptScroller ?? root.querySelector<HTMLElement>('[data-slot="transcript"]');
    if (!target || !scroller) return;
    const delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    scroller.scrollTo({
      top: scroller.scrollTop + delta,
      behavior: reduced ? "auto" : "smooth",
    });
    this.activeNavigationId.set(id);
  }

  /** Updates the active navigation mark from the user message in the transcript top area. */
  protected syncActiveFromScroll(): void {
    const items = this.navigationItems();
    if (items.length === 0) {
      this.activeNavigationId.set(null);
      return;
    }
    const root = this.host.nativeElement;
    const scroller =
      this.transcriptScroller ?? root.querySelector<HTMLElement>('[data-slot="transcript"]');
    const anchors = items
      .map((item) => ({ id: item.id, el: root.querySelector<HTMLElement>(anchorSelector(item.id)) }))
      .filter((entry): entry is { id: string; el: HTMLElement } => entry.el !== null);
    if (!scroller || anchors.length === 0) {
      this.activeNavigationId.set(items[0].id);
      return;
    }
    const threshold = scroller.getBoundingClientRect().top + 24;
    let active = anchors[0].id;
    for (const anchor of anchors) {
      if (anchor.el.getBoundingClientRect().top <= threshold) active = anchor.id;
      else break;
    }
    this.activeNavigationId.set(active);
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
   * @description Middle-truncate a branch name for the footer label
   * @summary Keeps the leading segment and the head and tail of the final
   * segment so both ends of a long branch stay visible; the full name stays on
   * the element `title` and accessible name.
   * @param {string} branch Full branch name.
   * @returns {string} Display label.
   */
  protected truncatedBranch(branch: string): string {
    return truncateBranchName(branch);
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
   * @description Roll back the conversation to an assistant message
   * @summary Delegates to {@link WorkspaceService.rollbackToMessage}, which retracts the first user
   * message after it in the session log; the returned child opens as the active session. The
   * message is named as in {@link handleFork}.
   * @param {AgentChatMessageView} message Assistant transcript entry.
   * @return {void}
   */
  protected handleRollback(message: AgentChatMessageView): void {
    const sessionId = this.page.activeSessionId() ?? this.chat.sessionId;
    if (!this.rollbackTargets().has(message.id) || !sessionId) return;
    void this.page.rollbackToMessage(sessionId, this.durableIdOf(message));
  }

  /**
   * @description Fork the conversation at an assistant message
   * @summary Delegates to {@link WorkspaceService.forkFromMessage}; the returned child opens
   * as the active session while the source stays active and listed. A live message is named by
   * its `durableId`, the only id the server knows. The reply of a stopped turn is never stored, so
   * the user message that opened that turn stands for it.
   * @param {AgentChatMessageView} message Assistant transcript entry.
   * @return {void}
   */
  protected handleFork(message: AgentChatMessageView): void {
    const sessionId = this.page.activeSessionId() ?? this.chat.sessionId;
    if (!sessionId) return;
    void this.page.forkFromMessage(sessionId, this.durableIdOf(message));
  }

  /** Id that names an assistant message in the session log; see {@link handleFork}. */
  private durableIdOf(message: AgentChatMessageView): string {
    if (message.durableId) return message.durableId;
    const messages = this.messages();
    const index = messages.findIndex((candidate) => candidate.id === message.id);
    const opener = messages.slice(0, Math.max(index, 0)).reverse().find((candidate) => candidate.role === "user");
    return opener?.durableId ?? message.id;
  }

  /** Tool name carried by a pending approval interaction, or `null`. */
  protected approvalToolName(interaction: TerminalInteractionSnapshot): string | null {
    const payload = interaction.payload ?? {};
    const toolName = payload["toolName"];
    return typeof toolName === "string" && toolName.trim().length > 0 ? toolName : null;
  }

  /** Request payload shown in the approval dock: the tool arguments when present, else the payload. */
  protected approvalPayload(interaction: TerminalInteractionSnapshot): unknown {
    const payload = interaction.payload ?? {};
    const args = payload["arguments"];
    if (
      args &&
      typeof args === "object" &&
      !Array.isArray(args) &&
      Object.keys(args as Record<string, unknown>).length > 0
    ) {
      return args;
    }
    return payload;
  }

  /**
   * @description Answer the pending approval interaction and refocus the composer on success
   * @param {boolean} approved `true` for Allow once, `false` for Deny.
   * @return {Promise<void>}
   */
  protected async handleApprovalDecision(approved: boolean): Promise<void> {
    const interaction = this.pendingApproval();
    if (!interaction) return;
    const answered = await this.page.answerApproval(interaction.id, approved);
    if (answered) this.composer()?.focus();
  }

  /**
   * @description Visibility mode of the action buttons for one transcript message
   * @summary User rows reveal on hover/focus; assistant rows stay visible at rest
   * on every completed turn and are hidden while that message streams.
   * @param {AgentChatMessageView} message Transcript entry.
   * @returns {AgentChatVisibilityMode} `hover`, `always`, or `never`.
   */
  protected messageActionsMode(message: AgentChatMessageView): AgentChatVisibilityMode {
    if (message.role === "user") return "hover";
    return this.isStreamingMessage(message) ? "never" : "always";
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

/** Builds the attribute selector for one navigation anchor id. */
function anchorSelector(id: string): string {
  const escaped = id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `[data-nav-id="${escaped}"]`;
}

/** Collapses whitespace for navigation titles and previews. */
function normalizeNavigationText(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

/** Extracts plain text from one transcript message (content or text parts). */
function messageTextOf(message: AgentChatMessageView): string {
  const content = (message.content ?? "").trim();
  if (content) return content;
  const parts = message.parts ?? [];
  return parts
    .filter((part) => part.kind === "text")
    .map((part) => (part as { text?: string }).text ?? "")
    .join(" ");
}

/**
 * Truncates a branch name in the middle, keeping the leading path segment and
 * the head and tail of the final segment (for example
 * `spec/harness-ui...and-elements`).
 * @param {string} branch Full branch name.
 * @param {number} [maxLength] Maximum display length before truncation.
 * @returns {string} The display label.
 */
export function truncateBranchName(branch: string, maxLength = 30): string {
  if (branch.length <= maxLength) return branch;
  const parts = branch.split("/").filter((part) => part.length > 0);
  if (parts.length > 1) {
    const prefix = `${parts[0]}/`;
    const last = parts[parts.length - 1];
    const room = maxLength - prefix.length - 3;
    if (room >= 6) {
      const head = Math.max(1, Math.floor((room - 1) / 2));
      const tail = room - head;
      const headText = last.slice(0, head).replace(/-+$/, "");
      return `${prefix}${headText}...${last.slice(last.length - tail)}`;
    }
  }
  const head = Math.ceil((maxLength - 3) / 2);
  const tail = maxLength - 3 - head;
  return `${branch.slice(0, head)}...${branch.slice(branch.length - tail)}`;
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
