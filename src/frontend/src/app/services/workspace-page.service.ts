/**
 * @module app/services/workspace-page
 * @description Shared state of the Workspace page slots.
 * @summary Holds the workspace/session lists, the active workspace and session, the open tabs, the
 * inspector visibility, the curated model/effort selection and the approval mode. Slot components
 * inject it instead of receiving inputs from each other. Chat state stays in the root
 * {@link AgentChatService}; selecting a session resets and configures it and loads the durable
 * transcript through {@link HarnessApiClient.history}.
 */
import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { DestroyRef } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import type { ActivatedRouteSnapshot } from '@angular/router';
import { AgentChatService } from '@harness/agent';
import type {
  AgentChatModel,
  AgentChatModelReasoning,
  AgentChatModelSelection,
  AgentChatStagedAttachment,
  DcfAgentChatComponent,
} from '@harness/agent';
import type { LlmProviderDescriptor } from '@decaf-ts/harness/shared';
import { filter } from 'rxjs';
import { NgxTranslateService, getNgxToast } from '@decaf-ts/for-angular';
import { sessionTranscript } from '../transport/harness-session-transcript';
import { HarnessApiClient } from './harness-api.client';
import type { HarnessSession } from './harness-api.client';

/** One registered workspace as returned by `GET /workspaces`. */
export interface WorkspaceSummary {
  workspaceId: string;
  title: string;
  path: string;
}

/** One open session tab of the Workspace page. */
export interface WorkspaceTab {
  sessionId: string;
  title: string;
}

/** Approval mode choices offered by the composer selector. */
export type WorkspaceApprovalMode = 'ask' | 'edits' | 'full';

/** Approval modes in display order. */
export const WORKSPACE_APPROVAL_MODES: readonly WorkspaceApprovalMode[] = ['ask', 'edits', 'full'];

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
    for (const model of provider.models ?? []) {
      const key = `${group}:${model}`;
      if (!model || seen.has(key)) continue;
      seen.add(key);
      const reasoning = REASONING_BY_PROVIDER[provider.id];
      models.push({
        id: model,
        name: model,
        provider: group,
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
 * @class WorkspacePageService
 * @memberOf module:app/services/workspace-page
 */
@Injectable({ providedIn: 'root' })
export class WorkspacePageService {
  private readonly api = inject(HarnessApiClient);
  private readonly chat = inject(AgentChatService);
  private readonly router = inject(Router);
  private readonly translate = inject(NgxTranslateService);

  /** Registered workspaces. */
  readonly workspaces = signal<WorkspaceSummary[]>([]);
  /** Durable sessions newest first. */
  readonly sessions = signal<HarnessSession[]>([]);
  /** Whether the lists are loading. */
  readonly loading = signal(false);
  /** Last list load failure, if any. */
  readonly loadError = signal<string | null>(null);

  /** Active workspace id (route parameter `workspaceId`). */
  readonly activeWorkspaceId = signal<string | null>(null);
  /** Active session id (query param `sessionId`). */
  readonly activeSessionId = signal<string | null>(null);
  /** Open session tabs. */
  readonly openTabs = signal<WorkspaceTab[]>([]);

  /** Models offered by the composer selector. */
  readonly models = signal<AgentChatModel[]>([]);
  /** Selected model, or `null` until the catalogue loads. */
  readonly selectedModel = signal<AgentChatModel | null>(null);
  /** Selected reasoning effort id, or `null` for the provider default. */
  readonly selectedEffort = signal<string | null>(null);
  /** Selected approval mode. */
  readonly approvalMode = signal<WorkspaceApprovalMode>('edits');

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
    };
  });

  private initPromise: Promise<void> | null = null;
  private transcriptSeq = 0;
  private wasRunning = false;
  private workspacesLoaded = false;
  private redirectingUnknown = false;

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
          void this.loadSessions().then(() => this.syncTabTitles());
        }
        this.wasRunning = running;
      });
    });
  }

  /** Loads the page data once and applies the route query params. */
  init(): Promise<void> {
    if (!this.initPromise) this.initPromise = this.initialize();
    return this.initPromise;
  }

  /** Reloads the workspaces, sessions and providers after a failure. */
  async refresh(): Promise<void> {
    await Promise.all([this.loadWorkspaces(), this.loadSessions(), this.loadModels()]);
  }

  /** Sets the selected model and resets the effort to the model default. */
  selectModel(model: AgentChatModel): void {
    this.selectedModel.set(model);
    this.selectedEffort.set(model.reasoning?.defaultEffort ?? null);
  }

  /** Sets the selected reasoning effort, or `null` for the provider default. */
  selectEffort(effort: string | null): void {
    this.selectedEffort.set(effort);
  }

  /** Sets the approval mode. */
  selectApprovalMode(mode: WorkspaceApprovalMode): void {
    this.approvalMode.set(mode);
  }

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
    this.chat.configure({ sessionId });
    await this.navigateToRoute(workspaceId, null);
  }

  /** Sends the chat message together with the curated model selection. */
  async sendMessage(message: string, attachments: AgentChatStagedAttachment[] = []): Promise<void> {
    await this.chat.send(message, attachments, [], this.modelSelection());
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
      this.chat.configure({ sessionId });
      await this.loadTranscript(sessionId);
    }
    if (navigate) await this.navigateToRoute(this.activeWorkspaceId(), sessionId);
  }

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
    }
    if (sessionId) {
      if (sessionId !== this.activeSessionId()) {
        await this.openSessionInternal(sessionId, undefined, workspaceId, false);
      }
    } else if (this.activeSessionId()) {
      this.activeSessionId.set(null);
      this.chat.reset();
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

  private sdkChat(): SdkChat | null {
    const service = this.chat as unknown as { chat?: SdkChat };
    return service.chat ?? null;
  }

  private async loadTranscript(sessionId: string): Promise<void> {
    const seq = ++this.transcriptSeq;
    try {
      const events = await this.api.history(sessionId);
      if (seq !== this.transcriptSeq || this.activeSessionId() !== sessionId) return;
      const { messages } = sessionTranscript(Array.isArray(events) ? events : []);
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
