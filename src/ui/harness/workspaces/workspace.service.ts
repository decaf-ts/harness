/**
 * @module harness-ui/workspaces/workspace-page
 * @description Shared state of the Workspace page slots.
 * @summary Holds the workspace/session lists, the active workspace and session, the open tabs, the
 * inspector visibility, the curated model/effort selection and the approval mode. Slot components
 * inject it instead of receiving inputs from each other. Chat state stays in the root
 * {@link AgentChatService}; selecting a session resets and configures it and loads the durable
 * transcript through {@link HarnessWorkspaceApi.history}.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { AgentChatService } from '@harness/agent';
import type {
  AgentChatModel,
  AgentChatModelFavorite,
  AgentChatModelReasoning,
  AgentChatModelSelection,
  AgentChatStagedAttachment,
  DcfAgentChatComponent,
} from '@harness/agent';
import { projectSessionEvents, projectSessionTurns } from '@decaf-ts/harness/shared';
import type { LlmProviderDescriptor, SessionEvent, SessionTurnProjection } from '@decaf-ts/harness/shared';
import { filter } from 'rxjs';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { sessionTranscript } from './harness-session-transcript';
import { HARNESS_WORKSPACE_API } from './workspace-api';
import type { HarnessSession, HarnessSessionEvent, WorkspaceSummary } from './workspace-api';

export type { WorkspaceSummary };

/** One open session tab of the Workspace page. */
export interface WorkspaceTab {
  sessionId: string;
  title: string;
}

/** One user message queued while a turn is running. */
export interface WorkspaceQueuedMessage {
  id: string;
  text: string;
  attachments: AgentChatStagedAttachment[];
}

/** Live SSE frame handed to the workspace for turn folding. */
export interface WorkspaceLiveFrame {
  kind?: string;
  channel?: string;
  sessionId?: string;
  data?: unknown;
}

const LIVE_TURN_CHANNELS = new Set([
  'turn/start',
  'turn/end',
  'step/start',
  'step/end',
  'user/message',
  'system/message',
  'context/latest-reminder',
  'skills/catalog-update',
  'assistant/message',
  'tool/call',
  'tool/result',
]);

/** Approval mode choices offered by the composer selector. */
export type WorkspaceApprovalMode = 'agent' | 'edits' | 'auto' | 'full';

/** Approval modes in display order. */
export const WORKSPACE_APPROVAL_MODES: readonly WorkspaceApprovalMode[] = ['agent', 'edits', 'auto', 'full'];

/** Per-session auto-compact thresholds offered by the model panel. */
export type WorkspaceAutoCompact = 'auto' | '200k' | '1m';

/** `localStorage` key holding the persisted model favourites. */
export const MODEL_FAVORITES_STORAGE_KEY = 'dcf-harness.chat.model-favorites';

/** Normalizes a stored auto-compact value, defaulting to `auto`. */
function normalizeAutoCompact(value: unknown): WorkspaceAutoCompact {
  return value === '200k' || value === '1m' ? value : 'auto';
}

/** Reads the stored model favourites; invalid payloads start empty. */
function loadFavorites(): AgentChatModelFavorite[] {
  const store = (globalThis as { localStorage?: Storage }).localStorage;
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
  const store = (globalThis as { localStorage?: Storage }).localStorage;
  if (!store) return;
  try {
    store.setItem(MODEL_FAVORITES_STORAGE_KEY, JSON.stringify(favorites));
  } catch {
    // Storage may be unavailable (private mode, quota); favourites remain in memory.
  }
}

/** Internal shape of the @ai-sdk chat owned by {@link AgentChatService}. */
type SdkChat = DcfAgentChatComponent['service']['chat'];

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

/**
 * Reasoning efforts per provider id. The catalogue (`/ai/providers`) does not advertise reasoning metadata
 * yet, so the selector would hide its reasoning row; DeepSeek models take `high` and `max` (the dsh harness
 * sends both as `reasoningEffort`). No default effort: the selector offers "provider default" first.
 */
const REASONING_BY_PROVIDER: Readonly<Record<string, AgentChatModelReasoning>> = {
  deepseek: {
    efforts: [
      { id: 'high', name: 'High' },
      { id: 'max', name: 'Max' },
    ],
  },
};

