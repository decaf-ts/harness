/**
 * @module harness-workspaces/ui/services/workspace.service
 * @description Lists, catalogue and route of the Workspace page.
 * @summary Holds the workspaces and conversations lists, the model catalogue, last used models,
 * the saved default, favourites and open tabs, the removed workspaces and the notices of what
 * was removed, and reads the route. For the focused pane it gives the members somebody outside a
 * chat reads, as signals that follow the pane with the focus. The rules of one conversation live in
 * {@link DcfHarnessConversationService}; what survives a pane lives in
 * {@link DcfHarnessDraftsService}; the panes and the address live in
 * {@link DcfHarnessPanesService}.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import type { WorkspaceApprovalMode } from '@decaf-ts/harness-chat/ui/shell';
import type { HarnessWorkspacePage } from '@decaf-ts/harness-core/ui/common';
import {
  HARNESS_PROVIDERS_API,
  HARNESS_WORKSPACE_API,
  HARNESS_WORKSPACE_NOTICES,
} from '@decaf-ts/harness-core/ui/common';
import type {
  HarnessSession,
  ProjectView,
  WorkspaceSummary,
} from '@decaf-ts/harness-core/ui/common';
import { HARNESS_UPDATES } from '@decaf-ts/harness-core/ui/shell';
import type { HarnessUpdates } from '@decaf-ts/harness-core/ui/shell';
import type {
  AgentChatModel,
  AgentChatModelFavorite,
  AgentChatModelReasoning,
} from '@decaf-ts/harness-chat/shared';
import { PROJECT_UPDATES } from '@decaf-ts/harness/shared';
import type { ILastUsedModels, IModelRoute, LlmProviderDescriptor } from '@decaf-ts/harness/shared';
import { filter } from 'rxjs';
import { isNotFoundError } from '../helpers/workspace-activity-model';
import { errorMessageOf, localStorageOrNull } from '../helpers/workspace-browser';
import { DcfHarnessDraftsService } from './drafts.service';
import { DcfHarnessPanesService, routeSelectionOf, workspaceIdOfRoute } from './panes.service';
import type { DcfHarnessConversationService } from './conversation.service';
import type { DcfHarnessRouteSelection } from './panes.service';
import type { Signal } from '@angular/core';

export type { WorkspaceLiveFrame } from '@decaf-ts/harness-core/ui/common';
export type { WorkspaceQueuedMessage } from '../helpers/workspace-queue-state';

export type { WorkspaceSummary };

/** One open session tab of the Workspace page. */
export interface WorkspaceTab {
  sessionId: string;
  title: string;
}

/** `localStorage` key holding the persisted model favourites. */
export const MODEL_FAVORITES_STORAGE_KEY = 'dcf-harness.chat.model-favorites';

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

