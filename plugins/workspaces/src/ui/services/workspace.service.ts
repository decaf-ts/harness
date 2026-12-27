/**
 * @module harness-workspaces/ui/services/workspace.service
 * @description Shared state of the Workspace page slots.
 * @summary Holds the workspace/session lists, the active workspace and session, the open tabs, the
 * inspector visibility, the curated model/effort selection and the approval mode. Slot components
 * inject it instead of receiving inputs from each other. Chat state stays with the running chat,
 * reached through {@link HARNESS_CHAT_ENGINE}; selecting a session resets and configures it and loads the durable
 * transcript through {@link HarnessWorkspaceApi.history}.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import type { WorkspaceApprovalMode, WorkspaceComposer, WorkspaceComposerDraft } from '@decaf-ts/harness-chat/ui/shell';
import type { HarnessWorkspacePage } from '@decaf-ts/harness-core/ui/common';
import { AgentChatConversationGoneError, HARNESS_CHAT_ENGINE } from '@decaf-ts/harness-chat/ui/shell';
import { DcfHarnessComposerInsertService } from '@decaf-ts/harness-core/ui/common';
import { GenuiActionEvents } from '@decaf-ts/harness-core/ui/common';
import { forgetRightPanelSession, mayLeaveRightPanelWorkspace } from '@decaf-ts/harness-side-panel/ui/registry';
import { currentNewSessionIsolation, newSessionIsolationProvider } from '@decaf-ts/harness-core/ui/common';
import type { NewSessionIsolationProvider } from '@decaf-ts/harness-core/ui/common';
import type { GenuiActionNotification } from '@decaf-ts/harness-core/ui/common';
import type {
  AgentChatModel,
  AgentChatModelFavorite,
  AgentChatModelReasoning,
  AgentChatModelSelection,
  AgentChatStagedAttachment,
} from '@decaf-ts/harness-chat/shared';
import { HarnessError, UPDATES_LIMITS, eventTurnId, projectSessionEvents, projectSessionTurns } from '@decaf-ts/harness/shared';
import type { GoalRef, GoalView, ILastUsedModels, IModelRoute, LlmProviderDescriptor, SessionEvent, SessionTurnProjection } from '@decaf-ts/harness/shared';
import { filter } from 'rxjs';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import type { TerminalInteractionSnapshot, TerminalQuestionResult } from '@decaf-ts/for-angular/terminal';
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
import { durableEventFromFrame, mergeTurnEvent } from '@decaf-ts/harness-core/ui/common';
import type { WorkspaceLiveFrame } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_API } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_WORKSPACE_NOTICES } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_SESSION_FOLLOWER } from '@decaf-ts/harness-core/ui/common';
import type { WorkspaceSessionFollowerHandle } from '@decaf-ts/harness-core/ui/common';
import { HARNESS_PROVIDERS_API } from '@decaf-ts/harness-core/ui/common';
import { modelKey } from '@decaf-ts/harness-chat/shared';
import { findModel, modelOfProvider, startingModel } from '../helpers/model-choice';
import { isNotFoundError } from '../helpers/workspace-activity-model';
import type { WorkspaceApprovalAccess, WorkspaceApprovalSecret, HarnessSession, HarnessSessionEvent, WorkspaceSummary } from '@decaf-ts/harness-core/ui/common';
import { clearQueue, loadQueue, queuedAttachmentUsable, saveQueue } from '../helpers/workspace-queue-state';
import { clearFastMode, hasFastModeChoice, loadFastModeChoice, moveFastMode, saveFastMode } from '../helpers/workspace-fast-state';
import type { WorkspaceQueuedMessage } from '../helpers/workspace-queue-state';
import {
  WORKSPACE_DRAFT_STORAGE_PREFIX,
  clearConversationDrafts,
  clearDraft,
  clearWorkspaceDrafts,
  clearDraftAttachmentsMark,
  joinDrafts,
  loadStoredDraft,
  markDraftAttachmentsUnloaded,
  markDraftPendingSent,
  moveDraft,
  pendingDraftMessage,
  saveDraft,
  settleDraftPendingSent,
  takeDraftAttachmentsUnloaded,
  workspaceDraftStorageKey,
} from '../helpers/workspace-draft-state';
import type { WorkspaceDraftStorage } from '../helpers/workspace-draft-state';
export type { WorkspaceLiveFrame } from '@decaf-ts/harness-core/ui/common';
export type { WorkspaceQueuedMessage };

export type { WorkspaceSummary };

/** One open session tab of the Workspace page. */
export interface WorkspaceTab {
  sessionId: string;
  title: string;
}


/** Per-session auto-compact thresholds offered by the model panel. */
export type WorkspaceAutoCompact = 'auto' | '200k' | '1m';

/** Quiet polling interval for pending terminal approval interactions of the active session. */
const APPROVAL_POLL_INTERVAL_MS = 1500;

/** Longest denial reason `POST /approvals/:id` accepts; a longer one is refused whole. */
const APPROVAL_REASON_MAX_CHARS = 512;

/** Short delay letting restored queued bubbles render before the idle flush sends them. */
const RESTORED_QUEUE_FLUSH_DELAY_MS = 400;

/** Pause in typing before the open draft is written to localStorage; hiding the page writes it at once. */
const DRAFT_WRITE_DELAY_MS = 300;

/** `localStorage` key holding the persisted model favourites. */
export const MODEL_FAVORITES_STORAGE_KEY = 'dcf-harness.chat.model-favorites';

/** Normalizes a stored auto-compact value, defaulting to `auto`. */
function normalizeAutoCompact(value: unknown): WorkspaceAutoCompact {
  return value === '200k' || value === '1m' ? value : 'auto';
}

/** The browser localStorage, or `null` when the browser refuses access to it (private mode, sandbox). */
function localStorageOrNull(): Storage | null {
  try {
    return (globalThis as { localStorage?: Storage }).localStorage ?? null;
  } catch {
    return null;
  }
}

/** Reads the stored model favourites; invalid payloads start empty. */
function loadFavorites(): AgentChatModelFavorite[] {
  const store = localStorageOrNull();
  if (!store) return [];
  try {
    const raw = store.getItem(MODEL_FAVORITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is AgentChatModelFavorite =>
          !!entry &&
          typeof entry === 'object' &&
          typeof (entry as AgentChatModelFavorite).provider === 'string' &&
          typeof (entry as AgentChatModelFavorite).model === 'string'
      )
      .map((entry) => ({ provider: entry.provider, model: entry.model }));
  } catch {
    return [];
  }
}