/** Flattens the provider catalogue into the selector model list. */
function modelsOf(providers: LlmProviderDescriptor[]): AgentChatModel[] {
  const seen = new Set<string>();
  const models: AgentChatModel[] = [];
  for (const provider of providers) {
    const group = provider.label ?? provider.id;
    const fastModels = provider.fastModels ?? [];
    for (const model of provider.models ?? []) {
      const key = `${group}:${model}`;
      if (!model || seen.has(key)) continue;
      seen.add(key);
      const reasoning = REASONING_BY_PROVIDER[provider.id];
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
      });
    }
  }
  const uniqueIds = new Set<string>();
  return models.filter((model) => {
    if (uniqueIds.has(model.id)) return false;
    uniqueIds.add(model.id);
    return true;
  });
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
 *   `openSessionInternal`, `loadTranscript`, `transcriptSeq`, `sdkChat`, and the
 *   `chat.running` effect that reloads sessions.
 * - `WorkspaceTabsService` (c): open tabs of the topbar. Members: `openTabs`, `activeTitle`,
 *   `addTab`, `syncTabTitles`.
 * - `WorkspaceChatSettingsService` (d): composer model/effort/approval selection. Members:
 *   `models`, `selectedModel`, `selectedEffort`, `approvalMode`, `modelSelection`, `selectModel`,
 *   `selectEffort`, `selectApprovalMode`, `loadModels`, `modelsOf`, `REASONING_BY_PROVIDER`.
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
 * @memberOf module:harness-ui/workspaces/workspace-page
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceService {
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly chat = inject(AgentChatService);
  private readonly router = inject(Router);
  private readonly translate = inject(NgxTranslateService);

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
  // FUTURE SPLIT -> WorkspaceTabsService: open tabs of the topbar
  /** Open session tabs. */
  readonly openTabs = signal<WorkspaceTab[]>([]);
  /** Messages queued while a turn is running, flushed one by one when it goes idle. */
  readonly queued = signal<WorkspaceQueuedMessage[]>([]);

  // FUTURE SPLIT -> WorkspaceChatSettingsService: composer model/effort/approval settings
  /** Models offered by the composer selector. */
  readonly models = signal<AgentChatModel[]>([]);
  /** Selected model, or `null` until the catalogue loads. */
  readonly selectedModel = signal<AgentChatModel | null>(null);
  /** Selected reasoning effort id, or `null` for the provider default. */
  readonly selectedEffort = signal<string | null>(null);
  /** Selected approval mode. */
  readonly approvalMode = signal<WorkspaceApprovalMode>('edits');
  /** Whether Fast mode is on; valid only while the selected model supports it. */
  readonly fastMode = signal(false);
  /** Per-session auto-compact setting mirrored to the session's stored settings. */
  readonly autoCompact = signal<WorkspaceAutoCompact>('auto');
  /** Model favourites persisted in `localStorage`. */
  readonly favorites = signal<AgentChatModelFavorite[]>(loadFavorites());
  /** Context-window reading folded from the active session's event history. */
  readonly contextReading = signal<{ used: number; window: number } | null>(null);
  /** Current git branch of the active workspace, or `null` when unavailable. */
  readonly branch = signal<string | null>(null);
  /** Durable and live events of the active session folded into turns. */
  private readonly turnEvents = signal<HarnessSessionEvent[]>([]);
  /** Projected turns of the active session (history plus live frames). */
  readonly turns = computed<SessionTurnProjection[]>(() =>
    projectSessionTurns(this.turnEvents() as unknown as SessionEvent[], {
      sessionId: this.activeSessionId() ?? '',
    })
  );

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
      ...(model.provider ? { provider: model.provider } : {}),
      model: model.id,
      ...(effort ? { reasoningEffort: effort } : {}),
      ...(this.fastMode() && model.supportsFast === true ? { fastMode: true } : {}),
    };
  });

  // FUTURE SPLIT -> WorkspaceSessionsService: init/transcript bookkeeping fields
  private initPromise: Promise<void> | null = null;
  private transcriptSeq = 0;
  private branchSeq = 0;
  private queuedSequence = 0;
  private wasRunning = false;
  private workspacesLoaded = false;
  private redirectingUnknown = false;

  // FUTURE SPLIT -> WorkspaceSelectionService: route-change subscription (sessions effect moves too)
  constructor() {
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef))
      )
      .subscribe(() => {
        if (this.isWorkspaceUrl(this.router.url)) this.syncFromRoute();
      });
    effect(() => {
      const running = this.chat.running();
      untracked(() => {
        if (this.wasRunning && !running) {
          void this.loadSessions().then(() => {
            this.syncTabTitles();
            return this.refreshContextReading();
          });
          this.flushQueued();
        }
        this.wasRunning = running;
      });
    });
    effect(() => {
      const settings = this.activeSession()?.settings;
      untracked(() => this.autoCompact.set(normalizeAutoCompact(settings?.['autoCompact'])));
    });
    effect(() => {
      const workspaceId = this.activeWorkspaceId();
      untracked(() => {
        void this.loadBranch(workspaceId);
      });
    });
  }

  // FUTURE SPLIT -> WorkspaceService (coordinator): calls each split service's load once; stays the entry point
  /** Loads the page data once and applies the route query params. */
  init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.initialize();
    return this.initPromise;
  }

  /** Reloads the workspaces, sessions and providers after a failure. */
  async refresh(): Promise<void> {
    await Promise.all([this.loadWorkspaces(), this.loadSessions(), this.loadModels()]);
  }

  // FUTURE SPLIT -> WorkspaceChatSettingsService: model/effort/approval setters and payload
  /** Sets the selected model and resets the effort to the model default. */
  selectModel(model: AgentChatModel): void {
    this.selectedModel.set(model);
    this.selectedEffort.set(model.reasoning?.defaultEffort ?? null);
    this.fastMode.set(model.supportsFast === true && this.fastMode());
  }

  /** Sets Fast mode; ignored unless the selected model supports it. */
  selectFastMode(enabled: boolean): void {
    this.fastMode.set(enabled && this.selectedModel()?.supportsFast === true);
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
  }

  /** Sets the approval mode. */
  selectApprovalMode(mode: WorkspaceApprovalMode): void {
    this.approvalMode.set(mode);
  }

  // FUTURE SPLIT -> WorkspaceSessionsService/WorkspaceSelectionService: session opening and selection
  /** Opens a session into the chat, adds its tab and mirrors it in the route. */
  async openSession(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    await this.openSessionInternal(sessionId, title, workspaceId, true);
  }

  /** Switches the active workspace and navigates to `/workspace/<id>`. */
  async selectWorkspace(workspaceId: string): Promise<void> {
    if (!workspaceId || workspaceId === this.activeWorkspaceId()) return;
    this.activeWorkspaceId.set(workspaceId);
    this.activeSessionId.set(null);
    this.chat.reset();
    this.queued.set([]);
    this.contextReading.set(null);
    this.turnEvents.set([]);
    await this.navigateToRoute(workspaceId, null);
  }

  /** Starts a fresh session, opens its tab and clears the route `sessionId`. */
  async newSession(): Promise<void> {
    const workspaceId = this.activeWorkspaceId();
    if (!workspaceId) return;
    const sessionId = freshSessionId();
    this.activeSessionId.set(sessionId);
    this.addTab({ sessionId, title: '' });
    this.chat.reset();
    this.queued.set([]);
    this.contextReading.set(null);
    this.turnEvents.set([]);
    this.chat.configure({ sessionId });
    await this.navigateToRoute(workspaceId, null);
  }

  /** Sends the chat message, or queues it while a turn is running. */
  async sendMessage(message: string, attachments: AgentChatStagedAttachment[] = []): Promise<void> {
    if (this.chat.running()) {
      this.queued.update((current) => [
        ...current,
        {
          id: `queued:${++this.queuedSequence}`,
          text: message,
          attachments,
        },
      ]);
      return;
    }
    await this.chat.send(message, attachments, [], this.modelSelection());
  }

  /** Starts the next queued message once the chat is idle. */
  private flushQueued(): void {
    if (this.chat.running()) return;
    const current = this.queued();
    const [next, ...rest] = current;
    if (!next) return;
    this.queued.set(rest);
    void this.chat.send(next.text, next.attachments, [], this.modelSelection());
  }

  private async openSessionInternal(
    sessionId: string,
    title: string | undefined,
    workspaceId: string | null | undefined,
    navigate: boolean
  ): Promise<void> {
    const known = this.sessions().find((session) => session.sessionId === sessionId);
    const resolvedTitle = title ?? known?.title ?? '';
    const resolvedWorkspace = workspaceId ?? known?.workspaceId ?? this.activeWorkspaceId();
    if (resolvedWorkspace) this.activeWorkspaceId.set(resolvedWorkspace);
    const changed = this.activeSessionId() !== sessionId;
    this.activeSessionId.set(sessionId);
    this.addTab({ sessionId, title: resolvedTitle });
    if (changed) {
      this.chat.reset();
      this.queued.set([]);
      this.turnEvents.set([]);
      this.chat.configure({ sessionId });
      await this.loadTranscript(sessionId);
    }
    if (navigate) await this.navigateToRoute(this.activeWorkspaceId(), sessionId);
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
    this.workspacesLoaded = false;
    try {
      const workspaces = await this.api.listWorkspaces();
      this.workspaces.set(
        workspaces.filter((workspace) => typeof workspace?.workspaceId === 'string' && workspace.workspaceId.length > 0)
      );
      this.workspacesLoaded = true;
    } catch (error) {
      this.loadError.set(errorMessageOf(error));
    }
  }

  /**
   * Folds one live SSE frame of the active session into the turn log.
   * @param {WorkspaceLiveFrame} frame - SSE frame (`kind`, `channel`, `sessionId`, `data`).
   */
  recordLiveFrame(frame: WorkspaceLiveFrame): void {
    if (!frame || frame.kind === 'session' || frame.channel === 'session/event') return;
    const channel = frame.channel;
    if (!channel || !LIVE_TURN_CHANNELS.has(channel)) return;
    const data = frame.data && typeof frame.data === 'object' ? (frame.data as Record<string, any>) : {};
    const sessionId =
      typeof frame.sessionId === 'string'
        ? frame.sessionId
        : typeof data['sessionId'] === 'string'
          ? data['sessionId']
          : undefined;
    if (!sessionId || sessionId !== this.activeSessionId()) return;
    const ts =
      typeof data['ts'] === 'number' && Number.isFinite(data['ts']) ? data['ts'] : Date.now();
    this.turnEvents.update((events) => {
      const seq = events.length > 0 ? events[events.length - 1].seq + 1 : 0;
      return [
        ...events,
        { id: `live:${sessionId}:${seq}`, sessionId, seq, type: channel, payload: data, ts },
      ];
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
    }
  }

  private async loadModels(): Promise<void> {
    try {
      const providers = await this.api.aiProviders();
      const models = modelsOf(Array.isArray(providers) ? providers : []);
      this.models.set(models);
      if (!this.selectedModel() && models.length > 0) {
        this.selectModel(models[0]);
      }
    } catch {
      // The selector renders the empty list when the provider catalogue is unavailable.
    }
  }

  // FUTURE SPLIT -> WorkspaceTabsService: tab open/update and title sync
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
    if (this.workspacesLoaded && !this.workspaces().some((workspace) => workspace.workspaceId === workspaceId)) {
      await this.redirectUnknownWorkspace(workspaceId);
      return;
    }
    if (this.activeWorkspaceId() !== workspaceId) {
      this.activeWorkspaceId.set(workspaceId);
      this.activeSessionId.set(null);
      this.chat.reset();
      this.queued.set([]);
      this.contextReading.set(null);
      this.turnEvents.set([]);
    }
    if (sessionId) {
      if (sessionId !== this.activeSessionId()) {
        await this.openSessionInternal(sessionId, undefined, workspaceId, false);
      }
    } else if (this.activeSessionId()) {
      this.activeSessionId.set(null);
      this.chat.reset();
      this.queued.set([]);
      this.contextReading.set(null);
      this.turnEvents.set([]);
    }
  }

  private async redirectUnknownWorkspace(workspaceId: string): Promise<void> {
    if (this.redirectingUnknown) return;
    this.redirectingUnknown = true;
    try {
      void getNgxToast().error(
        this.translate.instant('harness.workspace.route.unknownWorkspace', { id: workspaceId })
      );
      this.activeWorkspaceId.set(null);
      this.activeSessionId.set(null);
      this.chat.reset();
      this.queued.set([]);
      this.turnEvents.set([]);
      await this.router.navigateByUrl('/home');
    } finally {
      this.redirectingUnknown = false;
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
    if (current.workspaceId === workspaceId && current.sessionId === sessionId) return;
    const queryParams: Record<string, string> = {};
    if (sessionId) queryParams['sessionId'] = sessionId;
    await this.router.navigate(['/workspace', workspaceId], { queryParams });
  }

  // FUTURE SPLIT -> WorkspaceSessionsService: durable transcript loading into the chat
  private sdkChat(): SdkChat | null {
    const service = this.chat as unknown as { chat?: SdkChat };
    return service.chat ?? null;
  }

  private async refreshContextReading(): Promise<void> {
    const sessionId = this.activeSessionId();
    if (!sessionId) {
      this.contextReading.set(null);
      return;
    }
    try {
      const events = await this.api.history(sessionId);
      if (this.activeSessionId() !== sessionId) return;
      this.applyContextReading(sessionId, Array.isArray(events) ? events : []);
    } catch {
      // Keep the last known reading when the refresh fails.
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

  private async loadTranscript(sessionId: string): Promise<void> {
    const seq = ++this.transcriptSeq;
    try {
      const events = await this.api.history(sessionId);
      if (seq !== this.transcriptSeq || this.activeSessionId() !== sessionId) return;
      const list = Array.isArray(events) ? events : [];
      this.applyContextReading(sessionId, list);
      this.turnEvents.set(list);
      const { messages } = sessionTranscript(list);
      const sdk = this.sdkChat();
      if (sdk && !this.chat.running()) sdk.messages = messages;
    } catch (error) {
      if (seq !== this.transcriptSeq || this.activeSessionId() !== sessionId) return;
      if (this.sessions().some((session) => session.sessionId === sessionId)) {
        this.chat.error.set(errorMessageOf(error));
      }
    }
  }
}
