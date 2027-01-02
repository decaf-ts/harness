/**
 * @module harness-workspaces/ui/services/conversation.service
 * @description Everything of one conversation.
 * @summary One instance lives in the injector of each pane. It holds the active workspace, session
 * and draft, the conversation state, turns, transcript, followed turn and the action of a drawn
 * screen, the queue, approvals, questions, secret and permission, the model, effort, Fast mode and
 * compaction, the context reading, branch and goal, the first message and worktree choice, the
 * composer on screen and its timers. It never reads or writes the address: it asks its pane to go
 * to a workspace and a session. What is kept by conversation or by workspace across panes lives
 * in {@link DcfHarnessDraftsService}; the lists live in {@link WorkspaceService}.
 */
import { DestroyRef, Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import type { WorkspaceApprovalMode, WorkspaceComposer, WorkspaceComposerDraft } from '@decaf-ts/harness-chat/ui/shell';
import { AgentChatConversationGoneError, HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import {
  DcfHarnessComposerInsertService,
  GenuiActionEvents,
  HARNESS_PROVIDERS_API,
  HARNESS_SESSION_FOLLOWER,
  HARNESS_WORKSPACE_API,
  currentNewSessionIsolation,
  currentNewSessionCreator,
  durableEventFromFrame,
  mergeTurnEvent,
  newSessionIsolationProvider,
} from '@decaf-ts/harness-core/ui/common';
import type {
  GenuiActionNotification,
  HarnessSession,
  HarnessSessionEvent,
  NewSessionIsolationProvider,
  WorkspaceApprovalAccess,
  WorkspaceApprovalSecret,
  WorkspaceLiveFrame,
  WorkspaceSessionFollowerHandle,
  WorkspaceSummary,
} from '@decaf-ts/harness-core/ui/common';
import type {
  AgentChatModel,
  AgentChatModelSelection,
  AgentChatStagedAttachment,
} from '@decaf-ts/harness-chat/shared';
import { modelKey } from '@decaf-ts/harness-chat/shared';
import { HarnessError, UPDATES_LIMITS, eventTurnId, projectSessionEvents, projectSessionTurns } from '@decaf-ts/harness/shared';
import type { GoalRef, GoalView, SessionEvent, SessionTurnProjection } from '@decaf-ts/harness/shared';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import type { TerminalInteractionSnapshot, TerminalQuestionResult } from '@decaf-ts/for-angular/terminal';
import { forgetRightPanelSession, mayLeaveRightPanelWorkspace } from '@decaf-ts/harness-side-panel/ui/registry';
import { errorMessageOf, freshSessionId, localStorageOrNull, sessionStorageOrNull } from '../helpers/workspace-browser';
import {
  endSettledTurns,
  mergeActionTranscript,
  mergeCommandTranscript,
  nextUserMessageId,
  openTurnStart,
  openTurns,
  sessionTranscript,
} from '../helpers/harness-session-transcript';
import { IDLE, cutTurn, isBehind, joinLog, nextStep, waitingMessage, withoutAnswerOf } from '../helpers/workspace-conversation-state';
import type { ConversationState, SessionActivity } from '../helpers/workspace-conversation-state';
import { findModel, modelOfProvider, startingModel } from '../helpers/model-choice';
import { clearQueue, loadQueue, queuedAttachmentUsable, saveQueue } from '../helpers/workspace-queue-state';
import type { WorkspaceQueuedMessage } from '../helpers/workspace-queue-state';
import { joinDrafts } from '../helpers/workspace-draft-state';
import { HARNESS_PANE } from '../helpers/workspace-pane';
import { DcfHarnessDraftsService } from './drafts.service';
import type { DraftContext } from './drafts.service';
import { WorkspaceService } from './workspace.service';

/** Per-session auto-compact thresholds offered by the model panel. */
export type WorkspaceAutoCompact = 'auto' | '200k' | '1m';

/** Quiet polling interval for pending terminal approval interactions of the active session. */
const APPROVAL_POLL_INTERVAL_MS = 1500;

/** Longest denial reason `POST /approvals/:id` accepts; a longer one is refused whole. */
const APPROVAL_REASON_MAX_CHARS = 512;

/** Short delay letting restored queued bubbles render before the idle flush sends them. */
const RESTORED_QUEUE_FLUSH_DELAY_MS = 400;

/** Session-storage key of the approval token of this tab. */
const APPROVAL_TOKEN_KEY = 'dcf-harness-approval-token';

/** Origin of a pending interaction: the core service or the terminal plugin. */
type InteractionSource = 'core' | 'terminal';

/** First message being prepared; `move` is there while its conversation goes to the worktree. */
interface FirstMessage {
  readonly conversation: string;
  move?: { readonly from: string; readonly to: string; readonly draft: boolean };
}

/** A refused decision, and how to send it again with what was typed. */
interface WaitingApproval {
  sessionId: string;
  /** Pending interaction it answers; absent for a mode change. */
  interactionId?: string;
  retry: (access?: WorkspaceApprovalAccess) => void;
}

/** Normalizes a stored auto-compact value, defaulting to `auto`. */
function normalizeAutoCompact(value: unknown): WorkspaceAutoCompact {
  return value === '200k' || value === '1m' ? value : 'auto';
}

/** Text of a stored user message event, or an empty string for any other event. */
function userMessageText(event: HarnessSessionEvent): string {
  if (event.type !== 'user/message') return '';
  const content = (event.payload as Record<string, unknown> | undefined)?.['content'];
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .map((block) => {
      const record = block as { type?: unknown; text?: unknown } | null;
      return record?.type === 'text' && typeof record.text === 'string' ? record.text : '';
    })
    .join('');
}

/** Whether a message on screen is the one stored under this id. */
function isMessage(entry: { id: string; metadata?: unknown }, id: string): boolean {
  return entry.id === id || (entry.metadata as { durableId?: string } | undefined)?.durableId === id;
}

function isUnauthorized(error: unknown): boolean {
  return (error as { code?: unknown } | null)?.code === 401;
}

/**
 * @description One conversation of the Workspace page
 * @summary Everything that belongs to one conversation lives here and is built once per pane in
 * the pane's injector. A conversation asks its pane to move and never touches the address.
 * @class DcfHarnessConversationService
 * @memberOf module:harness-workspaces/ui/services/conversation.service
 */
@Injectable()
export class DcfHarnessConversationService {
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly providersApi = inject(HARNESS_PROVIDERS_API);
  /** Follows a drawn action's turn through the conversation reader the application binds. */
  private readonly sessionFollower = inject(HARNESS_SESSION_FOLLOWER, { optional: true });
  private readonly chat = inject(HARNESS_CHAT_ENGINE);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly translate = inject(NgxTranslateService);
  private readonly genuiEvents = inject(GenuiActionEvents);
  private readonly workspaces = inject(WorkspaceService);
  private readonly drafts = inject(DcfHarnessDraftsService);
  private readonly pane = inject(HARNESS_PANE);

  /** Active workspace id (route parameter `workspaceId`). */
  readonly activeWorkspaceId = signal<string | null>(null);
  /** Active session id (query param `sessionId`). */
  readonly activeSessionId = signal<string | null>(null);
  /**
   * Id the first message of the empty conversation will use, or `null` when a session is open. The
   * panel of the conversation works with it before anything is saved.
   */
  readonly draftSessionId = signal<string | null>(null);
  /** Whether the worktree choice applies to the open new conversation. */
  readonly newSessionIsolationAvailable = signal(false);
  /** Worktree choice of the open new conversation; starts from `autoIsolate` and holds there. */
  readonly newSessionIsolate = signal(false);
  /** Whether the worktree of a new conversation is being created for its first message. */
  readonly newSessionIsolating = signal(false);
  /** Reason the worktree could not be created, or `null`. */
  readonly newSessionIsolationError = signal<string | null>(null);
  /** New conversation that has not started a session yet, or `null`. */
  private readonly freshConversation = signal<string | null>(null);
  private isolationSeq = 0;
  private isolationLoadedFor: string | null = null;
  private isolationLoad: Promise<void> | null = null;
  /** First message being prepared, or `null`; leaving its conversation ends it. */
  private firstMessage: FirstMessage | null = null;
  /** Composer on screen, or `null`. */
  private composer: WorkspaceComposer | null = null;
  /** Messages queued while a turn is running, flushed one by one when it goes idle. */
  readonly queued = signal<WorkspaceQueuedMessage[]>([]);
  /** Pending approval interactions of the active session, oldest first. */
  readonly pendingApprovals = signal<TerminalInteractionSnapshot[]>([]);
  /** What the server asked to be typed before a decision: the PIN, or the token the operator configured. */
  readonly approvalSecret = signal<WorkspaceApprovalSecret | null>(null);
  /** Digits of the PIN asked, `0` when the server does not know them. */
  readonly approvalPinLength = signal(0);
  /** Ids of the pending approvals that come from the tool approval broker. */
  private brokerApprovalIds = new Set<string>();
  /** Which source owns each pending interaction id. */
  private readonly interactionSources = new Map<string, InteractionSource>();
  /** The refused decision or mode change that the typed secret repeats. */
  private waiting: WaitingApproval | null = null;
  /** Mode a new conversation starts in, or `null` for the one of the server. */
  private newSessionMode: WorkspaceApprovalMode | null = null;
  /** Mode write in flight; a message waits for it. */
  private permissionWrite: Promise<void> | null = null;
  private permissionSeq = 0;
  /** Session whose terminal surface answered 404: the plugin is off, so it is not polled. */
  private terminalOffFor: string | null = null;
  /** Session whose mode the composer shows. */
  private permissionOf: string | null = null;
  /** Session whose mode could not be read yet; the poll reads it again. */
  private permissionFailed: string | null = null;
  /** Oldest pending approval interaction of the active session, or `null`. */
  readonly pendingApproval = computed<TerminalInteractionSnapshot | null>(
    () => this.pendingApprovals()[0] ?? null
  );
  /** Questions of the agent waiting for an answer in the active session, oldest first. */
  readonly pendingQuestions = signal<TerminalInteractionSnapshot[]>([]);
  /** Oldest question of the active session, or `null`. */
  readonly pendingQuestion = computed<TerminalInteractionSnapshot | null>(
    () => this.pendingQuestions()[0] ?? null
  );
  /** Selected model, or `null` until the catalogue loads. */
  readonly selectedModel = signal<AgentChatModel | null>(null);
  /** Selected reasoning effort id, or `null` for the provider default. */
  readonly selectedEffort = signal<string | null>(null);
  /** Selected approval mode. */
  readonly approvalMode = signal<WorkspaceApprovalMode | 'read-only'>('edits');
  /** `false` when no OS sandbox confines the commands of the server. */
  readonly sandboxEnforced = signal(true);
  /**
   * Whether Fast mode is on for the open conversation; kept per conversation in sessionStorage so
   * it survives a page reload, and valid only while the selected model supports it.
   */
  readonly fastMode = signal(false);
  /** Per-session auto-compact setting mirrored to the session's stored settings. */
  readonly autoCompact = signal<WorkspaceAutoCompact>('auto');
  /** Context-window reading folded from the active session's event history. */
  readonly contextReading = signal<{ used: number; window: number } | null>(null);
  /** Current git branch of the active workspace, or `null` when unavailable. */
  readonly branch = signal<string | null>(null);
  /** Goal of the active session, with its activation, or `null`. */
  private readonly goalState = signal<{ sessionId: string; view: GoalView } | null>(null);
  /** Current goal of the open conversation, or `null`; never another conversation's goal. */
  readonly goal = computed<GoalView | null>(() => {
    const state = this.goalState();
    return state && state.sessionId === this.activeSessionId() ? state.view : null;
  });
  /** Durable and live events of the active session folded into turns. */
  private readonly turnEvents = signal<HarnessSessionEvent[]>([]);
  /** What the open conversation does; read it through {@link DcfHarnessConversationService.current}. */
  private readonly conversation = signal<ConversationState>(IDLE);
  /** Whether the open session transcript is being read; keeps the empty layout from flashing. */
  readonly transcriptLoading = computed(() => {
    const state = this.current();
    return state.kind === 'loading' && !state.shown;
  });
  /** Projected turns of the active session (history plus live frames). */
  readonly turns = computed<SessionTurnProjection[]>(() => {
    const state = this.current();
    return projectSessionTurns(this.turnEvents() as unknown as SessionEvent[], {
      sessionId: this.activeSessionId() ?? '',
      ...(state.kind === 'following' && state.turnId ? { liveTurnId: state.turnId } : {}),
    });
  });
  /** Active workspace descriptor, or `null`. */
  readonly activeWorkspace = computed<WorkspaceSummary | null>(
    () => this.workspaces.workspaces().find((workspace) => workspace.workspaceId === this.activeWorkspaceId()) ?? null
  );
  /** Active session row, or `null`. */
  readonly activeSession = computed<HarnessSession | null>(
    () => this.workspaces.sessions().find((session) => session.sessionId === this.activeSessionId()) ?? null
  );
  /** Display title of the active session. */
  readonly activeTitle = computed<string>(() => {
    const active = this.activeSession();
    if (active?.title) return active.title;
    if (this.activeSessionId()) return this.translate.instant('harness.workspace.sidebar.untitled');
    return this.translate.instant('harness.workspace.sidebar.newSession');
  });
  /** Selected model formatted for the model-selection run payload, or `undefined`. */
  readonly modelSelection = computed<AgentChatModelSelection | undefined>(() => {
    const model = this.selectedModel();
    if (!model) return undefined;
    const effort = this.selectedEffort() ?? undefined;
    return {
      ...(model.providerId ? { provider: model.providerId } : {}),
      model: model.id,
      ...(effort ? { reasoningEffort: effort } : {}),
      ...(this.fastMode() && model.supportsFast === true ? { fastMode: true } : {}),
    };
  });
  /** Id of the open conversation, sent or not, or `null` while none is open. */
  readonly conversationId = computed(() => this.activeSessionId() ?? this.draftSessionId());
  /** Session whose stored model the composer already shows. */
  private restoredModelOf: string | null = null;
  private transcriptSeq = 0;
  private branchSeq = 0;
  private queuedSequence = 0;
  private wasRunning = false;
  private genuiFollower: WorkspaceSessionFollowerHandle | null = null;
  private genuiActionSeq = 0;
  private approvalRefreshSeq = 0;
  private approvalTimer: ReturnType<typeof setTimeout> | null = null;
  private goalSeq = 0;
  private queuedSessionId: string | null = null;
  /** The queue as it was restored with the session. */
  private restoredQueue: readonly WorkspaceQueuedMessage[] = [];
  private restoredQueueTimer: ReturnType<typeof setTimeout> | null = null;
  /** Set once the pane injector is destroyed: no timer, poll or listener may run again. */
  private destroyed = false;
  /** Stops the GenUI follower loop and its pending look timer. */
  private genuiStop: (() => void) | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);
    effect(() => {
      const running = this.chat.running();
      untracked(() => {
        const state = this.current();
        if (running && (state.kind === 'idle' || (state.kind === 'loading' && state.shown))) {
          this.conversation.set({ kind: 'answering', sessionId: this.activeSessionId() });
        }
        if (this.wasRunning && !running) {
          void this.workspaces.loadLastUsed();
          void this.workspaces.loadSessions().then(() => this.workspaces.syncTabTitles());
          this.chatStopped(state);
          // The model can have narrowed or, with approval, widened it.
          void this.loadPermission(this.activeSessionId());
          void this.refreshPendingApprovals();
          void this.refreshGoal();
          this.scheduleApprovalRefresh();
        }
        this.wasRunning = running;
      });
    });
    effect(() => {
      const settings = this.activeSession()?.settings;
      untracked(() => this.autoCompact.set(normalizeAutoCompact(settings?.['autoCompact'])));
    });
    // Whatever arrives (list, session, memory, default), the conversation gets its model.
    effect(() => {
      this.workspaces.models();
      this.activeSessionId();
      this.draftSessionId();
      this.activeSession();
      this.activeWorkspaceId();
      this.workspaces.lastUsed();
      this.workspaces.savedDefault();
      this.workspaces.sessionSettled(this.activeSessionId());
      untracked(() => this.resolveModel());
    });
    effect(() => {
      const sessionId = this.activeSessionId();
      untracked(() => void this.workspaces.knowSession(sessionId));
    });
    effect(() => {
      const workspaceId = this.activeWorkspaceId();
      untracked(() => {
        void this.loadBranch(workspaceId);
      });
    });
    effect(() => {
      const workspaceId = this.activeWorkspaceId();
      const fresh = this.freshConversation();
      newSessionIsolationProvider();
      this.workspaces.workspaces();
      untracked(() => void this.loadNewSessionIsolation(workspaceId, fresh));
    });
    effect(() => {
      const notification = this.genuiEvents.accepted();
      if (!notification || notification.seq === this.genuiActionSeq) return;
      this.genuiActionSeq = notification.seq;
      untracked(() => this.followGenuiAction(notification));
    });
    effect(() => {
      this.activeSessionId();
      untracked(() => this.closeGenuiStream());
    });
    // The composer shows the mode the server applies, also before the first message.
    effect(() => {
      const sessionId = this.activeSessionId() ?? this.draftSessionId();
      untracked(() => {
        // What waits for a secret belongs to one conversation only.
        if (this.waiting && this.waiting.sessionId !== sessionId) this.stopWaiting();
        void this.loadPermission(sessionId);
      });
    });
    effect(() => {
      const sessionId = this.activeSessionId();
      untracked(() => {
        // Every conversation opened asks once: the plugin may have been turned on.
        this.terminalOffFor = null;
        this.interactionSources.clear();
        this.pendingApprovals.set([]);
        this.pendingQuestions.set([]);
        this.approvalRefreshSeq += 1;
        this.resetGoal();
        if (sessionId) {
          void this.refreshGoal(sessionId);
          void this.refreshPendingApprovals();
        }
        this.scheduleApprovalRefresh();
      });
    });
    // The composer's draft scope follows the workspace of the first pane, written in one place.
    effect(() => {
      const workspaceId = this.activeWorkspaceId();
      untracked(() => this.pane.workspaceChanged(workspaceId));
    });
    try {
      const token = sessionStorageOrNull()?.getItem(APPROVAL_TOKEN_KEY);
      if (token) (globalThis as Record<string, unknown>)['HARNESS_APPROVAL_TOKEN'] = token;
    } catch {
      // Storage unavailable (private mode, sandbox): no saved approval token for this tab.
    }
    destroyRef.onDestroy(() => {
      this.destroyed = true;
      const stop = this.genuiStop;
      this.genuiStop = null;
      if (stop) stop();
      this.closeGenuiStream();
      this.clearApprovalTimer();
      this.clearRestoredQueueTimer();
      this.approvalRefreshSeq += 1;
      this.permissionSeq += 1;
      this.goalSeq += 1;
      this.branchSeq += 1;
      this.transcriptSeq += 1;
    });
  }

  /**
   * @description Whether a conversation has no server session yet
   * @summary A new conversation of this pane — the unstarted draft or the fresh one — has its id
   * before the server stores it; a conversation whose first message went out no longer counts.
   * @param {string} sessionId - the conversation to test.
   * @return {boolean} `true` while the server has no session for it.
   */
  isUnstarted(sessionId: string): boolean {
    return this.drafts.hasUnstarted(sessionId);
  }

  /** Context the draft rules read: the open conversation and where to look a workspace up. */
  private draftContext(): DraftContext {
    return {
      activeWorkspaceId: this.activeWorkspaceId(),
      activeSessionId: this.activeSessionId(),
      draftSessionId: this.draftSessionId(),
      chatSessionId: this.chat.sessionId,
      routeWorkspace: () => this.workspaces.routeWorkspaceOrEmpty(),
      lookup: (conversation) => this.workspaces.workspaceOf(conversation),
    };
  }

  /** Returns the browser localStorage when available. */
  private queueStorage(): Storage | null {
    return localStorageOrNull();
  }

  /** Persists the queued messages for one session, removing the key when empty. */
  private persistQueue(
    sessionId: string | null,
    list: readonly WorkspaceQueuedMessage[]
  ): void {
    if (!sessionId) return;
    saveQueue(this.queueStorage(), sessionId, list);
  }

  /** Restores one session's persisted queued messages; {@link flushAfterLoad} sends them. */
  private restoreQueue(sessionId: string | null): void {
    this.clearRestoredQueueTimer();
    this.queuedSessionId = sessionId;
    const restored = sessionId
      ? loadQueue(this.queueStorage(), sessionId)
      : [];
    this.restoredQueue = restored;
    this.queued.set(restored);
    if (sessionId) this.syncFastChoiceFromQueue(sessionId, restored);
  }

  /**
   * Gives the open conversation the Fast mode of its first waiting message when the conversation
   * has no stored choice of its own, so the user's choice wins after a reload; a waiting message
   * keeps the choice it was written with.
   */
  private syncFastChoiceFromQueue(
    sessionId: string,
    queue: readonly WorkspaceQueuedMessage[]
  ): void {
    const waiting = queue.find((entry) => entry.modelSelection !== undefined);
    if (!waiting) return;
    if (this.drafts.hasStoredFastChoice(sessionId)) return;
    this.drafts.rememberFastChoice(sessionId, waiting.modelSelection?.fastMode === true);
    if (sessionId === this.conversationId()) this.applyFastChoice(this.selectedModel());
  }

  /**
   * Goes on with the queue once it is known that no turn is running: at once when the user changed it since
   * the session was opened, after a delay when it is as it was restored.
   */
  private flushAfterLoad(sessionId: string): void {
    this.clearRestoredQueueTimer();
    if (this.destroyed) return;
    if (this.queued() !== this.restoredQueue) {
      this.flushQueued();
    } else if (this.queued().length > 0) {
      this.restoredQueueTimer = setTimeout(() => {
        this.restoredQueueTimer = null;
        if (!this.destroyed) this.flushRestored(sessionId);
      }, RESTORED_QUEUE_FLUSH_DELAY_MS);
    }
  }

  /**
   * Resumes a restored queue once its conversation has settled: a conversation still
   * following a turn or reading its log is sent back through the state machine, so a
   * turn that ended meanwhile settles to idle and the queue goes on.
   */
  private flushRestored(sessionId: string): void {
    if (this.activeSessionId() !== sessionId || !this.queued().length || this.chat.running()) return;
    const state = this.current();
    if (state.kind === 'loading' || state.kind === 'following') {
      this.chatStopped(state);
      return;
    }
    this.flushQueued();
  }

  /** Clears the in-memory queue and optionally removes its stored session key. */
  private clearQueueState(clearStored = true): void {
    this.clearRestoredQueueTimer();
    const sessionId = this.queuedSessionId;
    if (clearStored && sessionId) clearQueue(this.queueStorage(), sessionId);
    this.queuedSessionId = null;
    this.queued.set([]);
  }

  /** Clears the pending restored-queue flush timer. */
  private clearRestoredQueueTimer(): void {
    if (this.restoredQueueTimer) {
      clearTimeout(this.restoredQueueTimer);
      this.restoredQueueTimer = null;
    }
  }

  /** Loads the goal of a session, keeping only the current session's answer. */
  async refreshGoal(sessionId: string | null = this.activeSessionId()): Promise<void> {
    if (this.destroyed) return;
    if (!sessionId) {
      this.resetGoal();
      return;
    }
    if (typeof this.api.goal !== 'function') return;
    const seq = ++this.goalSeq;
    try {
      const current = await this.api.goal(sessionId);
      if (seq !== this.goalSeq || this.activeSessionId() !== sessionId) return;
      this.adoptGoal(sessionId, current ?? null, true);
    } catch (error) {
      if (seq !== this.goalSeq || this.activeSessionId() !== sessionId) return;
      if ((error as { code?: unknown } | null)?.code === 404) this.adoptGoal(sessionId, null, true);
    }
  }

  /** Clears the goal shown and invalidates in-flight goal reads. */
  private resetGoal(): void {
    this.goalSeq += 1;
    this.goalState.set(null);
  }

  /** Stores a goal for the active session unless a newer state of the same goal is already shown. */
  private adoptGoal(sessionId: string, view: GoalView | null, fromRead = false): void {
    if (this.activeSessionId() !== sessionId) return;
    const current = this.goal();
    if (!view) {
      if (current === null) return;
      this.goalState.set(null);
      return;
    }
    if (current && current.revision > view.revision) return;
    if (!fromRead && (!current || current.id !== view.id)) return;
    if (
      current &&
      current.id === view.id &&
      current.revision === view.revision &&
      current.objective === view.objective &&
      current.phase === view.phase &&
      current.activation === view.activation &&
      current.blockedReason?.code === view.blockedReason?.code &&
      current.blockedReason?.message === view.blockedReason?.message
    ) {
      return;
    }
    this.goalState.set({ sessionId, view });
  }

  /** The goal of the active session, or a typed failure when none is set. */
  private currentGoal(sessionId: string | null, action: string): GoalView {
    const goal = this.goal();
    if (!sessionId || !goal) {
      throw new HarnessError(
        `No goal is currently set; ${action} requires one.`,
        'GoalNotFoundError',
        409
      );
    }
    return goal;
  }

  /** Replaces the active goal's objective, compare-and-set on its current revision. */
  async editGoal(objective: string): Promise<void> {
    const sessionId = this.activeSessionId();
    const goal = this.currentGoal(sessionId, 'editing');
    const ref: GoalRef = { id: goal.id, revision: goal.revision };
    try {
      const updated = await this.api.editGoal(sessionId as string, ref, objective);
      this.adoptGoal(sessionId as string, updated);
    } catch (error) {
      void this.refreshGoal(sessionId);
      throw error;
    }
  }

  /** Pauses the active goal, compare-and-set on its current revision. */
  async pauseGoal(): Promise<void> {
    const sessionId = this.activeSessionId();
    const goal = this.currentGoal(sessionId, 'pausing');
    const ref: GoalRef = { id: goal.id, revision: goal.revision };
    try {
      const updated = await this.api.pauseGoal(sessionId as string, ref);
      this.adoptGoal(sessionId as string, updated);
    } catch (error) {
      void this.refreshGoal(sessionId);
      throw error;
    }
  }

  /** Resumes the active goal (paused, blocked, or active but disarmed). */
  async resumeGoal(): Promise<void> {
    const sessionId = this.activeSessionId();
    const goal = this.currentGoal(sessionId, 'resuming');
    const ref: GoalRef = { id: goal.id, revision: goal.revision };
    try {
      const updated = await this.api.resumeGoal(sessionId as string, ref);
      this.adoptGoal(sessionId as string, updated);
    } catch (error) {
      void this.refreshGoal(sessionId);
      throw error;
    }
  }

  /** Clears the active goal with a tombstone, compare-and-set on its current revision. */
  async clearGoal(): Promise<void> {
    const sessionId = this.activeSessionId();
    const goal = this.currentGoal(sessionId, 'clearing');
    const ref: GoalRef = { id: goal.id, revision: goal.revision };
    try {
      await this.api.clearGoal(sessionId as string, ref);
      if (this.activeSessionId() === sessionId) {
        const current = this.goal();
        if (!current || (current.id === goal.id && current.revision <= goal.revision)) {
          this.goalSeq += 1;
          this.goalState.set(null);
        }
      }
    } catch (error) {
      void this.refreshGoal(sessionId);
      throw error;
    }
  }

  /** Interactions of the terminal plugin, or `null` when they could not be read; a 404 ends the polling of this conversation. */
  private async terminalInteractions(sessionId: string): Promise<TerminalInteractionSnapshot[] | null> {
    if (this.terminalOffFor === sessionId) return [];
    try {
      return await this.api.terminalInteractions(sessionId, { quiet: true });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code !== 404) return null;
      this.terminalOffFor = sessionId;
      return [];
    }
  }

  /** Interactions of the core `InteractionService`, or `null` when the request failed. */
  private async coreInteractions(sessionId: string): Promise<TerminalInteractionSnapshot[] | null> {
    try {
      return await this.api.pendingInteractions(sessionId, { quiet: true });
    } catch (error) {
      if ((error as { code?: unknown } | null)?.code === 404) return [];
      return null;
    }
  }

  /**
   * Reload the pending approvals and questions of the active session.
   * @summary Requests the core and terminal interactions quietly; a disabled terminal plugin
   * (404), a network failure or a stale response leaves an empty list without logging a console
   * error. Questions of a source that failed stay, so a half-typed answer is not lost.
   */
  private async refreshPendingApprovals(): Promise<void> {
    if (this.destroyed) return;
    const sessionId = this.activeSessionId();
    const seq = ++this.approvalRefreshSeq;
    if (!sessionId) {
      this.pendingApprovals.set([]);
      this.pendingQuestions.set([]);
      return;
    }
    // Three sources: the approval broker, the core interaction service, and the
    // terminal plugin when it is on (its approvals and legacy question rows).
    const [requests, terminal, core] = await Promise.all([
      this.api.sessionApprovals(sessionId).catch(() => []),
      this.terminalInteractions(sessionId),
      this.coreInteractions(sessionId),
    ]);
    if (this.destroyed || seq !== this.approvalRefreshSeq || this.activeSessionId() !== sessionId) return;
    const broker = (Array.isArray(requests) ? requests : []).map(
      (request): TerminalInteractionSnapshot => ({
        id: request.id,
        sessionId,
        kind: 'approval',
        status: 'pending',
        payload: {
          toolName: request.tool,
          arguments: request.args as Record<string, unknown>,
          reason: request.reason,
        },
        createdAt: request.createdAt,
        updatedAt: request.createdAt,
      })
    );
    this.brokerApprovalIds = new Set(broker.map((entry) => entry.id));
    const pendingOf = (list: TerminalInteractionSnapshot[] | null, source: InteractionSource) =>
      (Array.isArray(list) ? list : [])
        .filter((entry) => entry && entry.sessionId === sessionId && entry.status === 'pending')
        .map((entry) => {
          this.interactionSources.set(entry.id, source);
          return entry;
        });
    const failed = new Set<InteractionSource>();
    if (terminal === null) failed.add('terminal');
    if (core === null) failed.add('core');
    const previousQuestions = this.pendingQuestions();
    const terminalList = pendingOf(terminal, 'terminal');
    const coreList = pendingOf(core, 'core');
    const byId = new Map<string, TerminalInteractionSnapshot>();
    for (const entry of [...terminalList, ...coreList]) {
      if (!byId.has(entry.id)) byId.set(entry.id, entry);
    }
    const interactions = [...byId.values()];
    const oldestFirst = (left: TerminalInteractionSnapshot, right: TerminalInteractionSnapshot) =>
      (left.createdAt ?? 0) - (right.createdAt ?? 0);
    this.pendingApprovals.set(
      [...broker, ...interactions.filter((entry) => entry.kind === 'approval')].sort(oldestFirst)
    );
    if (terminal !== null || core !== null) {
      const questions = new Map<string, TerminalInteractionSnapshot>();
      const kept = previousQuestions.filter((entry) => failed.has(this.interactionSources.get(entry.id) ?? 'core'));
      for (const entry of [...interactions.filter((item) => item.kind === 'question'), ...kept]) {
        if (!questions.has(entry.id)) questions.set(entry.id, entry);
      }
      this.pendingQuestions.set([...questions.values()].sort(oldestFirst));
    }
    const answering = this.waiting?.interactionId;
    if (answering && !this.pendingApprovals().some((entry) => entry.id === answering)) {
      this.stopWaiting();
    }
  }

  /**
   * Reads the mode the server applies to a session.
   * @summary A selection still on its way is waited for, so the read sees it. When the mode of
   * another conversation cannot be read, the composer goes back to the default instead of
   * keeping the previous one, and the poll reads it again.
   */
  private async loadPermission(sessionId: string | null): Promise<void> {
    if (this.destroyed || !sessionId) return;
    this.permissionFailed = null;
    while (this.permissionWrite) await this.permissionWrite;
    const seq = ++this.permissionSeq;
    try {
      const view = await this.api.sessionPermission(sessionId);
      if (this.destroyed || seq !== this.permissionSeq || sessionId !== this.composerSessionId()) return;
      this.permissionOf = sessionId;
      this.approvalMode.set(
        (this.drafts.isUntouched(sessionId) && this.newSessionMode) || view.mode
      );
      this.sandboxEnforced.set(view.enforced);
    } catch {
      if (seq !== this.permissionSeq || sessionId !== this.composerSessionId()) return;
      this.permissionFailed = sessionId;
      if (this.permissionOf !== sessionId) this.approvalMode.set('edits');
    }
  }

  /** The conversation the composer writes to, sent or not. */
  private composerSessionId(): string | null | undefined {
    return this.activeSessionId() ?? this.draftSessionId() ?? this.chat.sessionId;
  }

  /**
   * @description Repeat what was refused, with what the person typed
   * @summary The PIN goes with that one call. The token an operator configured is kept for this tab.
   * The call is repeated only while its own conversation is the open one.
   * @param {string} typed - the PIN, or the configured token.
   * @return {void}
   */
  submitApprovalSecret(typed: string): void {
    const value = typed.trim();
    if (!value) return;
    const secret = this.approvalSecret();
    const waiting = this.waiting;
    if (secret === 'token') {
      sessionStorageOrNull()?.setItem(APPROVAL_TOKEN_KEY, value);
      (globalThis as Record<string, unknown>)['HARNESS_APPROVAL_TOKEN'] = value;
    }
    this.stopWaiting();
    this.chat.error.set(null);
    if (waiting && waiting.sessionId === this.composerSessionId()) {
      waiting.retry(secret === 'pin' ? { credential: { pin: value } } : undefined);
    }
  }

  private stopWaiting(): void {
    this.waiting = null;
    this.approvalSecret.set(null);
  }

  /** Ask for what the server wants; a typed value it refused also shows why. */
  private async askSecret(waiting: WaitingApproval, error: unknown, typed: boolean): Promise<void> {
    const access = await this.api.approvalAccess().catch(() => null);
    const secret = access?.secret ?? null;
    if (waiting.sessionId !== this.composerSessionId()) return;
    if (typed || !secret) this.chat.error.set(errorMessageOf(error));
    if (!secret) return;
    this.waiting = waiting;
    this.approvalPinLength.set(access?.pinLength ?? 0);
    this.approvalSecret.set(secret);
  }

  /** Schedules the next quiet pending-approval refresh while a session is active. */
  private scheduleApprovalRefresh(): void {
    this.clearApprovalTimer();
    if (this.destroyed || !this.activeSessionId()) return;
    this.approvalTimer = setTimeout(() => {
      this.approvalTimer = null;
      if (this.destroyed || !this.activeSessionId()) return;
      if (this.permissionFailed === this.activeSessionId()) {
        void this.loadPermission(this.permissionFailed);
      }
      this.pollFollowed();
      void this.refreshPendingApprovals().finally(() => {
        if (!this.destroyed && this.activeSessionId()) this.scheduleApprovalRefresh();
      });
    }, APPROVAL_POLL_INTERVAL_MS);
  }

  /** Clears the scheduled pending-approval refresh timer. */
  private clearApprovalTimer(): void {
    if (this.approvalTimer) {
      clearTimeout(this.approvalTimer);
      this.approvalTimer = null;
    }
  }

  /**
   * Answer the active session's oldest pending approval interaction.
   * @summary Posts the approval decision quietly, removes the interaction from the dock on
   * success and reschedules the pending refresh. Returns `false` and keeps the dock on failure.
   * @param {string} id - interaction id.
   * @param {boolean} approved - `true` for Allow once, `false` for Deny.
   * @param {string} [reason] - optional denial reason.
   * @return {Promise<boolean>} whether the answer was accepted.
   */
  async answerApproval(
    id: string,
    approved: boolean,
    reason?: string,
    access?: WorkspaceApprovalAccess
  ): Promise<boolean> {
    const sessionId = this.composerSessionId();
    try {
      if (this.brokerApprovalIds.has(id)) {
        const body = {
          approved,
          ...(reason ? { reason: reason.slice(0, APPROVAL_REASON_MAX_CHARS) } : {}),
        };
        await (access ? this.api.respondApproval(id, body, access) : this.api.respondApproval(id, body));
      } else if (this.interactionSources.get(id) === 'core') {
        await this.api.answerInteraction(id, { approved }, reason, { quiet: true, ...access });
      } else {
        await this.api.answerTerminalInteraction(id, { approved }, reason, { quiet: true, ...access });
      }
    } catch (error) {
      if (isUnauthorized(error) && sessionId) {
        const retry = (next?: WorkspaceApprovalAccess): void =>
          void this.answerApproval(id, approved, reason, next);
        await this.askSecret({ sessionId, interactionId: id, retry }, error, !!access);
      } else {
        // Too many wrong PINs, or an approval that waits at the computer.
        this.chat.error.set(errorMessageOf(error));
      }
      return false;
    }
    if (this.waiting?.interactionId === id) this.stopWaiting();
    this.pendingApprovals.update((list) => list.filter((entry) => entry.id !== id));
    void this.refreshPendingApprovals();
    this.scheduleApprovalRefresh();
    return true;
  }

  /**
   * @description Send the answers of a question of the agent, or cancel it
   * @summary Goes to the source that owns the interaction: the core routes for
   * `ask_user` and `exit_plan_mode`, the terminal plugin for a legacy pending
   * question. Either asks no credential for a question. A taken answer takes
   * the question off the list at once. After a refusal the list is read again,
   * so a question that timed out or was settled elsewhere leaves.
   * @param {string} id - interaction id.
   * @param {TerminalQuestionResult | null} answer - one answer per question in order, or `null` to cancel.
   * @return {Promise<void>} resolves once the server took it; rejects with its error.
   */
  async answerQuestion(id: string, answer: TerminalQuestionResult | null): Promise<void> {
    const core = this.interactionSources.get(id) === 'core';
    try {
      await (answer
        ? core
          ? this.api.answerInteraction(id, answer, undefined, { quiet: true })
          : this.api.answerTerminalInteraction(id, answer, undefined, { quiet: true })
        : core
          ? this.api.cancelInteraction(id, undefined, { kind: 'question', quiet: true })
          : this.api.cancelTerminalInteraction(id, undefined, { kind: 'question', quiet: true }));
      this.pendingQuestions.update((list) => list.filter((entry) => entry.id !== id));
    } finally {
      void this.refreshPendingApprovals();
      this.scheduleApprovalRefresh();
    }
  }

  /**
   * Follow the live session stream opened by an accepted GenUI action.
   * @summary Follows the conversation of the active session through the shared follower, folds
   * durable `session/event` frames through {@link DcfHarnessConversationService.recordLiveFrame}, appends the
   * action turn on `turn/end` without replacing the existing live messages (so block identity and
   * per-block provenance survive) and closes the follower. After a read it asks the session once;
   * when nothing runs or waits twice in a row, the second time after a read of the log that started
   * after the first answer, the follower closes and the log is appended. A session switch or destroy
   * closes it first.
   * @param {GenuiActionNotification} notification - the accepted action notification.
   */
  private followGenuiAction(notification: GenuiActionNotification): void {
    const sessionId = this.activeSessionId();
    if (!sessionId || notification.sessionId !== sessionId) return;
    // One follower at a time: the action is an accepted message, and its turn is shown after this one.
    const state = this.current();
    if (state.kind === 'following') return;
    if (state.kind === 'loading') {
      // The look that comes after the log finds it; one that is on its way may be too early.
      if (state.shown) void this.look(sessionId);
      return;
    }
    this.closeGenuiStream();
    const follower = this.sessionFollower;
    if (!follower) return;
    let handle: WorkspaceSessionFollowerHandle | null = null;
    let closed = false;
    let reads = 0;
    let idleReads = 0;
    let checking = false;
    let lookTimer: ReturnType<typeof setTimeout> | undefined;
    let wakeLook: (() => void) | undefined;
    const waitLook = (ms: number): Promise<void> =>
      new Promise((resolve) => {
        wakeLook = resolve;
        lookTimer = setTimeout(() => {
          lookTimer = undefined;
          wakeLook = undefined;
          resolve();
        }, ms);
      });
    const finish = (): void => {
      if (closed) return;
      closed = true;
      if (this.genuiStop === finish) this.genuiStop = null;
      if (lookTimer !== undefined) {
        clearTimeout(lookTimer);
        lookTimer = undefined;
      }
      const wake = wakeLook;
      wakeLook = undefined;
      wake?.();
      if (this.genuiFollower === handle) this.genuiFollower = null;
      handle?.close();
    };
    this.genuiStop = finish;
    const checkSession = (): void => {
      if (checking || closed) return;
      checking = true;
      void (async () => {
        let retryDelay: number = UPDATES_LIMITS.retryMinMs;
        try {
          for (;;) {
            if (closed || this.activeSessionId() !== sessionId) {
              finish();
              return;
            }
            let idle = false;
            try {
              const { running, pendingMessages = [] } = await this.workspaces.readSession(sessionId);
              if (closed) return;
              idle = !running && pendingMessages.length === 0;
              retryDelay = UPDATES_LIMITS.retryMinMs;
            } catch {
              if (closed) return;
              await waitLook(retryDelay);
              if (closed) return;
              retryDelay = Math.min(UPDATES_LIMITS.retryMaxMs, retryDelay * 2);
              continue;
            }
            if (!idle) {
              idleReads = 0;
              return;
            }
            idleReads += 1;
            if (idleReads > 1) {
              if (this.activeSessionId() !== sessionId) {
                finish();
                return;
              }
              finish();
              void this.appendActionTranscript(sessionId);
              return;
            }
            if (!(await (handle?.read?.() ?? Promise.resolve(false))) || closed) return;
          }
        } finally {
          checking = false;
        }
      })();
    };
    handle = follower.follow(
      sessionId,
      {
        onDurable: (event) => {
          if (this.activeSessionId() !== sessionId) {
            finish();
            return;
          }
          this.recordLiveFrame({ kind: 'session', channel: 'session/event', sessionId, data: event });
          if (event.type === 'turn/end') {
            finish();
            void this.appendActionTranscript(sessionId);
          }
        },
        onRead: () => {
          reads += 1;
          if (reads <= 1) return;
          checkSession();
        },
        onError: () => finish(),
      },
      { after: this.lastSeqOf(sessionId) }
    );
    if (closed) {
      handle?.close();
      return;
    }
    this.genuiFollower = handle;
    void handle.ready.catch(() => finish());
  }

  /**
   * Append the durable GenUI action turn to the current transcript.
   * @summary Reads the durable history, refreshes context reading and turn events, and appends
   * only the action-turn messages not already present. Existing live messages keep their object
   * and part identity so block components and their provenance are not recreated by the reload.
   * @param {string} sessionId - session whose action turn finished.
   * @return {Promise<void>}
   */
  private async appendActionTranscript(sessionId: string): Promise<void> {
    const seq = ++this.transcriptSeq;
    try {
      const events = await this.api.history(sessionId);
      if (seq !== this.transcriptSeq || this.activeSessionId() !== sessionId) return;
      const list = Array.isArray(events) ? events : [];
      this.applyContextReading(sessionId, list);
      this.turnEvents.update((current) =>
        list.reduce((merged, event) => mergeTurnEvent(merged, event), current)
      );
      void this.refreshGoal(sessionId);
      const sdk = this.chat.transcript();
      if (sdk && !this.chat.running()) {
        sdk.messages = mergeActionTranscript(list, sdk.messages);
      }
    } catch (error) {
      if (seq !== this.transcriptSeq || this.activeSessionId() !== sessionId) return;
      if (this.workspaces.shownByServer(sessionId)) {
        this.chat.error.set(errorMessageOf(error));
      }
    }
  }

  /** Closes the GenUI action follower when one is open. */
  private closeGenuiStream(): void {
    const handle = this.genuiFollower;
    if (!handle) return;
    this.genuiFollower = null;
    handle.close();
  }

  /** The user's model pick; what is read later does not replace it. */
  selectModel(model: AgentChatModel): void {
    this.showModel(model);
    this.keepPick();
  }

  /** The user chose a provider: go to the last model used of it, or its first one. */
  selectProvider(providerId: string): void {
    if (providerId === this.selectedModel()?.providerId) return;
    const model = modelOfProvider(this.workspaces.models(), providerId, this.workspaces.lastUsed().providers[providerId]);
    if (model) this.selectModel(model);
  }

  /** Records what the composer shows as the pick of the open conversation. */
  private keepPick(): void {
    const conversation = this.conversationId();
    const model = this.selectedModel();
    if (!conversation || !model?.providerId) return;
    this.restoredModelOf = conversation;
    this.drafts.rememberPick(conversation, {
      provider: model.providerId,
      model: model.id,
      effort: this.selectedEffort(),
    });
  }

  /**
   * Gives the open conversation its model by the rule of {@link startingModel}; what the user picked
   * in it counts as the model it used.
   */
  resolveModel(): void {
    const models = this.workspaces.models();
    const conversation = this.conversationId();
    if (this.restoredModelOf !== conversation) this.restoredModelOf = null;
    if (!models.length) return;
    const session = this.activeSession();
    const stored =
      session?.provider && session.model
        ? { provider: session.provider, model: session.model, effort: session.reasoningEffort }
        : null;
    const used = (conversation ? this.drafts.pickOf(conversation) : undefined) ?? stored;
    if (!used && !this.workspaces.sessionSettled(this.activeSessionId())) return;
    const workspaceId = this.activeWorkspaceId();
    const defaults = this.workspaces.projectDefaults();
    const project =
      defaults?.provider && defaults.model
        ? { provider: defaults.provider, model: defaults.model }
        : null;
    const model = startingModel(models, {
      used,
      project,
      workspace: workspaceId ? this.workspaces.lastUsed().workspaces[workspaceId] : null,
      saved: this.workspaces.savedDefault(),
    });
    if (!model) return;
    const opened = !!used && this.restoredModelOf !== conversation;
    const selected = this.selectedModel();
    if (!opened && selected && modelKey(selected) === modelKey(model)) {
      this.refreshModel(model);
      return;
    }
    this.showModel(model);
    if (used) this.restoredModelOf = conversation;
    const effort = used?.effort;
    if (effort && findModel([model], used) && model.reasoning?.efforts.some((entry) => entry.id === effort)) {
      this.selectedEffort.set(effort);
    }
  }

  /** Takes the fresh entry of the selected model and drops an effort it no longer offers. */
  private refreshModel(model: AgentChatModel): void {
    this.selectedModel.set(model);
    const effort = this.selectedEffort();
    if (effort && !model.reasoning?.efforts.some((entry) => entry.id === effort)) {
      this.selectedEffort.set(model.reasoning?.defaultEffort ?? null);
    }
    this.applyFastChoice(model);
  }

  /** Applies the open conversation's remembered Fast mode choice, gated by the selected model. */
  private applyFastChoice(model: AgentChatModel | null): void {
    const conversation = this.conversationId();
    const chosen = conversation ? this.drafts.storedFastChoice(conversation) : false;
    this.fastMode.set(chosen && model?.supportsFast === true);
  }

  /** Mirrors what the server remembers when a message is sent, so a new conversation has it at once. */
  private rememberModel(selection: AgentChatModelSelection | undefined): void {
    const sessionId = this.activeSessionId();
    const provider = selection?.provider;
    if (!sessionId || !provider) return;
    const session = this.activeSession();
    if (session?.origin && session.origin !== 'fork' && session.origin !== 'rewind') return;
    const { model, reasoningEffort } = selection;
    const workspaceId = session?.workspaceId ?? this.activeWorkspaceId();
    this.workspaces.rememberUsedModel(workspaceId ?? undefined, provider, model);
    this.workspaces.patchSession(sessionId, { provider, model, reasoningEffort });
  }

  /** Sets the selected model and resets the effort to the model default. */
  private showModel(model: AgentChatModel): void {
    this.selectedModel.set(model);
    this.selectedEffort.set(model.reasoning?.defaultEffort ?? null);
    this.applyFastChoice(model);
  }

  /** Sets Fast mode for the open conversation; ignored unless the selected model supports it. */
  selectFastMode(enabled: boolean): void {
    const supported = this.selectedModel()?.supportsFast === true;
    if (enabled && !supported) {
      this.fastMode.set(false);
      return;
    }
    const choice = enabled && supported;
    const conversation = this.conversationId();
    if (conversation) this.drafts.rememberFastChoice(conversation, choice);
    this.fastMode.set(choice);
  }

  /**
   * Persists the session's auto-compact setting, merging it over the stored settings object
   * (the route replaces the whole object). Reverts and surfaces the chat error on failure.
   */
  async selectAutoCompact(value: WorkspaceAutoCompact): Promise<void> {
    const sessionId = this.activeSessionId();
    if (!sessionId) return;
    const previous = this.autoCompact();
    if (previous === value) return;
    this.autoCompact.set(value);
    const current = { ...(this.activeSession()?.settings ?? {}) };
    const next = { ...current, autoCompact: value };
    try {
      await this.api.setSessionSettings(sessionId, next);
      this.workspaces.patchSession(sessionId, { settings: next });
    } catch {
      if (this.activeSessionId() === sessionId) this.autoCompact.set(previous);
      this.chat.error.set(this.translate.instant('harness.workspace.composer.autoCompactFailed'));
    }
  }

  /** Sets the selected reasoning effort, or `null` for the provider default. */
  selectEffort(effort: string | null): void {
    this.selectedEffort.set(effort);
    this.keepPick();
  }

  /**
   * @description Choose the approval mode of the current conversation
   * @summary The server applies and stores it; the composer shows its answer.
   * A widening the server refuses keeps the old mode and asks for the PIN or token.
   * @param {WorkspaceApprovalMode} mode - the chosen mode.
   * @return {void}
   */
  selectApprovalMode(mode: WorkspaceApprovalMode, access?: WorkspaceApprovalAccess): void {
    const sessionId = this.composerSessionId();
    if (!sessionId) return;
    this.drafts.takeUntouched(sessionId);
    const seq = ++this.permissionSeq;
    const write: Promise<void> = (
      access
        ? this.api.selectSessionPermission(sessionId, mode, access)
        : this.api.selectSessionPermission(sessionId, mode)
    ).then(
      (view) => {
        // A late answer never paints another conversation.
        if (seq !== this.permissionSeq || sessionId !== this.composerSessionId()) return;
        this.permissionOf = sessionId;
        this.approvalMode.set(view.mode);
        this.sandboxEnforced.set(view.enforced);
      },
      (error: unknown) => {
        if (isUnauthorized(error)) {
          // The conversation was left while the server answered: nothing to widen.
          if (sessionId !== this.composerSessionId()) return;
          const retry = (next?: WorkspaceApprovalAccess): void => this.selectApprovalMode(mode, next);
          void this.askSecret({ sessionId, retry }, error, !!access);
          // The composer shows the mode that is really applied.
          queueMicrotask(() => void this.loadPermission(sessionId));
          return;
        }
        this.chat.error.set(errorMessageOf(error));
      }
    ).finally(() => {
      if (this.permissionWrite === write) this.permissionWrite = null;
    });
    this.permissionWrite = write;
  }

  /**
   * @description Set the mode new conversations start in
   * @summary It is applied with the first message, through the same route as a choice in the
   * composer: a mode wider than the one of the server passes the same approval check. Conversations
   * that have a message, or whose mode was chosen, keep theirs.
   * @param {WorkspaceApprovalMode | null} mode - the mode, or `null` for the one of the server.
   * @return {void}
   */
  setNewSessionMode(mode: WorkspaceApprovalMode | null): void {
    if (this.newSessionMode === mode) return;
    this.newSessionMode = mode;
    const sessionId = this.composerSessionId();
    if (sessionId && this.drafts.isUntouched(sessionId)) void this.loadPermission(sessionId);
  }

  /** Opens a session into the chat, adds its tab and mirrors it in the route. */
  async openSession(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    await this.openSessionInternal(sessionId, title, workspaceId, true);
  }

  /**
   * @description The one way for a conversation that is gone for good
   * @summary Drops it from `sessions` and does what {@link forgetArchivedSession} does. Only the
   * word of the server calls it: the `session-deleted` notice and the list's `sessionDeleted`
   * answer, always obeyed, and the `404` that the page accepts when the connection comes back.
   * @param {string} sessionId - the conversation that is gone.
   * @return {void}
   */
  forgetDeletedSession(sessionId: string): void {
    if (!sessionId) return;
    this.chat.forgetSession?.(sessionId);
    this.workspaces.forgetShown(sessionId);
    this.workspaces.removeSession(sessionId);
    this.forgetArchivedSession(sessionId);
  }

  /**
   * @description Drops what an archived conversation leaves behind in this page
   * @summary Forgets its right-panel tabs, unsent draft, queued messages, fast-mode choice and
   * topbar tab. When it is the open conversation, the screen returns to the New Session view of
   * its workspace, which takes what was queued, typed and attached, and the route loses its
   * `sessionId`. Called after an archive succeeds and when
   * another tab's archive arrives as a `session-removed` notice; a conversation that is gone for
   * good goes through {@link forgetDeletedSession}, which also drops it from `sessions`. A
   * `sessionId` that is not active only loses its own state and leaves the open conversation
   * untouched.
   * @param {string} sessionId - the archived session id.
   * @return {void}
   */
  forgetArchivedSession(sessionId: string): void {
    if (!sessionId) return;
    const open = this.activeSessionId() === sessionId;
    const unsent = open ? this.unsentOf(sessionId) : null;
    const chips = open ? this.drafts.takeChips(sessionId) : [];
    this.forgetSessionScreen(sessionId);
    if (!open) return;
    const workspaceId = this.activeWorkspaceId();
    this.leaveOpenConversation(false);
    if (workspaceId) {
      this.startDraft(workspaceId);
      this.moveComposerDraft(unsent, chips);
      void this.pane.goTo(workspaceId, null);
    }
  }

  /**
   * @description Drops a workspace another tab removed
   * @summary Forgets every draft and open screen state of the workspace through the same
   * session cleanup as an archived conversation. When it is the workspace on screen, the
   * page leaves at once through the same reset as an unknown workspace address, with a notice
   * saying the workspace was removed; lists and route state do not keep the deleted workspace.
   * @param {string} workspaceId - the removed workspace.
   * @param {boolean} [stays] - the pane that showed it closed and this one stays, so nobody leaves the page.
   * @return {void}
   */
  handleWorkspaceRemoved(workspaceId: string, stays = false): void {
    if (!workspaceId) return;
    this.workspaces.markWorkspaceRemoved(workspaceId);
    const onScreen =
      this.activeWorkspaceId() === workspaceId || this.workspaces.routeWorkspaceId() === workspaceId;
    const sessionIds = new Set<string>();
    for (const session of this.workspaces.sessions()) {
      if (session.workspaceId === workspaceId) sessionIds.add(session.sessionId);
    }
    const active = this.activeSessionId();
    if (active && this.activeWorkspaceId() === workspaceId) sessionIds.add(active);
    for (const sessionId of sessionIds) this.forgetSessionScreen(sessionId, false);
    this.drafts.forgetWorkspaceDrafts(workspaceId, this.draftContext());
    this.workspaces.dropWorkspace(workspaceId);
    if (onScreen && !stays) {
      void this.workspaces.redirectUnavailableWorkspace(
        workspaceId,
        'harness.workspace.route.removedWorkspace'
      );
    }
  }

  /**
   * @description Takes what was not sent in a conversation that is gone with its pane to the new conversation of its workspace
   * @summary Where one pane takes it too. That conversation may be on screen, here or not, or on none: a notice
   * says where the text is. Nothing goes into a conversation that already has messages.
   * @param {string} sessionId - the conversation that is gone; its pane kept what was written before it closed.
   * @param {string} workspaceId - its workspace.
   * @return {void}
   */
  inheritUnsent(sessionId: string, workspaceId: string): void {
    const unsent = this.unsentOf(sessionId, workspaceId);
    const chips = this.drafts.takeChips(sessionId);
    if (!unsent.text && !unsent.attachments.length && !chips.length) return;
    const target = this.drafts.startDraft(workspaceId);
    this.composerInsert.nameDraft(workspaceId, target);
    this.drafts.moveComposerDraft(target, workspaceId, '', unsent, chips);
    const workspace = this.workspaces.workspaces().find((entry) => entry.workspaceId === workspaceId)?.title ?? '';
    void getNgxToast().success(this.translate.instant('harness.workspace.split.unsentKept', { workspace }));
  }

  /** What was queued, typed and attached in a conversation and not sent, in that order. */
  private unsentOf(sessionId: string, workspaceId = this.activeWorkspaceId() ?? ''): WorkspaceComposerDraft {
    if (this.composer?.conversation() === sessionId) this.keepComposerDraft();
    this.drafts.flushDraftWrites();
    const typed: WorkspaceComposerDraft = this.drafts.composerDraftOf(sessionId) ?? this.drafts.storedDraft(workspaceId, sessionId);
    const queue = this.queuedSessionId === sessionId ? this.queued() : loadQueue(this.queueStorage(), sessionId);
    const queued = queue.map(({ text, attachments }) =>
      this.drafts.keptDraft({ text, attachments: attachments.filter(queuedAttachmentUsable) })
    );
    return [...queued, typed].reduce(joinDrafts);
  }

  /** Forgets the right panel, drafts, queue and topbar tab of a conversation that left. */
  forgetSessionScreen(sessionId: string, clearConversationDraft = true): void {
    forgetRightPanelSession(sessionId);
    this.drafts.deleteComposerDraft(sessionId);
    if (clearConversationDraft) this.drafts.forgetConversationDraft(sessionId);
    this.drafts.takeChips(sessionId);
    clearQueue(this.queueStorage(), sessionId);
    this.drafts.forgetFastChoice(sessionId);
    if (this.queuedSessionId === sessionId) this.clearQueueState(false);
    this.workspaces.removeTab(sessionId);
  }

  /**
   * Switches the active workspace and navigates to `/workspace/<id>`.
   * @summary What was written and not sent stays with its conversation, unless `moveDraft`.
   * @param {string} workspaceId - workspace to open.
   * @param {boolean} [moveDraft] - takes the text, attachments and chips of the composer to the new
   * conversation of the chosen workspace, and leaves the old one empty.
   */
  async selectWorkspace(workspaceId: string, moveDraft = false): Promise<void> {
    if (!workspaceId || workspaceId === this.activeWorkspaceId()) return;
    // Unsaved work of the panel is asked about first; cancel stays in the workspace.
    if (this.activeWorkspaceId() && !(await mayLeaveRightPanelWorkspace())) return;
    // A message already on its way stays with the conversation that is taking it.
    const source = this.composerDraftScope();
    const moves = moveDraft && (this.freshConversation() !== null || !this.drafts.isSending(source.conversation));
    this.drafts.flushDraftWrites();
    const kept = this.keepComposerDraft();
    const chips = moves ? this.drafts.takeChips(source.conversation) : [];
    this.activeWorkspaceId.set(workspaceId);
    this.pane.workspaceChanged(workspaceId);
    this.activeSessionId.set(null);
    this.chat.reset();
    this.startDraft(workspaceId);
    if (moves) {
      this.moveComposerDraft(kept, chips);
      if (kept?.text) this.drafts.forgetStoredDraft(source.workspaceId, source.storedConversation);
    }
    this.clearQueueState(true);
    this.contextReading.set(null);
    this.turnEvents.set([]);
    await this.pane.goTo(workspaceId, null);
  }

  /**
   * Gives the service the composer on screen.
   * @param {WorkspaceComposer} composer - reads what is not sent yet.
   * @returns {() => void} Disposer that removes the composer while it is still the registered one.
   */
  registerComposer(composer: WorkspaceComposer): () => void {
    this.composer = composer;
    const dispose = this.drafts.registerComposer(
      composer,
      () => this.composerDraftScope(),
      () => this.draftContext()
    );
    return () => {
      if (this.composer === composer) this.composer = null;
      dispose();
    };
  }

  /**
   * Hands over, once, what was written in the open conversation before it was left.
   * @summary Also restores the text saved in browser storage for this conversation by an earlier page load;
   * a stored text is handed over once per page. When the unload that preceded it discarded draft attachments,
   * the composer shows the kit's error notice saying they must be added again.
   * @return {WorkspaceComposerDraft | null} the draft, or `null` when nothing waits.
   */
  takeComposerDraft(): WorkspaceComposerDraft | null {
    const key = this.sendKey();
    const workspaceId = this.activeWorkspaceId() ?? '';
    const storedConversation = this.drafts.storedConversationId(key, workspaceId, this.draftContext());
    return this.drafts.takeComposerDraft(key, workspaceId, storedConversation);
  }

  /**
   * @description Keeps the text typed in the open conversation for a later page load
   * @summary Called by the chat as the composer changes, never when a stored text is merely shown.
   * The write waits for a short pause in typing; hiding the page writes it at once. An empty text
   * clears what was stored. A text from one conversation can never be stored in another because the
   * key is the conversation and its workspace.
   * @param {WorkspaceComposerDraft} draft - the open conversation's text and attachments; only the text is stored.
   * @return {void}
   */
  noteComposerDraft(draft: WorkspaceComposerDraft): void {
    const { workspaceId, storedConversation } = this.composerDraftScope();
    if (!workspaceId) return;
    if (this.workspaces.workspaceRemoved(workspaceId)) {
      this.drafts.forgetStoredDraft(workspaceId, storedConversation);
      return;
    }
    this.drafts.recordDraftText(workspaceId, storedConversation, draft.text, draft.command);
  }

  /**
   * Gives back a text that was not taken, to the conversation where it was written.
   * @summary The composer on screen shows it when that conversation is the open one; another one finds
   * it when it is opened. What was written there since stays.
   * @param {string} conversation - conversation of the text.
   * @param {WorkspaceComposerDraft} draft - the text and its files.
   */
  keepDraft(conversation: string, draft: WorkspaceComposerDraft): void {
    const shown = this.composer?.conversation() || this.sendKey();
    const composer = conversation === shown ? this.composer : null;
    if (composer) {
      const { text, attachments } = composer.read();
      if (!text && !attachments.length) {
        composer.show(draft);
        this.persistConversationDraft(conversation, draft.text, draft.command);
      }
    } else if (!this.drafts.hasComposerDraft(conversation)) {
      this.drafts.setComposerDraft(conversation, this.drafts.keptDraft(draft));
      this.persistConversationDraft(conversation, draft.text, draft.command);
    }
  }

  /** Workspace of a conversation, including the unstarted draft the registered composer shows. */
  private workspaceOfConversation(conversation: string): string {
    return this.drafts.workspaceOfConversation(conversation, this.draftContext());
  }

  /**
   * Conversation and storage scope of the registered composer, or of the open conversation when
   * none is registered. The composer's shown conversation is the key of its unsent draft, in
   * memory and in storage, even when the page has already selected another conversation.
   */
  private composerDraftScope(): { conversation: string; workspaceId: string; storedConversation: string } {
    const shown = this.composer?.conversation() ?? '';
    const conversation = shown || this.sendKey();
    const workspaceId = shown
      ? this.workspaceOfConversation(shown)
      : this.activeWorkspaceId() ?? this.workspaces.routeWorkspaceOrEmpty();
    return {
      conversation,
      workspaceId,
      storedConversation: this.drafts.storedConversationId(conversation, workspaceId, this.draftContext()),
    };
  }

  /** Persists a text given back to a conversation, open or not. */
  private persistConversationDraft(conversation: string, text: string, command?: string): void {
    this.drafts.persistConversationDraft(conversation, text, command, this.draftContext());
  }

  /**
   * Workspace of a conversation, also of one that is not in the list of sessions yet.
   * @param {string} sessionId - the conversation.
   * @returns {string | undefined} its workspace, or `undefined` when this page does not know it.
   */
  workspaceOf(sessionId: string): string | undefined {
    return this.workspaces.workspaceOf(sessionId);
  }

  /** Keeps what is written and not sent with the conversation the composer shows, before another one takes it. */
  private keepComposerDraft(): WorkspaceComposerDraft | null {
    if (!this.composer) return null;
    const { conversation, workspaceId, storedConversation } = this.composerDraftScope();
    const { text, attachments, command } = this.composer.read();
    return this.drafts.keepComposerDraft(conversation, workspaceId, storedConversation, {
      text,
      attachments,
      ...(command ? { command } : {}),
    });
  }

  /** Gives the open conversation without a message what was written in the one just left, after what already waits there. */
  private moveComposerDraft(
    draft: WorkspaceComposerDraft | null,
    chips: ReturnType<DcfHarnessComposerInsertService['readReferences']>
  ): void {
    const target = this.sendKey();
    const workspaceId = this.activeWorkspaceId() ?? '';
    const storedConversation = this.drafts.storedConversationId(target, workspaceId, this.draftContext());
    this.drafts.moveComposerDraft(target, workspaceId, storedConversation, draft, chips);
  }

  /**
   * Starts a fresh session, opens its tab and mirrors the new session id in the route query.
   * @summary The session has no message yet; its worktree choice is made when the first message
   * is sent, so `+` never creates a worktree by itself.
   */
  async newSession(): Promise<void> {
    const workspaceId = this.activeWorkspaceId();
    if (!workspaceId) return;
    const sessionId = freshSessionId();
    this.keepComposerDraft();
    this.drafts.markUntouched(sessionId);
    this.drafts.setHome(sessionId, workspaceId);
    this.activeSessionId.set(sessionId);
    this.markFreshConversation(sessionId);
    this.workspaces.addTab({ sessionId, title: '' });
    this.draftSessionId.set(null);
    this.chat.reset();
    this.clearQueueState(true);
    this.queuedSessionId = sessionId;
    this.contextReading.set(null);
    this.turnEvents.set([]);
    this.chat.configure({ sessionId });
    await this.pane.goTo(workspaceId, sessionId);
  }

  /**
   * Sends the chat message, or queues it while a turn is running or the conversation is being read.
   * @summary When idle and no session is active, adopts the chat's session id as the active
   * session, adds its tab and mirrors `?sessionId=` in the route before sending so a reload
   * reopens the conversation. A message sent while a turn runs is queued and persisted under
   * the session-scoped queue key. With `interrupt` it goes to the head of the queue and the turn is
   * stopped, so it is the next one sent. When the pane ended while a file went up, the message goes to
   * whoever shows the conversation now, or to its stored queue. The first message of a new conversation decides the
   * worktree: when the choice is on, its worktree is created and the session is born there with
   * the same draft, attachments, model, mode and queue.
   */
  async sendMessage(
    message: string,
    attachments: AgentChatStagedAttachment[] = [],
    interrupt = false
  ): Promise<void> {
    const { kind } = this.current();
    const key = this.sendKey();
    const requestAttachments = [...attachments];
    const choice = this.modelSelection();
    const targetWorkspace = this.activeWorkspaceId();
    const targetSession = this.activeSessionId() ?? this.chat.sessionId ?? null;
    const written = this.composer?.read();
    const clearWritten = (): void => {
      if (targetSession && written) this.clearSent(targetSession, targetWorkspace, message, written);
    };
    const busy = this.drafts.isSending(key) || this.chat.running() || kind === 'loading' || kind === 'following';
    // Behind what already waits, so the order is kept.
    if (busy || this.queued().length > 0) {
      let queuedAttachments = requestAttachments;
      if (
        requestAttachments.some((attachment) => !attachment.attachmentId) &&
        typeof this.chat.uploadAttachments === 'function'
      ) {
        try {
          queuedAttachments = await this.chat.uploadAttachments(requestAttachments);
        } catch (error) {
          this.chat.error.set(errorMessageOf(error));
          throw error;
        }
      }
      if (targetSession && this.chat.isSessionGone?.(targetSession)) {
        throw new AgentChatConversationGoneError();
      }
      const entry: WorkspaceQueuedMessage = {
        id: `queued:${++this.queuedSequence}`,
        text: message,
        attachments: queuedAttachments,
        ...(choice ? { modelSelection: choice } : {}),
      };
      const stillHere =
        !this.destroyed &&
        this.sendKey() === key &&
        (this.activeSessionId() ?? this.chat.sessionId ?? null) === targetSession &&
        this.activeWorkspaceId() === targetWorkspace;
      if (stillHere) this.enqueue(entry, interrupt);
      else if (targetSession) {
        this.handOver(targetSession, entry, interrupt);
        if (this.destroyed) clearWritten();
      }
      return;
    }
    if (this.newSessionIsolating()) {
      throw new Error(this.translate.instant('harness.workspace.composer.creatingWorktree'));
    }
    const send = this.drafts.beginSend(key);
    const initialWorkspace = this.activeWorkspaceId() ?? '';
    const initialStored = this.drafts.storedConversationId(key, initialWorkspace, this.draftContext());
    let held: WorkspaceComposerDraft | undefined;
    try {
      const fresh = this.freshConversation();
      if (fresh !== null) {
        const firstMessage = await this.prepareFirstMessage(fresh);
        if (firstMessage === "failed") {
          throw new Error(
            this.newSessionIsolationError() ?? this.translate.instant('harness.git.selector.error.worktreeUnavailable')
          );
        }
        if (firstMessage === "changed") throw this.conversationChanged();
        // Kept for a move that fails; the page of the worktree must not show a message that is leaving.
        held = this.drafts.composerDraftOf(fresh);
        this.drafts.deleteComposerDraft(fresh);
      }
      const workspaceId = this.activeWorkspaceId();
      const expected = fresh ?? this.conversationId();
      const conversation = await this.adoptSession();
      const left = (): boolean =>
        this.activeWorkspaceId() !== workspaceId ||
        (this.activeSessionId() ?? this.chat.sessionId ?? null) !== conversation ||
        (expected !== null && conversation !== expected);
      if (left()) throw this.conversationChanged();
      if (conversation && this.drafts.takeUntouched(conversation) && this.newSessionMode && !currentNewSessionCreator()) {
        this.selectApprovalMode(this.newSessionMode);
      }
      // Only a pending write delays the message.
      if (this.permissionWrite) await this.permissionWrite;
      if (left()) throw this.conversationChanged();
      const selection = choice;
      this.rememberModel(selection);
      const sentWorkspace = this.activeWorkspaceId() ?? initialWorkspace;
      const sentConversation = conversation ?? key;
      const sentStored = this.drafts.storedConversationId(sentConversation, sentWorkspace, this.draftContext());
      const sentRoom = !!this.activeSession()?.room;
      const tracked = this.chat.tracksSendOutcome === true;
      let outcome: { onStored?: () => void; onRefused?: (error?: unknown) => void } | undefined;
      if (tracked) {
        const pendingAfter = this.lastSeqOf(sentConversation);
        this.drafts.markPendingSend(sentWorkspace, sentStored, message, pendingAfter);
        outcome = {
          onStored: () => {
            this.drafts.settlePendingSend(sentWorkspace, sentStored, true);
            if (this.destroyed) {
              clearWritten();
              return;
            }
            this.drafts.deleteComposerDraft(key);
            this.drafts.deleteComposerDraft(sentConversation);
            if (sentWorkspace !== initialWorkspace || sentStored !== initialStored) {
              this.drafts.forgetStoredDraft(initialWorkspace, initialStored);
            }
          },
          onRefused: (error) => {
            this.drafts.settlePendingSend(sentWorkspace, sentStored, false);
            if (!sentRoom || error === undefined || !isRoomRefusal(error)) return;
            this.keepDraft(sentConversation, written ?? { text: message, attachments: requestAttachments });
            this.chat.error.set(refusalTextOf(error));
          },
        };
      }
      try {
        if (outcome) await this.chat.send(message, requestAttachments, [], selection, outcome);
        else await this.chat.send(message, requestAttachments, [], selection);
      } catch (error) {
        if (tracked) this.drafts.settlePendingSend(sentWorkspace, sentStored, false);
        throw error;
      }
      if (!tracked) {
        // A sent text never comes back, also when the composer did not report its clearing yet.
        this.drafts.forgetStoredDraft(initialWorkspace, initialStored);
        if (sentWorkspace !== initialWorkspace || sentStored !== initialStored) {
          this.drafts.forgetStoredDraft(sentWorkspace, sentStored);
        }
        this.drafts.deleteComposerDraft(key);
        this.drafts.deleteComposerDraft(sentConversation);
      }
    } catch (error) {
      if (held) this.drafts.setComposerDraft(key, held);
      throw error;
    } finally {
      this.drafts.endSend(key, send);
    }
  }

  /**
   * @description Puts one message in the queue of the open conversation
   * @summary It leaves at once when nothing runs. With `interrupt` it is the next one, and a running turn is stopped.
   * @param {WorkspaceQueuedMessage} entry - the message, its files already up.
   * @param {boolean} interrupt - whether it goes before what waits.
   * @return {void}
   */
  enqueue(entry: WorkspaceQueuedMessage, interrupt: boolean): void {
    const next = interrupt ? [entry, ...this.queued()] : [...this.queued(), entry];
    const sessionId = this.activeSessionId() ?? this.chat.sessionId ?? null;
    if (sessionId) this.queuedSessionId = sessionId;
    this.queued.set(next);
    this.persistQueue(sessionId, next);
    // The message is taken; the stop shows its own progress.
    if (interrupt && this.chat.running()) void this.chat.cancel();
    else this.flushQueued();
  }

  /** Gives one message to the pane that shows its conversation now, or to the stored queue when none does. */
  private handOver(sessionId: string, message: WorkspaceQueuedMessage, first: boolean): void {
    // Its number is of this service; the other one counts again.
    const entry = { ...message, id: `queued:${freshSessionId()}` };
    const live = this.workspaces.conversationOf(sessionId);
    if (live) {
      live.enqueue(entry, first);
      return;
    }
    const stored = loadQueue(this.queueStorage(), sessionId);
    this.persistQueue(sessionId, first ? [entry, ...stored] : [...stored, entry]);
  }

  /**
   * Takes a message that was sent out of the composer that shows its conversation now, or out of what is kept
   * for it, only while that still is what was sent: anything typed since stays.
   */
  private clearSent(sessionId: string, workspaceId: string | null, message: string, sent: WorkspaceComposerDraft): void {
    const text = sent.text.trim();
    // A message that did not come from the composer, as a retry, says nothing about what is written there.
    if (message !== text && !message.startsWith(`${text}\n\n`)) return;
    const same = (now: WorkspaceComposerDraft | undefined): boolean =>
      !!now &&
      now.text === sent.text &&
      now.attachments.length === sent.attachments.length &&
      now.attachments.every((entry, index) => {
        const was = sent.attachments[index]!;
        return entry.file ? entry.file === was.file : !!entry.attachmentId && entry.attachmentId === was.attachmentId;
      });
    const live = this.workspaces.conversationOf(sessionId);
    if (live?.composer) {
      if (!same(live.composer.read())) return;
      const empty: WorkspaceComposerDraft = { text: '', attachments: [] };
      live.composer.show(empty);
      live.noteComposerDraft(empty);
    } else if (same(this.drafts.composerDraftOf(sessionId))) {
      this.drafts.deleteComposerDraft(sessionId);
      if (workspaceId) this.drafts.forgetStoredDraft(workspaceId, sessionId);
    }
  }

  /** Conversation a send belongs to, also before it has a session. */
  private sendKey(): string {
    return this.conversationId() ?? this.chat.sessionId ?? '';
  }

  private conversationChanged(): Error {
    return new Error(this.translate.instant('harness.workspace.composer.conversationChanged'));
  }

  /**
   * Applies the worktree choice when the first message of a new conversation is sent.
   * @param {string} conversationId - fresh conversation this send belongs to.
   * @returns {"ready"} to send now, `"changed"` when the conversation or workspace moved while
   * waiting (draft kept, nothing sent), or `"failed"` after a refused worktree.
   */
  private async prepareFirstMessage(
    conversationId: string
  ): Promise<"ready" | "failed" | "changed"> {
    const fresh = conversationId;
    const workspaceId = this.activeWorkspaceId();
    if (!workspaceId) return "ready";
    const attempt: FirstMessage = { conversation: fresh };
    this.firstMessage = attempt;
    this.newSessionIsolating.set(true);
    this.newSessionIsolationError.set(null);
    const open = (): boolean => this.firstMessage === attempt && this.freshConversation() === fresh;
    const ready = (): "ready" => {
      this.endFirstMessage(attempt);
      this.clearFreshConversation(fresh);
      return "ready";
    };
    let provider: NewSessionIsolationProvider | null = null;
    let created: string | null = null;
    try {
      await this.ensureNewSessionIsolation(workspaceId, fresh);
      if (!open() || this.activeWorkspaceId() !== workspaceId) return "changed";
      if (!this.newSessionIsolationAvailable() || !this.newSessionIsolate()) return ready();
      provider = currentNewSessionIsolation();
      if (!provider) return ready();
      created = await provider.isolate(workspaceId);
      // The page keeps the conversation where it is and only takes note of the choice.
      if (created === workspaceId) return ready();
      if (
        !open() ||
        this.activeWorkspaceId() !== workspaceId ||
        !(await this.moveNewConversationToWorkspace(workspaceId, created, attempt))
      ) {
        this.undoMove(attempt);
        await this.discardIsolation(provider, created);
        return "changed";
      }
      return ready();
    } catch (error) {
      if (open()) {
        // Back before the discard: nobody stays in a workspace that is being removed.
        const from = attempt.move?.from;
        this.undoMove(attempt);
        if (from) {
          this.activeWorkspaceId.set(from);
          this.pane.workspaceChanged(from);
        }
      }
      if (created && provider) await this.discardIsolation(provider, created);
      if (!open()) return "changed";
      this.newSessionIsolationError.set(errorMessageOf(error));
      return "failed";
    } finally {
      this.endFirstMessage(attempt);
    }
  }

  /** Frees the composer when this first message is the one being prepared. */
  private endFirstMessage(attempt: FirstMessage): void {
    if (this.firstMessage !== attempt) return;
    this.firstMessage = null;
    this.newSessionIsolating.set(false);
  }

  /** Gives up the first message being prepared because its conversation was left; it is never sent. */
  private abandonFirstMessage(): void {
    const attempt = this.firstMessage;
    if (!attempt) return;
    this.endFirstMessage(attempt);
    this.drafts.abandonSend(attempt.conversation);
    this.undoMove(attempt);
  }

  /** Gives the conversation of a worktree move back to the workspace it came from. */
  private undoMove(attempt: FirstMessage): void {
    const move = attempt.move;
    attempt.move = undefined;
    if (move) {
      this.drafts.rollbackMove(attempt.conversation, move);
      const storedId = move.draft ? '' : attempt.conversation;
      this.drafts.migrateDraftScope(move.to, storedId, move.from, storedId);
    }
    if (!move?.draft) return;
    this.composerInsert.nameDraft(move.from, attempt.conversation);
  }

  /** Removes a worktree that isolate created when the conversation moved on, best effort. */
  private async discardIsolation(
    provider: NewSessionIsolationProvider,
    workspaceId: string
  ): Promise<void> {
    try {
      await provider.discard?.(workspaceId);
    } catch {
      // A cleanup that fails leaves the worktree for the user; the message stays the same.
    }
  }

  /**
   * @description Set the worktree choice of the open new conversation
   * @summary It holds for that conversation only; a new conversation starts again from the
   * `autoIsolate` setting. Ignored while no worktree choice applies.
   * @param {boolean} enabled - whether the first message creates a worktree.
   * @return {void}
   */
  setNewSessionIsolate(enabled: boolean): void {
    const fresh = this.freshConversation();
    if (!fresh || !this.newSessionIsolationAvailable()) return;
    this.drafts.rememberIsolationChoice(fresh, enabled);
    this.newSessionIsolate.set(enabled);
    this.newSessionIsolationError.set(null);
  }

  /** Marks a new conversation whose session has not started yet and resets its isolation state. */
  private markFreshConversation(conversationId: string): void {
    this.drafts.markUnstarted(conversationId);
    this.showFreshConversation(conversationId);
  }

  /** Ends the new-conversation state of one conversation and drops its isolation state. */
  private clearFreshConversation(conversationId: string): void {
    if (this.freshConversation() !== conversationId) return;
    this.drafts.forgetIsolationChoice(conversationId);
    this.drafts.clearUnstarted(conversationId);
    this.showFreshConversation(null);
  }

  /** Resets the isolation state for the conversation on screen, `null` for one that has started. */
  private showFreshConversation(conversationId: string | null): void {
    this.abandonFirstMessage();
    this.isolationSeq += 1;
    this.isolationLoadedFor = null;
    this.isolationLoad = null;
    this.freshConversation.set(conversationId);
    this.newSessionIsolationAvailable.set(false);
    this.newSessionIsolate.set(false);
    this.newSessionIsolationError.set(null);
  }

  /** Waits for the worktree choice of the open new conversation to be read. */
  private async ensureNewSessionIsolation(
    workspaceId: string,
    conversationId: string
  ): Promise<void> {
    if (this.isolationLoadedFor === conversationId) return;
    if (this.isolationLoad) {
      await this.isolationLoad;
      if (this.isolationLoadedFor === conversationId) return;
    }
    await this.loadNewSessionIsolation(workspaceId, conversationId);
  }

  /** Reads whether the worktree choice applies and its starting value for a new conversation. */
  private async loadNewSessionIsolation(
    workspaceId: string | null,
    conversationId: string | null
  ): Promise<void> {
    const seq = ++this.isolationSeq;
    this.isolationLoadedFor = null;
    if (!workspaceId || !conversationId || conversationId !== this.freshConversation()) {
      this.isolationLoad = null;
      this.newSessionIsolationAvailable.set(false);
      this.newSessionIsolate.set(false);
      return;
    }
    const provider = currentNewSessionIsolation();
    if (!provider) {
      this.isolationLoadedFor = conversationId;
      this.isolationLoad = null;
      this.newSessionIsolationAvailable.set(false);
      this.newSessionIsolate.set(false);
      return;
    }
    this.newSessionIsolationAvailable.set(false);
    const run = (async () => {
      try {
        const info = await provider.inspect(workspaceId);
        if (seq !== this.isolationSeq || conversationId !== this.freshConversation()) return;
        this.newSessionIsolationAvailable.set(info.available);
        const chosen = this.drafts.isolationChoice(conversationId);
        this.newSessionIsolate.set(
          info.available ? (chosen ?? info.defaultEnabled) : false
        );
      } catch {
        if (seq !== this.isolationSeq || conversationId !== this.freshConversation()) return;
        this.newSessionIsolationAvailable.set(false);
        this.newSessionIsolate.set(false);
      } finally {
        if (seq === this.isolationSeq) {
          this.isolationLoadedFor = conversationId;
          this.isolationLoad = null;
        }
      }
    })();
    this.isolationLoad = run;
    await run;
  }

  /**
   * Moves the open new conversation to the workspace of its fresh worktree.
   * @summary Keeps the draft id, what was written, attachments, the picked model, the approval
   * mode and the queue; only the active workspace and the route change, so the session is born in
   * the worktree when the transport creates it.
   */
  private async moveNewConversationToWorkspace(
    previousWorkspaceId: string,
    workspaceId: string,
    attempt: FirstMessage
  ): Promise<boolean> {
    const conversationId = attempt.conversation;
    const open = (): boolean =>
      this.firstMessage === attempt && this.freshConversation() === conversationId;
    this.keepPick();
    await this.workspaces.loadWorkspaces();
    if (!open() || this.activeWorkspaceId() !== previousWorkspaceId) return false;
    // A conversation with a tab of its own is not the draft of the workspace, which stays there.
    const draft = this.activeSessionId() === null;
    attempt.move = { from: previousWorkspaceId, to: workspaceId, draft };
    this.drafts.moveHome(conversationId, previousWorkspaceId, workspaceId, draft);
    // The navigation rebuilds the page, so whether the user works elsewhere is only known now.
    const mayFocus = this.composer?.mayFocus() ?? true;
    this.keepComposerDraft();
    const storedId = draft ? '' : conversationId;
    this.drafts.migrateDraftScope(previousWorkspaceId, storedId, workspaceId, storedId);
    this.activeWorkspaceId.set(workspaceId);
    this.pane.workspaceChanged(workspaceId);
    if (draft) {
      this.draftSessionId.set(conversationId);
      this.composerInsert.nameDraft(workspaceId, conversationId);
    }
    await this.pane.goTo(workspaceId, this.activeSessionId());
    const moved = open() && this.activeWorkspaceId() === workspaceId;
    if (moved && mayFocus) this.composerInsert.requestFocus();
    return moved;
  }

  /**
   * @description Adopt the chat's session id as the active session
   * @summary A first send or command dispatch in a new conversation sets the
   * active session id, opens its tab and mirrors `?sessionId=` in the route so
   * a reload reopens the conversation. An active session is kept as it is. Either way the
   * conversation has started, so a later message stays in its workspace.
   * @return {Promise<string | null>} the active session id, or `null` when none exists.
   */
  async adoptSession(): Promise<string | null> {
    const fresh = this.freshConversation();
    if (fresh !== null) this.clearFreshConversation(fresh);
    if (!this.activeSessionId()) {
      const sessionId = this.chat.sessionId;
      if (sessionId) {
        const workspaceId = this.activeWorkspaceId() ?? '';
        const previous = this.conversationId();
        this.drafts.migrateDraftScope(workspaceId, '', workspaceId, sessionId);
        this.drafts.moveFastChoice(previous ?? '', sessionId);
        this.activeSessionId.set(sessionId);
        this.endDraft(sessionId);
        this.queuedSessionId = sessionId;
        this.workspaces.addTab({ sessionId, title: '' });
        await this.pane.goTo(this.activeWorkspaceId(), sessionId);
      }
    }
    return this.activeSessionId() ?? this.chat.sessionId ?? null;
  }

  /**
   * @description Re-read the durable history and append a slash-command row
   * @summary Follows {@link DcfHarnessConversationService.appendActionTranscript}: the log
   * is re-read, the context reading and turn events are refreshed, and the
   * command rows not already rendered are appended to the live transcript
   * without a reload. A stale response or a running turn leaves it untouched.
   * @param {string} sessionId - session whose command just settled.
   * @return {Promise<void>}
   */
  async refreshCommandTranscript(sessionId?: string | null): Promise<void> {
    const id = sessionId ?? this.activeSessionId();
    if (!id) return;
    const seq = ++this.transcriptSeq;
    try {
      const events = await this.api.history(id);
      if (seq !== this.transcriptSeq || this.activeSessionId() !== id) return;
      const list = Array.isArray(events) ? events : [];
      this.applyContextReading(id, list);
      this.turnEvents.update((current) =>
        list.reduce((merged, event) => mergeTurnEvent(merged, event), current)
      );
      void this.refreshGoal(id);
      const sdk = this.chat.transcript();
      if (sdk && !this.chat.running()) {
        sdk.messages = mergeCommandTranscript(list, sdk.messages);
      }
    } catch {
      // The command row still renders when the session is reopened.
    }
  }

  /**
   * Roll back the session to one of its messages through the rewind plugin.
   * @summary Reads the session log and retracts the first user message stored after `messageId`: the
   * log may hold turns that this screen does not show (a failed turn that was retried, a turn sent
   * from another tab). Then calls `POST /sessions/:id/rewind`, reads the child, puts the
   * returned child in the tab of the archived source and opens it as active (mirroring `?sessionId=`
   * in the route), so the conversation continues in the same tab.
   * @param {string} sessionId - source session id.
   * @param {string} messageId - durable id of the last message to keep.
   * @return {Promise<string | null>} the child session id, or `null` on failure.
   */
  async rollbackToMessage(
    sessionId: string,
    messageId: string
  ): Promise<string | null> {
    if (!sessionId || !messageId) return null;
    try {
      const retractedUserMessageId = nextUserMessageId(await this.api.history(sessionId), messageId);
      if (!retractedUserMessageId) {
        this.chat.error.set(this.translate.instant('harness.workspace.chat.error.rollback_unavailable'));
        return null;
      }
      const result = await this.api.rewindSession(sessionId, { retractedUserMessageId });
      const childId = result?.childSessionId;
      if (!childId) return null;
      // The source is archived by the rewind: its panel tabs close and end what they run.
      forgetRightPanelSession(sessionId);
      await this.workspaces.knowSession(childId);
      this.workspaces.replaceTab(sessionId, childId);
      await this.openSession(
        childId,
        result.child?.title,
        result.child?.workspaceId ?? this.activeWorkspaceId()
      );
      return childId;
    } catch (error) {
      this.chat.error.set(errorMessageOf(error));
      return null;
    }
  }

  /** Marks a conversation as read when it is opened; a refusal or an absent call is silent. */
  private markSessionRead(sessionId: string): void {
    const mark = (this.api as { markSessionRead?: (id: string) => Promise<unknown> }).markSessionRead;
    if (typeof mark !== 'function') return;
    // The mark is a convenience: opening never waits for it and its refusal changes nothing on screen.
    void Promise.resolve()
      .then(() => mark.call(this.api, sessionId))
      .catch(() => undefined);
  }

  /**
   * Fork the session at a durable message through `POST /sessions/:id/fork`.
   * @summary Reads the child, so it has its title and scope, and opens the
   * returned child as active in its own tab (mirroring `?sessionId=` in the route); the source
   * keeps its tab and stays listed.
   * @param {string} sessionId - source session id.
   * @param {string} messageId - durable message event id to fork at.
   * @return {Promise<string | null>} the child session id, or `null` on failure.
   */
  async forkFromMessage(
    sessionId: string,
    messageId: string
  ): Promise<string | null> {
    if (!sessionId || !messageId) return null;
    try {
      const result = await this.api.forkSession(sessionId, { messageId });
      const childId = result?.sessionId;
      if (!childId) return null;
      await this.workspaces.knowSession(childId);
      await this.openSession(childId, undefined, this.activeWorkspaceId());
      return childId;
    } catch (error) {
      this.chat.error.set(errorMessageOf(error));
      return null;
    }
  }

  /** Starts the next queued message once the chat is idle, updating the stored queue. */
  private flushQueued(): void {
    // A pane that ended leaves its queue to whoever opens the conversation.
    if (this.destroyed) return;
    const { kind } = this.current();
    if (this.drafts.isSending(this.sendKey()) || this.chat.running() || kind === 'loading' || kind === 'following') return;
    const current = [...this.queued()];
    if (!current.length) return;
    const sessionId = this.queuedSessionId ?? this.activeSessionId();
    while (current.length > 0) {
      const next = current[0]!;
      const attachments = next.attachments.filter(queuedAttachmentUsable);
      const lost = attachments.length !== next.attachments.length;
      if (lost) {
        this.chat.error.set(
          this.translate.instant('harness.workspace.composer.queueAttachmentsUnavailable')
        );
        if (this.recoverLostQueuedMessage(sessionId, next)) {
          current.shift();
          this.queued.set(current);
          this.persistQueue(sessionId, current);
          return;
        }
        if (!next.text.trim() && attachments.length === 0) {
          current.shift();
          this.queued.set(current);
          this.persistQueue(sessionId, current);
          continue;
        }
        this.queued.set(current);
        this.persistQueue(sessionId, current);
        return;
      }
      current.shift();
      if (!next.text.trim() && attachments.length === 0) {
        continue;
      }
      this.queued.set(current);
      this.persistQueue(sessionId, current);
      const selection = next.modelSelection ?? this.modelSelection();
      this.rememberModel(selection);
      const refusedRoom = (error: unknown): boolean => {
        if (!this.activeSession()?.room || error === undefined || !isRoomRefusal(error)) return false;
        this.keepDraft(sessionId ?? this.sendKey(), { text: next.text, attachments });
        this.chat.error.set(refusalTextOf(error));
        return true;
      };
      const outcome =
        this.chat.tracksSendOutcome === true ? { onRefused: (error?: unknown) => void refusedRoom(error) } : undefined;
      const sending = outcome
        ? this.chat.send(next.text, attachments, [], selection, outcome)
        : this.chat.send(next.text, attachments, [], selection);
      void sending.catch((error) => {
        // The message stays queued for another try; the reason is shown.
        const kept = { ...next, attachments };
        if (this.destroyed) {
          if (sessionId) this.handOver(sessionId, kept, true);
          return;
        }
        if (refusedRoom(error)) return;
        this.queued.update((queued) => [kept, ...queued.filter((entry) => entry.id !== next.id)]);
        this.persistQueue(sessionId, this.queued());
        this.chat.error.set(errorMessageOf(error));
      });
      return;
    }
    this.queued.set(current);
    this.persistQueue(sessionId, current);
  }

  /**
   * Moves the text of an old queued message whose attachment bytes were lost into
   * the composer, marked by the visible attachment-loss error, so it is never
   * sent alone without the user deciding.
   */
  private recoverLostQueuedMessage(
    sessionId: string | null,
    entry: WorkspaceQueuedMessage
  ): boolean {
    const text = entry.text;
    if (!text.trim() || !sessionId) return false;
    if (this.composer && this.composer.conversation() === sessionId) {
      const current = this.composer.read();
      const merged: WorkspaceComposerDraft = {
        text: current.text.trim() ? `${current.text}\n\n${text}` : text,
        attachments: current.attachments,
      };
      this.composer.show(merged);
      this.persistConversationDraft(sessionId, merged.text);
      return true;
    }
    const existing = this.drafts.composerDraftOf(sessionId);
    if (existing) {
      const merged: WorkspaceComposerDraft = {
        ...existing,
        text: existing.text.trim() ? `${existing.text}\n\n${text}` : text,
      };
      this.drafts.setComposerDraft(sessionId, merged);
      this.persistConversationDraft(sessionId, merged.text, merged.command);
      return true;
    }
    if (this.sendKey() === sessionId) {
      const draft: WorkspaceComposerDraft = { text, attachments: [] };
      this.drafts.setComposerDraft(sessionId, draft);
      this.persistConversationDraft(sessionId, text);
      return true;
    }
    return false;
  }

  private async openSessionInternal(
    sessionId: string,
    title: string | undefined,
    workspaceId: string | null | undefined,
    navigate: boolean
  ): Promise<void> {
    // Without a workspace, the one of the conversation decides where it opens.
    if (!workspaceId) await this.workspaces.knowSession(sessionId);
    const known = this.workspaces.sessions().find((session) => session.sessionId === sessionId);
    const resolvedTitle = title ?? known?.title ?? '';
    const resolvedWorkspace = workspaceId ?? this.workspaceOf(sessionId) ?? this.activeWorkspaceId();
    const current = this.activeWorkspaceId();
    if (current && resolvedWorkspace && resolvedWorkspace !== current) {
      if (!(await mayLeaveRightPanelWorkspace())) return;
    }
    const changed = this.activeSessionId() !== sessionId;
    if (changed) this.keepComposerDraft();
    if (resolvedWorkspace) {
      this.activeWorkspaceId.set(resolvedWorkspace);
      this.pane.workspaceChanged(resolvedWorkspace);
    }
    this.markSessionRead(sessionId);
    this.activeSessionId.set(sessionId);
    this.draftSessionId.set(null);
    const fresh = this.drafts.hasUnstarted(sessionId) ? sessionId : null;
    if (this.freshConversation() !== fresh) this.showFreshConversation(fresh);
    this.workspaces.addTab({ sessionId, title: resolvedTitle });
    if (changed) {
      this.chat.reset();
      this.restoreQueue(sessionId);
      this.turnEvents.set([]);
      this.chat.configure({ sessionId });
      await this.loadTranscript(sessionId);
    }
    // Another session may have been opened while this one was read.
    const looked = changed ? this.lookAfterLoad(sessionId) : undefined;
    if (navigate && this.activeSessionId() === sessionId) {
      await this.pane.goTo(this.activeWorkspaceId(), sessionId);
    }
    await looked;
  }

  /**
   * @description Applies the workspace and session of the address already read
   * @summary Called by the page service after the route checks; it never writes the address.
   * @param {string} workspaceId - workspace of the route.
   * @param {string | null} sessionId - session of the route, or `null`.
   * @return {Promise<void>}
   */
  async applyRoute(workspaceId: string, sessionId: string | null): Promise<void> {
    if (this.activeWorkspaceId() !== workspaceId) {
      this.keepComposerDraft();
      this.activeWorkspaceId.set(workspaceId);
      this.pane.workspaceChanged(workspaceId);
      this.activeSessionId.set(null);
      this.chat.reset();
      if (!sessionId) this.startDraft(workspaceId);
      this.clearQueueState(true);
      this.contextReading.set(null);
      this.turnEvents.set([]);
    }
    if (sessionId) {
      if (sessionId !== this.activeSessionId()) {
        await this.openSessionInternal(sessionId, undefined, workspaceId, false);
      }
    } else if (this.activeSessionId()) {
      this.keepComposerDraft();
      this.activeSessionId.set(null);
      this.chat.reset();
      this.startDraft(workspaceId);
      this.clearQueueState(true);
      this.contextReading.set(null);
      this.turnEvents.set([]);
    }
  }

  /** Forgets the open conversation state; callers clear the rest of the screen they leave. */
  private leaveOpenConversation(clearStoredQueue: boolean): void {
    this.abandonFirstMessage();
    this.activeSessionId.set(null);
    this.draftSessionId.set(null);
    this.chat.reset();
    this.clearQueueState(clearStoredQueue);
    this.contextReading.set(null);
    this.turnEvents.set([]);
  }

  /** Leaves the open workspace for Home: clears the open conversation and its workspace. */
  leaveWorkspace(): void {
    this.leaveOpenConversation(true);
    this.activeWorkspaceId.set(null);
    this.pane.workspaceChanged(null);
  }

  /**
   * @description Last durable order the page has of a conversation
   * @param {string} sessionId - conversation the caller is about to follow.
   * @return {number} the largest integer `seq` of its log on screen, or `-1` when it has none.
   */
  lastSeqOf(sessionId: string): number {
    if (sessionId !== this.activeSessionId()) return -1;
    let last = -1;
    for (const event of this.turnEvents()) {
      if (Number.isInteger(event.seq) && event.seq > last) last = event.seq;
    }
    return last;
  }

  /**
   * Folds one live SSE frame of the active session into the turn log.
   * @summary Only durable `session/event` frames are folded, deduplicated by sequence, so durable-only
   * events (`context/latest-reminder`, `skills/catalog-update`, ...) render live exactly as reopened.
   * The user message of a followed turn goes on screen from here when the transcript did not have it yet.
   * @param {WorkspaceLiveFrame} frame - SSE frame (`kind`, `channel`, `sessionId`, `data`).
   */
  recordLiveFrame(frame: WorkspaceLiveFrame): void {
    const sessionId = this.activeSessionId();
    const state = this.current();
    const event = durableEventFromFrame(frame);
    if (!event || event.sessionId !== sessionId) return;
    this.workspaces.markShown(event.sessionId);
    this.turnEvents.update((events) => mergeTurnEvent(events, event));
    if (event.type === 'goal/change' || event.type === 'turn/end') {
      void this.refreshGoal(sessionId);
    }
    if (event.type.startsWith('interaction/') || event.type.startsWith('terminal/')) {
      void this.refreshPendingApprovals();
    }
    if (state.kind !== 'following' || state.ended) return;
    const turnId = eventTurnId(event);
    if (event.type === 'turn/start' && state.startSeq === undefined) {
      state.startSeq = event.seq;
      state.turnId = turnId;
    }
    if (event.type === 'turn/end' && (!turnId || !state.turnId || turnId === state.turnId)) state.ended = true;
    if (event.type === 'user/message') this.showFollowedInput(event, state.messageId);
  }

  /** The state of the open conversation: one of another session, still on its way, does not count. */
  private current(): ConversationState {
    const state = this.conversation();
    return state.kind === 'idle' || state.sessionId === this.activeSessionId() ? state : IDLE;
  }

  /** The chat stopped: after a turn of this conversation, or because another one was left. */
  private chatStopped(state: ConversationState): void {
    const sessionId = this.activeSessionId();
    if (state.kind === 'following') {
      // A wait that was stopped or refused, before any turn, is not taken up again.
      void this.look(sessionId, { left: state.startSeq, gaveUp: state.startSeq === undefined, behind: state.behind });
    } else if (state.kind === 'answering') {
      void this.look(sessionId, { left: this.ownTurnStart() });
    } else if (state.kind === 'loading' ? state.shown : this.turnEvents().length > 0) {
      void this.look(sessionId);
    }
  }

  /** Sequence of the `turn/start` of the last message this page sent, when it is known. */
  private ownTurnStart(): number | undefined {
    const sent = this.chat.transcript()?.messages.filter(({ role }) => role === 'user').at(-1);
    if (!sent) return undefined;
    const start = this.turnEvents().find((event) => event.type === 'turn/start' && isMessage(sent, String(event.payload['inputId'])));
    return start?.seq;
  }

  /** A connection of the followed turn opens; after a drop, the server may be another one that does not run it. */
  followedStreamOpens(sessionId: string): void {
    const state = this.current();
    if (state.kind !== 'following' || state.sessionId !== sessionId) return;
    state.opens += 1;
    if (state.opens > 1) void this.checkFollowed();
  }

  /**
   * Asks for a followed turn that no event may ever end: an accepted message that fails before its turn, or a
   * turn behind a later one, which a stopped server may have cut.
   */
  private pollFollowed(): void {
    const state = this.current();
    if (state.kind !== 'following' || state.ended) return;
    const { startSeq } = state;
    if (!this.chat.running()) this.chatStopped(state);
    else if (startSeq === undefined || this.turnEvents().some(({ type, seq }) => type === 'turn/start' && seq > startSeq)) {
      void this.checkFollowed();
    }
  }

  /** Leaves the followed turn when the server says that nothing runs or waits, and shows what the log has. */
  private async checkFollowed(): Promise<void> {
    const state = this.current();
    if (state.kind !== 'following' || state.ended) return;
    const session = await this.sessionNow(state.sessionId);
    if (!session || session.running || session.pendingMessages.length) return;
    if (this.current() !== state || state.ended) return;
    this.chat.detach();
    await this.showTranscript(state.sessionId);
  }

  /** What the session does now, or `null` when the server does not tell. */
  private async sessionNow(sessionId: string): Promise<SessionActivity | null> {
    if (this.destroyed) return null;
    try {
      const session = await this.workspaces.readSession(sessionId);
      if (this.destroyed) return null;
      const { running, pendingMessages, title } = session;
      // The tab of a conversation opened by its address takes the title the session answers.
      if (typeof title === 'string' && title && this.workspaces.openTabs().some((tab) => tab.sessionId === sessionId)) {
        this.workspaces.addTab({ sessionId, title });
      }
      return typeof running === 'boolean' ? { running, pendingMessages: pendingMessages ?? [] } : null;
    } catch {
      return null;
    }
  }

  /**
   * Looks at what the server has for the conversation on screen, and does the {@link nextStep}: a turn of another
   * tab, of a GenUI action, or of a message accepted before the session was left. With none, the queue goes on.
   * @summary The one way back to `idle`. It can begin at any moment the log is on screen, and a later look
   * replaces an earlier one, so whoever learns that a turn may have begun calls it.
   * @param {string | null} sessionId - the open session.
   * @param {object} [turn] - the turn that just ended, when one did: its `turn/start`, whether the page
   * stopped waiting for it, and the turns drawn behind it as interrupted.
   */
  private async look(sessionId: string | null, turn?: { left?: number; gaveUp?: boolean; behind?: readonly number[] }): Promise<void> {
    if (this.destroyed) return;
    const state: ConversationState = { kind: 'loading', sessionId, shown: true };
    this.conversation.set(state);
    // In this order: a message that is no longer pending has its turn in the log.
    const session = sessionId ? await this.sessionNow(sessionId) : null;
    const events = await this.refreshContextReading();
    // The queue may go on now: a mode being written applies to it.
    if (this.permissionWrite) await this.permissionWrite;
    if (this.destroyed || this.current() !== state) return;
    this.conversation.set(IDLE);
    if (this.chat.running() || this.genuiFollower) return;
    const known = this.turnEvents();
    const step = sessionId && !turn?.gaveUp ? nextStep(events, known, session, turn?.left, turn?.behind) : 'idle';
    if (sessionId && step === 'load') await this.showTranscript(sessionId);
    else if (sessionId && step === 'follow') this.followTurn(sessionId, known.at(-1)?.seq ?? -1, undefined, waitingMessage(session?.pendingMessages ?? [], known));
    else if (turn) this.flushQueued();
    else if (sessionId) this.flushAfterLoad(sessionId);
  }

  /** Shows the turn that another tab, a goal or a schedule began in the open conversation, so it can be stopped here. */
  turnBeganElsewhere(sessionId: string | null): void {
    if (!sessionId || sessionId !== this.activeSessionId()) return;
    const state = this.current();
    // A look on its way may have read too early; the one that ends a load comes after this.
    if (state.kind !== 'idle' && !(state.kind === 'loading' && state.shown)) return;
    if (!this.chat.running() && !this.drafts.isSending(sessionId)) void this.look(sessionId);
  }

  /** Puts the user message of the followed turn before its answer, once. */
  private showFollowedInput(event: HarnessSessionEvent, answerId: string): void {
    const sdk = this.chat.transcript();
    const [message] = sessionTranscript([event]).messages;
    if (!sdk || !message || sdk.messages.some((entry) => isMessage(entry, message.id))) return;
    const answer = sdk.messages.findIndex((entry) => entry.id === answerId);
    const at = answer < 0 ? sdk.messages.length : answer;
    sdk.messages = [...sdk.messages.slice(0, at), message, ...sdk.messages.slice(at)];
  }

  /**
   * Shows live a turn that this page did not start, as one it sent: running, with Stop and the queue. When the
   * turn has not begun, it is the next one.
   * @param {string} sessionId - the open session.
   * @param {number} after - sequence of the event before the turn.
   * @param {HarnessSessionEvent} [start] - its `turn/start`, when it began.
   * @param {string} [waits] - the accepted message whose turn is next, so that Stop can name it.
   */
  private followTurn(sessionId: string, after: number, start?: HarnessSessionEvent, waits?: string): void {
    if (this.destroyed) return;
    after = Math.floor(after);
    const runId = `harness:${sessionId}:after:${after}`;
    this.conversation.set({
      kind: 'following',
      sessionId,
      messageId: `${runId}:assistant`,
      opens: 0,
      ...(start ? { startSeq: start.seq, turnId: eventTurnId(start) } : {}),
      behind: openTurns(this.turnEvents()).map(({ seq }) => seq).filter((seq) => seq !== start?.seq),
      ended: false,
    });
    void this.chat.replay({
      runId,
      eventsUrl: `/events/stream?sessionId=${encodeURIComponent(sessionId)}&after=${after}${waits && !start ? `&waits=${encodeURIComponent(waits)}` : ''}`,
    });
  }

  private async loadBranch(workspaceId: string | null): Promise<void> {
    const seq = ++this.branchSeq;
    this.branch.set(null);
    if (!workspaceId) return;
    try {
      const result = await this.api.branch(workspaceId);
      if (seq !== this.branchSeq || this.activeWorkspaceId() !== workspaceId) return;
      const value = result && typeof result.branch === 'string' && result.branch.length > 0 ? result.branch : null;
      this.branch.set(value);
    } catch {
      if (seq === this.branchSeq && this.activeWorkspaceId() === workspaceId) this.branch.set(null);
    }
  }

  /**
   * Gives the empty conversation of a workspace its id and configures the chat with it, so the
   * first message is sent under the id the panel already works with. Nothing is saved.
   */
  private startDraft(workspaceId: string): void {
    this.abandonFirstMessage();
    if (!this.pane.mayHoldDraft()) {
      // Another pane always has a conversation with an id, never the draft of the workspace.
      const sessionId = freshSessionId();
      this.drafts.markUntouched(sessionId);
      this.drafts.setHome(sessionId, workspaceId);
      this.activeSessionId.set(sessionId);
      this.markFreshConversation(sessionId);
      this.draftSessionId.set(null);
      this.workspaces.addTab({ sessionId, title: '' });
      this.chat.configure({ sessionId });
      return;
    }
    const sessionId = this.drafts.startDraft(workspaceId);
    this.draftSessionId.set(sessionId);
    this.markFreshConversation(sessionId);
    // The composer files what is written for the unstarted conversation under the same id.
    this.composerInsert.nameDraft(workspaceId, sessionId);
    this.chat.configure({ sessionId });
  }

  /**
   * @description Keeps what this pane holds before the pane rests or closes
   * @summary The unsent text of the registered composer is written; the stored queue and draft
   * stay where they are for the next open. Called by {@link DcfHarnessPanesService}.
   * @return {void}
   */
  suspend(): void {
    this.keepComposerDraft();
    this.drafts.flushDraftWrites();
  }

  /** The conversation that had this draft id is saved now. */
  private endDraft(sessionId: string): void {
    this.draftSessionId.set(null);
    this.drafts.endDraft(sessionId);
  }

  private async refreshContextReading(): Promise<HarnessSessionEvent[]> {
    if (this.destroyed) return [];
    const sessionId = this.activeSessionId();
    if (!sessionId) {
      this.contextReading.set(null);
      return [];
    }
    try {
      const events = await this.api.history(sessionId);
      if (this.destroyed || this.activeSessionId() !== sessionId || !Array.isArray(events)) return [];
      this.applyContextReading(sessionId, events);
      return events;
    } catch {
      // Keep the last known reading when the refresh fails.
      return [];
    }
  }

  private applyContextReading(sessionId: string, events: unknown[]): void {
    try {
      const model =
        this.activeSession()?.model ??
        this.workspaces.sessions().find((session) => session.sessionId === sessionId)?.model;
      const { pressure } = projectSessionEvents(events as never, {
        sessionId,
        ...(model ? { model } : {}),
      });
      const contextWindow = typeof pressure.contextWindow === 'number' ? pressure.contextWindow : 0;
      if (contextWindow <= 0) {
        this.contextReading.set(null);
        return;
      }
      const used = typeof pressure.pressureTokens === 'number' ? pressure.pressureTokens : 0;
      this.contextReading.set({ used, window: contextWindow });
    } catch {
      this.contextReading.set(null);
    }
  }

  /** Loads the transcript, then looks at what happened meanwhile. */
  private async showTranscript(sessionId: string): Promise<void> {
    await this.loadTranscript(sessionId);
    await this.lookAfterLoad(sessionId);
  }

  /** The look that ends a load, unless the load found a turn to follow or another one took its place. */
  private async lookAfterLoad(sessionId: string): Promise<void> {
    const state = this.current();
    if (state.kind === 'loading' && state.shown && state.sessionId === sessionId) await this.look(sessionId);
  }

  /**
   * Reads the log of the open session, and follows its turn when the server runs one or has one to run.
   * @summary The answer is joined with what is already known, so a late one takes nothing off the screen. An
   * open turn is treated as running when `pendingMessages` names its input, even if the server reports
   * `running: false`: the accepted message is still pending settlement.
   */
  private async loadTranscript(sessionId: string): Promise<void> {
    if (this.destroyed) return;
    // A row being appended was read for the transcript this one replaces.
    this.transcriptSeq += 1;
    const state: ConversationState = { kind: 'loading', sessionId, shown: false };
    this.conversation.set(state);
    const readLog = async (): Promise<HarnessSessionEvent[]> => {
      if (this.destroyed) return [];
      const events = await this.api.history(sessionId);
      return joinLog(Array.isArray(events) ? events : [], this.turnEvents());
    };
    let start: HarnessSessionEvent | undefined;
    let awaited: string | undefined;
    let failure: unknown;
    try {
      let [session, log] = await Promise.all([this.sessionNow(sessionId), readLog()]);
      if (this.destroyed) return;
      let cut = cutTurn(log, session);
      const open = openTurnStart(log);
      if (open && (cut || isBehind(open, log))) {
        // The turn can have begun or ended between the two reads: the log read after the answer tells.
        session = await this.sessionNow(sessionId);
        log = await readLog();
        cut = cutTurn(log, session);
        if (cut?.seq !== open.seq) cut = undefined;
      }
      const workspaceId = this.activeWorkspaceId();
      if (workspaceId) {
        const storedConversation = this.drafts.storedConversationId(sessionId, workspaceId, this.draftContext());
        const pending = this.drafts.pendingSend(workspaceId, storedConversation);
        if (pending) {
          const after = this.drafts.pendingSendAfter(workspaceId, storedConversation);
          const accepted = log.some(
            (event) =>
              event.type === 'user/message' &&
              userMessageText(event).trim() === pending.trim() &&
              (after < 0 || (typeof event.seq === 'number' && event.seq > after))
          );
          this.drafts.settlePendingSend(workspaceId, storedConversation, accepted);
        }
      }
      if (this.conversation() !== state) return;
      if (this.current() === state) {
        const list = endSettledTurns(log, !cut);
        this.applyContextReading(sessionId, list);
        this.turnEvents.set(list);
        start = cut ? undefined : openTurnStart(list);
        awaited = start ? undefined : waitingMessage(session?.pendingMessages ?? [], list);
        const sdk = this.chat.transcript();
        if (sdk && !this.chat.running()) {
          sdk.messages = sessionTranscript(withoutAnswerOf(list, start), start).messages;
        } else {
          start = undefined;
          awaited = undefined;
        }
      }
    } catch (error) {
      failure = error;
    }
    if (this.conversation() !== state) return;
    if (this.current() !== state) {
      this.conversation.set(IDLE);
      return;
    }
    if (start || awaited) {
      this.followTurn(sessionId, start ? start.seq - 1 : (this.turnEvents().at(-1)?.seq ?? -1), start, awaited);
      return;
    }
    if (failure === undefined) {
      this.conversation.set({ kind: 'loading', sessionId, shown: true });
      return;
    }
    this.conversation.set(IDLE);
    if (this.workspaces.shownByServer(sessionId)) {
      this.chat.error.set(errorMessageOf(failure));
    }
    this.flushAfterLoad(sessionId);
  }
}


/** Statuses with which the server refuses a message of a room: empty room, paused agent, limited device or gone agent. */
const ROOM_REFUSAL_STATUSES = new Set([400, 403, 404, 409]);

/** Whether the server refused a message of a room. */
function isRoomRefusal(error: unknown): boolean {
  const record = error as { code?: unknown; status?: unknown } | null;
  const status =
    typeof record?.code === 'number'
      ? record.code
      : typeof record?.status === 'number'
        ? record.status
        : null;
  return status !== null && ROOM_REFUSAL_STATUSES.has(status);
}

/** Text of the server out of a refusal, without the client wrapper and the error code it appends. */
function refusalTextOf(error: unknown): string {
  const message = errorMessageOf(error);
  const wrapped = /^Harness REST [A-Z]+ \S+ failed: ([\s\S]*) \(HTTP \d+\)$/.exec(message);
  const text = wrapped ? wrapped[1] : message;
  return text.replace(/\s+\([A-Za-z][A-Za-z0-9]*Error\)$/, '') || message;
}