/** Persists the model favourites, ignoring storage failures. */
function saveFavorites(favorites: AgentChatModelFavorite[]): void {
  const store = localStorageOrNull();
  if (!store) return;
  try {
    store.setItem(MODEL_FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // Storage may be unavailable (private mode, quota); favourites remain in memory.
  }
}

/** Generates a fresh session id for a new conversation. */
function freshSessionId(): string {
  const cryptoRef = globalThis.crypto;
  if (cryptoRef && typeof cryptoRef.randomUUID === 'function') return cryptoRef.randomUUID();
  return `agent-chat-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Extracts a readable message from an unknown rejection. */
function errorMessageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  if (error && typeof error === 'object') {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string' && message.trim().length > 0) return message;
  }
  return String(error);
}

/** The reasoning row of the selector for the efforts a provider offers; "provider default" comes first. */
function reasoningOf(efforts: readonly string[] | undefined): AgentChatModelReasoning | undefined {
  if (!efforts?.length) return undefined;
  return { efforts: efforts.map((id) => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1) })) };
}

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

/** One unsent text waiting for the typing pause or the page to be hidden. */
interface PendingDraft {
  readonly workspaceId: string;
  readonly conversationId: string;
  readonly text: string;
  readonly updatedAt: number;
  readonly command?: string;
}

/** Storage baseline of one draft, including its command claim so a claim change is a change. */
function draftSignature(text: string, command?: string): string {
  return command ? `${command}\u0000${text}` : text;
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
 * Flattens the provider catalogue into the selector model list.
 * @summary Stable-orders the active provider (`active === true`) first; inside a provider the order is
 * the order of preference. A model is identified by provider and id. Its efforts are its own, or the
 * ones of its provider.
 */
function modelsOf(providers: LlmProviderDescriptor[]): AgentChatModel[] {
  const seen = new Set<string>();
  const models: AgentChatModel[] = [];
  const ordered = [...providers].sort(
    (left, right) => Number(right.active === true) - Number(left.active === true)
  );
  for (const provider of ordered) {
    const group = provider.label ?? provider.id;
    const fastModels = provider.fastModels ?? [];
    for (const model of provider.models ?? []) {
      const key = `${provider.id}/${model}`;
      if (!model || seen.has(key)) continue;
      seen.add(key);
      const own = provider.modelCapabilities?.[model];
      const reasoning = reasoningOf(own?.efforts ?? provider.efforts);
      models.push({
        id: model,
        name: model,
        provider: group,
        providerId: provider.id,
        ...(provider.baseUrl ? { baseUrl: provider.baseUrl } : {}),
        supportsFast: fastModels.includes(model),
        ...(provider.defaultModel === model ? { isDefault: true } : {}),
        ...(provider.description ? { description: provider.description } : {}),
        ...(reasoning ? { reasoning } : {}),
        ...(own?.vision !== undefined ? { vision: own.vision } : {}),
        ...(own?.contextWindow ? { contextWindow: own.contextWindow } : {}),
      });
    }
  }
  return models;
}

/**
 * @description Root-provided signal store of the Workspace page.
 *
 * FUTURE SPLIT: this service stays one service for now. The responsibilities it mixes today,
 * and the service each should become, are:
 *
 * - `WorkspaceSelectionService` (a): active selection from the route, the single shared source of
 *   truth every other piece reads. Members: `activeWorkspaceId`, `activeSessionId`,
 *   `selectWorkspace`, `routeSelection`, `routeWorkspaceId`, `navigateToRoute`,
 *   `applyRouteSelection`, `redirectUnknownWorkspace`, `syncFromRoute`, `isWorkspaceUrl`,
 *   `redirectingUnknown`, and the `NavigationEnd` subscription in the constructor.
 * - `WorkspaceSessionsService` (b): workspace and session data for the sidebar. Members:
 *   `workspaces`, `sessions`, `loading`, `loadError`, `workspacesLoaded`, `loadWorkspaces`,
 *   `loadSessions`, the list part of `refresh`, `newSession`, `openSession`,
 *   `openSessionInternal`, `loadTranscript`, `transcriptSeq`, `transcript`, and the
 *   `chat.running` effect that reloads sessions.
 * - `WorkspaceTabsService` (c): open tabs of the topbar. Members: `openTabs`, `activeTitle`,
 *   `addTab`, `syncTabTitles`.
 * - `WorkspaceChatSettingsService` (d): composer model/effort/approval selection. Members:
 *   `models`, `selectedModel`, `selectedEffort`, `approvalMode`, `modelSelection`, `selectModel`,
 *   `selectEffort`, `selectApprovalMode`, `loadModels`, `modelsOf`, `reasoningOf`.
 *   `sendMessage` is the chat command bridge and can move with this group or stay on the page
 *   facade.
 * - Inspector/right panel selectors (e): `activeWorkspace` and `activeSession` are derived
 *   selectors (computed from the selection and the lists); they belong with the data services
 *   that own the source signals, or on a small facade the inspector reads.
 * - `init()` (f): orchestration only. It stays as the page-facing entry point that calls each
 *   split service's load in parallel; the page (or a thin coordinator service) calls it once.
 *
 * Invariant to preserve across the split: one writer of the active selection
 * (`WorkspaceSelectionService`); every other piece derives from it and never sets
 * `activeWorkspaceId`/`activeSessionId` directly. Safest extraction order: (d) chat settings
 * first (fewest dependencies), then (c) tabs, then (e) selectors, then (b) sessions/workspaces,
 * leaving (a) selection and (f) `init()` for last.
 *
 * @class WorkspaceService
 * @memberOf module:harness-workspaces/ui/services/workspace.service
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceService implements HarnessWorkspacePage {
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly providersApi = inject(HARNESS_PROVIDERS_API);
  /** Follows a drawn action's turn through the conversation reader the application binds. */
  private readonly sessionFollower = inject(HARNESS_SESSION_FOLLOWER, { optional: true });
  private readonly chat = inject(HARNESS_CHAT_ENGINE);
  private readonly composerInsert = inject(DcfHarnessComposerInsertService);
  private readonly router = inject(Router);
  private readonly translate = inject(NgxTranslateService);
  private readonly genuiEvents = inject(GenuiActionEvents);

  // FUTURE SPLIT -> WorkspaceSessionsService: sidebar workspace/session lists and loading state
  /** Registered workspaces. */
  readonly workspaces = signal<WorkspaceSummary[]>([]);
  /** Durable sessions newest first. */
  readonly sessions = signal<HarnessSession[]>([]);
  /** Whether the lists are loading. */
  readonly loading = signal(false);
  /** Last list load failure, if any. */
  readonly loadError = signal<string | null>(null);

  // FUTURE SPLIT -> WorkspaceSelectionService: single source of truth for the active selection
  /** Active workspace id (route parameter `workspaceId`). */
  readonly activeWorkspaceId = signal<string | null>(null);
  /** Active session id (query param `sessionId`). */
  readonly activeSessionId = signal<string | null>(null);
  /**
   * Id the first message of the empty conversation will use, or `null` when a session is open. The
   * panel of the conversation works with it before anything is saved.
   */
  readonly draftSessionId = signal<string | null>(null);
  /** Id of the empty conversation of each workspace, until its first message. */
  private readonly drafts = new Map<string, string>();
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
  /** Worktree choices taken by hand, by new conversation id. */
  private readonly isolationChoices = new Map<string, boolean>();
  private isolationSeq = 0;
  private isolationLoadedFor: string | null = null;
  private isolationLoad: Promise<void> | null = null;
  /** Conversations without a message, so that coming back to one still offers its worktree choice. */
  private readonly unstarted = new Set<string>();
  /** Workspace of each conversation begun in this page: its tab may be opened from another one. */
  private readonly homes = new Map<string, string>();
  /** First message being prepared, or `null`; leaving its conversation ends it. */
  private firstMessage: FirstMessage | null = null;
  /** Sends on their way before the chat counts itself as running, by conversation. */
  private readonly sends = new Map<string, object>();
  /** Conversations the server has shown to this page, by a good read or a stored event; see {@link shownByServer}. */
  private readonly shown = new Set<string>();
  /** Composer on screen, or `null`. */
  private composer: WorkspaceComposer | null = null;
  /** What was written and not sent in the conversations that were left. */
  private readonly composerDrafts = new Map<string, WorkspaceComposerDraft>();
  /** Unsent texts waiting for the typing pause, by storage key. */
  private readonly pendingDraftWrites = new Map<string, PendingDraft>();
  private draftWriteTimer: ReturnType<typeof setTimeout> | null = null;
  /** Storage keys already handed to the composer in this page, so a stored text is not shown twice. */
  private readonly restoredDrafts = new Set<string>();
  /** Draft and command last read from or written to storage for each scope, so an untouched composer writes nothing. */
  private readonly draftBaselines = new Map<string, string>();
  private stopDraftHooks: (() => void) | null = null;
  // FUTURE SPLIT -> WorkspaceTabsService: open tabs of the topbar
  /** Open session tabs. */
  readonly openTabs = signal<WorkspaceTab[]>([]);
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
  /** Conversations without a message whose mode the person did not choose. */
  private readonly untouched = new Set<string>();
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

  // FUTURE SPLIT -> WorkspaceChatSettingsService: composer model/effort/approval settings
  /** Models offered by the composer selector. */
  readonly models = signal<AgentChatModel[]>([]);
  /** Whether the catalogue answered and offers no model: no provider is configured. */
  readonly noProvider = signal(false);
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
  /** Model favourites persisted in `localStorage`. */
  readonly favorites = signal<AgentChatModelFavorite[]>(loadFavorites());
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
  /** What the open conversation does; read it through {@link WorkspaceService.current}. */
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

  // FUTURE SPLIT -> inspector/right panel selectors: derived active workspace/session rows
  /** Active workspace descriptor, or `null`. */
  readonly activeWorkspace = computed<WorkspaceSummary | null>(
    () => this.workspaces().find((workspace) => workspace.workspaceId === this.activeWorkspaceId()) ?? null
  );
  /** Active session row, or `null`. */
  readonly activeSession = computed<HarnessSession | null>(
    () => this.sessions().find((session) => session.sessionId === this.activeSessionId()) ?? null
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

  /** The models the user used last, as the server remembers them. */
  private readonly lastUsed = signal<ILastUsedModels>({ workspaces: {}, providers: {} });
  /** Default provider and model of the settings. */
  private readonly savedDefault = signal<IModelRoute | null>(null);
  /** The sessions answered once: before that a routed session looks new. */
  private readonly sessionsSettled = signal(false);
  /** Session whose stored model the composer already shows. */
  private restoredModelOf: string | null = null;
  /** What the user picked in each conversation; a pick stands over what is read later. */
  private readonly picks = new Map<string, IModelRoute & { effort: string | null }>();
  /** Fast mode choice of each conversation, in memory; a model that lacks fast support still gates it off. */
  private readonly fastPicks = new Map<string, boolean>();

  // FUTURE SPLIT -> WorkspaceSessionsService: init/transcript bookkeeping fields
  private initPromise: Promise<void> | null = null;
  private transcriptSeq = 0;
  private branchSeq = 0;
  private queuedSequence = 0;
  private wasRunning = false;
  private workspacesLoaded = false;
  /** Request generation of the workspace list, so an older answer never replaces a newer one. */
  private workspaceListSeq = 0;
  /** Workspace ids seen in a successful list; a workspace the tab never saw is truly gone on its address. */
  private readonly listedWorkspaceIds = new Set<string>();
  /** Workspaces explicitly removed since this page loaded; their drafts never come back until they reappear. */
  private readonly removedWorkspaces = new Set<string>();
  private redirectingUnknown = false;
  private genuiFollower: WorkspaceSessionFollowerHandle | null = null;
  private genuiActionSeq = 0;
  private approvalRefreshSeq = 0;
  private approvalTimer: ReturnType<typeof setTimeout> | null = null;
  private goalSeq = 0;
  private queuedSessionId: string | null = null;
  /** The queue as it was restored with the session. */
  private restoredQueue: readonly WorkspaceQueuedMessage[] = [];
  private restoredQueueTimer: ReturnType<typeof setTimeout> | null = null;

  // FUTURE SPLIT -> WorkspaceSelectionService: route-change subscription (sessions effect moves too)
  constructor() {
    const destroyRef = inject(DestroyRef);
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef)
      )
      .subscribe(() => {
        if (this.isWorkspaceUrl(this.router.url)) this.syncFromRoute();
      });
    const notices = inject(HARNESS_WORKSPACE_NOTICES, { optional: true });
    const stopNotices = notices?.onNotice((notice) => {
      if (notice.type === 'session-removed') this.forgetArchivedSession(notice.sessionId);
      if (notice.type === 'session-deleted') this.forgetDeletedSession(notice.sessionId);
      if (notice.type === 'session-title') void this.refreshSessionTitle(notice.sessionId);
      if (notice.type === 'workspace-removed') this.handleWorkspaceRemoved(notice.workspaceId);
      if (notice.type === 'session-live' && notice.running) this.turnBeganElsewhere(notice.sessionId);
      if (notice.type === 'session-goal' && notice.sessionId === this.activeSessionId()) {
        void this.refreshGoal(notice.sessionId);
      }
    });
    // A hidden tab hears no notice: what began meanwhile is looked for when it comes back.
    const stopConnected = notices?.onConnected(() => {
      const sessionId = this.activeSessionId();
      this.turnBeganElsewhere(sessionId);
      void this.refreshGoal();
      if (sessionId) void this.dropGoneSession(sessionId);
    });
    this.installDraftHooks();
    destroyRef.onDestroy(() => {
      stopNotices?.();
      stopConnected?.();
      this.stopDraftHooks?.();
      this.stopDraftHooks = null;
      if (this.draftWriteTimer) {
        clearTimeout(this.draftWriteTimer);
        this.draftWriteTimer = null;
      }
    });
    effect(() => {
      const running = this.chat.running();
      untracked(() => {
        const state = this.current();
        if (running && (state.kind === 'idle' || (state.kind === 'loading' && state.shown))) {
          this.conversation.set({ kind: 'answering', sessionId: this.activeSessionId() });
        }
        if (this.wasRunning && !running) {
          void this.loadLastUsed();
          void this.loadSessions().then(() => this.syncTabTitles());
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
      this.models();
      this.activeSessionId();
      this.draftSessionId();
      this.activeSession();
      this.activeWorkspaceId();
      this.lastUsed();
      this.savedDefault();
      this.sessionsSettled();
      untracked(() => this.resolveModel());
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
      this.workspaces();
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
    try {
      const token = this.sessionStorageOrNull()?.getItem(APPROVAL_TOKEN_KEY);
      if (token) (globalThis as Record<string, unknown>)['HARNESS_APPROVAL_TOKEN'] = token;
    } catch {
      // Storage unavailable (private mode, sandbox): no saved approval token for this tab.
    }
    destroyRef.onDestroy(() => {
      this.closeGenuiStream();
      this.clearApprovalTimer();
      this.clearRestoredQueueTimer();
      this.approvalRefreshSeq += 1;
      this.goalSeq += 1;
    });
  }

  /** Returns the browser localStorage when available. */
  private queueStorage(): Storage | null {
    return localStorageOrNull();
  }

  /** Returns the browser localStorage for drafts when available. */
  private draftStorage(): WorkspaceDraftStorage | null {
    return localStorageOrNull();
  }

  /** Flushes the pending drafts when the page is hidden and records the attachments an unload loses. */
  private installDraftHooks(): void {
    if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
    const onVisibility = (): void => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        this.flushDraftWrites();
      }
    };
    const onPageHide = (): void => {
      this.flushDraftWrites();
      this.markLostAttachments();
    };
    const onPageShow = (event: Event): void => {
      if ((event as PageTransitionEvent).persisted) this.clearLostAttachmentMarks();
    };
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    this.stopDraftHooks = () => {
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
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
    if (this.hasStoredFastChoice(sessionId)) return;
    this.rememberFastChoice(sessionId, waiting.modelSelection?.fastMode === true);
    if (sessionId === this.conversationId()) this.applyFastChoice(this.selectedModel());
  }

  /**
   * Goes on with the queue once it is known that no turn is running: at once when the user changed it since
   * the session was opened, after a delay when it is as it was restored.
   */
  private flushAfterLoad(sessionId: string): void {
    this.clearRestoredQueueTimer();
    if (this.queued() !== this.restoredQueue) {
      this.flushQueued();
    } else if (this.queued().length > 0) {
      this.restoredQueueTimer = setTimeout(() => {
        this.restoredQueueTimer = null;
        this.flushRestored(sessionId);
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
  private async refreshGoal(sessionId: string | null = this.activeSessionId()): Promise<void> {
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
    if (seq !== this.approvalRefreshSeq || this.activeSessionId() !== sessionId) return;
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
    if (!sessionId) return;
    this.permissionFailed = null;
    while (this.permissionWrite) await this.permissionWrite;
    const seq = ++this.permissionSeq;
    try {
      const view = await this.api.sessionPermission(sessionId);
      if (seq !== this.permissionSeq || sessionId !== this.composerSessionId()) return;
      this.permissionOf = sessionId;
      this.approvalMode.set(
        (this.untouched.has(sessionId) && this.newSessionMode) || view.mode
      );
      this.sandboxEnforced.set(view.enforced);
    } catch {
      if (seq !== this.permissionSeq || sessionId !== this.composerSessionId()) return;
      this.permissionFailed = sessionId;
      if (this.permissionOf !== sessionId) this.approvalMode.set('edits');
    }
  }

  private sessionStorageOrNull(): Storage | null {
    try {
      return (globalThis as { sessionStorage?: Storage }).sessionStorage ?? null;
    } catch {
      return null;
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
      this.sessionStorageOrNull()?.setItem(APPROVAL_TOKEN_KEY, value);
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
    if (!this.activeSessionId()) return;
    this.approvalTimer = setTimeout(() => {
      this.approvalTimer = null;
      if (!this.activeSessionId()) return;
      if (this.permissionFailed === this.activeSessionId()) {
        void this.loadPermission(this.permissionFailed);
      }
      this.pollFollowed();
      void this.refreshPendingApprovals().finally(() => {
        if (this.activeSessionId()) this.scheduleApprovalRefresh();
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
   * durable `session/event` frames through {@link WorkspaceService.recordLiveFrame}, appends the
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
              const { running, pendingMessages = [] } = await this.readSession(sessionId);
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
      if (this.sessions().some((session) => session.sessionId === sessionId)) {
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

  // FUTURE SPLIT -> WorkspaceService (coordinator): calls each split service's load once; stays the entry point
  /** Loads the page data once and applies the route query params. */
  init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.initialize();
    // A provider added in the settings since the first load must show on return.
    else void this.loadModels();
    return this.initPromise;
  }

  /** Reloads the workspaces, sessions and providers after a failure. */
  async refresh(): Promise<void> {
    await Promise.all([this.loadWorkspaces(), this.loadSessions(), this.loadModels()]);
  }

  // FUTURE SPLIT -> WorkspaceChatSettingsService: model/effort/approval setters and payload
  /** The user's model pick; what is read later does not replace it. */
  selectModel(model: AgentChatModel): void {
    this.showModel(model);
    this.keepPick();
  }

  /** The user chose a provider: go to the last model used of it, or its first one. */
  selectProvider(providerId: string): void {
    if (providerId === this.selectedModel()?.providerId) return;
    const model = modelOfProvider(this.models(), providerId, this.lastUsed().providers[providerId]);
    if (model) this.selectModel(model);
  }

  /** Id of the open conversation, sent or not, or `null` while none is open. */
  readonly conversationId = computed(() => this.activeSessionId() ?? this.draftSessionId());

  /** Records what the composer shows as the pick of the open conversation. */
  private keepPick(): void {
    const conversation = this.conversationId();
    const model = this.selectedModel();
    if (!conversation || !model?.providerId) return;
    this.restoredModelOf = conversation;
    this.picks.set(conversation, {
      provider: model.providerId,
      model: model.id,
      effort: this.selectedEffort(),
    });
  }

  /**
   * Gives the open conversation its model by the rule of {@link startingModel}; what the user picked
   * in it counts as the model it used.
   */
  private resolveModel(): void {
    const models = this.models();
    const conversation = this.conversationId();
    if (this.restoredModelOf !== conversation) this.restoredModelOf = null;
    if (!models.length) return;
    const session = this.activeSession();
    const stored =
      session?.provider && session.model
        ? { provider: session.provider, model: session.model, effort: session.reasoningEffort }
        : null;
    const used = (conversation ? this.picks.get(conversation) : undefined) ?? stored;
    if (!used && !this.sessionsSettled()) return;
    const workspaceId = this.activeWorkspaceId();
    const model = startingModel(models, {
      used,
      workspace: workspaceId ? this.lastUsed().workspaces[workspaceId] : null,
      saved: this.savedDefault(),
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
    const chosen = conversation ? this.storedFastChoice(conversation) : false;
    this.fastMode.set(chosen && model?.supportsFast === true);
  }

  /** Reads the Fast choice of one conversation from sessionStorage, falling back to memory when storage is unavailable. */
  private storedFastChoice(conversation: string): boolean {
    const storage = this.sessionStorageOrNull();
    if (storage) {
      const choice = loadFastModeChoice(storage, conversation);
      if (choice === undefined) this.fastPicks.delete(conversation);
      else this.fastPicks.set(conversation, choice);
      return choice === true;
    }
    return this.fastPicks.get(conversation) === true;
  }

  /** Whether one conversation has an explicit stored Fast or Standard choice. */
  private hasStoredFastChoice(conversation: string): boolean {
    const storage = this.sessionStorageOrNull();
    if (storage) return hasFastModeChoice(storage, conversation);
    return this.fastPicks.has(conversation);
  }

  /** Saves the Fast choice of one conversation to memory and sessionStorage. */
  private rememberFastChoice(conversation: string, enabled: boolean): void {
    if (!conversation) return;
    this.fastPicks.set(conversation, enabled);
    saveFastMode(this.sessionStorageOrNull(), conversation, enabled);
  }

  /** Drops the stored Fast choice of a conversation that left. */
  private forgetFastChoice(conversation: string): void {
    if (!conversation) return;
    this.fastPicks.delete(conversation);
    clearFastMode(this.sessionStorageOrNull(), conversation);
  }

  /** Moves the Fast choice of a draft to the conversation that adopted it. */
  private moveFastChoice(from: string, to: string): void {
    if (!from || !to || from === to) return;
    const storage = this.sessionStorageOrNull();
    const hadChoice = storage ? hasFastModeChoice(storage, from) : this.fastPicks.has(from);
    const chosen = this.storedFastChoice(from);
    moveFastMode(storage, from, to);
    this.fastPicks.delete(from);
    if (hadChoice) this.fastPicks.set(to, chosen);
    else this.fastPicks.delete(to);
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
    this.lastUsed.update((last) => ({
      workspaces: workspaceId
        ? { ...last.workspaces, [workspaceId]: { provider, model } }
        : last.workspaces,
      providers: { ...last.providers, [provider]: model },
    }));
    this.sessions.update((list) =>
      list.map((entry) =>
        entry.sessionId === sessionId ? { ...entry, provider, model, reasoningEffort } : entry
      )
    );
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
    if (conversation) this.rememberFastChoice(conversation, choice);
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
      this.sessions.update((list) =>
        list.map((session) =>
          session.sessionId === sessionId ? { ...session, settings: next } : session
        )
      );
    } catch {
      if (this.activeSessionId() === sessionId) this.autoCompact.set(previous);
      this.chat.error.set(this.translate.instant('harness.workspace.composer.autoCompactFailed'));
    }
  }

  /** Adds or removes a model favourite and persists the list to `localStorage`. */
  toggleFavorite(entry: AgentChatModelFavorite): void {
    this.favorites.update((current) => {
      const exists = current.some(
        (item) => item.provider === entry.provider && item.model === entry.model
      );
      const next = exists
        ? current.filter((item) => !(item.provider === entry.provider && item.model === entry.model))
        : [...current, entry];
      saveFavorites(next);
      return next;
    });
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
    this.untouched.delete(sessionId);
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
    if (sessionId && this.untouched.has(sessionId)) void this.loadPermission(sessionId);
  }

  // FUTURE SPLIT -> WorkspaceSessionsService/WorkspaceSelectionService: session opening and selection
  /** Opens a session into the chat, adds its tab and mirrors it in the route. */
  async openSession(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    await this.openSessionInternal(sessionId, title, workspaceId, true);
  }

  /**
   * @description The one way for a conversation that is gone for good
   * @summary Drops it from `sessions` and does what {@link forgetArchivedSession} does. Only the
   * word of the server calls it: the `session-deleted` notice and the list's `sessionDeleted`
   * answer, always obeyed, and the `404` that {@link dropGoneSession} accepts.
   * @param {string} sessionId - the conversation that is gone.
   * @return {void}
   */
  forgetDeletedSession(sessionId: string): void {
    if (!sessionId) return;
    this.chat.forgetSession?.(sessionId);
    this.shown.delete(sessionId);
    this.sessions.update((list) => list.filter((session) => session.sessionId !== sessionId));
    this.forgetArchivedSession(sessionId);
  }

  /** Reads one conversation from the server and remembers that the server has it. */
  private async readSession(sessionId: string): Promise<HarnessSession & Partial<SessionActivity>> {
    const session = await this.api.getSession(sessionId);
    this.shown.add(sessionId);
    return session;
  }

  /**
   * @description Whether the server has ever shown this conversation to this page
   * @summary In a list, in a good read or in a stored event. Only for such a conversation does a
   * `404` mean "deleted"; for any other id it says nothing, because a new conversation has its id,
   * address and draft before the server knows it.
   * @param {string} sessionId - the conversation to test.
   * @return {boolean} `true` when the server has shown it.
   */
  private shownByServer(sessionId: string): boolean {
    return this.shown.has(sessionId) || this.sessions().some((session) => session.sessionId === sessionId);
  }

  /**
   * @description On reconnect, treats a 404 of the open conversation as gone for good
   * @summary A hidden tab hears no notice; when the connection comes back the server is asked once
   * for the open conversation, only when it was {@link shownByServer} before the question. Any other
   * failure, a failed network included, changes nothing.
   * @param {string} sessionId - the open conversation when the connection came back.
   * @return {Promise<void>}
   */
  private async dropGoneSession(sessionId: string): Promise<void> {
    if (!this.shownByServer(sessionId)) return;
    try {
      await this.readSession(sessionId);
    } catch (error) {
      if (this.activeSessionId() !== sessionId) return;
      if (!isNotFoundError(error)) return;
      this.forgetDeletedSession(sessionId);
    }
  }

  /**
   * @description Reads a renamed conversation again so its row and open tab take the new title at once
   * @summary A `session-title` notice names only the conversation; one read updates `sessions` and
   * `openTabs`, so the list row, the topbar tab and the page title follow together. The signals
   * keep the same array when the title did not change. A refusal changes nothing.
   * @param {string} sessionId - the renamed conversation.
   * @return {Promise<void>}
   */
  private async refreshSessionTitle(sessionId: string): Promise<void> {
    if (!sessionId) return;
    try {
      const session = await this.readSession(sessionId);
      const title = session?.title;
      if (typeof title !== 'string') return;
      const sessions = this.sessions();
      const sessionAt = sessions.findIndex((entry) => entry.sessionId === sessionId);
      if (sessionAt >= 0 && sessions[sessionAt].title !== title) {
        const next = sessions.slice();
        next[sessionAt] = { ...sessions[sessionAt], title };
        this.sessions.set(next);
      }
      const tabs = this.openTabs();
      const tabAt = tabs.findIndex((tab) => tab.sessionId === sessionId);
      if (tabAt >= 0 && tabs[tabAt].title !== title) {
        const next = tabs.slice();
        next[tabAt] = { ...tabs[tabAt], title };
        this.openTabs.set(next);
      }
    } catch {
      // A later notice or the next list load brings the title.
    }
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
    const chips = open ? this.takeChips(sessionId) : [];
    this.forgetSessionScreen(sessionId);
    if (!open) return;
    const workspaceId = this.activeWorkspaceId();
    this.leaveOpenConversation(false);
    if (workspaceId) {
      this.startDraft(workspaceId);
      this.moveComposerDraft(unsent, chips);
      void this.navigateToRoute(workspaceId, null);
    }
  }

  /**
   * @description Drops a workspace another tab removed
   * @summary Forgets every draft and open screen state of the workspace through the same
   * session cleanup as an archived conversation. When it is the workspace on screen, the
   * page leaves at once through the same reset as an unknown workspace address, with a notice
   * saying the workspace was removed; lists and route state do not keep the deleted workspace.
   * @param {string} workspaceId - the removed workspace.
   * @return {void}
   */
  private handleWorkspaceRemoved(workspaceId: string): void {
    if (!workspaceId) return;
    this.removedWorkspaces.add(workspaceId);
    const onScreen =
      this.activeWorkspaceId() === workspaceId || this.routeWorkspaceId() === workspaceId;
    const sessionIds = new Set<string>();
    for (const session of this.sessions()) {
      if (session.workspaceId === workspaceId) sessionIds.add(session.sessionId);
    }
    const active = this.activeSessionId();
    if (active && this.activeWorkspaceId() === workspaceId) sessionIds.add(active);
    for (const sessionId of sessionIds) this.forgetSessionScreen(sessionId, false);
    this.forgetWorkspaceDrafts(workspaceId);
    if (onScreen) {
      void this.redirectUnavailableWorkspace(
        workspaceId,
        'harness.workspace.route.removedWorkspace'
      );
    }
  }

  /** What was queued, typed and attached in the open conversation and not sent, in that order. */
  private unsentOf(sessionId: string): WorkspaceComposerDraft {
    const workspaceId = this.activeWorkspaceId() ?? '';
    if (this.composer?.conversation() === sessionId) this.keepComposerDraft();
    this.flushDraftWrites();
    const typed: WorkspaceComposerDraft = this.composerDrafts.get(sessionId) ?? {
      ...loadStoredDraft(this.draftStorage(), workspaceId, sessionId),
      attachments: [],
    };
    const queue = this.queuedSessionId === sessionId ? this.queued() : loadQueue(this.queueStorage(), sessionId);
    const queued = queue.map(({ text, attachments }) =>
      this.keptDraft({ text, attachments: attachments.filter(queuedAttachmentUsable) })
    );
    return [...queued, typed].reduce(joinDrafts);
  }

  /** Forgets the right panel, drafts, queue and topbar tab of a conversation that left. */
  private forgetSessionScreen(sessionId: string, clearConversationDraft = true): void {
    forgetRightPanelSession(sessionId);
    this.composerDrafts.delete(sessionId);
    if (clearConversationDraft) this.forgetConversationDraft(sessionId);
    this.takeChips(sessionId);
    clearQueue(this.queueStorage(), sessionId);
    this.forgetFastChoice(sessionId);
    if (this.queuedSessionId === sessionId) this.clearQueueState(false);
    this.openTabs.update((tabs) =>
      tabs.filter((tab) => tab.sessionId !== sessionId)
    );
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
    const moves = moveDraft && (this.freshConversation() !== null || !this.sends.has(source.conversation));
    this.flushDraftWrites();
    const kept = this.keepComposerDraft();
    const chips = moves ? this.takeChips(source.conversation) : [];
    this.activeWorkspaceId.set(workspaceId);
    this.activeSessionId.set(null);
    this.chat.reset();
    this.startDraft(workspaceId);
    if (moves) {
      this.moveComposerDraft(kept, chips);
      if (kept?.text) this.forgetStoredDraft(source.workspaceId, source.storedConversation);
    }
    this.clearQueueState(true);
    this.contextReading.set(null);
    this.turnEvents.set([]);
    await this.navigateToRoute(workspaceId, null);
  }

  /**
   * Gives the service the composer on screen.
   * @param {WorkspaceComposer} composer - reads what is not sent yet.
   * @returns {() => void} Disposer that removes the composer while it is still the registered one.
   */
  registerComposer(composer: WorkspaceComposer): () => void {
    this.composer = composer;
    return () => {
      if (this.composer === composer) this.composer = null;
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
    const storedConversation = this.storedConversationId(key, workspaceId);
    const storageKey = workspaceDraftStorageKey(workspaceId, storedConversation);
    let draft = this.composerDrafts.get(key) ?? null;
    this.composerDrafts.delete(key);
    if (draft) {
      this.restoredDrafts.add(storageKey);
      this.draftBaselines.set(storageKey, draftSignature(draft.text, draft.command));
    } else if (!this.restoredDrafts.has(storageKey)) {
      this.restoredDrafts.add(storageKey);
      const stored = loadStoredDraft(this.draftStorage(), workspaceId, storedConversation);
      if (stored.text) {
        draft = {
          text: stored.text,
          attachments: [],
          ...(stored.command ? { command: stored.command } : {}),
        };
        this.draftBaselines.set(storageKey, draftSignature(stored.text, stored.command));
      }
    }
    if (takeDraftAttachmentsUnloaded(this.draftStorage(), workspaceId, storedConversation)) {
      void getNgxToast().error(this.translate.instant('harness.workspace.composer.attachmentsUnavailable'));
    }
    return draft;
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
    if (this.workspaceRemoved(workspaceId)) {
      this.forgetStoredDraft(workspaceId, storedConversation);
      return;
    }
    this.recordDraftText(workspaceId, storedConversation, draft.text, draft.command);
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
    } else if (!this.composerDrafts.has(conversation)) {
      this.composerDrafts.set(conversation, this.keptDraft(draft));
      this.persistConversationDraft(conversation, draft.text, draft.command);
    }
  }

  /** Each composer numbers its files from one, so a kept file takes an id no other composer gives. */
  private keptDraft({ text, attachments, command }: WorkspaceComposerDraft): WorkspaceComposerDraft {
    return {
      text,
      attachments: attachments.map((file) => ({ ...file, id: `kept:${freshSessionId()}` })),
      ...(command ? { command } : {}),
    };
  }

  /**
   * Storage id of a conversation: the session id once the conversation has one, or `""` for the
   * workspace's unstarted draft, whose in-memory id is generated again on every page load.
   */
  private storedConversationId(conversation: string, workspaceId: string): string {
    if (!conversation) return '';
    if (this.drafts.get(workspaceId) === conversation) return '';
    if (!this.activeSessionId()) {
      const open = this.draftSessionId();
      if (conversation === open || conversation === this.chat.sessionId) return '';
    }
    return conversation;
  }

  /** Workspace of a conversation, including the unstarted draft the registered composer shows. */
  private workspaceOfConversation(conversation: string): string {
    for (const [workspaceId, draft] of this.drafts) {
      if (draft === conversation) return workspaceId;
    }
    return this.workspaceOf(conversation) ?? this.activeWorkspaceId() ?? this.routeWorkspaceOrEmpty();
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
      : this.activeWorkspaceId() ?? this.routeWorkspaceOrEmpty();
    return {
      conversation,
      workspaceId,
      storedConversation: this.storedConversationId(conversation, workspaceId),
    };
  }

  /** Schedules a draft write after the typing pause, or clears the stored text at once. */
  private recordDraftText(
    workspaceId: string,
    conversationId: string,
    text: string,
    command?: string
  ): void {
    const key = workspaceDraftStorageKey(workspaceId, conversationId);
    if (!text) {
      this.pendingDraftWrites.delete(key);
      this.draftBaselines.delete(key);
      if (!pendingDraftMessage(this.draftStorage(), workspaceId, conversationId)) {
        clearDraft(this.draftStorage(), workspaceId, conversationId);
      }
      return;
    }
    this.draftBaselines.set(key, draftSignature(text, command));
    this.pendingDraftWrites.set(key, {
      workspaceId,
      conversationId,
      text,
      updatedAt: Date.now(),
      ...(command ? { command } : {}),
    });
    if (this.draftWriteTimer) clearTimeout(this.draftWriteTimer);
    this.draftWriteTimer = setTimeout(() => {
      this.draftWriteTimer = null;
      this.flushDraftWrites();
    }, DRAFT_WRITE_DELAY_MS);
  }

  /** Persists what is waiting for the typing pause; called by the timer and when the page is hidden. */
  private flushDraftWrites(): void {
    if (this.draftWriteTimer) {
      clearTimeout(this.draftWriteTimer);
      this.draftWriteTimer = null;
    }
    if (!this.pendingDraftWrites.size) return;
    const pending = [...this.pendingDraftWrites.values()];
    this.pendingDraftWrites.clear();
    const storage = this.draftStorage();
    for (const { workspaceId, conversationId, text, updatedAt, command } of pending) {
      saveDraft(storage, workspaceId, conversationId, text, updatedAt, command);
    }
  }

  /** Marks the stored draft as awaiting the server's answer for a sent message. */
  private markPendingSend(workspaceId: string, conversationId: string, message: string): void {
    this.flushDraftWrites();
    markDraftPendingSent(this.draftStorage(), workspaceId, conversationId, message);
  }

  /** The message still waiting for the server's answer in one scope, or `null`. */
  private pendingSend(workspaceId: string, conversationId: string): string | null {
    return pendingDraftMessage(this.draftStorage(), workspaceId, conversationId);
  }

  /** Applies the server's answer to a marked send: accepted clears the matching draft; refused keeps it. */
  private settlePendingSend(workspaceId: string, conversationId: string, accepted: boolean): void {
    this.flushDraftWrites();
    const key = workspaceDraftStorageKey(workspaceId, conversationId);
    const removed = settleDraftPendingSent(this.draftStorage(), workspaceId, conversationId, accepted);
    if (removed) {
      this.pendingDraftWrites.delete(key);
      this.restoredDrafts.delete(key);
      this.draftBaselines.delete(key);
    }
  }

  /** Removes the pending and stored draft of one known scope. */
  private forgetStoredDraft(workspaceId: string, conversationId: string): void {
    const key = workspaceDraftStorageKey(workspaceId, conversationId);
    this.pendingDraftWrites.delete(key);
    this.restoredDrafts.delete(key);
    this.draftBaselines.delete(key);
    clearDraft(this.draftStorage(), workspaceId, conversationId);
  }

  /** Removes every stored trace of a conversation that was deleted or archived. */
  private forgetConversationDraft(conversation: string): void {
    if (!conversation) return;
    for (const [key, pending] of this.pendingDraftWrites) {
      if (pending.conversationId === conversation) this.pendingDraftWrites.delete(key);
    }
    for (const key of [...this.restoredDrafts]) {
      if (key.endsWith(`:${conversation}`)) this.restoredDrafts.delete(key);
    }
    for (const key of [...this.draftBaselines.keys()]) {
      if (key.endsWith(`:${conversation}`)) this.draftBaselines.delete(key);
    }
    clearConversationDrafts(this.draftStorage(), conversation);
  }

  /** Removes every in-memory and stored draft of a deleted workspace. */
  forgetWorkspaceDrafts(workspaceId: string): void {
    if (!workspaceId) return;
    const prefix = `${WORKSPACE_DRAFT_STORAGE_PREFIX}${workspaceId}:`;
    for (const [key, pending] of this.pendingDraftWrites) {
      if (pending.workspaceId === workspaceId) this.pendingDraftWrites.delete(key);
    }
    for (const conversation of [...this.composerDrafts.keys()]) {
      if (this.workspaceOfConversation(conversation) === workspaceId) {
        this.composerDrafts.delete(conversation);
      }
    }
    for (const key of [...this.restoredDrafts]) {
      if (key.startsWith(prefix)) this.restoredDrafts.delete(key);
    }
    for (const key of [...this.draftBaselines.keys()]) {
      if (key.startsWith(prefix)) this.draftBaselines.delete(key);
    }
    const draft = this.drafts.get(workspaceId);
    if (draft) {
      this.drafts.delete(workspaceId);
      this.untouched.delete(draft);
      this.homes.delete(draft);
    }
    clearWorkspaceDrafts(this.draftStorage(), workspaceId);
    this.workspaces.update((list) => list.filter((workspace) => workspace.workspaceId !== workspaceId));
  }

  /** Persists a text given back to a conversation, open or not. */
  private persistConversationDraft(conversation: string, text: string, command?: string): void {
    const workspaceId = this.workspaceOfConversation(conversation);
    this.recordDraftText(
      workspaceId,
      this.storedConversationId(conversation, workspaceId),
      text,
      command
    );
  }

  /** Moves a stored draft with its conversation, as a worktree move or the adoption of the first message does. */
  private migrateDraftScope(
    fromWorkspaceId: string,
    fromConversationId: string,
    toWorkspaceId: string,
    toConversationId: string
  ): void {
    if (fromWorkspaceId === toWorkspaceId && fromConversationId === toConversationId) return;
    this.flushDraftWrites();
    moveDraft(this.draftStorage(), fromWorkspaceId, fromConversationId, toWorkspaceId, toConversationId);
    const fromKey = workspaceDraftStorageKey(fromWorkspaceId, fromConversationId);
    const toKey = workspaceDraftStorageKey(toWorkspaceId, toConversationId);
    this.restoredDrafts.delete(fromKey);
    this.restoredDrafts.delete(toKey);
    const baseline = this.draftBaselines.get(fromKey);
    this.draftBaselines.delete(fromKey);
    if (baseline !== undefined) this.draftBaselines.set(toKey, baseline);
  }

  /** Conversations whose drafts hold browser-owned attachments, which an unload discards. */
  private heldAttachmentScopes(): { workspaceId: string; conversationId: string }[] {
    const scopes = new Map<string, { workspaceId: string; conversationId: string }>();
    const add = (workspaceId: string, conversation: string): void => {
      const conversationId = this.storedConversationId(conversation, workspaceId);
      scopes.set(workspaceDraftStorageKey(workspaceId, conversationId), { workspaceId, conversationId });
    };
    const open = this.composer?.read();
    if (open?.attachments.length) {
      const scope = this.composerDraftScope();
      add(scope.workspaceId, scope.conversation);
    }
    for (const [conversation, draft] of this.composerDrafts) {
      if (!draft.attachments.length) continue;
      add(this.workspaceOfConversation(conversation), conversation);
    }
    return [...scopes.values()];
  }

  /** Marks the conversations whose draft attachments this unload loses. */
  private markLostAttachments(): void {
    const storage = this.draftStorage();
    for (const { workspaceId, conversationId } of this.heldAttachmentScopes()) {
      markDraftAttachmentsUnloaded(storage, workspaceId, conversationId);
    }
  }

  /** Drops marks made stale by a back-forward cache restore, which keeps the attachments. */
  private clearLostAttachmentMarks(): void {
    const storage = this.draftStorage();
    for (const { workspaceId, conversationId } of this.heldAttachmentScopes()) {
      clearDraftAttachmentsMark(storage, workspaceId, conversationId);
    }
  }

  /**
   * Workspace of a conversation, also of one that is not in the list of sessions yet.
   * @param {string} sessionId - the conversation.
   * @returns {string | undefined} its workspace, or `undefined` when this page does not know it.
   */
  workspaceOf(sessionId: string): string | undefined {
    const known = this.sessions().find((session) => session.sessionId === sessionId);
    return known?.workspaceId ?? this.homes.get(sessionId);
  }

  /** Keeps what is written and not sent with the conversation the composer shows, before another one takes it. */
  private keepComposerDraft(): WorkspaceComposerDraft | null {
    if (!this.composer) return null;
    const { conversation, workspaceId, storedConversation } = this.composerDraftScope();
    const storageKey = workspaceDraftStorageKey(workspaceId, storedConversation);
    const { text, attachments, command } = this.composer.read();
    if (!text && !attachments.length) {
      this.composerDrafts.delete(conversation);
      const pending = this.pendingDraftWrites.get(storageKey);
      const baseline = this.draftBaselines.get(storageKey);
      if (pending || (baseline !== undefined && baseline !== '')) {
        this.pendingDraftWrites.delete(storageKey);
        clearDraft(this.draftStorage(), workspaceId, storedConversation);
        this.draftBaselines.delete(storageKey);
      }
      return null;
    }
    const draft = this.keptDraft({ text, attachments, ...(command ? { command } : {}) });
    this.composerDrafts.set(conversation, draft);
    const pending = this.pendingDraftWrites.get(storageKey);
    const signature = draftSignature(text, command);
    if (pending) {
      if (pending.text !== text || pending.command !== command) {
        this.pendingDraftWrites.set(storageKey, {
          workspaceId: pending.workspaceId,
          conversationId: pending.conversationId,
          text,
          updatedAt: pending.updatedAt,
          ...(command ? { command } : {}),
        });
        this.draftBaselines.set(storageKey, signature);
      }
    } else if (this.draftBaselines.get(storageKey) !== signature) {
      saveDraft(this.draftStorage(), workspaceId, storedConversation, text, Date.now(), command);
      this.draftBaselines.set(storageKey, signature);
    }
    return draft;
  }

  /** Takes the chips off a conversation; their writers forget them. */
  private takeChips(conversation: string): ReturnType<DcfHarnessComposerInsertService['readReferences']> {
    const chips = this.composerInsert.readReferences(conversation);
    for (const { writer, reference } of chips) {
      reference.remove?.();
      this.composerInsert.writeReference(conversation, null, writer);
    }
    return chips;
  }

  /** Gives the open conversation without a message what was written in the one just left, after what already waits there. */
  private moveComposerDraft(
    draft: WorkspaceComposerDraft | null,
    chips: ReturnType<DcfHarnessComposerInsertService['readReferences']>
  ): void {
    const target = this.sendKey();
    for (const { writer, reference } of chips) this.composerInsert.writeReference(target, reference, writer);
    if (!draft) return;
    for (const [key, entry] of this.composerDrafts) if (entry === draft) this.composerDrafts.delete(key);
    const workspaceId = this.activeWorkspaceId() ?? '';
    const held = this.composerDrafts.get(target) ?? {
      ...loadStoredDraft(this.draftStorage(), workspaceId, this.storedConversationId(target, workspaceId)),
      attachments: [],
    };
    const moved = joinDrafts(held, draft);
    if (!moved.text && !moved.attachments.length) return;
    this.composerDrafts.set(target, moved);
    this.persistConversationDraft(target, moved.text, moved.command);
    this.flushDraftWrites();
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
    this.untouched.add(sessionId);
    this.homes.set(sessionId, workspaceId);
    this.activeSessionId.set(sessionId);
    this.markFreshConversation(sessionId);
    this.addTab({ sessionId, title: '' });
    this.draftSessionId.set(null);
    this.chat.reset();
    this.clearQueueState(true);
    this.queuedSessionId = sessionId;
    this.contextReading.set(null);
    this.turnEvents.set([]);
    this.chat.configure({ sessionId });
    await this.navigateToRoute(workspaceId, sessionId);
  }

  /**
   * Sends the chat message, or queues it while a turn is running or the conversation is being read.
   * @summary When idle and no session is active, adopts the chat's session id as the active
   * session, adds its tab and mirrors `?sessionId=` in the route before sending so a reload
   * reopens the conversation. A message sent while a turn runs is queued and persisted under
   * the session-scoped queue key. With `interrupt` it goes to the head of the queue and the turn is
   * stopped, so it is the next one sent. The first message of a new conversation decides the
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
    const busy = this.sends.has(key) || this.chat.running() || kind === 'loading' || kind === 'following';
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
        this.sendKey() === key &&
        (this.activeSessionId() ?? this.chat.sessionId ?? null) === targetSession &&
        this.activeWorkspaceId() === targetWorkspace;
      const existing = stillHere
        ? this.queued()
        : targetSession
          ? loadQueue(this.queueStorage(), targetSession)
          : [];
      const next = interrupt ? [entry, ...existing] : [...existing, entry];
      if (!stillHere) {
        this.persistQueue(targetSession, next);
        return;
      }
      const sessionId = targetSession ?? this.activeSessionId() ?? this.chat.sessionId ?? null;
      if (sessionId) this.queuedSessionId = sessionId;
      this.queued.set(next);
      this.persistQueue(sessionId, next);
      if (!busy) this.flushQueued();
      // The message is taken; the stop shows its own progress.
      else if (interrupt && this.chat.running()) void this.chat.cancel();
      return;
    }
    if (this.newSessionIsolating()) {
      throw new Error(this.translate.instant('harness.workspace.composer.creatingWorktree'));
    }
    const send = {};
    this.sends.set(key, send);
    const initialWorkspace = this.activeWorkspaceId() ?? '';
    const initialStored = this.storedConversationId(key, initialWorkspace);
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
        held = this.composerDrafts.get(fresh);
        this.composerDrafts.delete(fresh);
      }
      const workspaceId = this.activeWorkspaceId();
      const expected = fresh ?? this.conversationId();
      const conversation = await this.adoptSession();
      const left = (): boolean =>
        this.activeWorkspaceId() !== workspaceId ||
        (this.activeSessionId() ?? this.chat.sessionId ?? null) !== conversation ||
        (expected !== null && conversation !== expected);
      if (left()) throw this.conversationChanged();
      if (conversation && this.untouched.delete(conversation) && this.newSessionMode) {
        this.selectApprovalMode(this.newSessionMode);
      }
      // Only a pending write delays the message.
      if (this.permissionWrite) await this.permissionWrite;
      if (left()) throw this.conversationChanged();
      const selection = choice;
      this.rememberModel(selection);
      const sentWorkspace = this.activeWorkspaceId() ?? initialWorkspace;
      const sentConversation = conversation ?? key;
      const sentStored = this.storedConversationId(sentConversation, sentWorkspace);
      const tracked = this.chat.tracksSendOutcome === true;
      let outcome: { onStored?: () => void; onRefused?: (error?: unknown) => void } | undefined;
      if (tracked) {
        this.markPendingSend(sentWorkspace, sentStored, message);
        outcome = {
          onStored: () => {
            this.settlePendingSend(sentWorkspace, sentStored, true);
            this.composerDrafts.delete(key);
            this.composerDrafts.delete(sentConversation);
            if (sentWorkspace !== initialWorkspace || sentStored !== initialStored) {
              this.forgetStoredDraft(initialWorkspace, initialStored);
            }
          },
          onRefused: () => this.settlePendingSend(sentWorkspace, sentStored, false),
        };
      }
      try {
        if (outcome) await this.chat.send(message, requestAttachments, [], selection, outcome);
        else await this.chat.send(message, requestAttachments, [], selection);
      } catch (error) {
        if (tracked) this.settlePendingSend(sentWorkspace, sentStored, false);
        throw error;
      }
      if (!tracked) {
        // A sent text never comes back, also when the composer did not report its clearing yet.
        this.forgetStoredDraft(initialWorkspace, initialStored);
        if (sentWorkspace !== initialWorkspace || sentStored !== initialStored) {
          this.forgetStoredDraft(sentWorkspace, sentStored);
        }
        this.composerDrafts.delete(key);
        this.composerDrafts.delete(sentConversation);
      }
    } catch (error) {
      if (held) this.composerDrafts.set(key, held);
      throw error;
    } finally {
      if (this.sends.get(key) === send) this.sends.delete(key);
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
          this.composerInsert.draftScope.set(from);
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
    this.sends.delete(attempt.conversation);
    this.undoMove(attempt);
  }

  /** Gives the conversation of a worktree move back to the workspace it came from. */
  private undoMove(attempt: FirstMessage): void {
    const move = attempt.move;
    attempt.move = undefined;
    if (move) {
      this.homes.set(attempt.conversation, move.from);
      const storedId = move.draft ? '' : attempt.conversation;
      this.migrateDraftScope(move.to, storedId, move.from, storedId);
    }
    if (!move?.draft) return;
    this.drafts.delete(move.to);
    this.drafts.set(move.from, attempt.conversation);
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
    this.isolationChoices.set(fresh, enabled);
    this.newSessionIsolate.set(enabled);
    this.newSessionIsolationError.set(null);
  }

  /** Marks a new conversation whose session has not started yet and resets its isolation state. */
  private markFreshConversation(conversationId: string): void {
    this.unstarted.add(conversationId);
    this.showFreshConversation(conversationId);
  }

  /** Ends the new-conversation state of one conversation and drops its isolation state. */
  private clearFreshConversation(conversationId: string): void {
    if (this.freshConversation() !== conversationId) return;
    this.isolationChoices.delete(conversationId);
    this.unstarted.delete(conversationId);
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
        const chosen = this.isolationChoices.get(conversationId);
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
    await this.loadWorkspaces();
    if (!open() || this.activeWorkspaceId() !== previousWorkspaceId) return false;
    // A conversation with a tab of its own is not the draft of the workspace, which stays there.
    const draft = this.activeSessionId() === null;
    attempt.move = { from: previousWorkspaceId, to: workspaceId, draft };
    this.homes.set(conversationId, workspaceId);
    // The navigation rebuilds the page, so whether the user works elsewhere is only known now.
    const mayFocus = this.composer?.mayFocus() ?? true;
    this.keepComposerDraft();
    const storedId = draft ? '' : conversationId;
    this.migrateDraftScope(previousWorkspaceId, storedId, workspaceId, storedId);
    this.activeWorkspaceId.set(workspaceId);
    if (draft) {
      this.draftSessionId.set(conversationId);
      this.drafts.delete(previousWorkspaceId);
      this.drafts.set(workspaceId, conversationId);
      this.composerInsert.nameDraft(workspaceId, conversationId);
    }
    this.composerInsert.draftScope.set(workspaceId);
    await this.navigateToRoute(workspaceId, this.activeSessionId());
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
        this.migrateDraftScope(workspaceId, '', workspaceId, sessionId);
        this.moveFastChoice(previous ?? '', sessionId);
        this.activeSessionId.set(sessionId);
        this.endDraft(sessionId);
        this.queuedSessionId = sessionId;
        this.addTab({ sessionId, title: '' });
        await this.navigateToRoute(this.activeWorkspaceId(), sessionId);
      }
    }
    return this.activeSessionId() ?? this.chat.sessionId ?? null;
  }

  /**
   * @description Re-read the durable history and append a slash-command row
   * @summary Follows {@link WorkspaceService.appendActionTranscript}: the log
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
   * from another tab). Then calls `POST /sessions/:id/rewind`, refreshes the sessions list, puts the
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
      await this.loadSessions();
      this.replaceTab(sessionId, childId);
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
   * @summary Refreshes the sessions list, so the child has its title and scope, and opens the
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
      await this.loadSessions();
      await this.openSession(childId, undefined, this.activeWorkspaceId());
      return childId;
    } catch (error) {
      this.chat.error.set(errorMessageOf(error));
      return null;
    }
  }

  /** Starts the next queued message once the chat is idle, updating the stored queue. */
  private flushQueued(): void {
    const { kind } = this.current();
    if (this.sends.has(this.sendKey()) || this.chat.running() || kind === 'loading' || kind === 'following') return;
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
      void this.chat.send(next.text, attachments, [], selection).catch((error) => {
        // The message stays queued for another try; the reason is shown.
        const kept = { ...next, attachments };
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
    const existing = this.composerDrafts.get(sessionId);
    if (existing) {
      const merged: WorkspaceComposerDraft = {
        ...existing,
        text: existing.text.trim() ? `${existing.text}\n\n${text}` : text,
      };
      this.composerDrafts.set(sessionId, merged);
      this.persistConversationDraft(sessionId, merged.text, merged.command);
      return true;
    }
    if (this.sendKey() === sessionId) {
      const draft: WorkspaceComposerDraft = { text, attachments: [] };
      this.composerDrafts.set(sessionId, draft);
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
    const known = this.sessions().find((session) => session.sessionId === sessionId);
    const resolvedTitle = title ?? known?.title ?? '';
    const resolvedWorkspace = workspaceId ?? this.workspaceOf(sessionId) ?? this.activeWorkspaceId();
    const current = this.activeWorkspaceId();
    if (current && resolvedWorkspace && resolvedWorkspace !== current) {
      if (!(await mayLeaveRightPanelWorkspace())) return;
    }
    const changed = this.activeSessionId() !== sessionId;
    if (changed) this.keepComposerDraft();
    if (resolvedWorkspace) this.activeWorkspaceId.set(resolvedWorkspace);
    this.markSessionRead(sessionId);
    this.activeSessionId.set(sessionId);
    this.draftSessionId.set(null);
    const fresh = this.unstarted.has(sessionId) ? sessionId : null;
    if (this.freshConversation() !== fresh) this.showFreshConversation(fresh);
    this.addTab({ sessionId, title: resolvedTitle });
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
      await this.navigateToRoute(this.activeWorkspaceId(), sessionId);
    }
    await looked;
  }

  // FUTURE SPLIT -> WorkspaceSessionsService: initial load orchestration (selection sync stays in WorkspaceSelectionService)
  private async initialize(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    await Promise.all([this.loadWorkspaces(), this.loadSessions(), this.loadModels()]);
    this.loading.set(false);
    if (this.isWorkspaceUrl(this.router.url)) await this.applyRouteSelection();
  }

  private isWorkspaceUrl(url: string): boolean {
    const path = url.split(/[?#]/)[0];
    return /^\/workspace\/[^/]+\/?$/.test(path);
  }

  private async loadWorkspaces(): Promise<void> {
    const seq = ++this.workspaceListSeq;
    this.workspacesLoaded = false;
    try {
      const workspaces = await this.api.listWorkspaces();
      if (seq !== this.workspaceListSeq) return;
      const list = (Array.isArray(workspaces) ? workspaces : []).filter(
        (workspace) => typeof workspace?.workspaceId === 'string' && workspace.workspaceId.length > 0
      );
      this.workspaces.set(list);
      this.workspacesLoaded = true;
      for (const workspace of list) {
        this.listedWorkspaceIds.add(workspace.workspaceId);
        this.removedWorkspaces.delete(workspace.workspaceId);
      }
    } catch (error) {
      if (seq !== this.workspaceListSeq) return;
      this.loadError.set(errorMessageOf(error));
    }
  }

  /**
   * Last durable order the page has of a conversation.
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
    this.shown.add(event.sessionId);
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
    try {
      const { running, pendingMessages } = await this.readSession(sessionId);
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
    const state: ConversationState = { kind: 'loading', sessionId, shown: true };
    this.conversation.set(state);
    // In this order: a message that is no longer pending has its turn in the log.
    const session = sessionId ? await this.sessionNow(sessionId) : null;
    const events = await this.refreshContextReading();
    // The queue may go on now: a mode being written applies to it.
    if (this.permissionWrite) await this.permissionWrite;
    if (this.current() !== state) return;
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
  private turnBeganElsewhere(sessionId: string | null): void {
    if (!sessionId || sessionId !== this.activeSessionId()) return;
    const state = this.current();
    // A look on its way may have read too early; the one that ends a load comes after this.
    if (state.kind !== 'idle' && !(state.kind === 'loading' && state.shown)) return;
    if (!this.chat.running() && !this.sends.has(sessionId)) void this.look(sessionId);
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

  private async loadSessions(): Promise<void> {
    try {
      const sessions = await this.api.listSessions();
      this.sessions.set(Array.isArray(sessions) ? sessions : []);
    } catch (error) {
      this.loadError.set(errorMessageOf(error));
    } finally {
      this.sessionsSettled.set(true);
    }
  }

  private async loadLastUsed(): Promise<void> {
    try {
      const last = await this.api.lastUsedModels();
      this.lastUsed.set({ workspaces: last?.workspaces ?? {}, providers: last?.providers ?? {} });
    } catch {
      // Without the memory the chat starts from the default.
    }
  }

  private async loadSavedDefault(): Promise<void> {
    try {
      this.savedDefault.set((await this.providersApi.providerDefault()) ?? null);
    } catch {
      // A default that cannot be read is no default.
    }
  }

  private async loadModels(): Promise<void> {
    try {
      const [providers] = await Promise.all([
        this.providersApi.aiProviders(),
        this.loadLastUsed(),
        this.loadSavedDefault(),
      ]);
      const models = modelsOf(Array.isArray(providers) ? providers : []);
      this.models.set(models);
      this.noProvider.set(models.length === 0);
      if (!models.length) this.selectedModel.set(null);
    } catch {
      // The selector renders the empty list when the provider catalogue is unavailable.
    } finally {
      this.resolveModel();
    }
  }

  // FUTURE SPLIT -> WorkspaceTabsService: tab open/update and title sync
  /**
   * Gives the empty conversation of a workspace its id and configures the chat with it, so the
   * first message is sent under the id the panel already works with. Nothing is saved.
   */
  private startDraft(workspaceId: string): void {
    this.abandonFirstMessage();
    const sessionId = this.drafts.get(workspaceId) ?? freshSessionId();
    if (!this.drafts.has(workspaceId)) this.untouched.add(sessionId);
    this.drafts.set(workspaceId, sessionId);
    this.homes.set(sessionId, workspaceId);
    this.draftSessionId.set(sessionId);
    this.markFreshConversation(sessionId);
    // The composer files what is written for the unstarted conversation under the same id.
    this.composerInsert.nameDraft(workspaceId, sessionId);
    this.chat.configure({ sessionId });
  }

  /** The conversation that had this draft id is saved now. */
  private endDraft(sessionId: string): void {
    this.draftSessionId.set(null);
    for (const [workspaceId, draft] of this.drafts) if (draft === sessionId) this.drafts.delete(workspaceId);
  }

  private addTab(tab: WorkspaceTab): void {
    this.openTabs.update((tabs) => {
      const existing = tabs.find((entry) => entry.sessionId === tab.sessionId);
      if (existing) {
        const title = tab.title || existing.title;
        return title === existing.title
          ? tabs
          : tabs.map((entry) => (entry.sessionId === tab.sessionId ? { ...entry, title } : entry));
      }
      return [...tabs, tab];
    });
  }

  /**
   * Puts a session in the tab of another one, keeping the tab position.
   * @param {string} sessionId - session whose tab is replaced; when it has none, opening the next
   * session adds a tab as usual.
   * @param {string} nextId - session that takes the tab.
   */
  private replaceTab(sessionId: string, nextId: string): void {
    this.openTabs.update((tabs) =>
      tabs
        .filter((tab) => tab.sessionId !== nextId)
        .map((tab) => (tab.sessionId === sessionId ? { ...tab, sessionId: nextId } : tab))
    );
  }

  private syncTabTitles(): void {
    const titles = new Map(this.sessions().map((session) => [session.sessionId, session.title]));
    this.openTabs.update((tabs) =>
      tabs.map((tab) => {
        const title = titles.get(tab.sessionId);
        return title && title !== tab.title ? { ...tab, title } : tab;
      })
    );
  }

  // FUTURE SPLIT -> WorkspaceSelectionService: route selection, redirects and navigation
  private async applyRouteSelection(): Promise<void> {
    if (!this.isWorkspaceUrl(this.router.url)) return;
    const { workspaceId, sessionId } = this.routeSelection();
    if (!workspaceId) {
      await this.router.navigateByUrl('/home');
      return;
    }
    if (this.workspaceRemoved(workspaceId)) {
      await this.redirectUnknownWorkspace(workspaceId);
      return;
    }
    if (
      this.workspacesLoaded &&
      this.workspaces().length > 0 &&
      !this.workspaceListed(workspaceId) &&
      (this.activeWorkspaceId() !== workspaceId ||
        !this.listedWorkspaceIds.has(workspaceId))
    ) {
      await this.redirectUnknownWorkspace(workspaceId);
      return;
    }
    if (this.activeWorkspaceId() !== workspaceId) {
      this.keepComposerDraft();
      this.activeWorkspaceId.set(workspaceId);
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

  private async redirectUnknownWorkspace(workspaceId: string): Promise<void> {
    await this.redirectUnavailableWorkspace(
      workspaceId,
      'harness.workspace.route.unknownWorkspace'
    );
  }

  /** Leaves a workspace that is no longer usable and returns to the home screen. */
  private async redirectUnavailableWorkspace(
    workspaceId: string,
    messageKey: string
  ): Promise<void> {
    if (this.redirectingUnknown) return;
    this.redirectingUnknown = true;
    try {
      void getNgxToast().error(this.translate.instant(messageKey, { id: workspaceId }));
      this.leaveOpenConversation(true);
      this.activeWorkspaceId.set(null);
      await this.router.navigateByUrl('/home');
    } finally {
      this.redirectingUnknown = false;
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

  /** Whether the workspace list still contains the workspace. */
  private workspaceListed(workspaceId: string): boolean {
    return this.workspaces().some((workspace) => workspace.workspaceId === workspaceId);
  }

  /** Whether the workspace was explicitly removed by a removal notice. */
  private workspaceRemoved(workspaceId: string): boolean {
    return !!workspaceId && this.removedWorkspaces.has(workspaceId);
  }

  /** Workspace id of the current route, or an empty string outside a workspace route. */
  private routeWorkspaceOrEmpty(): string {
    try {
      return this.routeWorkspaceId() ?? '';
    } catch {
      return '';
    }
  }

  private syncFromRoute(): void {
    void this.applyRouteSelection();
  }

  /** Current route workspace parameter and `sessionId` query parameter. */
  private routeSelection(): { workspaceId: string | null; sessionId: string | null } {
    const tree = this.router.parseUrl(this.router.url);
    const params = tree.queryParams ?? {};
    const value = params['sessionId'];
    const sessionId = typeof value === 'string' && value.length > 0 ? value : null;
    return { workspaceId: this.routeWorkspaceId(), sessionId };
  }

  /** Reads `workspaceId` from the activated route tree. */
  private routeWorkspaceId(): string | null {
    let workspaceId: string | null = null;
    const walk = (route: ActivatedRouteSnapshot): void => {
      const value = route.paramMap.get('workspaceId');
      if (value) workspaceId = value;
      for (const child of route.children) walk(child);
    };
    walk(this.router.routerState.snapshot.root);
    return workspaceId;
  }

  private async navigateToRoute(workspaceId: string | null, sessionId: string | null): Promise<void> {
    if (!workspaceId) return;
    const current = this.routeSelection();
    const here = current.workspaceId === workspaceId && current.sessionId === sessionId;
    // A navigation still running would leave this address when it ends: go over it.
    if (here && !this.router.currentNavigation()) return;
    const queryParams: Record<string, string> = {};
    if (sessionId) queryParams['sessionId'] = sessionId;
    await this.router.navigate(['/workspace', workspaceId], {
      queryParams,
      ...(here ? { onSameUrlNavigation: 'reload' as const } : {}),
    });
  }

  // FUTURE SPLIT -> WorkspaceSessionsService: durable transcript loading into the chat
  private async refreshContextReading(): Promise<HarnessSessionEvent[]> {
    const sessionId = this.activeSessionId();
    if (!sessionId) {
      this.contextReading.set(null);
      return [];
    }
    try {
      const events = await this.api.history(sessionId);
      if (this.activeSessionId() !== sessionId || !Array.isArray(events)) return [];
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
        this.sessions().find((session) => session.sessionId === sessionId)?.model;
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
    // A row being appended was read for the transcript this one replaces.
    this.transcriptSeq += 1;
    const state: ConversationState = { kind: 'loading', sessionId, shown: false };
    this.conversation.set(state);
    const readLog = async (): Promise<HarnessSessionEvent[]> => {
      const events = await this.api.history(sessionId);
      return joinLog(Array.isArray(events) ? events : [], this.turnEvents());
    };
    let start: HarnessSessionEvent | undefined;
    let awaited: string | undefined;
    let failure: unknown;
    try {
      let [session, log] = await Promise.all([this.sessionNow(sessionId), readLog()]);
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
        const storedConversation = this.storedConversationId(sessionId, workspaceId);
        const pending = this.pendingSend(workspaceId, storedConversation);
        if (pending) {
          const accepted = log.some(
            (event) => event.type === 'user/message' && userMessageText(event).trim() === pending.trim()
          );
          this.settlePendingSend(workspaceId, storedConversation, accepted);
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
    if (this.sessions().some((session) => session.sessionId === sessionId)) {
      this.chat.error.set(errorMessageOf(failure));
    }
    this.flushAfterLoad(sessionId);
  }
}
