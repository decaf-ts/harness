/**
 * @module harness-workspaces/ui/components/chat
 * @description Chat of the Workspace page: the chat of the chat plugin bound to the workspace.
 * @summary Builds the {@link HarnessChatHost} from its {@link DcfHarnessConversationService} and the lists of
 * {@link WorkspaceService}, the workspace API and the router,
 * starts the page data load, binds the goal strip to the page's goal verbs, and projects what belongs
 * to the page: the approval selector and the microphone seat at the end of the composer, and the footer
 * with the folder, the branch seat and the counters.
 * @class DcfHarnessWorkspacesChatComponent
 * @memberOf module:harness-workspaces/ui/components/chat
 */
import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  Injector,
  OnInit,
  ProviderToken,
  afterNextRender,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from "@angular/core";
import { takeUntilDestroyed } from "@angular/core/rxjs-interop";
import { NavigationCancel, NavigationEnd, NavigationError, Router } from "@angular/router";
import { TranslateService } from "@ngx-translate/core";
import { firstValueFrom } from "rxjs";
import {
  DcfAlertComponent,
  DcfButtonComponent,
  DcfIconComponent,
  DcfSpinnerComponent,
  DcfTranslatePipe,
  Dynamic,
  generateRandomValue,
} from "@decaf-ts/for-angular";
import { DcfHarnessMenuComponent, harnessMenuTheme } from "@decaf-ts/harness-core/ui";
import type { IHarnessMenuItem, IHarnessMenuTheme } from "@decaf-ts/harness-core/ui";
import {
  AGENT_COMMAND_TRANSPORT,
  AgentChatService,
  DcfHarnessChatComponent,
  DcfHarnessChatMicButtonComponent,
  DcfHarnessClientCommandsService,
  DcfHarnessCommandDirectoryService,
  HARNESS_CHAT_AGENTS,
  formatTokenCount,
  type HarnessChatHost,
} from "@decaf-ts/harness-chat/ui";
import {
  DcfHarnessComposerInsertService,
  DcfHarnessModalComponent,
  HARNESS_UI_API_BASE,
  HARNESS_UI_API_TOKEN,
  HARNESS_WORKSPACE_API,
  HARNESS_WORKSPACE_PAGE,
  HarnessPreferencesService,
  HarnessUiApi,
  componentOf,
  isPluginActive,
  requestComponent,
  workspaceComposerMicEntry,
  workspaceComposerMicExpanded,
} from "@decaf-ts/harness-core/ui/common";
import type { HarnessWorkspacePage, TaskView } from "@decaf-ts/harness-core/ui/common";
import { HarnessWorkspaceApprovalSelectorComponent } from "../harness-workspace-approval-selector/harness-workspace-approval-selector.component";
import { WorkspaceService } from "../../services/workspace.service";
import { DcfHarnessConversationService } from "../../services/conversation.service";
import { DcfHarnessPanesService } from "../../services/panes.service";
import { workspaceBranchEntry } from "../../services/workspace-branch.registry";
import { workspaceWorktreeEntry } from "../../services/workspace-worktree.registry";
import { workspaceConversationEntry } from "./conversation.registry";
import { harnessWorkspaceChatTheme } from "./theme";
import type { IHarnessWorkspaceChatTheme } from "./theme";

/** A row of the workspace menu, with what it does. */
interface MenuItem extends IHarnessMenuItem {
  readonly run: () => void;
}

/** Reads a chat token from the environment injector of the chat, or from its pane while the chat still mounts at the root. */
function fromPane<T>(token: ProviderToken<T>): () => T {
  return () => {
    const own = inject(EnvironmentInjector).get(token, null);
    if (own !== null) return own;
    return inject(DcfHarnessPanesService).focusedInjector().get(token);
  };
}

