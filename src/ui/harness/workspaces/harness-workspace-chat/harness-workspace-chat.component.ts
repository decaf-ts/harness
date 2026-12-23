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
 * centred at `768px` and the composer card and footer at the same width. A handle on each side of the
 * column resizes all of them (`640px` up to the region minus the rail gutters); the width is remembered
 * in this browser.
 * @class HarnessWorkspaceChatComponent
 * @memberOf module:harness-ui/workspaces/harness-workspace-chat/harness-workspace-chat.component
 */
import { modelKey } from "../../../agent/utils/modelKey";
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
import { NgComponentOutlet } from "@angular/common";
import { Router } from "@angular/router";
import { DcfBadgeComponent, DcfButtonComponent, DcfIconComponent, Dynamic } from "@decaf-ts/for-angular";
import {
  AGENT_COMMAND_TRANSPORT,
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
  DcfChatNavigationComponent,
  DcfChatSlashCommandsComponent,
  DcfChatTelemetryComponent,
  DcfChatThinkingMessageComponent,
  DcfHarnessCommandClaimChipComponent,
  DcfHarnessClientCommandsService,
  DcfHarnessCommandDirectoryService,
  DcfHarnessCommandPopupSelectComponent,
  DcfHarnessFeedbackDialogComponent,
  buildCommandMenuRows,
  formatMessageTimestamp,
  formatTokenCount,
  resolveMenuRow,
} from "@harness/agent";
import {
  CUSTOM_COMMAND_DEFINITION_ID,
  resolveCommand,
} from "@decaf-ts/harness/shared";
import type { CommandDescriptor, CommandResult } from "@decaf-ts/harness/shared";
import { TerminalApprovalComponent } from "@decaf-ts/for-angular/terminal";
import type {
  TerminalApprovalDecision,
  TerminalApprovalPayload,
  TerminalInteractionSnapshot,
} from "@decaf-ts/for-angular/terminal";
import { DcfTranslatePipe, NgxTranslateService, getNgxToast } from "@decaf-ts/for-angular";
import { TranslateService } from "@ngx-translate/core";
import type {
  AgentChatCommandPart,
  AgentChatMessageView,
  AgentChatModel,
  AgentChatSlashCommand,
  AgentChatStagedAttachment,
  AgentChatVisibilityMode,
  ChatNavigationItem,
  CommandMenuRow,
  HarnessCommandPopupOption,
  HarnessFeedbackDraft,
} from "@harness/agent";
import {
  MAX_CANDIDATES,
  activeAtQuery,
  candidateRows,
  protectPastedMentions,
  rankEntries,
} from "@harness/files";
import { HarnessAtFilePickerComponent } from "../../chat/harness-at-file-picker/harness-at-file-picker.component";
import type { HarnessAtFileCandidate } from "../../chat/harness-at-file-picker/harness-at-file-picker.component";
import { ShellResizeHandleComponent } from "../../shell/harness-resize-handle/resize-handle.component";
import { DcfHarnessComposerInsertService } from "../composer-insert.service";
import { DcfHarnessComposerReferenceChipComponent } from "../harness-composer-reference-chip/harness-composer-reference-chip.component";
import { HARNESS_WORKSPACE_API } from "../workspace-api";
import type { HarnessFileEntry, HarnessWorkspaceIndex } from "../workspace-api";
import { WORKSPACE_APPROVAL_MODES, WorkspaceService } from "../workspace.service";
import type { WorkspaceApprovalMode } from "../workspace.service";
import { turnTelemetryByMessage } from "../workspace-turn-state";
import { HarnessWorkspaceApprovalSelectorComponent } from "../harness-workspace-approval-selector/harness-workspace-approval-selector.component";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../api/harness-api.service";
import { HarnessPreferencesService } from "../../settings/harness-preferences.service";
import { isPluginActive } from "../../right-panel/harness-right-panel/plugin-activity";
import { workspaceBranchEntry } from "../workspace-branch.registry";
import { workspaceComposerMicEntry } from "../composer-mic.registry";
import { componentOf, requestComponent } from "../../right-panel/harness-right-panel/lazy-component";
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