/** The reasoning row of the selector for the efforts a provider offers; "provider default" comes first. */
function reasoningOf(efforts: readonly string[] | undefined): AgentChatModelReasoning | undefined {
  if (!efforts?.length) return undefined;
  return { efforts: efforts.map((id) => ({ id, name: id.charAt(0).toUpperCase() + id.slice(1) })) };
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
 * @description Root-provided store of the Workspace page lists and route
 * @summary Keeps the workspaces and conversations lists, models, last used, default, favourites,
 * open tabs, loading, removed workspaces, the notices of what was removed and the reading of the
 * route. For the focused pane it gives the members somebody outside a chat reads, through getters
 * of that pane's signals.
 * @class WorkspaceService
 * @memberOf module:harness-workspaces/ui/services/workspace.service
 */
@Injectable({ providedIn: 'root' })
export class WorkspaceService implements HarnessWorkspacePage {
  private readonly api = inject(HARNESS_WORKSPACE_API);
  private readonly providersApi = inject(HARNESS_PROVIDERS_API);
  private readonly router = inject(Router);
  private readonly translate = inject(NgxTranslateService);
  private readonly panes = inject(DcfHarnessPanesService);
  private readonly drafts = inject(DcfHarnessDraftsService);

  /** Registered workspaces. */
  readonly workspaces = signal<WorkspaceSummary[]>([]);
  /**
   * The conversations this page knows: the ones it opened. Never all there are: the side menu and the settings read their own
   * lists by page, and to know whether the server has another one, ask {@link shownByServer}.
   */
  readonly sessions = signal<HarnessSession[]>([]);
  /** Whether the lists are loading. */
  readonly loading = signal(false);
  /** Last list load failure, if any. */
  readonly loadError = signal<string | null>(null);
  /** Open session tabs. */
  readonly openTabs = signal<WorkspaceTab[]>([]);
  /** Models offered by the composer selector. */
  readonly models = signal<AgentChatModel[]>([]);
  /** Whether the catalogue answered and offers no model: no provider is configured. */
  readonly noProvider = signal(false);
  /** Model favourites persisted in `localStorage`. */
  readonly favorites = signal<AgentChatModelFavorite[]>(loadFavorites());
  /** The models the user used last, as the server remembers them. */
  readonly lastUsed = signal<ILastUsedModels>({ workspaces: {}, providers: {} });
  /** Default provider and model of the settings. */
  readonly savedDefault = signal<IModelRoute | null>(null);
  /** Defaults of the project that holds the active folder, or `null` when none answers. */
  readonly projectDefaults = signal<ProjectView['defaults'] | null>(null);
  /** Request generation of the project defaults, so an older answer never replaces a newer one. */
  private projectDefaultsSeq = 0;
  /** The page read its lists once: before that a routed session looks new. */
  private readonly listsRead = signal(false);
  /** Conversations asked to the server, whatever it answered. */
  private readonly askedSessions = signal<ReadonlySet<string>>(new Set());
  /** Goes up each time the open conversations were read again, as after an answer: the side menu reads its first page again. */
  readonly sessionsRead = signal(0);
  private initPromise: Promise<void> | null = null;
  private workspacesLoaded = false;
  /** Request generation of the workspace list, so an older answer never replaces a newer one. */
  private workspaceListSeq = 0;
  /** Workspace ids seen in a successful list; a workspace the tab never saw is truly gone on its address. */
  private readonly listedWorkspaceIds = new Set<string>();
  /** Workspaces explicitly removed since this page loaded; their drafts never come back until they reappear. */
  private readonly removedWorkspaces = new Set<string>();
  private redirectingUnknown = false;
  /** Conversations the server has shown to this page, by a good read or a stored event; see {@link shownByServer}. */
  private readonly shown = new Set<string>();

  /**
   * The conversation of the pane with the focus. Reading it tracks the focus and the list of panes,
   * so the signals below follow the pane that has the focus, not the one of the first read.
   */
  private readonly focusedPane = computed(() => this.panes.focused());

  /** Active workspace id of the focused pane (route parameter `workspaceId`). */
  readonly activeWorkspaceId: Signal<string | null> = computed(() => this.focusedPane().activeWorkspaceId());

  /** Active session id of the focused pane (query param `sessionId`). */
  readonly activeSessionId: Signal<string | null> = computed(() => this.focusedPane().activeSessionId());

  /**
   * Id the first message of the empty conversation will use, or `null` when a session is open.
   * The panel of the conversation works with it before anything is saved.
   */
  readonly draftSessionId: Signal<string | null> = computed(() => this.focusedPane().draftSessionId());

  /** Active workspace descriptor of the focused pane, or `null`. */
  readonly activeWorkspace: Signal<WorkspaceSummary | null> = computed(() => this.focusedPane().activeWorkspace());

  /** Active session row of the focused pane, or `null`. */
  readonly activeSession: Signal<HarnessSession | null> = computed(() => this.focusedPane().activeSession());

  /** Display title of the active session. */
  readonly activeTitle: Signal<string> = computed(() => this.focusedPane().activeTitle());

  /** Selected model of the focused pane, or `null` until the catalogue loads. */
  readonly selectedModel: Signal<AgentChatModel | null> = computed(() => this.focusedPane().selectedModel());

  /** Selected reasoning effort id of the focused pane, or `null` for the provider default. */
  readonly selectedEffort: Signal<string | null> = computed(() => this.focusedPane().selectedEffort());

  /** Selected approval mode of the focused pane. */
  readonly approvalMode: Signal<WorkspaceApprovalMode | 'read-only'> = computed(() => this.focusedPane().approvalMode());

  /** Whether the worktree choice applies to the open new conversation of the focused pane. */
  readonly newSessionIsolationAvailable: Signal<boolean> = computed(() =>
    this.focusedPane().newSessionIsolationAvailable()
  );

  /** Worktree choice of the open new conversation of the focused pane. */
  readonly newSessionIsolate: Signal<boolean> = computed(() => this.focusedPane().newSessionIsolate());

  /** Whether the worktree of a new conversation is being created for its first message. */
  readonly newSessionIsolating: Signal<boolean> = computed(() => this.focusedPane().newSessionIsolating());

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(destroyRef)
      )
      .subscribe(() => {
        if (this.isWorkspaceUrl(this.router.url)) this.syncFromRoute();
        else this.panes.leavePage();
      });
    const notices = inject(HARNESS_WORKSPACE_NOTICES, { optional: true });
    const stopNotices = notices?.onNotice((notice) => {
      if (notice.type === 'session-removed') this.forgetArchivedSession(notice.sessionId);
      if (notice.type === 'session-deleted') this.forgetDeletedSession(notice.sessionId);
      if (notice.type === 'session-title') void this.refreshSessionTitle(notice.sessionId);
      if (notice.type === 'workspace-removed') this.panes.forgetWorkspace(notice.workspaceId);
      for (const conversation of this.panes.liveConversations()) {
        if (notice.type === 'session-live' && notice.running) conversation.turnBeganElsewhere(notice.sessionId);
        if (notice.type === 'session-goal' && notice.sessionId === conversation.activeSessionId()) {
          void conversation.refreshGoal(notice.sessionId);
        }
      }
    });
    // A hidden tab hears no notice: what began meanwhile is looked for when it comes back.
    const stopConnected = notices?.onConnected(() => {
      for (const conversation of this.panes.liveConversations()) {
        conversation.turnBeganElsewhere(conversation.activeSessionId());
        void conversation.refreshGoal();
      }
      for (const { sessionId } of this.panes.paneInfos()) if (sessionId) void this.dropGoneSession(sessionId);
    });
    destroyRef.onDestroy(() => {
      stopNotices?.();
      stopConnected?.();
    });
    effect(() => {
      const workspaceId = this.activeWorkspaceId();
      untracked(() => void this.readProjectDefaults(workspaceId));
    });
    const updates = ((): HarnessUpdates | null => {
      try {
        return inject<HarnessUpdates | null>(HARNESS_UPDATES, { optional: true });
      } catch {
        return null;
      }
    })();
    const stopProjectUpdates = updates?.observe(PROJECT_UPDATES, 'all', () => {
      void this.readProjectDefaults(this.activeWorkspaceId());
    });
    destroyRef.onDestroy(() => stopProjectUpdates?.());
  }

  /** Reads the defaults of the project that holds the active folder; a failure answers `null`. */
  private async readProjectDefaults(workspaceId: string | null): Promise<void> {
    const seq = ++this.projectDefaultsSeq;
    if (!workspaceId) {
      this.projectDefaults.set(null);
      return;
    }
    try {
      const project = await this.api.workspaceProject(workspaceId);
      if (seq !== this.projectDefaultsSeq) return;
      this.projectDefaults.set(project?.defaults ?? null);
    } catch {
      if (seq !== this.projectDefaultsSeq) return;
      this.projectDefaults.set(null);
    }
  }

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

  /** Switches the active workspace of the focused pane. */
  async selectWorkspace(workspaceId: string, moveDraft = false): Promise<void> {
    await this.panes.focused().selectWorkspace(workspaceId, moveDraft);
  }

  /** Starts a fresh session in the focused pane. */
  async newSession(): Promise<void> {
    await this.panes.focused().newSession();
  }

  /** Opens a new conversation of the workspace beside the current one, with the focus. */
  async openSideConversation(): Promise<void> {
    await this.panes.openSideConversation();
  }

  /** Opens a session in the focused pane, or focuses the pane that already shows it. */
  async openSession(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    await this.panes.openSession(sessionId, title, workspaceId);
  }

  /**
   * Opens a conversation in the second pane, with the focus.
   * @summary A conversation already open in the only pane moves there, and the first pane shows a new conversation of the same workspace.
   */
  async openSplit(sessionId: string, title?: string, workspaceId?: string | null): Promise<void> {
    await this.panes.openSplit(sessionId, title, workspaceId);
  }

  /** Closes the focused pane, or the one named; the other pane survives. */
  async closePane(index?: number): Promise<boolean> {
    return this.panes.closePane(index);
  }

  /** Gives a pane the focus without changing the address. */
  async focusPane(index: number): Promise<void> {
    await this.panes.focusPane(index);
  }

  /** Whether a conversation is an unstarted conversation begun in this page. */
  isUnstartedConversation(sessionId: string): boolean {
    return this.drafts.hasUnstarted(sessionId);
  }

  /** Drops what an archived conversation leaves behind in this page. */
  forgetArchivedSession(sessionId: string): void {
    this.panes.forgetSession(sessionId, false);
  }

  /** Drops a conversation that is gone for good from the list and the page. */
  forgetDeletedSession(sessionId: string): void {
    this.panes.forgetSession(sessionId, true);
  }

  /**
   * @description On reconnect, treats a 404 of the conversation of a pane as gone for good
   * @summary A hidden tab hears no notice; when the connection comes back the server is asked once for
   * the conversation of each pane, also at rest, only when it was {@link shownByServer} before the
   * question. Any other failure, a failed network included, changes nothing.
   * @param {string} sessionId - the conversation of a pane when the connection came back.
   * @return {Promise<void>}
   */
  private async dropGoneSession(sessionId: string): Promise<void> {
    if (!this.shownByServer(sessionId)) return;
    try {
      await this.readSession(sessionId);
    } catch (error) {
      const open = this.panes.paneInfos().some((pane) => pane.sessionId === sessionId);
      if (open && isNotFoundError(error)) this.forgetDeletedSession(sessionId);
    }
  }

  /** Sets the worktree choice of the open new conversation of the focused pane. */
  setNewSessionIsolate(enabled: boolean): void {
    this.panes.focused().setNewSessionIsolate(enabled);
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

  /**
   * Workspace of a conversation, also of one that is not in the list of sessions yet.
   * @param {string} sessionId - the conversation.
   * @returns {string | undefined} its workspace, or `undefined` when this page does not know it.
   */
  workspaceOf(sessionId: string): string | undefined {
    const known = this.sessions().find((session) => session.sessionId === sessionId);
    return known?.workspaceId ?? this.drafts.homeOf(sessionId);
  }

  /** The conversation of the pane that shows this id now, sent or not; one at rest has none. */
  conversationOf(sessionId: string): DcfHarnessConversationService | undefined {
    return this.panes.liveConversations().find((conversation) => conversation.conversationId() === sessionId);
  }

  /**
   * @description Whether the server has ever shown this conversation to this page
   * @summary In a list, in a good read or in a stored event. Only for such a conversation does a
   * `404` mean "deleted"; for any other id it says nothing, because a new conversation has its id,
   * address and draft before the server knows it.
   * @param {string} sessionId - the conversation to test.
   * @return {boolean} `true` when the server has shown it.
   */
  shownByServer(sessionId: string): boolean {
    return this.shown.has(sessionId) || this.sessions().some((session) => session.sessionId === sessionId);
  }

  /** Remembers that the server answered for this conversation. */
  markShown(sessionId: string): void {
    this.shown.add(sessionId);
  }

  /** Forgets that the server ever showed a conversation that is gone. */
  forgetShown(sessionId: string): void {
    this.shown.delete(sessionId);
  }

  /** Reads one conversation from the server and remembers that the server has it. */
  async readSession(sessionId: string): Promise<HarnessSession & { running?: boolean; pendingMessages?: string[] }> {
    const session = await this.api.getSession(sessionId);
    this.shown.add(sessionId);
    return session;
  }

  /** Drops a conversation that is gone from the sessions list. */
  removeSession(sessionId: string): void {
    this.sessions.update((list) => list.filter((session) => session.sessionId !== sessionId));
  }

  /** Merges fields into one session row of the list. */
  patchSession(sessionId: string, patch: Partial<HarnessSession>): void {
    this.sessions.update((list) =>
      list.map((entry) => (entry.sessionId === sessionId ? { ...entry, ...patch } : entry))
    );
  }

  /** Remembers the last route used per workspace and provider. */
  rememberUsedModel(workspaceId: string | undefined, provider: string, model: string): void {
    this.lastUsed.update((last) => ({
      workspaces: workspaceId
        ? { ...last.workspaces, [workspaceId]: { provider, model } }
        : last.workspaces,
      providers: { ...last.providers, [provider]: model },
    }));
  }

  /** Adds a tab for a session, keeping a newer title when one is already there. */
  addTab(tab: WorkspaceTab): void {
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
  replaceTab(sessionId: string, nextId: string): void {
    this.openTabs.update((tabs) =>
      tabs
        .filter((tab) => tab.sessionId !== nextId)
        .map((tab) => (tab.sessionId === sessionId ? { ...tab, sessionId: nextId } : tab))
    );
  }

  /** Removes the tab of a conversation that left. */
  removeTab(sessionId: string): void {
    this.openTabs.update((tabs) => tabs.filter((tab) => tab.sessionId !== sessionId));
  }

  /** Brings the open tab titles in line with the sessions list. */
  syncTabTitles(): void {
    const titles = new Map(this.sessions().map((session) => [session.sessionId, session.title]));
    this.openTabs.update((tabs) =>
      tabs.map((tab) => {
        const title = titles.get(tab.sessionId);
        return title && title !== tab.title ? { ...tab, title } : tab;
      })
    );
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

  /** The user chose a provider: go to the last model used of it, or its first one. */
  selectProvider(providerId: string): void {
    this.panes.focused().selectProvider(providerId);
  }

  /**
   * @description Reloads the registered workspaces list
   * @summary Ignores an older answer that lands after a newer request and keeps listed ids for
   * the route checks.
   * @return {Promise<void>}
   */
  async loadWorkspaces(): Promise<void> {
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

  /** Reads again the conversations of the panes, and the ones of the tabs that are not known yet. */
  async loadSessions(): Promise<void> {
    this.listsRead.set(true);
    const known = new Set(this.sessions().map(({ sessionId }) => sessionId));
    const ids = new Set([
      ...this.panes.paneInfos().map(({ sessionId }) => sessionId),
      ...this.openTabs().map(({ sessionId }) => sessionId).filter((sessionId) => !known.has(sessionId)),
    ]);
    await Promise.all([...ids].map((sessionId) => this.readOpened(sessionId)));
    this.syncTabTitles();
    this.sessionsRead.update((count) => count + 1);
  }

  /** Puts a conversation somebody already read, as a row of the side menu, among the ones the page knows. */
  keepSession(session: HarnessSession): void {
    this.shown.add(session.sessionId);
    this.sessions.update((list) =>
      list.some(({ sessionId }) => sessionId === session.sessionId)
        ? list.map((entry) => (entry.sessionId === session.sessionId ? { ...entry, ...session } : entry))
        : [session, ...list]
    );
  }

  /** Reads a conversation the page opened without knowing it, such as one of an address. */
  async knowSession(sessionId: string | null): Promise<void> {
    if (!sessionId || this.sessionSettled(sessionId)) return;
    await this.readOpened(sessionId);
    this.syncTabTitles();
  }

  /**
   * @description Whether what this page can know of a conversation is known
   * @summary Until then its model, title and settings are not the ones of a new conversation.
   * @param {string | null} sessionId - the conversation, or `null` for a new one.
   * @return {boolean} `true` when it was read or asked, or was begun here.
   */
  sessionSettled(sessionId: string | null): boolean {
    if (!sessionId) return this.listsRead();
    return (
      this.askedSessions().has(sessionId) ||
      this.sessions().some((session) => session.sessionId === sessionId) ||
      this.drafts.hasUnstarted(sessionId)
    );
  }

  /** Reads one opened conversation. One that is gone leaves the list; any other failure keeps what was known. */
  private async readOpened(sessionId: string | null): Promise<void> {
    if (!sessionId || this.drafts.hasUnstarted(sessionId)) return;
    try {
      this.keepSession(await this.readSession(sessionId));
    } catch (error) {
      if (isNotFoundError(error)) this.removeSession(sessionId);
    } finally {
      this.askedSessions.update((asked) => new Set(asked).add(sessionId));
    }
  }

  /** Reads the last model used per workspace and provider. */
  async loadLastUsed(): Promise<void> {
    try {
      const last = await this.api.lastUsedModels();
      this.lastUsed.set({ workspaces: last?.workspaces ?? {}, providers: last?.providers ?? {} });
    } catch {
      // Without the memory the chat starts from the default.
    }
  }

  /** Reads the default provider and model of the settings. */
  private async loadSavedDefault(): Promise<void> {
    try {
      this.savedDefault.set((await this.providersApi.providerDefault()) ?? null);
    } catch {
      // A default that cannot be read is no default.
    }
  }

  /** Reads the provider catalogue and folds it into the selector models. */
  async loadModels(): Promise<void> {
    try {
      const [providers] = await Promise.all([
        this.providersApi.aiProviders(),
        this.loadLastUsed(),
        this.loadSavedDefault(),
      ]);
      const models = modelsOf(Array.isArray(providers) ? providers : []);
      this.models.set(models);
      this.noProvider.set(models.length === 0);
    } catch {
      // The selector renders the empty list when the provider catalogue is unavailable.
    } finally {
      this.panes.focused().resolveModel();
    }
  }

  /** Marks a workspace as explicitly removed by a removal notice. */
  markWorkspaceRemoved(workspaceId: string): void {
    this.removedWorkspaces.add(workspaceId);
  }

  /** Removes a deleted workspace from the list the page kept. */
  dropWorkspace(workspaceId: string): void {
    this.workspaces.update((list) => list.filter((workspace) => workspace.workspaceId !== workspaceId));
  }

  /** Whether the workspace was explicitly removed by a removal notice. */
  workspaceRemoved(workspaceId: string): boolean {
    return !!workspaceId && this.removedWorkspaces.has(workspaceId);
  }

  /** Whether the workspace list still contains the workspace. */
  private workspaceListed(workspaceId: string): boolean {
    return this.workspaces().some((workspace) => workspace.workspaceId === workspaceId);
  }

  private async initialize(): Promise<void> {
    this.loading.set(true);
    this.loadError.set(null);
    // No conversation is open yet: the address, read next, says which ones to read.
    await Promise.all([this.loadWorkspaces(), this.loadModels()]);
    this.listsRead.set(true);
    this.loading.set(false);
    if (this.isWorkspaceUrl(this.router.url)) await this.applyRouteSelection();
  }

  private isWorkspaceUrl(url: string): boolean {
    const path = url.split(/[?#]/)[0];
    return /^\/(?:workspace|orchestration)\/[^/]+\/?$/.test(path);
  }

  private syncFromRoute(): void {
    void this.applyRouteSelection();
  }

  /**
   * @description Reads the route and asks the focused conversation to show it
   * @summary Validates the workspace of the address; a missing, unknown or removed workspace goes
   * to Home or the unknown-workspace redirect. The conversation changes its state and never writes
   * the address here.
   * @return {Promise<void>}
   */
  async applyRouteSelection(): Promise<void> {
    if (!this.isWorkspaceUrl(this.router.url)) return;
    const selection = this.routeSelection();
    const { workspaceId } = selection;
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
      (this.panes.firstWorkspaceId() !== workspaceId ||
        !this.listedWorkspaceIds.has(workspaceId))
    ) {
      await this.redirectUnknownWorkspace(workspaceId);
      return;
    }
    await this.panes.applyAddress(selection);
  }

  private async redirectUnknownWorkspace(workspaceId: string): Promise<void> {
    await this.redirectUnavailableWorkspace(
      workspaceId,
      'harness.workspace.route.unknownWorkspace'
    );
  }

  /** Leaves a workspace that is no longer usable and returns to the home screen. */
  async redirectUnavailableWorkspace(
    workspaceId: string,
    messageKey: string
  ): Promise<void> {
    if (this.redirectingUnknown) return;
    this.redirectingUnknown = true;
    try {
      void getNgxToast().error(this.translate.instant(messageKey, { id: workspaceId }));
      this.panes.focused().leaveWorkspace();
      await this.router.navigateByUrl('/home');
    } finally {
      this.redirectingUnknown = false;
    }
  }

  /** What the address says: the first pane and, with a split, the second. */
  routeSelection(): Required<DcfHarnessRouteSelection> {
    return { ...routeSelectionOf(this.router), workspaceId: this.routeWorkspaceId() };
  }

  /** Reads `workspaceId` from the activated route tree. */
  routeWorkspaceId(): string | null {
    return workspaceIdOfRoute(this.router);
  }

  /** Workspace id of the current route, or an empty string outside a workspace route. */
  routeWorkspaceOrEmpty(): string {
    try {
      return this.routeWorkspaceId() ?? '';
    } catch {
      return '';
    }
  }
}
