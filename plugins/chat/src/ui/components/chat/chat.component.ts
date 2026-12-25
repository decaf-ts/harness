/**
 * @module harness-chat/ui/components/chat
 * @description The chat: conversation plus composer, for any page.
 * @summary Projects the shared {@link AgentChatService} transcript into the chat conversation and message
 * components and hosts the composer below it, with the command menu, the `@` file search, the approvals,
 * the secret form, the attachments, the queue, the turn rail and the column width. Everything that belongs
 * to the page comes from the {@link HarnessChatHost} of the `host` input, and every action goes back to it.
 * The page adds its own parts in `[chatComposerEnd]` (end of the composer) and `[chatFooter]` (below it).
 * In the layout the root is a width query container with the transcript column
 * centred at `768px` and the composer card and footer at the same width. A handle on each side of the
 * column resizes all of them (`640px` up to the region minus the rail gutters); the width is remembered
 * in this browser.
 * @class DcfHarnessChatComponent
 * @memberOf module:harness-chat/ui/components/chat
 */
import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  input,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import {
  DcfBadgeComponent,
  DcfButtonComponent,
  Dynamic,
  DcfTranslatePipe,
  NgxTranslateService,
  getNgxToast,
} from "@decaf-ts/for-angular";
import { DcfHarnessPinComponent } from "@decaf-ts/harness-core/ui";
import { AgentChatService } from "../../services/AgentChatService";
import { DcfHarnessChatAttachmentInputComponent } from "../attachment-input/attachment-input.component";
import { DcfHarnessChatIconComponent } from "../icon/icon.component";
import { DcfHarnessChatAttachmentPreviewComponent } from "../attachment-preview/attachment-preview.component";
import { DcfHarnessChatComposerComponent } from "../composer/composer.component";
import { DcfHarnessChatContextMeterComponent } from "../context-meter/context-meter.component";
import { DcfHarnessChatConversationComponent } from "../conversation/conversation.component";
import { DcfHarnessChatGreetingComponent } from "../greeting/greeting.component";
import { DcfHarnessChatMessageActionsComponent } from "../message-actions/message-actions.component";
import { DcfHarnessChatMessageComponent, formatMessageTimestamp } from "../message/message.component";
import { DcfHarnessChatReferenceTextComponent } from "../reference-text/reference-text.component";
import { hasReferenceTokens } from "../reference-text/reference-tokens";
import { DcfHarnessChatModelSelectorComponent } from "../model-selector/model-selector.component";
import { DcfHarnessChatNavigationComponent } from "../navigation/navigation.component";
import { DcfHarnessChatRewindDialogComponent } from "../rewind-dialog/rewind-dialog.component";
import { DcfHarnessChatSlashCommandsComponent } from "../slash-commands/slash-commands.component";
import { DcfHarnessChatTelemetryComponent } from "../telemetry/telemetry.component";
import { DcfHarnessChatThinkingMessageComponent } from "../thinking-message/thinking-message.component";
import { DcfHarnessChatCommandClaimChipComponent } from "../command-claim-chip/command-claim-chip.component";
import { DcfHarnessChatCommandPopupSelectComponent } from "../command-popup-select/command-popup-select.component";
import { DcfHarnessChatFeedbackDialogComponent } from "../feedback-dialog/feedback-dialog.component";
import { DcfHarnessChatGoalBarComponent } from "../goal-bar/goal-bar.component";
import { TerminalApprovalComponent, TerminalQuestionComponent } from "@decaf-ts/for-angular/terminal";
import type {
  TerminalApprovalDecision,
  TerminalApprovalPayload,
  TerminalInteractionSnapshot,
} from "@decaf-ts/for-angular/terminal";
import { TranslateService } from "@ngx-translate/core";
import type {
  AgentChatCommandPart,
  AgentChatMessageView,
  AgentChatModel,
  AgentChatAttachmentRejection,
  AgentChatStagedAttachment,
  AgentChatVisibilityMode,
} from "@decaf-ts/harness-chat/shared";
import type { ChatNavigationItem } from "../navigation/navigation.component";
import { DcfHarnessChatAtFilePickerComponent } from "../at-file-picker/at-file-picker.component";
import {
  ShellResizeHandleComponent,
  DcfHarnessComposerInsertService,
  HarnessInnerAriaDirective,
  turnTelemetryByMessage,
  HarnessPreferencesService,
} from "@harness/ui";
import type { WorkspaceComposerDraft } from "@harness/ui";
import { DcfHarnessChatReferenceChipComponent } from "../reference-chip/reference-chip.component";
import {
  harnessWorkspaceAttachmentInputTheme,
  harnessWorkspaceCaptureComposerTheme,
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
import { errorMessageOf } from "../../helpers/error-message";
import { splitFailedReplies, stopCancelled, tellsError, withFailedTurns } from "../../helpers/failed-turns";
import { messageTextOf, normalizeNavigationText } from "../../helpers/message-text";
import {
  approvalEscalation as chatApprovalEscalation,
  approvalToolName as chatApprovalToolName,
  commandPartOf as chatCommandPartOf,
  commandResultText as chatCommandResultText,
  errorText as chatErrorText,
} from "../../helpers/chat-display";
import { DcfHarnessChatAtFileController } from "../../services/at-file.controller";
import { DcfHarnessChatQuestionController } from "../../services/question.controller";
import { DcfHarnessChatSlashController } from "../../services/slash.controller";
import { followInsertions } from "../../services/insertions";
import { stopOnDoubleEscape } from "../../services/stop-shortcut";
import type { HarnessChatHost } from "./host";

/** `localStorage` key holding the dragged width of the conversation column. */
export const CHAT_WIDTH_STORAGE_KEY = "dcf-harness.chat.width";
const CHAT_DEFAULT_WIDTH = 768;
const CHAT_MIN_WIDTH = 640;
/** Room both sides keep free: handle offset (16px) plus the navigation rail (32px), twice. */
const CHAT_WIDTH_GUTTERS = 96;
/** Narrowest region with handles: the default column, the 32px of the handle frame and 16px a side. */
const CHAT_HANDLES_MIN_REGION = 832;
/** Server attachment size limit; larger files are refused in the composer. */
const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

/** Reads the remembered column width; absent, corrupt or blocked storage gives `null`. */
function loadWidth(): number | null {
  try {
    const value = Number(globalThis.localStorage?.getItem(CHAT_WIDTH_STORAGE_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-chat",
  standalone: true,
  imports: [
    DcfHarnessChatConversationComponent,
    DcfHarnessChatGreetingComponent,
    TerminalApprovalComponent,
    TerminalQuestionComponent,
    DcfHarnessChatMessageActionsComponent,
    DcfHarnessChatMessageComponent,
    DcfHarnessChatReferenceTextComponent,
    DcfHarnessChatThinkingMessageComponent,
    DcfHarnessChatComposerComponent,
    DcfHarnessChatIconComponent,
    DcfHarnessChatSlashCommandsComponent,
    DcfHarnessChatCommandClaimChipComponent,
    DcfHarnessChatReferenceChipComponent,
    DcfHarnessChatCommandPopupSelectComponent,
    DcfHarnessChatFeedbackDialogComponent,
    DcfHarnessChatGoalBarComponent,
    DcfHarnessChatRewindDialogComponent,
    DcfBadgeComponent,
    DcfButtonComponent,
    DcfHarnessPinComponent,
      DcfHarnessChatAttachmentInputComponent,
    DcfHarnessChatAttachmentPreviewComponent,
    DcfHarnessChatContextMeterComponent,
    DcfHarnessChatModelSelectorComponent,
    DcfHarnessChatNavigationComponent,
    DcfHarnessChatTelemetryComponent,
    DcfTranslatePipe,
    DcfHarnessChatAtFilePickerComponent,
    ShellResizeHandleComponent,
    HarnessInnerAriaDirective,
  ],
  templateUrl: "./chat.component.html",
  styleUrl: "./chat.component.scss",
  host: { class: "contents" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessChatComponent implements OnInit, AfterViewInit, OnDestroy {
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
  protected readonly captureComposerTheme = harnessWorkspaceCaptureComposerTheme;
  /** Attachment-input theme override for the 28 px ghost-circle attach button. */
  protected readonly attachmentInputTheme = harnessWorkspaceAttachmentInputTheme;
  protected readonly minWidth = CHAT_MIN_WIDTH;
  protected readonly widthEdges = ["start", "end"] as const;
  /** Width the user dragged to, or `null` for the default. */
  protected readonly widthPreference = signal<number | null>(loadWidth());
  /** Measured width of the chat region; 0 until measured. */
  protected readonly regionWidth = signal(0);
  private regionObserver?: ResizeObserver;
  /** Widest column the user can drag to; never under the default, the region itself caps it. */
  protected readonly widthLimit = computed(() =>
    Math.max(CHAT_DEFAULT_WIDTH, this.regionWidth() - CHAT_WIDTH_GUTTERS)
  );
  /** Whether the region leaves room for the handles. */
  protected readonly canResizeWidth = computed(
    () => this.regionWidth() >= CHAT_HANDLES_MIN_REGION
  );
  /** Column width on screen; a narrow region shrinks it without losing the preference. */
  protected readonly handleWidth = computed(() =>
    Math.min(
      Math.max(this.widthPreference() ?? CHAT_DEFAULT_WIDTH, CHAT_MIN_WIDTH),
      this.widthLimit()
    )
  );
  /** Value of `--dcf-chat-width`; `null` keeps the theme default. */
  protected readonly columnWidth = computed(() => {
    const preference = this.widthPreference();
    if (preference === null) return null;
    return `${this.regionWidth() ? this.handleWidth() : preference}px`;
  });
  /** Remembers the dragged width; a press without movement leaves the stored one. */
  protected saveWidth(): void {
    const width = this.widthPreference();
    if (width === null) return;
    try {
      globalThis.localStorage?.setItem(CHAT_WIDTH_STORAGE_KEY, String(width));
    } catch {
      // blocked storage: the width lasts until the page is left
    }
  }
  /** Context reading of the open session, or `null` when no session is open. */
  protected readonly contextReading = computed(() =>
    this.host().sessionId() ? this.host().contextReading() : null
  );
  /** Shared chat state provided at the application root. */
  private readonly chat = inject(AgentChatService);
  private readonly translateService = inject(TranslateService, { optional: true });
  private readonly translate = inject(NgxTranslateService, { optional: true });
  /** What the page that places the chat gives it. */
  readonly host = input.required<HarnessChatHost>();
  private readonly elementRef = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Oldest pending terminal approval interaction of the active session, or `null`. */
  protected readonly pendingApproval = computed(() => this.host().pendingApproval());
  /** Goal strip verbs bound to the page, stable for the goal strip inputs. */
  protected readonly goalEdit = (objective: string): Promise<unknown> => this.host().editGoal(objective);
  protected readonly goalPause = (): Promise<unknown> => this.host().pauseGoal();
  protected readonly goalResume = (): Promise<unknown> => this.host().resumeGoal();
  protected readonly goalClear = (): Promise<unknown> => this.host().clearGoal();
  /** A click on Allow or Deny decides: the Confirm button of the library card is not shown. */
  protected readonly approvalCardTheme = { actions: "hidden" };
  /** Whether a decision is on its way; a second click must not answer twice. */
  protected readonly answeringApproval = signal(false);
  /** The open question of a roll back: the session and the reply it is about, or `null`. */
  protected readonly rewindQuestion = signal<{
    readonly sessionId: string;
    readonly viewId: string;
    readonly messageId: string;
    readonly reply: string;
  } | null>(null);
  /** Whether the confirmed roll back runs; the question stays open until it ends. */
  protected readonly rewinding = signal(false);
  protected readonly secretInput = viewChild<ElementRef<HTMLInputElement>>("secretInput");
  protected readonly secretPin = viewChild(DcfHarnessPinComponent);
  /**
   * Request shown by the approval card, compared by interaction id: every poll brings new objects for
   * the same request, and a new payload would clear the row and the text the user already chose.
   * "Always allow" is hidden because the server only records a decision for one call.
   */
  protected readonly approvalRequest = computed<{ id: string; payload: TerminalApprovalPayload } | null>(
    () => {
      const interaction = this.pendingApproval();
      if (!interaction) return null;
      return {
        id: interaction.id,
        payload: {
          ...interaction.payload,
          toolName: this.approvalToolName(interaction) ?? "",
          disableAlways: true,
        },
      };
    },
    { equal: (a, b) => a?.id === b?.id }
  );
  private readonly preferences = inject(HarnessPreferencesService);
  /** How much of the tool calls the conversation shows. */
  protected readonly workDetail = computed(
    () => this.preferences.general().workDetail
  );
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
  private readonly composer = viewChild(DcfHarnessChatComposerComponent);
  /** Transcript of the open conversation, asked to follow the latest message when the composer sends. */
  private readonly conversationView = viewChild(DcfHarnessChatConversationComponent);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  /** Reference chips of the open conversation. */
  protected readonly references = computed(() =>
    this.composerInsert.readReferences(this.host().sessionId() ?? "")
  );
  private readonly picker = viewChild(DcfHarnessChatAtFilePickerComponent);
  private readonly slashMenu = viewChild(DcfHarnessChatSlashCommandsComponent);
  private readonly attachmentInput = viewChild(DcfHarnessChatAttachmentInputComponent);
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
      const title = message.trigger
        ? normalizeNavigationText(this.translateText(this.triggerTitleKey(message.trigger.kind)))
        : normalizeNavigationText(messageTextOf(message));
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
    // The box that asks for the token takes the keyboard; the PIN boxes focus the first one themselves.
    effect(() => this.secretInput()?.nativeElement.focus());
    // A conversation that gains its first message settles the composer at the bottom with a short move.
    effect(() => {
      const empty = this.conversationEmpty();
      const count = this.messages().length;
      untracked(() => {
        if (this.previousEmpty === true && !empty && count > 0) this.settleComposer();
        this.previousEmpty = empty;
      });
    });
    this.destroyRef.onDestroy(() => {
      if (this.settleTimer) clearTimeout(this.settleTimer);
      this.settleTimer = undefined;
    });
    followInsertions(() => this.host(), () => this.composer());
    stopOnDoubleEscape(this.elementRef.nativeElement, () => this.stoppableTurn(), () => void this.handleStop());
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
  /** Transcript messages; what a failed reply already said is a row of its own. */
  protected readonly messages = computed(() => splitFailedReplies(this.chat.messages()));
  /** Whether the conversation has no message yet and none is being loaded. */
  protected readonly conversationEmpty = computed(
    () =>
      !this.host().transcriptLoading() &&
      this.messages().length === 0 &&
      !this.running()
  );
  /** Whether the composer is settling at the bottom after the first message was sent. */
  protected readonly settling = signal(false);
  private previousEmpty: boolean | null = null;
  private settleTimer?: ReturnType<typeof setTimeout>;
  /** Rows on the screen: the messages, with one failure row for each failed turn. */
  protected readonly rows = computed(() => withFailedTurns(this.messages(), this.host().turns(), this.running()));
  /** Open state of each turn-trigger notice, keyed by the message id. */
  protected readonly openTriggers = signal<Record<string, boolean>>({});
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
    const messages = this.messages();
    const candidates = messages.map((message) => ({ ...message, content: messageTextOf(message) }));
    return stopCancelled(turnTelemetryByMessage(candidates, this.host().turns()), messages);
  });
  /** Whether a response is running. */
  protected readonly running = this.chat.running;
  /** Whether the stop of that response was asked and is not confirmed yet. */
  protected readonly stopping = this.chat.stopping;
  /** Last surfaced error, or `null`. */
  protected readonly error = this.chat.error;
  /** Whether the failure row of the last turn already tells the error (hides the top banner). */
  protected readonly errorHasRow = computed(() => tellsError(this.rows(), this.error()));
  /** Thinking placeholder shows while a turn runs and no assistant text has streamed yet. */
  protected readonly showThinking = computed(() => {
    if (!this.running()) return false;
    if (this.stopping()) return true;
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
  /** Maximum file size accepted by the composer before the server refuses it. */
  protected readonly maxAttachmentBytes = MAX_ATTACHMENT_BYTES;
  private attachmentSequence = 0;
  /** Models offered by the provider catalogue. */
  protected readonly models = computed(() => this.host().models());
  /** Selected model. */
  protected readonly selectedModel = computed(() => this.host().selectedModel());
  /** Selected reasoning effort id, or `null` for the provider default. */
  protected readonly selectedEffort = computed(() => this.host().selectedEffort());
  /** An image is attached and the selected model is registered as not reading images. */
  protected readonly imageIgnored = computed(
    () =>
      this.selectedModel()?.vision === false &&
      this.attachments().some((attachment) => attachment.mime.startsWith("image/"))
  );
  /** The `@path` mentions of the composer. */
  protected readonly atFile: DcfHarnessChatAtFileController = new DcfHarnessChatAtFileController({
    host: () => this.host(),
    sessionId: () => this.chat.sessionId,
    draft: this.draft,
    composer: () => this.composer(),
    picker: () => this.picker(),
    elementRef: this.elementRef,
  });
  /** The `/` commands of the composer. */
  protected readonly slash: DcfHarnessChatSlashController = new DcfHarnessChatSlashController({
    host: () => this.host(),
    sessionId: () => this.chat.sessionId,
    draft: this.draft,
    attachments: this.attachments,
    composer: () => this.composer(),
    slashMenu: () => this.slashMenu(),
    attachmentInput: () => this.attachmentInput(),
    elementRef: this.elementRef,
    translateText: (key, params) => this.translateText(key, params),
    showCommandError: (text) => this.showCommandError(text),
    sendChatMessage: (text) => this.sendChatMessage(text),
    followLatest: () => this.conversationView()?.followLatest(),
    draftChanged: () => this.host().draftChanged?.(this.readDraft()),
  });
  /** The question of the agent in the dock above the composer. */
  protected readonly question = new DcfHarnessChatQuestionController({
    host: () => this.host(),
    composer: () => this.composer(),
    showCommandError: (text) => this.showCommandError(text),
  });

  ngOnInit(): void {
    void this.atFile.loadAtFileAvailability();
    this.slash.registerContextCommand();
  }
  /** Attaches the transcript scroll listener used to track the active navigation mark. */
  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== "undefined") {
      this.regionObserver = new ResizeObserver(([entry]) =>
        this.regionWidth.set(Math.round(entry.contentRect.width))
      );
      this.regionObserver.observe(this.elementRef.nativeElement.firstElementChild ?? this.elementRef.nativeElement);
    }
    const scroller = this.elementRef.nativeElement.querySelector<HTMLElement>('[data-slot="transcript"]');
    if (!scroller) return;
    this.transcriptScroller = scroller;
    scroller.addEventListener("scroll", this.onTranscriptScroll, { passive: true });
    queueMicrotask(() => this.syncActiveFromScroll());
  }
  /** Detaches the transcript scroll listener. */
  ngOnDestroy(): void {
    this.regionObserver?.disconnect();
    this.slash.destroy();
    this.transcriptScroller?.removeEventListener("scroll", this.onTranscriptScroll);
  }
  /**
   * @description Scrolls the transcript so one navigated user message sits at the top
   * @summary Respects `prefers-reduced-motion` and marks the target active immediately; the
   * following scroll event keeps the active mark in sync.
   * @param {string} id User message id emitted by the navigation rail.
   */
  protected handleNavigateToMessage(id: string): void {
    const root = this.elementRef.nativeElement;
    const target = root.querySelector<HTMLElement>(anchorSelector(id));
    const scroller =
      this.transcriptScroller ?? root.querySelector<HTMLElement>('[data-slot="transcript"]');
    if (!target || !scroller) return;
    const delta = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    const reduced =
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.conversationView()?.scrollToPosition(scroller.scrollTop + delta, reduced ? "auto" : "smooth");
    this.activeNavigationId.set(id);
  }
  /** Updates the active navigation mark from the user message in the transcript top area. */
  protected syncActiveFromScroll(): void {
    const items = this.navigationItems();
    if (items.length === 0) {
      this.activeNavigationId.set(null);
      return;
    }
    const root = this.elementRef.nativeElement;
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
  /** What is written and not sent; a chosen command goes as the text it stands for. */
  readDraft(): WorkspaceComposerDraft {
    const claim = this.slash.claim(); return { text: this.slash.lineOf(this.draft()), attachments: this.attachments(), ...(claim ? { command: claim.token } : {}) };
  }
  /** Shows a draft in place of what is written, or an empty composer. */
  showDraft(draft: WorkspaceComposerDraft | null): void {
    this.slash.cancelPendingClaim(); this.slash.claim.set(null); this.attachments.set([...(draft?.attachments ?? [])]);
    this.draft.set(draft?.text ?? ""); this.slash.restoreDraftClaim(draft?.text ?? "", draft?.command);
  }
  /** Draws the draft again after the library emptied the text area. */
  redrawDraft(): void {
    this.composer()?.redraw();
  }
  /** Keeps the draft in sync with the textarea and tells the page so it can keep it across reloads. */
  handleDraftChange(value: string): void {
    this.draft.set(value); this.host().draftChanged?.(this.readDraft());
  }
  /** Shows the short settle movement of the composer once. */
  private settleComposer(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    this.settling.set(true);
    this.settleTimer = setTimeout(() => {
      this.settleTimer = undefined;
      this.settling.set(false);
    }, 220);
  }
  /** Translates a copy key and fills any remaining single-brace parameters. */
  private translateText(key: string, params?: Record<string, unknown>): string {
    const translated = this.translate?.instant(key, params) ?? key;
    if (!params) return translated;
    return translated.replace(/\{(\w+)\}/g, (match: string, name: string) =>
      params[name] !== undefined ? String(params[name]) : match
    );
  }
  /** Whether user text carries at least one file, folder or skill reference. */
  protected hasReferences(text: string): boolean {
    return hasReferenceTokens(text);
  }

  /**
   * @description Routes one composer submission
   * @summary A claimed draft dispatches its command line, a line starting with
   * `/` routes as a typed command (also while a turn runs) and anything else
   * goes to the chat message queue. Draft, claim, attachments and trigger token
   * clear only after a successful send, because the composer keeps them
   * (`clearOnSend` is off).
   * @param {string} message - trimmed composer draft.
   * @param {boolean} [alternate] - Ctrl/Cmd+Enter: while a turn runs, the behaviour the
   * "Send behaviour while busy" preference does not name.
   * @return {Promise<void>}
   */
  async handleSend(message: string, alternate = false): Promise<void> {
    if (this.host().composerBusy()) return;
    const text = (message ?? "").trim();
    const command = this.slash.route(text);
    if (command) {
      await command;
      return;
    }
    const interrupt =
      (this.preferences.general().busySend === "interrupt") !== alternate;
    await this.sendChatMessage(text, interrupt);
  }
  /** Removes one reference chip of the open conversation. */
  protected handleRemoveReference(writer: string): void {
    const session = this.host().sessionId() ?? "";
    this.composerInsert.readReference(session, writer)?.remove?.();
    this.composerInsert.writeReference(session, null, writer);
    this.composer()?.focus();
  }
  /**
   * Sends a chat message with the staged attachments and the block of each reference chip. A chip
   * goes only when the send succeeds, and only if nothing newer replaced it meanwhile.
   */
  private async sendChatMessage(text: string, interrupt = false): Promise<void> {
    if (this.host().composerBusy()) return;
    const staged = this.attachments();
    const key = this.host().sessionId() ?? "";
    const sent = this.composerInsert.readReferences(key);
    const blocks = [text, ...sent.map((chip) => chip.reference.text)];
    try {
      await this.host().sendMessage(blocks.filter(Boolean).join("\n\n"), staged, interrupt);
      this.conversationView()?.followLatest();
      for (const { writer, reference } of sent) {
        if (this.composerInsert.readReference(key, writer) !== reference) continue;
        reference.remove?.();
        this.composerInsert.writeReference(key, null, writer);
      }
      this.slash.clearComposer();
    } catch (error) {
      this.showCommandError(errorMessageOf(error));
    }
  }
  /** Shows a transient error toast with the given text. */
  private showCommandError(text: string): void {
    void getNgxToast().error(text);
  }
  /** Reads the slash-command row part of a command transcript message. */
  protected commandPartOf(message: AgentChatMessageView): AgentChatCommandPart | null {
    return chatCommandPartOf(message);
  }
  /** Translation key of a turn-trigger notice title. */
  protected triggerTitleKey(kind: string): string {
    if (kind === "goal") return "message.trigger.goal";
    if (kind === "schedule") return "message.trigger.schedule";
    return "message.trigger.request";
  }
  /** Glyph of a turn-trigger notice by its recorded producer. */
  protected triggerIcon(kind: string): string {
    if (kind === "goal") return "target";
    if (kind === "schedule") return "clock";
    return "info";
  }
  /** DOM id of the expandable body of one turn-trigger notice. */
  protected triggerBodyId(message: AgentChatMessageView): string {
    return `turn-trigger-${message.id.replace(/[^A-Za-z0-9_-]+/g, "-")}`;
  }
  /** Whether one turn-trigger notice is expanded. */
  protected isTriggerOpen(id: string): boolean {
    return this.openTriggers()[id] === true;
  }
  /** Expands or collapses one turn-trigger notice. */
  protected toggleTrigger(id: string): void {
    this.openTriggers.update((current) => ({
      ...current,
      [id]: !current[id],
    }));
  }
  /** Whether a failure row has a human opener that Retry can send again. */
  protected canRetryFailedTurn(failure: AgentChatMessageView): boolean {
    return Boolean(
      failure.inputId &&
        this.messages().some(
          (message) =>
            message.role === "user" &&
            !message.trigger &&
            message.id === failure.inputId
        )
    );
  }
  /** Result text shown on a command transcript row. */
  protected commandResultText(part: AgentChatCommandPart): string {
    return chatCommandResultText(part, (key, params) => this.translateText(key, params));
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
  /** Tells the user why a selected file was refused. */
  protected handleRejectedAttachments(rejections: AgentChatAttachmentRejection[]): void {
    if (!rejections.length) return;
    const size = rejections.some((entry) => entry.reason === "size");
    this.showCommandError(
      this.translateText(
        size
          ? "component.agent.attachment_input.invalid_size"
          : "component.agent.attachment_input.invalid_type"
      )
    );
  }
  /** Drops one staged attachment and returns focus to the composer. */
  protected handleRemoveAttachment(id: string): void {
    this.attachments.update((current) =>
      current.filter((attachment) => attachment.id !== id)
    );
    this.composer()?.focus();
  }
  /** Selects the model and resets the effort to the model default. */
  protected handleModelChange(model: AgentChatModel): void {
    this.host().selectModel(model);
  }
  /** Opens the providers settings page; the model panel closes before navigating. */
  protected handleManageProviders(): void {
    this.host().openProviders();
  }
  /** Selects the reasoning effort, or `undefined` for the provider default. */
  protected handleEffortChange(effort: string | undefined): void {
    this.host().selectEffort(effort ?? null);
  }
  /** What Escape twice would stop; `null` with nothing running or while something waits for the user. */
  private stoppableTurn(): string | null {
    const host = this.host();
    if (!this.running() || this.stopping() || host.pendingApproval() || host.pendingQuestion()) return null;
    return `${this.chat.sessionId}|${host.turns().at(-1)?.turnId ?? ""}`;
  }
  /** Stops the active run. */
  async handleStop(): Promise<void> {
    await this.chat.cancel();
  }
  /** Translate a known error message key, or return the raw text unchanged. */
  protected errorText(content: string): string {
    return chatErrorText(content, (key, params) => this.translateText(key, params));
  }
  /**
   * @description Retry a failed turn by sending again the message that opened it
   * @summary The last turn is dropped and sent again through {@link AgentChatService.editMessage}. An older one
   * goes as a new message, because dropping it would take the turns after it off the screen.
   * @param {AgentChatMessageView} failure Failure row of the turn.
   * @returns Nothing.
   */
  protected retryFailedTurn(failure: AgentChatMessageView): void {
    const users = this.messages().filter(
      (message) => message.role === "user" && !message.trigger
    );
    const opener = users.find((message) => message.id === failure.inputId);
    if (!opener) return;
    const sent =
      opener === users.at(-1)
        ? this.chat.editMessage(opener.id, opener.content)
        : this.host().sendMessage(opener.content, opener.attachments);
    void sent
      .then(() => this.conversationView()?.followLatest())
      .catch((error: unknown) => {
        this.chat.error.set(error instanceof Error ? error.message : String(error));
      });
  }
  /**
   * @description Ask before rolling the conversation back to an assistant message
   * @summary Opens the question; {@link handleRewindConfirm} runs the rewind. Nothing is asked while a turn runs,
   * for a reply nothing follows, or while another question or rewind is open. The message is named as in
   * {@link handleFork}.
   * @param {AgentChatMessageView} message Assistant transcript entry.
   * @return {void}
   */
  protected handleRollback(message: AgentChatMessageView): void {
    const sessionId = this.openSessionId();
    if (this.rewindQuestion() || this.rewinding() || !sessionId || !this.canRewindTo(message.id)) return;
    this.rewindQuestion.set({
      sessionId,
      viewId: message.id,
      messageId: this.durableIdOf(message),
      reply: messageTextOf(message),
    });
  }
  /**
   * @description Roll back to the reply of the open question
   * @summary Delegates to {@link HarnessChatHost.rollbackToMessage}, which retracts the first user message after it
   * in the session log; the returned child opens as the active session. When the session or the reply changed, or a
   * turn started, while the question was open, nothing is rolled back and a toast says so. The question stays open,
   * busy, until the rewind ends.
   * @return {Promise<void>} resolves once the roll back ends.
   */
  protected async handleRewindConfirm(): Promise<void> {
    const question = this.rewindQuestion();
    if (!question || this.rewinding()) return;
    this.rewinding.set(true);
    try {
      if (this.openSessionId() !== question.sessionId || !this.canRewindTo(question.viewId)) {
        this.showCommandError(this.translateText("rewind.confirm.changed"));
        return;
      }
      await this.host().rollbackToMessage(question.sessionId, question.messageId);
    } catch (error) {
      this.showCommandError(errorMessageOf(error));
    } finally {
      this.rewinding.set(false);
      this.rewindQuestion.set(null);
    }
  }
  /** Session the chat shows now. */
  private openSessionId(): string {
    return this.host().sessionId() ?? this.chat.sessionId;
  }
  /** Whether a later user message follows this reply and no turn runs. */
  private canRewindTo(viewId: string): boolean {
    return !this.running() && this.rollbackTargets().has(viewId);
  }
  /**
   * @description Fork the conversation at an assistant message
   * @summary Delegates to {@link HarnessChatHost.forkFromMessage}; the returned child opens
   * as the active session while the source stays active and listed. A live message is named by
   * its `durableId`, the only id the server knows. The reply of a stopped turn is never stored, so
   * the user message that opened that turn stands for it.
   * @param {AgentChatMessageView} message Assistant transcript entry.
   * @return {void}
   */
  protected handleFork(message: AgentChatMessageView): void {
    const sessionId = this.host().sessionId() ?? this.chat.sessionId;
    if (!sessionId) return;
    void this.host().forkFromMessage(sessionId, this.durableIdOf(message));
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
    return chatApprovalToolName(interaction);
  }
  /** Warning of a call that asks for a wider sandbox mode, or `null` for any other approval. */
  protected approvalEscalation(
    interaction: TerminalInteractionSnapshot
  ): { key: string; justification: string } | null {
    return chatApprovalEscalation(interaction);
  }
  /**
   * @description Answer the pending approval interaction and refocus the composer on success
   * @param {TerminalApprovalDecision} decision Allow or deny; `instead` is sent as the denial reason.
   * @return {Promise<void>}
   */
  protected async handleApprovalDecision(decision: TerminalApprovalDecision): Promise<void> {
    const interaction = this.pendingApproval();
    if (!interaction) return;
    this.answeringApproval.set(true);
    try {
      const answered = await this.host().answerApproval(
        interaction.id,
        decision.approved,
        decision.instead
      );
      if (answered) this.composer()?.focus();
    } finally {
      this.answeringApproval.set(false);
    }
  }
  /** Decide on the click that chooses Allow or Deny; the row selected itself just before. */
  protected handleApprovalClick(event: MouseEvent, card: TerminalApprovalComponent): void {
    // The second click of a double click could answer the next request.
    if (event.detail > 1) return;
    if ((event.target as Element).closest('[data-terminal-approval-option][role="radio"]')) {
      card.confirm();
    }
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
}


/** Builds the attribute selector for one navigation anchor id. */
function anchorSelector(id: string): string {
  const escaped = id.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `[data-nav-id="${escaped}"]`;
}