/** The page of this chat: its own conversation and the lists. */
function chatPage(): HarnessWorkspacePage {
  const conversation = inject(DcfHarnessConversationService);
  const lists = inject(WorkspaceService);
  return {
    workspaces: lists.workspaces,
    sessions: lists.sessions,
    activeWorkspaceId: conversation.activeWorkspaceId,
    activeSessionId: conversation.activeSessionId,
    draftSessionId: conversation.draftSessionId,
    newSessionIsolationAvailable: conversation.newSessionIsolationAvailable,
    newSessionIsolate: conversation.newSessionIsolate,
    newSessionIsolating: conversation.newSessionIsolating,
    setNewSessionIsolate: (enabled) => conversation.setNewSessionIsolate(enabled),
    refresh: () => lists.refresh(),
    selectWorkspace: (workspaceId, moveDraft) => conversation.selectWorkspace(workspaceId, moveDraft),
    newSession: () => conversation.newSession(),
  };
}

@Dynamic()
@Component({
  selector: "ngx-decaf-harness-workspaces-chat",
  standalone: true,
  imports: [
    DcfAlertComponent,
    DcfButtonComponent,
    DcfHarnessChatComponent,
    DcfHarnessMenuComponent,
    DcfHarnessChatMicButtonComponent,
    DcfHarnessModalComponent,
    DcfIconComponent,
    DcfSpinnerComponent,
    DcfTranslatePipe,
    HarnessWorkspaceApprovalSelectorComponent,
    NgComponentOutlet,
  ],
  templateUrl: "./chat.component.html",
  providers: [
    { provide: DcfHarnessConversationService, useFactory: fromPane(DcfHarnessConversationService) },
    { provide: AgentChatService, useFactory: fromPane(AgentChatService) },
    { provide: DcfHarnessCommandDirectoryService, useFactory: fromPane(DcfHarnessCommandDirectoryService) },
    { provide: DcfHarnessClientCommandsService, useFactory: fromPane(DcfHarnessClientCommandsService) },
    { provide: AGENT_COMMAND_TRANSPORT, useFactory: fromPane(AGENT_COMMAND_TRANSPORT) },
    { provide: HARNESS_WORKSPACE_PAGE, useFactory: chatPage },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DcfHarnessWorkspacesChatComponent implements OnInit {
  /** Tailwind class slots of the footer. */
  readonly theme: IHarnessWorkspaceChatTheme = harnessWorkspaceChatTheme;
  private readonly chat = inject(AgentChatService);
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly router = inject(Router);
  /** Lists, catalogue and route of the Workspace page. */
  protected readonly page = inject(WorkspaceService);
  private readonly panes = inject(DcfHarnessPanesService);
  /** This chat's conversation. */
  protected readonly conversation = inject(DcfHarnessConversationService);
  private readonly preferences = inject(HarnessPreferencesService);
  private readonly uiApi = inject(HarnessUiApi);
  private readonly agentSource = inject(HARNESS_CHAT_AGENTS, { optional: true });
  private readonly translate = inject(TranslateService, { optional: true });
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly elementRef = inject<ElementRef<HTMLElement> | null>(ElementRef, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  /** Workspace of the address this page was opened for, or `null` outside a workspace address. */
  private readonly pageWorkspaceId = workspaceOfUrl(
    String(this.router.currentNavigation?.()?.finalUrl ?? this.router.url)
  );
  private readonly chatView = viewChild(DcfHarnessChatComponent);
  private readonly chatReady = signal(false);
  private readonly injector = inject(Injector);
  private focusAfterIsolation = false;
  private focusTimer?: ReturnType<typeof setTimeout>;
  /** Estimate of the next message of the open conversation, or `null` when it is not known. */
  private readonly nextCallEstimate = signal<{ amount: number; currency: string } | null>(null);
  private estimateKey = "";
  private estimateRunning = false;
  private estimateFinished = 0;
  private estimateSeq = 0;
  private readonly apiBaseUrl = inject(HARNESS_UI_API_BASE);
  private readonly apiToken = inject(HARNESS_UI_API_TOKEN, { optional: true });
  /** Whether a response is running; the approval selector waits for it. */
  protected readonly running = computed(() => this.chat.running());
  /** Whether the open conversation has no message yet and none is being loaded. */
  protected readonly isEmptyConversation = computed(
    () =>
      !this.conversation.transcriptLoading() &&
      this.chat.messages().length === 0 &&
      !this.running()
  );
  /** Whether the workspace selector menu is open. */
  protected readonly workspaceMenuOpen = signal(false);
  /** Id of the workspace menu of this chat alone: a page may hold two chats. */
  protected readonly workspaceMenuId = `workspace-composer-workspace-menu-${generateRandomValue()}`;
  /** Menu classes of the composer area: the box matches the branch selector and focus takes the alias border colour. */
  protected readonly composerMenuTheme: Partial<IHarnessMenuTheme> = {
    panel: composerMenuPanel(harnessMenuTheme.panel),
    panelTop: composerMenuPanel(harnessMenuTheme.panelTop),
    item: harnessMenuTheme.item
      .replace("--dcf-harness-color-brand-primary", "--dcf-harness-alias-border-focus")
      .replace("py-1.5", "h-8"),
  };
  /** Rows of the workspace selector: the open workspaces, the current one checked. */
  protected readonly workspaceMenuItems = computed<readonly MenuItem[]>(() => {
    const current = this.conversation.activeWorkspace();
    return this.page.workspaces().map((option) => ({
      id: `option-${option.workspaceId}`,
      label: option.title,
      literal: true,
      title: option.path,
      checked: option.workspaceId === current?.workspaceId,
      run: () => this.handleSelectWorkspace(option.workspaceId),
    }));
  });
  /** Whether the workspace selector shows its filter field: only above six workspaces. */
  protected readonly workspaceSearchable = computed(() => this.page.workspaces().length > 6);

  /** What the chat reads and calls; every member goes to the workspace of this page. */
  readonly chatHost: HarnessChatHost = {
    sessionId: computed(() => this.conversation.activeSessionId()),
    transcriptLoading: computed(() => this.conversation.transcriptLoading()),
    composerBusy: computed(() => this.conversation.newSessionIsolating() || !this.isOnScreenPage()),
    isOpen: () => this.hasFocus(),
    composerEndExpanded: computed(() => this.micExpanded()),
    catalogScope: computed(() => this.conversation.activeWorkspaceId() ?? null),
    models: computed(() => this.page.models()),
    selectedModel: computed(() => this.conversation.selectedModel()),
    modelSeat: computed(() => {
      const session = this.conversation.activeSession();
      if (session?.room) return "none";
      return session?.agentProfileId ? "agent" : "choose";
    }),
    emptyText: computed(() =>
      this.conversation.activeSession()?.room ? "harness.workspace.room.empty" : null
    ),
    selectedEffort: computed(() => this.conversation.selectedEffort()),
    fastMode: computed(() => this.conversation.fastMode()),
    autoCompact: computed(() => this.conversation.autoCompact()),
    favorites: computed(() => this.page.favorites()),
    contextReading: computed(() => this.conversation.contextReading()),
    noProvider: computed(() => this.page.noProvider()),
    queued: computed(() => this.conversation.queued()),
    turns: computed(() => this.conversation.turns()),
    goal: computed(() => this.conversation.goal() ?? null),
    approvalMode: computed(() => this.conversation.approvalMode()),
    pendingApproval: computed(() => this.conversation.pendingApproval()),
    pendingQuestion: computed(() => this.conversation.pendingQuestion()),
    approvalSecret: computed(() => this.conversation.approvalSecret()),
    approvalPinLength: computed(() => this.conversation.approvalPinLength()),
    sendMessage: (message, attachments, interrupt) => this.conversation.sendMessage(message, attachments, interrupt),
    adoptSession: () => this.conversation.adoptSession(),
    keepDraft: (conversation, draft) => this.conversation.keepDraft(conversation, draft),
    draftChanged: (draft) => this.conversation.noteComposerDraft(draft),
    selectModel: (model) => this.conversation.selectModel(model),
    selectProvider: (providerId) => this.conversation.selectProvider(providerId),
    selectEffort: (effort) => this.conversation.selectEffort(effort),
    selectFastMode: (enabled) => this.conversation.selectFastMode(enabled),
    selectAutoCompact: (value) => void this.conversation.selectAutoCompact(value),
    toggleFavorite: (entry) => this.page.toggleFavorite(entry),
    selectApprovalMode: (mode) => this.conversation.selectApprovalMode(mode),
    answerApproval: (id, approved, reason) => this.conversation.answerApproval(id, approved, reason),
    submitApprovalSecret: (typed) => this.conversation.submitApprovalSecret(typed),
    answerQuestion: (id, answer) => this.conversation.answerQuestion(id, answer),
    rollbackToMessage: (sessionId, messageId) => this.conversation.rollbackToMessage(sessionId, messageId),
    forkFromMessage: (sessionId, messageId) => this.conversation.forkFromMessage(sessionId, messageId),
    editGoal: (objective) => this.conversation.editGoal(objective),
    pauseGoal: () => this.conversation.pauseGoal(),
    resumeGoal: () => this.conversation.resumeGoal(),
    clearGoal: () => this.conversation.clearGoal(),
    refreshCommandTranscript: (sessionId) => this.conversation.refreshCommandTranscript(sessionId),
    loadFileSettings: async () =>
      (await this.api.isPluginEnabled("files")) ? this.api.filesSettings({ quiet: true }).catch(() => null) : null,
    loadFileIndex: (sessionId) => this.api.filesSearch(sessionId, { quiet: true }),
    openTalk: (taskId) => this.openTalk(taskId),
    openProviders: () => this.handleManageProviders(),
  };

  /** Whether the read-only conversation window of an asked agent is open. */
  protected readonly talkOpen = signal(false);
  /** Whether the conversation of the asked agent is being read. */
  protected readonly talkLoading = signal(false);
  /** Whether the task or its conversation could not be read. */
  protected readonly talkFailed = signal(false);
  /** Conversation the window shows, or `null` before the task is read. */
  protected readonly talkSessionId = signal<string | null>(null);
  /** Kind of the task whose conversation is open. */
  protected readonly talkKind = signal<string>("");
  /** Name of the agent of the talk, or `null` until known. */
  private readonly talkAgentName = signal<string | null>(null);
  /** Task whose conversation the window shows; Try again reads it again. */
  private talkTaskId: string | null = null;
  private talkSeq = 0;
  /** Title of the window: the name of the agent, else the translated action. */
  protected readonly talkTitle = computed(
    () =>
      this.talkAgentName() ??
      this.translate?.instant("harness.workspace.tools.openTalk") ??
      "harness.workspace.tools.openTalk"
  );
  /** Conversation screen registered for the slot `workspace.conversation`. */
  protected readonly talkEntry = computed(() => workspaceConversationEntry());
  /** Loaded conversation screen, when it is here. */
  protected readonly talkType = computed(() => {
    const entry = this.talkEntry();
    if (!entry) return undefined;
    requestComponent(entry);
    return componentOf(entry);
  });
  /** Inputs given to the conversation screen: the host values named in its `hostInputs`. */
  protected readonly talkInputs = computed<Record<string, unknown>>(() => {
    const entry = this.talkEntry();
    if (!entry?.hostInputs?.includes("sessionId")) return {};
    return { sessionId: this.talkSessionId() ?? undefined };
  });
  /** Button of the failure alert: reads the task and its conversation again. */
  protected readonly talkRetryButtons = computed(() => [
    {
      text: this.translate?.instant("harness.workspace.common.retry") ?? "harness.workspace.common.retry",
      fill: "outline" as const,
      handler: (): boolean => {
        void this.loadTalk();
        return false;
      },
    },
  ]);

  /**
   * Footer counters of the open session. Tokens sum the provider-reported `usage` of its
   * `assistant/message` events; a zero total means nothing was reported and is hidden.
   * The estimate of the next message is added by {@link nextCallEstimate} when known.
   */
  protected readonly footerCounters = computed(() => {
    const turns = this.conversation.turns();
    const counters = [
      { id: "turns", icon: "brand-speedtest", value: turns.length },
      { id: "input", icon: "arrow-up", value: turns.reduce((sum, turn) => sum + turn.usage.inputTokens, 0) },
      { id: "output", icon: "arrow-down", value: turns.reduce((sum, turn) => sum + turn.usage.outputTokens, 0) },
    ]
      .filter((counter) => counter.value > 0)
      .map((counter) => ({
        ...counter,
        label: formatTokenCount(counter.value),
        title: counter.id === "turns" ? "turns" : `${counter.id}Title`,
      }));
    const estimate = this.nextCallEstimate();
    if (estimate) {
      counters.push({
        id: "estimate",
        icon: "coin",
        value: estimate.amount,
        label: this.formatMoney(estimate.amount, estimate.currency),
        title: "estimate",
      });
    }
    return counters;
  });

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
  /** Whether the microphone seat of the chat with the focus has the whole row: the other controls are hidden. */
  protected readonly micExpanded = computed(
    () => this.micSeat() !== null && workspaceComposerMicExpanded() && this.hasFocus()
  );
  /** Host inputs forwarded to the microphone-seat component. */
  protected readonly micSeatInputs = computed<Record<string, unknown>>(() =>
    this.seatInputs(this.micSeat()?.entry)
  );
  /** Worktree-seat entry drawn at the end of the new-conversation row while the git plugin is active. */
  protected readonly worktreeSeat = computed(() => {
    const entry = workspaceWorktreeEntry();
    if (!entry || !isPluginActive(entry.pluginId)) return null;
    requestComponent(entry);
    const type = componentOf(entry);
    return type ? { entry, type } : null;
  });
  /** Host inputs forwarded to the worktree-seat component. */
  protected readonly worktreeSeatInputs = computed<Record<string, unknown>>(() =>
    this.seatInputs(this.worktreeSeat()?.entry)
  );

  /**
   * Inputs of a slot seat: its static `data` merged with the host values named in `hostInputs`.
   * @param {import("@decaf-ts/harness-workspaces/ui/shell").WorkspaceBranchEntry | undefined} entry - registered seat entry.
   * @returns {Record<string, unknown>} the component inputs.
   */
  private seatInputs(
    entry: { readonly data?: Readonly<Record<string, unknown>>; readonly hostInputs?: readonly string[] } | undefined
  ): Record<string, unknown> {
    const inputs: Record<string, unknown> = { ...(entry?.data ?? {}) };
    if (!entry?.hostInputs?.length) return inputs;
    const context: Record<string, unknown> = {
      workspaceId: this.conversation.activeWorkspaceId() ?? undefined,
      workspacePath: this.conversation.activeWorkspace()?.path ?? "",
      sessionId: this.conversation.activeSessionId() ?? this.chat.sessionId ?? undefined,
      apiBaseUrl: this.apiBaseUrl,
      apiToken: this.apiToken?.(),
      focused: this.hasFocus(),
    };
    for (const name of entry.hostInputs) {
      if (name in context) inputs[name] = context[name];
    }
    return inputs;
  }
  constructor() {
    afterNextRender(() => this.chatReady.set(true), { injector: this.injector });
    effect(() => {
      const mode =
        this.page.projectDefaults()?.approvalMode ?? this.preferences.general().sessionPermission;
      untracked(() => this.conversation.setNewSessionMode(mode || null));
    });
    // The estimate of the next message is read when the model or the conversation changes and
    // when a turn ends, never on a timer.
    effect(() => {
      const sessionId = this.conversation.activeSessionId();
      const model = this.conversation.selectedModel();
      const running = this.chat.running();
      const finished = this.conversation
        .turns()
        .filter((turn) => turn.status !== "live").length;
      const provider = model?.providerId ?? "";
      const modelId = model?.id ?? "";
      let ended = false;
      if (running) {
        this.estimateRunning = true;
      } else {
        if (this.estimateRunning) ended = true;
        this.estimateRunning = false;
        if (finished !== this.estimateFinished) ended = true;
      }
      this.estimateFinished = finished;
      if (running) {
        this.estimateSeq += 1;
        return;
      }
      if (!sessionId || !provider || !modelId) {
        this.estimateSeq += 1;
        this.estimateKey = "";
        untracked(() => this.nextCallEstimate.set(null));
        return;
      }
      const key = `${sessionId}|${provider}|${modelId}`;
      if (key === this.estimateKey && !ended) return;
      this.estimateKey = key;
      void this.readNextCallEstimate(sessionId, provider, modelId);
    });
    // The composer disables while the worktree is created; its text area loses focus and gets it back.
    // A page built in the meantime took nothing from the user: only a move asks it for focus, below.
    let built = false;
    effect(() => {
      const isolating = this.conversation.newSessionIsolating();
      if (isolating) {
        this.focusAfterIsolation = built;
        built = true;
        return;
      }
      built = true;
      if (!this.focusAfterIsolation) return;
      this.focusAfterIsolation = false;
      if (!this.hasFocus()) return;
      untracked(() => this.focusComposerWhenReady());
    });
    // A worktree move rebuilds the page; the composer asks for focus once the new one exists.
    effect(() => {
      const request = this.composerInsert.focusRequest();
      if (!request || !this.hasFocus()) return;
      untracked(() => this.focusComposerWhenReady(0, () => this.composerInsert.focusRequest.set(0)));
    });
    this.followConversation();
    let shownTalkConversation: readonly (string | null)[] | undefined = undefined;
    effect(() => {
      // Every live conversation of the page: a change in another pane closes the window too.
      const current = this.panes.liveConversations().map((conversation) => conversation.conversationId() ?? null);
      if (shownTalkConversation === undefined) {
        shownTalkConversation = current;
        return;
      }
      if (current.length === shownTalkConversation.length && current.every((id, index) => id === shownTalkConversation![index])) return;
      shownTalkConversation = current;
      untracked(() => {
        if (this.talkOpen()) this.closeTalk();
      });
    });
    this.destroyRef.onDestroy(() => {
      if (this.focusTimer) clearTimeout(this.focusTimer);
      this.estimateSeq += 1;
      this.talkSeq += 1;
    });
  }

  /** Reads the estimate of the next message of a conversation and drops an answer that is stale or for a gone page. */
  private async readNextCallEstimate(sessionId: string, provider: string, model: string): Promise<void> {
    const ticket = ++this.estimateSeq;
    try {
      const answer = await this.api.nextCallCost(sessionId, provider, model);
      if (ticket !== this.estimateSeq) return;
      this.nextCallEstimate.set(
        answer?.known && typeof answer.amount === "number"
          ? { amount: answer.amount, currency: answer.currency || "USD" }
          : null
      );
    } catch {
      if (ticket === this.estimateSeq) this.nextCallEstimate.set(null);
    }
  }

  /** Formats an amount as money in its currency. */
  private formatMoney(amount: number, currency: string): string {
    try {
      return new Intl.NumberFormat([], { style: "currency", currency: currency || "USD" }).format(amount);
    } catch {
      return `${amount.toFixed(2)} ${currency || "USD"}`;
    }
  }

  /** Whether the focus is in a composer, this one or the one of the other pane, or nowhere: a user who works elsewhere keeps it. */
  private mayFocus(): boolean {
    const active = document.activeElement;
    return (
      !active ||
      active === document.body ||
      active.closest('[data-testid="workspace-composer"]') !== null
    );
  }

  /** Focuses the composer text area once the form is enabled again, unless the user went elsewhere. */
  private focusComposerWhenReady(attempt = 0, focused?: () => void): void {
    if (this.focusTimer) clearTimeout(this.focusTimer);
    this.focusTimer = setTimeout(() => {
      this.focusTimer = undefined;
      const input = this.elementRef?.nativeElement.querySelector<HTMLTextAreaElement>(
        '[data-testid="chat-composer-input"] textarea'
      );
      if (input && !input.disabled) {
        if (this.mayFocus()) input.focus();
        focused?.();
        return;
      }
      if (attempt < 20) this.focusComposerWhenReady(attempt + 1, focused);
      else focused?.();
    }, attempt === 0 ? 0 : 25);
  }

  ngOnInit(): void {
    // The sidebar host is not mounted while collapsed; the chat always is, so it starts the
    // page data load. `init()` is idempotent and shared with the sidebar host.
    void this.page.init();
  }

  /**
   * Lends the composer to the page service while this page is the one of the open workspace, and shows
   * what waits in the conversation it changes to. The router keeps pages of other workspaces behind.
   */
  private followConversation(): void {
    /** Conversation the composer shows, `undefined` before the first one. */
    let shown: string | null | undefined;
    effect((onCleanup) => {
      const chat = this.chatReady() ? untracked(() => this.chatView()) : undefined;
      const conversation = this.conversation.conversationId() ?? null;
      const open = this.isOnScreenPage();
      const isolating = this.conversation.newSessionIsolating();
      if (!chat) return;
      if (!open) {
        if (shown !== undefined) shown = "";
        return;
      }
      // The page of a new worktree waits: its first message is either sent or given back.
      if (shown === undefined && isolating) return;
      untracked(() => {
        const draft = this.conversation.takeComposerDraft();
        // Text typed while the first conversation was still being opened belongs to it.
        if (draft || (shown != null && shown !== conversation)) chat.showDraft(draft);
        shown = conversation;
        onCleanup(this.conversation.registerComposer({ conversation: () => conversation ?? "", read: () => chat.readDraft(), show: (kept) => chat.showDraft(kept), mayFocus: () => this.mayFocus() }));
      });
    });
    // The library empties each field when a navigation starts, and the draft would stay without its text.
    this.router.events.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((event) => {
      if (event instanceof NavigationEnd || event instanceof NavigationCancel || event instanceof NavigationError) {
        this.chatView()?.redrawDraft();
      }
    });
  }

  /** Whether this page is the one on screen: its path is the workspace of the first pane, whatever the one of this chat. */
  private isOnScreenPage(): boolean {
    const open = this.panes.firstWorkspaceId();
    return this.pageWorkspaceId === null || open === null || open === this.pageWorkspaceId;
  }

  /** Whether this chat is on screen and its pane has the focus: it alone takes outside input and the keyboard. */
  private hasFocus(): boolean {
    return this.isOnScreenPage() && this.panes.isFocused(this.conversation);
  }

  /**
   * @description Opens the read-only conversation window of an asked agent
   * @summary Reads the task by its id and shows the conversation it links to; an older
   * answer never replaces a newer one. Nothing is written.
   * @param {string} taskId - the task of the request to the agent.
   * @return {void}
   */
  protected openTalk(taskId: string): void {
    if (!taskId) return;
    this.talkTaskId = taskId;
    this.talkOpen.set(true);
    void this.loadTalk();
  }

  /** Reads the task and the name of its agent for the window. */
  private async loadTalk(): Promise<void> {
    const taskId = this.talkTaskId;
    if (!taskId) return;
    const ticket = ++this.talkSeq;
    this.talkLoading.set(true);
    this.talkFailed.set(false);
    this.talkSessionId.set(null);
    this.talkAgentName.set(null);
    this.talkKind.set("");
    try {
      const task = await firstValueFrom(this.uiApi.task(taskId));
      if (ticket !== this.talkSeq) return;
      if (!task?.sessionId) {
        this.talkFailed.set(true);
        return;
      }
      this.talkSessionId.set(task.sessionId);
      this.talkKind.set(String(task.kind ?? ""));
      void this.resolveTalkTitle(ticket, task);
    } catch {
      if (ticket !== this.talkSeq) return;
      this.talkSessionId.set(null);
      this.talkFailed.set(true);
    } finally {
      if (ticket === this.talkSeq) this.talkLoading.set(false);
    }
  }

  /**
   * Resolves the name of the agent of the talk from the chat source or the profiles read.
   * @param {number} ticket - reading whose answer is kept.
   * @param {TaskView} task - task of the talk.
   * @return {Promise<void>}
   */
  private async resolveTalkTitle(ticket: number, task: TaskView): Promise<void> {
    if (ticket !== this.talkSeq) return;
    const source = this.agentSource?.agents() ?? [];
    const named = (task.assignee ?? task.agentProfileId ?? "").trim();
    const fromSource = named
      ? source.find((candidate) => candidate.callName === named || candidate.name === named)
      : undefined;
    if (fromSource) {
      this.talkAgentName.set(fromSource.name);
      return;
    }
    try {
      const profiles = await firstValueFrom(this.uiApi.agents());
      if (ticket !== this.talkSeq) return;
      const profile = task.agentProfileId
        ? profiles.find((candidate) => candidate.id === task.agentProfileId)
        : undefined;
      if (profile?.name) {
        this.talkAgentName.set(profile.name);
        return;
      }
    } catch {
      // The window then shows the translated action as its title.
    }
  }

  /** Closes the conversation window and drops an answer still on its way. */
  protected handleCloseTalk(): void {
    this.closeTalk();
  }

  /** Closes the conversation window and clears what it showed. */
  protected closeTalk(): void {
    this.talkSeq += 1;
    this.talkTaskId = null;
    this.talkOpen.set(false);
    this.talkLoading.set(false);
    this.talkFailed.set(false);
    this.talkSessionId.set(null);
    this.talkKind.set("");
    this.talkAgentName.set(null);
  }

  /** Opens the providers settings page; the model panel closes before navigating. */
  protected handleManageProviders(): void {
    void this.router.navigateByUrl("/settings/providers");
  }

  /** Opens or closes the workspace selector of the new-conversation row. */
  protected handleToggleWorkspaceMenu(): void {
    this.workspaceMenuOpen.update((open) => !open);
  }

  /** Runs the chosen row; the menu already asked to close. */
  protected handleMenuItem(item: IHarnessMenuItem): void {
    void (item as MenuItem).run?.();
  }

  /**
   * Switches the active workspace from the new-conversation row and closes the menu.
   * @summary The row chooses where the message goes, so what is written goes with it.
   * @param {string} workspaceId - chosen workspace id.
   * @return {void}
   */
  protected handleSelectWorkspace(workspaceId: string): void {
    void this.conversation.selectWorkspace(workspaceId, true);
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
}

/** Selector-only look of a menu box: matches the branch selector popover. */
function composerMenuPanel(panel: string): string {
  return panel
    .replace(
      "border-[var(--dcf-harness-color-border)]",
      "border-[var(--dcf-harness-color-border-overlay)]"
    )
    .replace("shadow-lg", "[box-shadow:var(--dcf-harness-shadow-popover)]")
    .replace("w-64", "w-80")
    .replace("max-w-[calc(100vw-1rem)]", "max-w-[90vw]");
}

/** Workspace id of a `/workspace/<id>` address, or `null`. */
function workspaceOfUrl(url: string): string | null {
  const id = /^\/(?:workspace|orchestration)\/([^/?#]+)/.exec(url)?.[1];
  return id ? decodeURIComponent(id) : null;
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