/** `localStorage` key holding the dragged width of the conversation column. */
export const CHAT_WIDTH_STORAGE_KEY = "dcf-harness.chat.width";
const CHAT_DEFAULT_WIDTH = 768;
const CHAT_MIN_WIDTH = 640;
/** Room both sides keep free: handle offset (16px) plus the navigation rail (32px), twice. */
const CHAT_WIDTH_GUTTERS = 96;
/** Narrowest region with handles: the default column, the 32px of the handle frame and 16px a side. */
const CHAT_HANDLES_MIN_REGION = 832;

/** Reads the remembered column width; absent, corrupt or blocked storage gives `null`. */
function loadWidth(): number | null {
  try {
    const value = Number(globalThis.localStorage?.getItem(CHAT_WIDTH_STORAGE_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

/** A leading-input command claimed in the composer draft. */
interface CommandClaim {
  readonly name: string;
  readonly token: string;
  readonly title: string;
  readonly hint?: string;
  readonly attachments?: boolean;
  /** The chosen menu row, so Send runs that command and not another of its name. */
  readonly row: CommandMenuRow;
}

/** Open popup select of a `/model` or `/permission` command row. */
interface CommandPopupState {
  readonly kind: "model" | "permission" | "client";
  readonly row: CommandMenuRow;
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspace-chat",
  standalone: true,
  imports: [
    DcfChatConversationComponent,
    DcfChatGreetingComponent,
    TerminalApprovalComponent,
    DcfChatMessageActionsComponent,
    DcfChatMessageComponent,
    DcfChatThinkingMessageComponent,
    DcfChatComposerComponent,
    DcfChatIconComponent,
    DcfChatSlashCommandsComponent,
    DcfHarnessCommandClaimChipComponent,
    DcfHarnessComposerReferenceChipComponent,
    DcfHarnessCommandPopupSelectComponent,
    DcfHarnessFeedbackDialogComponent,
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
    NgComponentOutlet,
    ShellResizeHandleComponent,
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
  /** A click on Allow or Deny decides: the Confirm button of the library card is not shown. */
  protected readonly approvalCardTheme = { actions: "hidden" };
  /** Whether a decision is on its way; a second click must not answer twice. */
  protected readonly answeringApproval = signal(false);
  private readonly secretInput = viewChild<ElementRef<HTMLInputElement>>("secretInput");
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
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  /** Branch-seat entry drawn in place of the footer label while its plugin is active. */
  protected readonly branchSeat = computed(() => {
    const entry = workspaceBranchEntry();
    if (!entry || !isPluginActive(entry.pluginId)) return null;
    requestComponent(entry);
    const type = componentOf(entry);
    return type ? { entry, type } : null;
  });
  /** Host inputs forwarded to the branch-seat component. */
  protected readonly branchSeatInputs = computed<Record<string, unknown>>(() =>
    this.seatInputs(this.branchSeat()?.entry)
  );
  /** Microphone-seat entry drawn in place of the disabled mic button while its plugin is active. */
  protected readonly micSeat = computed(() => {
    const entry = workspaceComposerMicEntry();
    if (!entry || !isPluginActive(entry.pluginId)) return null;
    requestComponent(entry);
    const type = componentOf(entry);
    return type ? { entry, type } : null;
  });
  /** Host inputs forwarded to the microphone-seat component. */
  protected readonly micSeatInputs = computed<Record<string, unknown>>(() =>
    this.seatInputs(this.micSeat()?.entry)
  );

  /**
   * Inputs of a slot seat: its static `data` merged with the host values named in `hostInputs`.
   * @param {import("../workspace-branch.registry").WorkspaceBranchEntry | undefined} entry - registered seat entry.
   * @returns {Record<string, unknown>} the component inputs.
   */
  private seatInputs(
    entry: { readonly data?: Readonly<Record<string, unknown>>; readonly hostInputs?: readonly string[] } | undefined
  ): Record<string, unknown> {
    const inputs: Record<string, unknown> = { ...(entry?.data ?? {}) };
    if (!entry?.hostInputs?.length) return inputs;
    const context: Record<string, unknown> = {
      workspaceId: this.page.activeWorkspaceId() ?? undefined,
      workspacePath: this.page.activeWorkspace()?.path ?? "",
      sessionId: this.page.activeSessionId() ?? this.chat.sessionId ?? undefined,
      apiBaseUrl: this.apiBaseUrl,
      apiToken: this.apiToken?.(),
    };
    for (const name of entry.hostInputs) {
      if (name in context) inputs[name] = context[name];
    }
    return inputs;
  }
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
  private readonly composer = viewChild(DcfChatComposerComponent);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private appliedInsertId = 0;
  /** Reference chips of the open conversation. */
  protected readonly references = computed(() =>
    this.composerInsert.readReferences(this.page.activeSessionId() ?? "")
  );
  private readonly picker = viewChild(HarnessAtFilePickerComponent);
  private readonly slashMenu = viewChild(DcfChatSlashCommandsComponent);
  private readonly attachmentInput = viewChild(DcfChatAttachmentInputComponent);
  private readonly directory = inject(DcfHarnessCommandDirectoryService);
  private readonly clientCommands = inject(DcfHarnessClientCommandsService);
  private unregisterContext?: () => void;
  /** Rows of the open client popup, or the text shown instead of them. */
  protected readonly clientPopup = signal<{
    options: HarnessCommandPopupOption[];
    message: string;
  }>({ options: [], message: "" });
  private readonly commandTransport = inject(AGENT_COMMAND_TRANSPORT);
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
    // The box that asks for the PIN takes the keyboard.
    effect(() => this.secretInput()?.nativeElement.focus());
    effect(() => {
      const mode = this.preferences.general().sessionPermission;
      untracked(() => this.page.setNewSessionMode(mode || null));
    });
    // Chips of a conversation without a session belong to the open workspace.
    effect(() => {
      const workspaceId = this.page.activeWorkspaceId?.() ?? "";
      untracked(() => this.composerInsert.draftScope.set(workspaceId));
    });
    effect(() => {
      const request = this.composerInsert.request();
      const composer = this.composer();
      if (!request || !composer || request.id === this.appliedInsertId) return;
      this.appliedInsertId = request.id;
      untracked(() => composer.insertAtCursor(request.text));
    });
    effect(() => {
      this.navigationItems();
      untracked(() => queueMicrotask(() => this.syncActiveFromScroll()));
    });
    effect(() => {
      const sessionId = this.page.activeSessionId() ?? this.chat.sessionId ?? null;
      // command files depend on the workspace, also before a session exists
      this.page.activeWorkspaceId?.();
      untracked(() => {
        void this.directory.load(sessionId);
      });
    });
    effect(() => {
      const text = this.draft();
      const rows = this.menuCommands();
      untracked(() => {
        const match = /^\/([A-Za-z][A-Za-z0-9_-]{0,63}) $/.exec(text);
        if (!match || !rows.length) return;
        const row = this.resolveRow(match[1]);
        if (!row || (row.kind ?? "execute") !== "leadingInput") return;
        this.applyClaim(row);
      });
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
  /** Current slash query emitted by the composer, or `null` when the draft is not a slash token. */
  protected readonly slashQuery = signal<string | null>(null);
  /** Whether the command menu is open (typed `/` or the `+` button). */
  protected readonly commandMenuOpen = signal(false);
  /** Display-ready menu rows built from the effective command catalogue. */
  protected readonly menuCommands = computed<CommandMenuRow[]>(() =>
    buildCommandMenuRows(
      this.directory.commands(),
      (key, params) => this.translateText(key, params),
      this.directory.skills(),
      this.clientCommands.commands()
    )
  );
  /** Listbox id the composer textarea points at while the menu is open. */
  protected readonly menuListId = computed(() =>
    this.commandMenuOpen() ? "workspace-command-menu-listbox" : null
  );
  /** Highlighted option id the composer textarea exposes via `aria-activedescendant`. */
  protected readonly menuActiveDescendant = computed(() =>
    this.commandMenuOpen() ? this.slashMenu()?.activeDescendant() ?? null : null
  );
  /** Leading-input command claimed in the draft; Send dispatches its line. */
  protected readonly claim = signal<CommandClaim | null>(null);
  /** Open `/model` or `/permission` popup select, or `null`. */
  protected readonly commandPopup = signal<CommandPopupState | null>(null);
  /** Whether the session feedback dialog is open. */
  protected readonly feedbackOpen = signal(false);
  /** Guards one command or feedback write while it is in flight. */
  protected readonly commandBusy = signal(false);
  /** The command line in flight; the next one waits for it. */
  private commandTurn: Promise<void> = Promise.resolve();
  /** Options of the open command popup select. */
  protected readonly popupOptions = computed<HarnessCommandPopupOption[]>(() => {
    const popup = this.commandPopup();
    if (!popup) return [];
    if (popup.kind === "client") return this.clientPopup().options;
    if (popup.kind === "permission") {
      const current = this.page.approvalMode();
      return WORKSPACE_APPROVAL_MODES.map((mode) => ({
        id: mode,
        label: this.translateText(`harness.workspace.approval.mode.${mode}`),
        detail: this.translateText(`harness.workspace.approval.description.${mode}`),
        active: mode === current,
      }));
    }
    const selected = this.page.selectedModel();
    return this.page.models().map((model) => ({
      id: modelKey(model),
      label: model.name,
      ...(model.provider ? { detail: model.provider } : {}),
      active: selected ? modelKey(model) === modelKey(selected) : false,
    }));
  });
  /** Accessible name of the open popup select. */
  protected readonly popupTitle = computed(() => {
    const row = this.commandPopup()?.row;
    return row
      ? this.translateText("harness.commands.popup.aria", { command: row.name })
      : "";
  });
  private attachmentSequence = 0;
  /** Models offered by the provider catalogue. */
  protected readonly models = this.page.models;
  /** Selected model. */
  protected readonly selectedModel = this.page.selectedModel;
  /** Selected reasoning effort id, or `null` for the provider default. */
  protected readonly selectedEffort = this.page.selectedEffort;
  /** An image is attached and the selected model is registered as not reading images. */
  protected readonly imageIgnored = computed(
    () =>
      this.selectedModel()?.vision === false &&
      this.attachments().some((attachment) => attachment.mime.startsWith("image/"))
  );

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
    this.registerContextCommand();
  }

  /** `/context`: moves focus to the context meter, which shows the reading. */
  private registerContextCommand(): void {
    if (this.clientCommands.commands().some((entry) => entry.name === "context")) {
      return;
    }
    this.unregisterContext = this.clientCommands.register({
      name: "context",
      description: () => this.translateText("harness.commands.description.context"),
      ui: {
        kind: "action",
        run: () => {
          const meter = this.host.nativeElement.querySelector<HTMLElement>(
            '[data-testid="chat-context-meter"]'
          );
          if (meter) meter.focus();
          else this.showCommandError(this.translateText("harness.commands.noContext"));
        },
      },
    });
  }

  /** Attaches the transcript scroll listener used to track the active navigation mark. */
  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== "undefined") {
      this.regionObserver = new ResizeObserver(([entry]) =>
        this.regionWidth.set(Math.round(entry.contentRect.width))
      );
      this.regionObserver.observe(this.host.nativeElement.firstElementChild ?? this.host.nativeElement);
    }
    const scroller = this.host.nativeElement.querySelector<HTMLElement>('[data-slot="transcript"]');
    if (!scroller) return;
    this.transcriptScroller = scroller;
    scroller.addEventListener("scroll", this.onTranscriptScroll, { passive: true });
    queueMicrotask(() => this.syncActiveFromScroll());
  }

  /** Detaches the transcript scroll listener. */
  ngOnDestroy(): void {
    this.regionObserver?.disconnect();
    this.unregisterContext?.();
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

  /** Tracks the composer's slash query and opens or closes the command menu. */
  protected handleSlashQuery(query: string | null): void {
    this.slashQuery.set(query);
    this.commandMenuOpen.set(query !== null);
  }

  /** Moves the command menu highlight with wrap-around. */
  protected handleSlashNavigate(delta: number): void {
    this.slashMenu()?.navigate(delta);
  }

  /** Accepts the highlighted command menu row. */
  protected handleSlashPick(): void {
    this.slashMenu()?.pickActive();
  }

  /** Closes the command menu and returns focus to the composer. */
  protected handleSlashDismiss(): void {
    this.commandMenuOpen.set(false);
    this.composer()?.focus();
  }

  /** Closes the command menu when its own close output fires. */
  protected handleCommandDismiss(): void {
    this.commandMenuOpen.set(false);
  }

  /** Toggles the command menu from the composer `+` button. */
  protected handlePlus(): void {
    this.commandMenuOpen.update((open) => !open);
    this.composer()?.focus();
  }

  /**
   * @description Handles accepting one command menu row
   * @summary Closes the menu and runs the row's dispatch kind: File opens the
   * attachment picker, Model and Permission open the popup select, Plan
   * dispatches `/plan`, Goal and Feedback claim the draft (a bare Feedback
   * opens the dialog), and Compact, Export and plugin rows dispatch at once.
   * @param {AgentChatSlashCommand} command - accepted menu row.
   * @return {void}
   */
  protected handleCommandSelect(command: AgentChatSlashCommand): void {
    this.commandMenuOpen.set(false);
    const row = command as CommandMenuRow;
    if (row.skill === true) {
      this.applySkillPick(row);
      return;
    }
    const kind = row.kind ?? "execute";
    if (row.capability === "file" || command.name === "file") {
      this.attachmentInput()?.openPicker(new Event("click"));
      this.composer()?.focus();
      return;
    }
    if (row.client?.ui.kind === "action") {
      this.runClientAction(row);
      return;
    }
    if (kind === "popupSelect") {
      this.openCommandPopup(row);
      return;
    }
    if (row.capability === "plan") {
      void this.runPlanAction(row);
      return;
    }
    if (kind === "leadingInput") {
      if (row.capability === "feedback") {
        this.openFeedbackDialog();
        return;
      }
      this.applyClaim(row);
      return;
    }
    void this.dispatchCommandLine(`/${row.name}`, row);
  }

  /** Translates a copy key and fills any remaining single-brace parameters. */
  private translateText(key: string, params?: Record<string, unknown>): string {
    const translated = this.translate?.instant(key, params) ?? key;
    if (!params) return translated;
    return translated.replace(/\{(\w+)\}/g, (match: string, name: string) =>
      params[name] !== undefined ? String(params[name]) : match
    );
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
    const text = (message ?? "").trim();
    const claimed = this.claim();
    if (claimed) {
      // typing the chosen command again replaces the chip, not its arguments
      const typed = text === claimed.token || text.startsWith(`${claimed.token} `);
      const line = typed ? text : `/${claimed.name}${text ? ` ${text}` : ""}`;
      await this.dispatchCommandLine(line, claimed.row);
      return;
    }
    if (text.startsWith("/")) {
      await this.handleTypedCommand(text);
      return;
    }
    const interrupt =
      (this.preferences.general().busySend === "interrupt") !== alternate;
    await this.sendChatMessage(text, interrupt);
  }

  /** Removes one reference chip of the open conversation. */
  protected handleRemoveReference(writer: string): void {
    const session = this.page.activeSessionId() ?? "";
    this.composerInsert.readReference(session, writer)?.remove?.();
    this.composerInsert.writeReference(session, null, writer);
    this.composer()?.focus();
  }

  /**
   * Sends a chat message with the staged attachments and the block of each reference chip. A chip
   * goes only when the send succeeds, and only if nothing newer replaced it meanwhile.
   */
  private async sendChatMessage(text: string, interrupt = false): Promise<void> {
    const staged = this.attachments();
    const key = this.page.activeSessionId() ?? "";
    const sent = this.composerInsert.readReferences(key);
    const blocks = [text, ...sent.map((chip) => chip.reference.text)];
    try {
      await this.page.sendMessage(blocks.filter(Boolean).join("\n\n"), staged, interrupt);
      for (const { writer, reference } of sent) {
        if (this.composerInsert.readReference(key, writer) !== reference) continue;
        reference.remove?.();
        this.composerInsert.writeReference(key, null, writer);
      }
      this.clearComposer();
    } catch (error) {
      this.showCommandError(errorMessageOf(error));
    }
  }

  /** Routes a typed slash line against the effective command catalogue. */
  private async handleTypedCommand(line: string): Promise<void> {
    const trimmed = line.trim();
    const token = trimmed.slice(1).split(/\s+/)[0] ?? "";
    const args = trimmed.slice(1 + token.length).trim();
    const row = token ? this.resolveRow(token) : undefined;
    if (!row) {
      this.showCommandError(
        this.translateText("harness.commands.unknown", { name: token })
      );
      return;
    }
    if (row.skill === true) {
      await this.sendChatMessage(trimmed);
      return;
    }
    const bare = args.length === 0;
    if (row.client && bare) {
      this.handleCommandSelect(row);
      return;
    }
    if (row.capability === "feedback" && bare) {
      this.openFeedbackDialog();
      return;
    }
    if (
      (row.capability === "model" || row.capability === "permission") &&
      bare
    ) {
      this.openCommandPopup(row);
      return;
    }
    if (row.capability === "file" && bare) {
      this.attachmentInput()?.openPicker(new Event("click"));
      this.clearComposer();
      return;
    }
    await this.dispatchCommandLine(trimmed, row);
  }

  /** Resolves a typed token (exact name before alias) to its menu row. */
  private resolveRow(token: string): CommandMenuRow | undefined {
    return resolveMenuRow(
      token.toLowerCase(),
      this.menuCommands(),
      resolveCommand as (
        token: string,
        descriptors: readonly CommandDescriptor[]
      ) => CommandDescriptor | undefined,
      this.directory.commands()
    );
  }

  /** Accepts a skill row as chat text: writes `/<name> ` into the composer draft. */
  private applySkillPick(row: CommandMenuRow): void {
    const text = `/${row.name} `;
    this.draft.set(text);
    this.composer()?.setDraft(text);
    this.slashQuery.set(null);
    this.composer()?.focus();
  }

  /** Claims a leading-input row into the draft and consumes the trigger token. */
  private applyClaim(row: CommandMenuRow): void {
    this.claim.set({
      row,
      name: row.name,
      token: `/${row.name}`,
      title: row.title,
      ...(row.hint ? { hint: row.hint } : {}),
      ...(row.attachments === true ? { attachments: true } : {}),
    });
    this.commandMenuOpen.set(false);
    this.slashQuery.set(null);
    this.clearDraftText();
    this.composer()?.focus();
  }

  /** Releases the active claim. */
  protected handleRemoveClaim(): void {
    this.claim.set(null);
    this.composer()?.focus();
  }

  /** Opens the `/model` or `/permission` popup over the composer; the draft stays. */
  private openCommandPopup(row: CommandMenuRow): void {
    this.commandMenuOpen.set(false);
    this.commandPopup.set({
      kind: row.client
        ? "client"
        : row.capability === "permission"
          ? "permission"
          : "model",
      row,
    });
    if (row.client) void this.loadClientOptions(row);
  }

  /** Loads the rows of a client popup; a failure is shown in the popup. */
  private async loadClientOptions(row: CommandMenuRow): Promise<void> {
    const ui = row.client?.ui;
    if (ui?.kind !== "popupSelect") return;
    this.clientPopup.set({
      options: [],
      message: this.translateText("harness.commands.popup.loading"),
    });
    try {
      const options = await ui.options(this.clientContext());
      if (this.commandPopup()?.row !== row) return;
      this.clientPopup.set({ options: [...options], message: "" });
    } catch (error) {
      if (this.commandPopup()?.row !== row) return;
      this.clientPopup.set({ options: [], message: errorMessageOf(error) });
    }
  }

  /** Consumes the trigger token and runs a client action command. */
  private runClientAction(row: CommandMenuRow): void {
    const ui = row.client?.ui;
    if (ui?.kind !== "action") return;
    this.clearDraftText();
    ui.run(this.clientContext());
  }

  private clientContext(): { sessionId: string | null } {
    return { sessionId: this.page.activeSessionId() };
  }

  /** Applies the accepted popup option and keeps the draft. */
  protected handlePopupPick(option: HarnessCommandPopupOption): void {
    const popup = this.commandPopup();
    if (!popup) return;
    const ui = popup.row.client?.ui;
    if (ui?.kind === "popupSelect") {
      void Promise.resolve(ui.onSelect(option, this.clientContext())).catch(
        (error: unknown) => this.showCommandError(errorMessageOf(error))
      );
    } else if (popup.kind === "permission") {
      this.page.selectApprovalMode(option.id as WorkspaceApprovalMode);
    } else {
      const model = this.page.models().find((entry) => modelKey(entry) === option.id);
      if (model) this.page.selectModel(model);
    }
    this.commandPopup.set(null);
    this.composer()?.focus();
  }

  /** Closes the popup and returns focus to the composer. */
  protected handlePopupDismiss(): void {
    this.commandPopup.set(null);
    this.composer()?.focus();
  }

  /** Opens the feedback dialog and consumes the bare `/feedback` trigger. */
  private openFeedbackDialog(): void {
    this.commandMenuOpen.set(false);
    this.slashQuery.set(null);
    this.clearDraftText();
    this.feedbackOpen.set(true);
  }

  /** Posts the dialog feedback, shows the toast and closes the dialog on success. */
  protected async handleFeedbackSubmit(
    feedback: HarnessFeedbackDraft
  ): Promise<void> {
    if (this.commandBusy()) return;
    this.commandBusy.set(true);
    try {
      const sessionId = await this.page.adoptSession();
      if (sessionId) this.composerInsert.adopt(sessionId);
      if (!sessionId) throw new Error("No active session");
      await this.commandTransport.recordFeedback(sessionId, feedback);
      this.feedbackOpen.set(false);
      void getNgxToast().success(
        this.translateText("harness.commands.feedback.recorded")
      );
    } catch {
      void getNgxToast().error(
        this.translateText("harness.commands.feedback.failed")
      );
    } finally {
      this.commandBusy.set(false);
    }
  }

  /** Dispatches `/plan` from its menu action, toasts the new state and refreshes the row. */
  private async runPlanAction(row: CommandMenuRow): Promise<void> {
    if (this.commandBusy()) return;
    this.commandBusy.set(true);
    try {
      const sessionId = await this.page.adoptSession();
      if (sessionId) this.composerInsert.adopt(sessionId);
      if (!sessionId) throw new Error("No active session");
      const execution = await this.commandTransport.execute(sessionId, {
        line: "/plan",
      });
      const result = execution.result;
      if (result.kind !== "success") {
        this.showCommandError(result.text);
        return;
      }
      if (result.text) void getNgxToast().success(result.text);
      await this.afterDispatchSuccess(result, row, sessionId);
      this.consumeTriggerToken();
    } catch (error) {
      this.showCommandError(errorMessageOf(error));
    } finally {
      this.commandBusy.set(false);
    }
  }

  /**
   * @description Sends one slash-command line through the command transport
   * @summary Refuses attachments unless the command declares them, adopts a
   * new conversation's session before the write and empties the composer as soon
   * as the line is taken, so what is typed meanwhile is kept. Lines run one
   * after another. A handler error or a failed request gives draft, claim and
   * attachments back when the composer is still empty. A custom command is
   * expanded and sent as a chat message instead.
   * @param {string} line - complete slash-command line.
   * @param {CommandMenuRow} [row] - resolved catalogue row, when known.
   * @return {Promise<void>}
   */
  private dispatchCommandLine(
    line: string,
    row?: CommandMenuRow
  ): Promise<void> {
    const staged = this.attachments();
    const acceptsAttachments = row?.attachments === true;
    if (staged.length > 0 && !acceptsAttachments) {
      this.showCommandError(
        this.translateText("harness.commands.attachmentsUnsupported")
      );
      return Promise.resolve();
    }
    const draft = this.draft();
    const claim = this.claim();
    this.clearComposer();
    const restore = (): void => {
      if (this.draft() || this.claim() || this.attachments().length) return;
      this.draft.set(draft);
      this.composer()?.setDraft(draft);
      this.claim.set(claim);
      this.attachments.set(staged);
    };
    // runCommandLine never rejects, so one failure does not stop the next line
    this.commandTurn = this.commandTurn.then(() =>
      this.runCommandLine(line, row, staged, restore)
    );
    return this.commandTurn;
  }

  /** Runs one taken command line; `restore` gives it back after a failure. */
  private async runCommandLine(
    line: string,
    row: CommandMenuRow | undefined,
    staged: AgentChatStagedAttachment[],
    restore: () => void
  ): Promise<void> {
    this.commandBusy.set(true);
    try {
      const sessionId = await this.page.adoptSession();
      if (sessionId) this.composerInsert.adopt(sessionId);
      if (!sessionId) throw new Error("No active session");
      if (
        row?.definitionId === CUSTOM_COMMAND_DEFINITION_ID &&
        this.commandTransport.expand
      ) {
        // the expanded prompt goes through the chat, so the turn streams live
        const { prompt } = await this.commandTransport.expand(sessionId, line, row.id);
        await this.page.sendMessage(prompt, staged);
        return;
      }
      const execution = await this.commandTransport.execute(sessionId, {
        line,
        ...(staged.length > 0 ? { attachments: staged } : {}),
      });
      const result = execution.result;
      if (result.kind !== "success") {
        this.showCommandError(result.text);
        restore();
        return;
      }
      await this.afterDispatchSuccess(result, row, sessionId);
    } catch (error) {
      restore();
      // a refused custom command carries a code; the prose is ours
      const refused = (error as { detail?: { code: string; params?: Record<string, unknown> } })
        .detail;
      this.showCommandError(
        refused
          ? this.translateText(`settings.commands.errors.${refused.code}`, refused.params)
          : errorMessageOf(error)
      );
    } finally {
      this.commandBusy.set(false);
    }
  }

  /** Applies a settled command's side effects and appends its transcript row. */
  private async afterDispatchSuccess(
    result: CommandResult,
    row: CommandMenuRow | undefined,
    sessionId: string
  ): Promise<void> {
    if (row?.capability === "export") {
      try {
        await this.commandTransport.downloadExport(sessionId);
      } catch (error) {
        this.showCommandError(errorMessageOf(error));
      }
    }
    if (row?.capability === "model" && result.kind === "success") {
      this.applyModelResult(result.text);
    }
    await this.page.refreshCommandTranscript(sessionId);
  }

  /** Mirrors a `Model: <provider>/<model>` result into the model selector. */
  private applyModelResult(text: string | undefined): void {
    const match = /^Model:\s*([^/]+)\/(.+)$/.exec((text ?? "").trim());
    if (!match) return;
    const provider = match[1].trim();
    const modelId = match[2].trim();
    const entry = this.page
      .models()
      .find(
        (model) => model.id === modelId && (!model.providerId || model.providerId === provider)
      );
    if (entry) this.page.selectModel(entry);
  }

  /** Clears the draft, claim, attachments and trigger state after success. */
  private clearComposer(): void {
    this.claim.set(null);
    this.attachments.set([]);
    this.clearDraftText();
  }

  /** Clears the draft text and any slash trigger token. */
  private clearDraftText(): void {
    this.draft.set("");
    this.composer()?.setDraft("");
    this.slashQuery.set(null);
    this.commandMenuOpen.set(false);
  }

  /** Clears a typed slash trigger token from the draft, leaving plain text intact. */
  private consumeTriggerToken(): void {
    const draft = this.draft().trim();
    if (draft.startsWith("/") && !/\s/.test(draft)) {
      this.clearDraftText();
    }
  }

  /** Shows a transient error toast with the given text. */
  private showCommandError(text: string): void {
    void getNgxToast().error(text);
  }

  /** Reads the slash-command row part of a command transcript message. */
  protected commandPartOf(
    message: AgentChatMessageView
  ): AgentChatCommandPart | null {
    return (
      (message.parts ?? []).find(
        (part): part is AgentChatCommandPart => part.kind === "command"
      ) ?? null
    );
  }

  /**
   * @description Result text shown on a command transcript row
   * @summary A linked `feedback/record` event shows its description, a linked
   * `session/compacted` event shows its covered count and saved tokens, and
   * every other row shows the result `text`.
   * @param {AgentChatCommandPart} part - projected command row part.
   * @return {string} the display text.
   */
  protected commandResultText(part: AgentChatCommandPart): string {
    const linked = part.linked;
    if (linked?.type === "feedback/record") {
      const description = linked.payload?.["description"];
      if (typeof description === "string" && description.trim().length > 0) {
        return description;
      }
      const category = linked.payload?.["category"];
      return typeof category === "string" && category.length > 0
        ? this.translateText(`harness.commands.feedback.category.${category}`)
        : "";
    }
    if (linked?.type === "session/compacted") {
      const covered = Number(linked.payload?.["coveredMessageCount"] ?? 0);
      const before = Number(linked.payload?.["tokensBefore"] ?? 0);
      const after = Number(linked.payload?.["tokensAfter"] ?? 0);
      return this.translateText("harness.commands.row.compacted", {
        count: covered,
        tokens: Math.max(0, before - after),
      });
    }
    return part.text ?? "";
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

  /**
   * Warning of a call that asks for a wider sandbox mode, `null` for any other approval.
   * @summary The text of the server is chosen here; the justification is the model's own.
   */
  protected approvalEscalation(
    interaction: TerminalInteractionSnapshot
  ): { key: string; justification: string } | null {
    const tool = this.approvalToolName(interaction);
    if (tool !== "shell" && tool !== "job_create") return null;
    const args = (interaction.payload?.["arguments"] ?? {}) as Record<string, unknown>;
    const mode = args["sandbox_permissions"];
    if (typeof mode !== "string") return null;
    const kind = mode === "danger-full-access" ? "unconfined" : "wider";
    return {
      key: `harness.workspace.approval.escalation_${kind}`,
      justification: String(args["justification"] ?? ""),
    };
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
      const answered = await this.page.answerApproval(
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
