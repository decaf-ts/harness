/**
 * @module stories/pages/workspace-mock-server
 * @description Answers of the Workspace page story: the plugin routes the page, its panels and the
 * settings screens call. Extends {@link MockServer}; nothing of a plugin lives in the base.
 */
import { BROWSER_VIEW_UPDATES, DEFAULT_BROWSER_SETTINGS, type IBrowserNoChromeInfo, type IBrowserSettings, type IBrowserSessionTab } from '@decaf-ts/harness-browser/shared';
import {
  type FileQuote,
  type FilesExtraSummary,
  type WorkspaceFilesContent,
  type WorkspaceFilesPage,
  type WorkspaceFilesPreview,
  type WorkspaceFilesRevealResult,
  type WorkspaceFilesSaveResult,
  type WorkspaceFilesSearchResult,
  type WorkspaceFilesTreeEntry,
  type WorkspaceFilesTreeResult,
} from '@decaf-ts/harness-files/shared';
import { type CustomCommandList, type CustomCommandProject, type CustomCommandResult } from '@decaf-ts/harness-commands/shared';
import { DEFAULT_GENUI_SETTINGS, type GenuiSettingsData } from '@decaf-ts/harness-genui/shared';
import {
  DEFAULT_HOOKS_SETTINGS,
  type HookEntriesResponse,
  type HookSourcesResponse,
  type HookTrustResponse,
  type HooksSettings,
} from '@decaf-ts/harness-hooks/shared';
import { DEFAULT_MEMORY_SETTINGS, type MemorySettingsData } from '@decaf-ts/harness-memory/shared';
import { DEFAULT_MODLENS_SETTINGS, type ModlensSettingsData } from '@decaf-ts/harness-modlens/shared';
import {
  DEFAULT_PROVIDER_PROTOCOL,
  type ProviderDefaultView,
  type ProviderSettingsView,
} from '@decaf-ts/harness-providers/shared';
import { type SkillImportScan, type SkillLibraryRow } from '@decaf-ts/harness/shared';
import { type UsageAccount } from '@decaf-ts/harness-usage/shared';
import { DEFAULT_WEBHOOK_SETTINGS, type WebhookSettings, type WebhookSettingsResponse } from '@decaf-ts/harness-webhook/shared';
import {
  DEFAULT_GIT_SETTINGS,
  type GitBranchesView,
  type GitDiffResult,
  type GitFeatureConfig,
  type GitFileResult,
  type GitGraphResult,
  type GitLogEntry,
  type GitMessageSuggestion,
  type GitShowResult,
  type GitStatusResult,
  type GitSuggestInfo,
  type GitPreviewAddress,
  type GitWorktreeList,
} from '@decaf-ts/harness-git/shared';
import { type OpenInAppsResponse, type OpenInAppLaunchResponse } from '@decaf-ts/harness-open-in-app/shared';
import {
  DEFAULT_TERMINAL_SETTINGS,
  TERMINAL_UPDATES,
  type TerminalInfo,
  type TerminalInteractionSnapshot,
  type TerminalQuestionAnswer,
  type TerminalSettingsData,
  type TerminalStatus,
} from '@decaf-ts/harness-terminal/shared';
import {
  DEFAULT_VOICE_SETTINGS,
  type VoiceGpuView,
  type VoiceHealthView,
  type VoiceModelView,
  type VoiceStatusView,
} from '@decaf-ts/harness-voice/shared';
import { type OpenStream, MockServer, json, type MockRoute, type MockRouteContext } from './mock-server';
import { harnessStoryValue } from '../harness-story-data';
import {
  closingTurnEvents,
  toolResultEvent,
  type MockApproval,
  type MockCallOutcome,
  type MockSession,
} from './session-fixture';
import type { HarnessCostRow } from '@decaf-ts/harness-core/ui/common';
import type { CostTotals, HarnessSession, HarnessSessionEvent } from '@decaf-ts/harness-core/ui/common';
import { openTurnStart } from '@decaf-ts/harness-workspaces/ui/shell';

type GitSettingsValues = { -readonly [K in keyof typeof DEFAULT_GIT_SETTINGS]: (typeof DEFAULT_GIT_SETTINGS)[K] };
type BrowserSettingsValues = IBrowserSettings & { id: string };
type VoiceSettingsValues = { -readonly [K in keyof typeof DEFAULT_VOICE_SETTINGS]: (typeof DEFAULT_VOICE_SETTINGS)[K] };
type Mutable<T> = { -readonly [K in keyof T]: T[K] };

interface PinStateView {
  enabled: boolean;
  saved: boolean;
  length: number;
}

interface WorkflowPreferencesView {
  id: string;
  potetoDefault: boolean;
  budget: string | null;
  restrictSubagentModels: boolean;
  checkpoint: { contextPercent: number; triggerTurns: number; repeatTurns: number };
  updatedAt: number;
}

interface SettingsSectionView {
  pluginId: string;
  id: string;
  title: string;
  description?: string;
  order?: number;
  enabled: boolean;
}

interface PluginStatusView {
  id: string;
  name: string;
  version: string;
  directory: string;
  bundles: string[];
  enabled: boolean;
}

interface SessionGraphView {
  sessionId: string;
  involved: boolean;
  workflows: boolean;
  agentTeams: boolean;
  tasks: boolean;
  reasons: string[];
  taskIds: string[];
  workflowIds: string[];
  teamIds: string[];
}

interface AttachmentView {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  sha256: string;
  createdAt: number;
  url: string;
}

interface PendingInteraction {
  snapshot: TerminalInteractionSnapshot;
  turnId: string;
  call: { id: string; name: string; args: Record<string, unknown> };
  prefix: 'terminal' | 'interaction';
}

interface GenuiActionReceipt {
  accepted: true;
  sessionId: string;
  name: string;
  queuedAt: number;
}

const GENUI_ACTION_SOURCE = 'plugin:@decaf-ts/harness-genui';

function isInteractionSnapshot(value: unknown): value is TerminalInteractionSnapshot {
  const record = recordOf(value);
  return (
    typeof record['id'] === 'string' &&
    typeof record['sessionId'] === 'string' &&
    (record['kind'] === 'approval' || record['kind'] === 'question') &&
    typeof record['status'] === 'string' &&
    typeof record['createdAt'] === 'number' &&
    typeof record['updatedAt'] === 'number' &&
    record['payload'] !== null &&
    typeof record['payload'] === 'object'
  );
}

function isPlainPayload(value: unknown): value is Record<string, unknown> | unknown[] {
  return Array.isArray(value) || (value !== null && typeof value === 'object');
}

const SETTINGS_SECTIONS: readonly SettingsSectionView[] = [
  { pluginId: 'browser', id: 'browser.settings', title: 'Browser', description: 'Browser launch, viewport, approval, time and output limits.', order: 5, enabled: true },
  { pluginId: 'genui', id: 'genui.settings', title: 'Gen UI', description: 'Configure generative UI rendering and validation.', order: 6, enabled: true },
  { pluginId: 'memory', id: 'memory.settings', title: 'Memory', description: 'Configure layered memory providers and strategy.', order: 7, enabled: true },
  { pluginId: 'modlens', id: 'modlens.settings', title: 'Modlens', description: 'Configure image understanding providers and failover.', order: 8, enabled: true },
  { pluginId: 'git', id: 'git.settings', title: 'Git', description: 'Worktree isolation, the agent worktree tool and AI commit messages.', order: 10, enabled: true },
  { pluginId: 'terminal', id: 'terminal.settings', title: 'Terminal', description: 'Configure terminal interaction and approval behavior.', order: 60, enabled: true },
  { pluginId: 'workflow', id: 'workflow.preferences', title: 'Workflow', description: 'Configure workflow skills, roles, and subagents.', order: 100, enabled: true },
];

/** Answer of `GET /ai/budget`; core publishes no shared type for it. */
interface BudgetView {
  scope: 'company' | 'project';
  projectId: string | null;
  limit: number;
  currency: string;
  warningThreshold: number;
  hardStopThreshold: number;
  providerCaps: Record<string, number>;
  spent: number;
  spentCurrency: string;
  warningAt: number;
  hardStopAt: number;
  usageRatio: number;
  state: 'unset' | 'ok' | 'warning' | 'hard-stop';
  providerUsage: Array<{
    provider: string;
    cap: number | null;
    spent: number;
    currency: string;
    usageRatio: number | null;
    state: 'unset' | 'ok' | 'warning' | 'hard-stop';
  }>;
  updatedAt: string | null;
}

const GIT_ROOT = '/workspaces/ops-hub';
const TERMINAL_PROMPT = 'demo@harness:/workspaces/ops-hub$ ';
const DEMO_PROVIDER_CREATED_AT = Date.parse('2026-12-21T09:00:00Z');
const DEMO_COST_USD_PER_MILLION = { input: 3, output: 15 };
const FILES_EXTRAS: readonly FilesExtraSummary[] = (['languages', 'pdf', 'word', 'powerpoint', 'sheets', 'mermaid'] as const).map(
  (id) => ({ id, version: '0.0.0', state: 'absent' as const, bytes: 0, host: 'cdn.jsdelivr.net', licence: 'MIT', files: [] })
);

function recordOf(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function textOf(value: unknown, fallback = ''): string {
  return typeof value === 'string' && value.length > 0 ? value : fallback;
}

function numberOf(value: unknown, fallback: number): number {
  const parsed = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function demoCost(inputTokens: number, outputTokens: number): number {
  const cost = (inputTokens * DEMO_COST_USD_PER_MILLION.input + outputTokens * DEMO_COST_USD_PER_MILLION.output) / 1_000_000;
  return Number(cost.toFixed(6));
}

/**
 * @description Mock server of the Workspace page story and its settings.
 * @class WorkspaceMockServer
 * @extends MockServer
 * @memberOf module:stories/pages/workspace-mock-server
 */
export class WorkspaceMockServer extends MockServer {
  private readonly quotes = new Map<string, FileQuote[]>();
  private readonly terminals = new Map<string, Map<string, TerminalInfo>>();
  private readonly interactions = new Map<string, PendingInteraction>();
  private readonly turnOutcomes = new Map<string, Map<string, MockCallOutcome>>();
  private interactionsSeeded = false;
  private gitBranch = 'main';
  private gitSettings: GitSettingsValues = { ...DEFAULT_GIT_SETTINGS };
  private browserSettings: BrowserSettingsValues = { ...DEFAULT_BROWSER_SETTINGS };
  private voiceSettings: VoiceSettingsValues = { ...DEFAULT_VOICE_SETTINGS };
  private terminalSettings: TerminalSettingsData = { ...DEFAULT_TERMINAL_SETTINGS };
  private memorySettings: Mutable<MemorySettingsData> = { ...DEFAULT_MEMORY_SETTINGS };
  private genuiSettings: Mutable<GenuiSettingsData> = { ...DEFAULT_GENUI_SETTINGS };
  private modlensSettings: Mutable<ModlensSettingsData> = { ...DEFAULT_MODLENS_SETTINGS };
  private workflowSettings: WorkflowPreferencesView = {
    id: 'workflow',
    potetoDefault: false,
    budget: null,
    restrictSubagentModels: false,
    checkpoint: { contextPercent: 50, triggerTurns: 10, repeatTurns: 10 },
    updatedAt: Date.now(),
  };
  private hooksSettings: HooksSettings = {
    ...DEFAULT_HOOKS_SETTINGS,
    sources: DEFAULT_HOOKS_SETTINGS.sources.map((source) => ({ ...source })),
  };
  private webhookSettings: WebhookSettings = { ...DEFAULT_WEBHOOK_SETTINGS };
  private pinState: PinStateView = { enabled: false, saved: false, length: 0 };
  private brandingVersion = 0;
  private forkCounter = 0;
  private rewindCounter = 0;
  private readonly pinnedSessions = new Set<string>();
  private readonly unreadSessions = new Set<string>();
  private readonly archivedSessions = new Set<string>();
  private budget: BudgetView = {
    scope: 'company',
    projectId: null,
    limit: 0,
    currency: 'USD',
    warningThreshold: 0.8,
    hardStopThreshold: 1,
    providerCaps: {},
    spent: 0,
    spentCurrency: 'USD',
    warningAt: 0,
    hardStopAt: 0,
    usageRatio: 0,
    state: 'unset',
    providerUsage: [],
    updatedAt: null,
  };

  protected override openPluginStream(
    path: string,
    url: URL,
    method: string,
    signal?: AbortSignal | null
  ): Response | null {
    const session = /^\/sessions\/([^/]+)\/stream$/.exec(path);
    if (method === 'GET' && session) {
      const after = Number(url.searchParams.get('after') ?? -1);
      return this.streamSessionEvents(decodeURIComponent(session[1] ?? ''), after, signal);
    }
    return null;
  }

  /**
   * Frames of a session carry an id, as the server sends them: a durable one the `<session>:<seq>` a client
   * resumes from, a live one its channel and a value that can be a timestamp.
   */
  protected override sendFrame(entry: OpenStream, channel: string, data: unknown): void {
    if (!entry.sessionId) {
      super.sendFrame(entry, channel, data);
      return;
    }
    try {
      const { id: own, turnId } = recordOf(data);
      const id = channel === 'session/event' ? own : `${channel}:${own ?? turnId ?? Date.now()}`;
      entry.controller.enqueue(entry.encoder.encode(`id: ${id}\nevent: ${channel}\ndata: ${JSON.stringify(data)}\n\n`));
    } catch {
      this.streams.delete(entry);
    }
  }

  /** The session stream of the server: the durable events after the cursor, then what happens live. */
  private streamSessionEvents(sessionId: string, after: number, signal?: AbortSignal | null): Response {
    let entry: OpenStream | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        const current: OpenStream = { sessionId, controller, encoder: new TextEncoder() };
        entry = current;
        for (const event of this.sessionEventsOf(sessionId)) {
          if (event.seq > after) this.sendFrame(current, 'session/event', event);
        }
        this.streams.add(current);
        signal?.addEventListener(
          'abort',
          () => {
            this.streams.delete(current);
            try {
              controller.error(signal.reason);
            } catch {
              // The stream is already closed.
            }
          },
          { once: true }
        );
      },
      cancel: () => {
        if (entry) this.streams.delete(entry);
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
    });
  }

  protected override stopExtra(): void {
    this.terminals.clear();
    this.interactions.clear();
    this.turnOutcomes.clear();
    this.interactionsSeeded = false;
    this.pinnedSessions.clear();
    this.unreadSessions.clear();
    this.archivedSessions.clear();
  }

  protected override routes(): MockRoute[] {
    return [
      {
        method: 'POST',
        pattern: /^\/workspaces$/,
        handler: (_match, context) => {
          const path = typeof context.body?.path === 'string' && context.body.path.length > 0
            ? context.body.path
            : '/workspaces/new';
          return harnessStoryValue(this.storyApi.createWorkspace({ path }));
        },
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/baseline$/,
        handler: () => {
          const items = harnessStoryValue(this.storyApi.workspaces()) as Array<{
            workspaceId: string;
            activity?: { archivedSessionIds?: string[] };
          }>;
          const archived = new Set(this.archivedSessions);
          for (const workspace of items) {
            for (const id of workspace.activity?.archivedSessionIds ?? []) archived.add(id);
          }
          return {
            items,
            workspaceIds: items.map((workspace) => workspace.workspaceId),
            archivedSessionIds: [...archived],
            pinnedSessionIds: [...this.pinnedSessions],
            unreadSessionIds: [...this.unreadSessions],
          };
        },
      },
      ...this.sessionRoutes(),
      ...this.settingsRoutes(),
      ...this.fileRoutes(),
      ...this.gitRoutes(),
      ...this.browserRoutes(),
      ...this.voiceRoutes(),
      ...this.terminalRoutes(),
      ...this.openInAppRoutes(),
      ...this.budgetRoutes(),
      ...this.interactionRoutes(),
      ...this.genuiRoutes(),
    ];
  }

  private workspaceTree(workspaceId: string, path: string): WorkspaceFilesTreeResult {
    const dir = this.storyApi.workspaceFiles(workspaceId, { path });
    let entries: WorkspaceFilesTreeEntry[] = [];
    let truncated = false;
    dir.subscribe((result) => {
      entries = result.entries.map((entry) => ({
        name: entry.name,
        path: entry.path,
        type: entry.type === 'directory' ? 'directory' : 'file',
        hidden: entry.name.startsWith('.'),
      }));
      truncated = result.truncated;
    });
    return { path: path || '.', entries, truncated };
  }

  private workspaceContent(workspaceId: string, path: string): WorkspaceFilesContent {
    let content = '';
    let resolved = path;
    this.storyApi.workspaceFile(workspaceId, { path }).subscribe((file) => {
      content = file.text ?? '';
      resolved = file.path ?? path;
    });
    return {
      path: resolved,
      kind: 'text',
      content,
      version: 'mock',
      encoding: 'utf8',
      eol: 'lf',
      size: content.length,
      writable: true,
    };
  }

  /** What the server tells of a session besides its row: a turn the log leaves open runs. */
  protected activityOf(sessionId: string): Pick<HarnessSession, 'running' | 'pendingMessages'> {
    const log = this.sessionEventsOf(sessionId);
    const latest = log.filter((event) => event.type === 'turn/start').at(-1);
    return { running: !!latest && openTurnStart(log) === latest, pendingMessages: [] };
  }

  /** The pages of the conversations of a workspace, as the server cuts them. */
  private sessionPage(query: URLSearchParams): unknown {
    const items = harnessStoryValue(this.storyApi.workspaces()) as Array<{
      workspaceId: string;
      sessionIds?: string[];
      activity?: { archivedSessionIds?: string[] };
    }>;
    const workspace = query.get('workspace');
    const search = (query.get('search') ?? '').toLowerCase();
    const archived = new Set([...this.archivedSessions, ...items.flatMap((item) => item.activity?.archivedSessionIds ?? [])]);
    const owned = items.find((item) => item.workspaceId === workspace)?.sessionIds ?? [];
    const listed = this.sessionRows().filter(
      (row) =>
        !archived.has(row.sessionId) &&
        row.status !== 'archived' &&
        (!workspace || (row.workspaceId ?? 'none') === workspace || owned.includes(row.sessionId)) &&
        (row.title ?? '').toLowerCase().includes(search)
    );
    const isPinned = (row: HarnessSession): boolean => !search && this.pinnedSessions.has(row.sessionId);
    const rows = listed.filter((row) => !isPinned(row));
    const page = Number(query.get('page') ?? 1);
    const limit = Number(query.get('limit') ?? 60);
    return { rows: rows.slice((page - 1) * limit, page * limit), total: rows.length, pinned: page === 1 ? listed.filter(isPinned) : [] };
  }

  private sessionRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/sessions\/page$/,
        handler: (_match, context) => this.sessionPage(context.url.searchParams),
      },
      {
        method: 'GET',
        // The routes of a page are matched first, so a fixed path of the base server must not be taken for an id.
        pattern: /^\/sessions\/(?!(?:last-used-models|page)$)([^/]+)$/,
        handler: (match) => {
          const id = decodeURIComponent(match[1] ?? '');
          const row = this.sessionRow(id);
          return row ? { ...row, ...this.activityOf(id) } : json({ message: 'Session not found' }, 404);
        },
      },
      {
        method: 'PATCH',
        pattern: /^\/sessions\/([^/]+)$/,
        handler: (match, context) => {
          const id = decodeURIComponent(match[1] ?? '');
          const title = textOf(recordOf(context.body)['title']).trim();
          if (!title) return json({ message: 'Title cannot be empty' }, 400);
          const row = this.patchSession(id, { title });
          return row ? { sessionId: id, title: row.title } : json({ message: 'Session not found' }, 404);
        },
      },
      {
        method: 'DELETE',
        pattern: /^\/sessions\/([^/]+)$/,
        handler: (match, context) => {
          const id = decodeURIComponent(match[1] ?? '');
          if (!this.sessionRow(id)) return json({ message: 'Session not found' }, 404);
          if (context.url.searchParams.get('stopActivity') !== 'true' && this.activityOf(id).running) {
            return json(
              {
                message: 'WORKSPACE_SESSION_ACTIVE',
                code: 'WORKSPACE_SESSION_ACTIVE',
                activity: [{ kind: 'turn' }],
              },
              409
            );
          }
          this.state.delete(id);
          this.pinnedSessions.delete(id);
          this.unreadSessions.delete(id);
          this.archivedSessions.delete(id);
          return { sessionId: id, removed: [id] };
        },
      },
      {
        method: 'GET',
        pattern: /^\/sessions\/([^/]+)\/export$/,
        handler: (match) =>
          new Response(new TextEncoder().encode('zip'), {
            status: 200,
            headers: {
              'content-type': 'application/zip',
              'content-disposition': `attachment; filename="harness-session-${decodeURIComponent(match[1] ?? '')}.zip"`,
            },
          }),
      },
      {
        method: 'GET',
        pattern: /^\/sessions\/([^/]+)\/graph$/,
        handler: (match): SessionGraphView => ({
          sessionId: decodeURIComponent(match[1] ?? ''),
          involved: false,
          workflows: false,
          agentTeams: false,
          tasks: false,
          reasons: [],
          taskIds: [],
          workflowIds: [],
          teamIds: [],
        }),
      },
      {
        method: 'POST',
        pattern: /^\/sessions\/([^/]+)\/settings$/,
        handler: (match, context) => {
          const patch = recordOf(context.body)['settings'];
          if (patch && typeof patch === 'object') {
            this.patchSession(decodeURIComponent(match[1] ?? ''), { settings: patch as Record<string, unknown> });
          }
          return { ok: true };
        },
      },
      {
        method: 'POST',
        pattern: /^\/sessions\/([^/]+)\/context$/,
        handler: (match, context) => ({
          sessionId: decodeURIComponent(match[1] ?? ''),
          ...recordOf(context.body),
        }),
      },
      {
        method: 'POST',
        pattern: /^\/sessions\/([^/]+)\/feedback$/,
        handler: (match) => ({ seq: this.sessionEventsOf(decodeURIComponent(match[1] ?? '')).length }),
      },
      {
        method: 'POST',
        pattern: /^\/sessions\/([^/]+)\/fork$/,
        handler: (match, context) => this.forkSession(decodeURIComponent(match[1] ?? ''), context),
      },
      {
        method: 'POST',
        pattern: /^\/sessions\/([^/]+)\/rewind$/,
        handler: (match, context) => this.rewindSession(decodeURIComponent(match[1] ?? ''), context),
      },
      { method: 'GET', pattern: /^\/approvals\/access$/, handler: () => ({ secret: null }) },
      {
        method: 'POST',
        pattern: /^\/approvals\/session$/,
        handler: () => ({
          token: 'mock-approval-token',
          expiresAt: Date.now() + 60000,
          ttlMs: 60000,
          actor: 'demo',
          header: 'x-harness-approval-token',
          singleUse: true,
        }),
      },
      { method: 'GET', pattern: /^\/approvals$/, handler: () => [] },
      { method: 'POST', pattern: /^\/approvals\/([^/]+)$/, handler: () => ({ ok: true }) },
      { method: 'GET', pattern: /^\/attachments$/, handler: () => [] },
      {
        method: 'GET',
        pattern: /^\/attachments\/([^/]+)$/,
        handler: (match): AttachmentView => ({
          id: decodeURIComponent(match[1] ?? ''),
          filename: 'attachment.txt',
          contentType: 'text/plain',
          size: 0,
          sha256: '0'.repeat(64),
          createdAt: Date.now(),
          url: `/attachments/${encodeURIComponent(match[1] ?? '')}`,
        }),
      },
      {
        method: 'GET',
        pattern: /^\/attachments\/([^/]+)\/content$/,
        handler: () => new Response('', { status: 200, headers: { 'content-type': 'application/octet-stream' } }),
      },
      {
        method: 'POST',
        pattern: /^\/attachments$/,
        handler: (_match, context): AttachmentView => {
          const body = recordOf(context.body);
          return {
            id: 'att-mock',
            filename: textOf(body['filename'], 'attachment.txt'),
            contentType: textOf(body['contentType'], 'application/octet-stream'),
            size: numberOf(body['size'], 0),
            sha256: '0'.repeat(64),
            createdAt: Date.now(),
            url: '/attachments/att-mock',
          };
        },
      },
      { method: 'DELETE', pattern: /^\/attachments\/([^/]+)$/, handler: () => ({ ok: true }) },
      {
        method: 'POST',
        pattern: /^\/workspaces\/sessions\/([^/]+)\/archive$/,
        handler: (match) => {
          const id = decodeURIComponent(match[1] ?? '');
          this.archivedSessions.add(id);
          this.pinnedSessions.delete(id);
          this.unreadSessions.delete(id);
          return { archivedSessionIds: [...this.archivedSessions] };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/sessions\/([^/]+)\/unarchive$/,
        handler: (match) => {
          this.archivedSessions.delete(decodeURIComponent(match[1] ?? ''));
          return { archivedSessionIds: [...this.archivedSessions] };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/sessions\/([^/]+)\/pin$/,
        handler: (match) => {
          this.pinnedSessions.add(decodeURIComponent(match[1] ?? ''));
          return { pinnedSessionIds: [...this.pinnedSessions] };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/sessions\/([^/]+)\/unpin$/,
        handler: (match) => {
          this.pinnedSessions.delete(decodeURIComponent(match[1] ?? ''));
          return { pinnedSessionIds: [...this.pinnedSessions] };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/sessions\/([^/]+)\/unread$/,
        handler: (match) => {
          this.unreadSessions.add(decodeURIComponent(match[1] ?? ''));
          return { unreadSessionIds: [...this.unreadSessions] };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/sessions\/([^/]+)\/read$/,
        handler: (match) => {
          this.unreadSessions.delete(decodeURIComponent(match[1] ?? ''));
          return { unreadSessionIds: [...this.unreadSessions] };
        },
      },
    ];
  }

  private forkSession(sessionId: string, context: MockRouteContext): unknown {
    const source = this.sessionRow(sessionId);
    if (!source) return json({ message: 'Session not found' }, 404);
    const body = recordOf(context.body);
    const messageId = textOf(body['messageId']);
    const events = this.sessionEventsOf(sessionId);
    const index = events.findIndex((event) => this.matchesMessage(event, messageId));
    let copy = [...events];
    if (index >= 0) {
      const end = events.findIndex((event, at) => at >= index && event.type === 'turn/end');
      copy = events.slice(0, end >= 0 ? end + 1 : events.length);
    }
    const closed = this.closeLastTurn(copy, sessionId);
    const child = this.createChildSession(source, `fork-${++this.forkCounter}`, textOf(body['title'], `${source.title} (fork)`));
    for (const event of closed) this.copyEventTo(child.sessionId, event);
    const boundarySeq = closed[closed.length - 1]?.seq ?? 0;
    return { sessionId: child.sessionId, sourceSessionId: sessionId, boundarySeq };
  }

  private rewindSession(sessionId: string, context: MockRouteContext): unknown {
    const source = this.sessionRow(sessionId);
    if (!source) return json({ message: 'Session not found' }, 404);
    const body = recordOf(context.body);
    const retracted = textOf(body['retractedUserMessageId']);
    const events = this.sessionEventsOf(sessionId);
    const index = events.findIndex((event) => this.matchesMessage(event, retracted));
    const before = index >= 0 ? index : events.length;
    let end = -1;
    for (let at = before - 1; at >= 0; at--) {
      if (events[at]?.type === 'turn/end') {
        end = at;
        break;
      }
    }
    const copy = end >= 0 ? events.slice(0, end + 1) : [];
    const child = this.createChildSession(source, `rewind-${++this.rewindCounter}`, source.title);
    for (const event of copy) this.copyEventTo(child.sessionId, event);
    return { sourceSessionId: sessionId, childSessionId: child.sessionId, sourceArchived: true, session: child };
  }

  /** Ends the last turn when a copied prefix stops inside a turn. */
  private closeLastTurn(events: HarnessSessionEvent[], sessionId: string): HarnessSessionEvent[] {
    const last = events[events.length - 1];
    if (!last || last.type === 'turn/end') return events;
    let turnId = '';
    let usage: Record<string, unknown> = {};
    for (let at = events.length - 1; at >= 0 && (!turnId || !Object.keys(usage).length); at--) {
      const event = events[at]!;
      const payload = recordOf(event.payload);
      if (!turnId && event.type === 'turn/start') turnId = textOf(payload['turnId']);
      if (!Object.keys(usage).length && payload['usage']) usage = recordOf(payload['usage']);
    }
    const seq = last.seq + 1;
    return [
      ...events,
      {
        id: `${sessionId}:${seq}`,
        sessionId,
        seq,
        type: 'turn/end',
        payload: {
          turnId: turnId || `${sessionId}:turn:${seq}`,
          sessionId,
          status: 'done',
          steps: 1,
          finishReason: 'stop',
          usage,
        },
        ts: last.ts + 1000,
      },
    ];
  }

  private matchesMessage(event: HarnessSessionEvent, messageId: string): boolean {
    if (!messageId) return false;
    if (event.id === messageId) return true;
    const payload = event.payload ?? {};
    if (textOf(payload['id']) === messageId) return true;
    const message = payload['message'];
    return message && typeof message === 'object' && textOf(recordOf(message)['id']) === messageId;
  }

  private createChildSession(source: HarnessSession, sessionId: string, title: string): HarnessSession {
    const now = new Date().toISOString();
    return this.addSession({ ...source, sessionId, title, createdAt: now, updatedAt: now, status: 'idle' });
  }

  private copyEventTo(sessionId: string, event: HarnessSessionEvent): void {
    this.appendEvent(sessionId, { ...event, id: `${sessionId}:${event.seq}`, sessionId });
  }

  private settingsRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/plugins\/ui-contributions$/,
        handler: () => ({
          catalogRevision: 1,
          panels: [],
          pages: [],
          flow: [],
          theme: [],
          locales: [],
          settings: SETTINGS_SECTIONS,
        }),
      },
      {
        method: 'POST',
        pattern: /^\/plugins\/([^/]+)\/(enable|disable)$/,
        handler: (match): PluginStatusView => {
          const id = decodeURIComponent(match[1] ?? '');
          return { id, name: id, version: '0.0.0', directory: '', bundles: [], enabled: match[2] === 'enable' };
        },
      },
      { method: 'GET', pattern: /^\/memory\/settings$/, handler: () => this.memorySettings },
      {
        method: 'PUT',
        pattern: /^\/memory\/settings$/,
        handler: (_match, context) => {
          this.memorySettings = { ...this.memorySettings, ...recordOf(context.body) } as Mutable<MemorySettingsData>;
          return this.memorySettings;
        },
      },
      { method: 'GET', pattern: /^\/genui\/settings$/, handler: () => this.genuiSettings },
      {
        method: 'PUT',
        pattern: /^\/genui\/settings$/,
        handler: (_match, context) => {
          this.genuiSettings = { ...this.genuiSettings, ...recordOf(context.body) } as Mutable<GenuiSettingsData>;
          return this.genuiSettings;
        },
      },
      { method: 'GET', pattern: /^\/modlens\/settings$/, handler: () => this.modlensSettings },
      {
        method: 'PUT',
        pattern: /^\/modlens\/settings$/,
        handler: (_match, context) => {
          this.modlensSettings = { ...this.modlensSettings, ...recordOf(context.body) } as Mutable<ModlensSettingsData>;
          return this.modlensSettings;
        },
      },
      { method: 'GET', pattern: /^\/workflow\/settings$/, handler: () => this.workflowSettings },
      {
        method: 'PUT',
        pattern: /^\/workflow\/settings$/,
        handler: (_match, context) => {
          const patch = recordOf(context.body);
          if (typeof patch['potetoDefault'] === 'boolean') this.workflowSettings.potetoDefault = patch['potetoDefault'];
          if (typeof patch['budget'] === 'string' || patch['budget'] === null) {
            this.workflowSettings.budget = typeof patch['budget'] === 'string' ? patch['budget'] : null;
          }
          if (typeof patch['restrictSubagentModels'] === 'boolean') {
            this.workflowSettings.restrictSubagentModels = patch['restrictSubagentModels'];
          }
          const checkpoint = recordOf(patch['checkpoint']);
          if (Object.keys(checkpoint).length > 0) {
            this.workflowSettings.checkpoint = {
              contextPercent: numberOf(checkpoint['contextPercent'], this.workflowSettings.checkpoint.contextPercent),
              triggerTurns: numberOf(checkpoint['triggerTurns'], this.workflowSettings.checkpoint.triggerTurns),
              repeatTurns: numberOf(checkpoint['repeatTurns'], this.workflowSettings.checkpoint.repeatTurns),
            };
          }
          this.workflowSettings.updatedAt = Date.now();
          return this.workflowSettings;
        },
      },
      {
        method: 'GET',
        pattern: /^\/hooks\/sources$/,
        handler: (): HookSourcesResponse => ({
          sources: [],
          settings: this.hooksSettings,
          workspace: '',
          commands: [],
        }),
      },
      {
        method: 'POST',
        pattern: /^\/hooks\/settings$/,
        handler: (_match, context) => {
          this.hooksSettings = context.body as HooksSettings;
          return { settings: this.hooksSettings };
        },
      },
      {
        method: 'GET',
        pattern: /^\/hooks\/entries$/,
        handler: (): HookEntriesResponse => ({ projects: [], entries: [], legacy: [] }),
      },
      {
        method: 'POST',
        pattern: /^\/hooks\/trust$/,
        handler: (): HookTrustResponse => ({ trusted: true }),
      },
      {
        method: 'DELETE',
        pattern: /^\/hooks\/trust$/,
        handler: (): HookTrustResponse => ({ trusted: false }),
      },
      {
        method: 'GET',
        pattern: /^\/webhooks\/settings$/,
        handler: (): WebhookSettingsResponse => ({ settings: this.webhookSettings, rules: [] }),
      },
      {
        method: 'POST',
        pattern: /^\/webhooks\/settings$/,
        handler: (_match, context) => {
          this.webhookSettings = { ...this.webhookSettings, ...recordOf(context.body) } as WebhookSettings;
          return { settings: this.webhookSettings, rules: [] };
        },
      },
      { method: 'GET', pattern: /^\/providers$/, handler: (): ProviderSettingsView[] => [this.demoProvider()] },
      {
        method: 'GET',
        pattern: /^\/providers\/default$/,
        handler: (): ProviderDefaultView => ({ provider: 'demo', model: 'demo-large', updatedAt: Date.now() }),
      },
      {
        method: 'PUT',
        pattern: /^\/providers\/default$/,
        handler: (_match, context): ProviderDefaultView => {
          const body = recordOf(context.body);
          return {
            provider: textOf(body['provider'], 'demo'),
            model: textOf(body['model'], 'demo-large'),
            updatedAt: Date.now(),
          };
        },
      },
      {
        method: 'GET',
        pattern: /^\/workspace-settings\/pin$/,
        handler: () => this.pinState,
      },
      {
        method: 'PUT',
        pattern: /^\/workspace-settings\/pin$/,
        handler: (_match, context) => {
          const body = recordOf(context.body);
          if (typeof body['enabled'] === 'boolean') this.pinState.enabled = body['enabled'];
          if (typeof body['pin'] === 'string' && body['pin'].length > 0) {
            this.pinState.saved = true;
            this.pinState.length = body['pin'].length;
          }
          if (typeof body['currentPin'] === 'string' && body['pin'] === '') {
            this.pinState.saved = false;
            this.pinState.length = 0;
          }
          return this.pinState;
        },
      },
      { method: 'POST', pattern: /^\/workspace-settings\/pin\/check$/, handler: () => ({ valid: true }) },
      {
        method: 'GET',
        pattern: /^\/branding\/([^/]+)$/,
        handler: () =>
          new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), {
            status: 200,
            headers: { 'content-type': 'image/png' },
          }),
      },
      {
        method: 'PUT',
        pattern: /^\/branding\/([^/]+)$/,
        handler: () => ({ version: ++this.brandingVersion }),
      },
      { method: 'DELETE', pattern: /^\/branding\/([^/]+)$/, handler: () => ({ ok: true }) },
      {
        method: 'GET',
        pattern: /^\/custom-commands$/,
        handler: (): CustomCommandResult<CustomCommandList> => ({
          ok: true,
          value: { commands: [], diagnostics: [] },
        }),
      },
      {
        method: 'GET',
        pattern: /^\/custom-commands\/projects$/,
        handler: (): CustomCommandResult<CustomCommandProject[]> => ({
          ok: true,
          value: [],
        }),
      },
      {
        method: 'GET',
        pattern: /^\/skills\/library$/,
        handler: (): SkillLibraryRow[] => [],
      },
      {
        method: 'POST',
        pattern: /^\/skills\/library\/(refresh|consolidate)$/,
        handler: (): SkillLibraryRow[] => [],
      },
      {
        method: 'GET',
        pattern: /^\/skills\/library\/candidates$/,
        handler: (): SkillImportScan[] => [],
      },
      {
        method: 'POST',
        pattern: /^\/skills\/library\/import$/,
        handler: () => ({ results: [], rows: [] }),
      },
      {
        method: 'DELETE',
        pattern: /^\/skills\/library\/([^/]+)$/,
        handler: (): SkillLibraryRow[] => [],
      },
      { method: 'GET', pattern: /^\/usage\/accounts$/, handler: () => ({ accounts: [] as UsageAccount[] }) },
      { method: 'GET', pattern: /^\/ai\/cost$/, handler: (_match, { url }) => this.costRows(url.searchParams.get('sessionId')) },
      {
        method: 'GET',
        pattern: /^\/ai\/cost\/totals$/,
        handler: (_match, { url }): CostTotals => this.costTotals(url.searchParams.get('sessionId')),
      },
      { method: 'GET', pattern: /^\/ai\/cost\/days$/, handler: () => ({ days: [] }) },
    ];
  }

  private demoProvider(): ProviderSettingsView {
    return {
      id: 'demo',
      label: 'Demo',
      baseUrl: 'http://127.0.0.1:3480/v1',
      protocol: DEFAULT_PROVIDER_PROTOCOL,
      models: [{ id: 'demo-large', name: 'Demo Large', enabled: true }],
      defaultModel: 'demo-large',
      enabled: true,
      order: 0,
      createdAt: DEMO_PROVIDER_CREATED_AT,
      updatedAt: DEMO_PROVIDER_CREATED_AT,
      hasCredential: false,
    };
  }

  private costRows(sessionId: string | null): HarnessCostRow[] {
    const ids = sessionId ? [sessionId] : [...this.state.keys()];
    return ids.flatMap((id) =>
      this.sessionEventsOf(id).flatMap((event, seq): HarnessCostRow[] => {
        if (event.type !== 'assistant/message') return [];
        const payload = recordOf(event.payload);
        const usage = recordOf(payload['usage']);
        const inputTokens = numberOf(usage['inputTokens'], 0);
        const outputTokens = numberOf(usage['outputTokens'], 0);
        return [
          {
            id: `${id}:${event.seq}`,
            sessionId: id,
            stepId: textOf(payload['stepId'], `${id}:step:${seq}`),
            provider: textOf(payload['provider'], 'demo'),
            model: textOf(payload['model'], 'demo-large'),
            inputTokens,
            outputTokens,
            totalTokens: numberOf(usage['totalTokens'], inputTokens + outputTokens),
            totalCost: demoCost(inputTokens, outputTokens),
            currency: 'USD',
            createdAt: event.ts,
          },
        ];
      })
    );
  }

  private costTotals(sessionId: string | null): CostTotals {
    const rows = this.costRows(sessionId);
    const inputTokens = rows.reduce((sum, row) => sum + row.inputTokens, 0);
    const outputTokens = rows.reduce((sum, row) => sum + row.outputTokens, 0);
    const totalCost = Number(rows.reduce((sum, row) => sum + row.totalCost, 0).toFixed(6));
    return { totalCost, currency: 'USD', inputTokens, outputTokens, calls: rows.length };
  }

  private fileRoutes(): MockRoute[] {
    return [
      { method: 'GET', pattern: /^\/files\/extras$/, handler: () => ({ extras: FILES_EXTRAS }) },
      {
        method: 'GET',
        pattern: /^\/files\/sessions\/([^/]+)\/quotes$/,
        handler: (match) => ({ quotes: this.quotes.get(decodeURIComponent(match[1] ?? '')) ?? [] }),
      },
      {
        method: 'PUT',
        pattern: /^\/files\/sessions\/([^/]+)\/quotes$/,
        handler: (match, context) => {
          const id = decodeURIComponent(match[1] ?? '');
          const raw = recordOf(context.body)['quotes'];
          const quotes: FileQuote[] = Array.isArray(raw) ? (raw as FileQuote[]) : [];
          this.quotes.set(id, quotes);
          return { quotes };
        },
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/tree$/,
        handler: (match, { url }) => this.workspaceTree(decodeURIComponent(match[1] ?? ''), url.searchParams.get('path') ?? '.'),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/content$/,
        handler: (match, { url }) =>
          this.workspaceContent(decodeURIComponent(match[1] ?? ''), url.searchParams.get('path') ?? 'README.md'),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/meta$/,
        handler: (match, { url }) => {
          let meta: unknown = {};
          this.storyApi
            .workspaceFileMeta(decodeURIComponent(match[1] ?? ''), { path: url.searchParams.get('path') ?? 'README.md' })
            .subscribe((value) => {
              meta = value;
            });
          return meta;
        },
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/search$/,
        handler: (_match, { url }): WorkspaceFilesSearchResult => ({
          query: url.searchParams.get('q') ?? '',
          matches: [],
          count: 0,
          truncated: false,
          incomplete: false,
        }),
      },
      {
        method: 'POST',
        pattern: /^\/files\/open$/,
        handler: (_match, context): WorkspaceFilesRevealResult => {
          const body = recordOf(context.body);
          const action = body['action'] === 'reveal' ? ('reveal' as const) : ('open' as const);
          return { opened: true, path: textOf(body['path']), action };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/files\/preview$/,
        handler: (): WorkspaceFilesPreview => ({ url: '/files/preview/mock/README.md' }),
      },
      {
        method: 'GET',
        pattern: /^\/files\/preview\//,
        handler: () => new Response('<!doctype html><html><body><p>Mock preview</p></body></html>', { status: 200, headers: { 'content-type': 'text/html' } }),
      },
      {
        method: 'PUT',
        pattern: /^\/workspaces\/([^/]+)\/files\/content$/,
        handler: (match, context): WorkspaceFilesSaveResult => {
          const body = recordOf(context.body);
          const content = textOf(body['content']);
          return {
            path: textOf(body['path'], 'README.md'),
            version: 'mock-2',
            size: content.length,
            encoding: 'utf8',
            eol: 'lf',
          };
        },
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/raw$/,
        handler: () => new Response('', { status: 200, headers: { 'content-type': 'application/octet-stream' } }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/download$/,
        handler: (_match, { url }) =>
          new Response(this.workspaceContent('ws-ops', url.searchParams.get('path') ?? 'README.md').content ?? '', {
            status: 200,
            headers: { 'content-type': 'text/plain' },
          }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/files\/content\/page$/,
        handler: (match, { url }): WorkspaceFilesPage => {
          const content = this.workspaceContent(decodeURIComponent(match[1] ?? ''), url.searchParams.get('path') ?? 'README.md');
          const text = content.content ?? '';
          return {
            text,
            offset: 0,
            nextOffset: text.length,
            eof: true,
            size: content.size,
            encoding: 'utf8',
          };
        },
      },
    ];
  }

  private gitEntries(): GitStatusResult['entries'] {
    return [
      { path: 'src/app.ts', xy: ' M', unstaged: { additions: 3, deletions: 1 } },
      { path: 'src/sales/report.ts', xy: 'M ', staged: { additions: 42, deletions: 6 } },
      { path: 'docs/notes.md', xy: '??' },
    ];
  }

  private gitLog(): GitLogEntry[] {
    return [
      {
        hash: '4f1c2ab',
        hashFull: '4f1c2ab9d0e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4',
        subject: 'Add the sales report page',
        author: 'Demo User',
        date: '2026-12-21T09:00:00.000Z',
        refs: 'HEAD -> main, origin/main',
      },
      {
        hash: '3a9e8d1',
        hashFull: '3a9e8d1c0b9a8f7e6d5c4b3a2f1e0d9c8b7a6f5e',
        subject: 'Wire the mock environment for page stories',
        author: 'Demo User',
        date: '2026-12-20T17:30:00.000Z',
        refs: '',
      },
    ];
  }

  private gitDiff(path: string): GitDiffResult {
    const file = path || 'src/app.ts';
    return {
      diff: [
        `diff --git a/${file} b/${file}`,
        `--- a/${file}`,
        `+++ b/${file}`,
        '@@ -1,3 +1,4 @@',
        ' const report = {',
        '-  total: 0,',
        '+  total: 1284500,',
        '+  currency: "USD",',
        ' };',
      ].join('\n'),
    };
  }

  private gitRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/status$/,
        handler: (): GitStatusResult => ({
          isRepo: true,
          branch: this.gitBranch,
          upstream: `origin/${this.gitBranch}`,
          ahead: 1,
          behind: 0,
          root: GIT_ROOT,
          repositories: [GIT_ROOT],
          entries: this.gitEntries(),
          truncated: false,
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/branches$/,
        handler: (): GitBranchesView => ({
          root: GIT_ROOT,
          branch: this.gitBranch,
          branches: [
            { name: 'main', current: this.gitBranch === 'main' },
            { name: 'feature/sales-report', current: this.gitBranch === 'feature/sales-report' },
          ],
          dirtyFiles: 2,
          untrackedFiles: 1,
          conflicts: 0,
          operationInProgress: false,
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/worktrees$/,
        handler: (): GitWorktreeList => ({
          root: GIT_ROOT,
          worktrees: [
            {
              path: GIT_ROOT,
              branch: this.gitBranch,
              head: '4f1c2ab9d0e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4',
              main: true,
              current: true,
              changes: 3,
              managed: false,
            },
          ],
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/config$/,
        handler: (): GitFeatureConfig => ({
          autoIsolate: this.gitSettings.autoIsolate,
          autoBaseline: this.gitSettings.autoBaseline,
          worktreesHome: this.gitSettings.worktreesPath || '/tmp/harness-worktrees',
          redactDiff: this.gitSettings.redactDiff,
          diffSideBySide: false,
          diffWrap: true,
          diffHideWhitespace: false,
          fileListOpen: false,
          fileListPosition: 'left',
          fileTree: false,
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/log$/,
        handler: (): GitLogEntry[] => this.gitLog(),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/graph$/,
        handler: (): GitGraphResult => ({
          root: GIT_ROOT,
          branch: this.gitBranch,
          entries: this.gitLog().map((entry) => ({
            hash: entry.hash,
            hashFull: entry.hashFull,
            parents: [],
            subject: entry.subject,
            message: entry.subject,
            author: entry.author,
            authorTime: Date.parse(entry.date),
            refs: [],
          })),
          hasMore: false,
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/diff$/,
        handler: (_match, { url }): GitDiffResult => this.gitDiff(url.searchParams.get('path') ?? ''),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/commit-diff$/,
        handler: (): GitDiffResult => this.gitDiff(''),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/show$/,
        handler: (_match, { url }): GitShowResult => ({
          content: this.workspaceContent('ws-ops', url.searchParams.get('path') ?? 'README.md').content ?? '',
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/file$/,
        handler: (_match, { url }): GitFileResult => {
          const content = this.workspaceContent('ws-ops', url.searchParams.get('path') ?? 'README.md').content ?? '';
          return { kind: 'text', content, size: content.length };
        },
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/marks$/,
        handler: () => ({
          repository: true,
          entries: [
            { path: 'src/app.ts', code: 'modified' as const },
            { path: 'src/sales/report.ts', code: 'modified' as const },
            { path: 'docs/notes.md', code: 'untracked' as const },
          ],
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/lines$/,
        handler: () => ({ lines: [{ line: 2, kind: 'changed' as const }] }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/blame$/,
        handler: () => ({
          author: 'Demo User',
          date: '2026-12-21T09:00:00.000Z',
          summary: 'Add the sales report page',
          commit: '4f1c2ab',
        }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/suggest$/,
        handler: (): GitSuggestInfo => ({ enabled: true, available: true }),
      },
      {
        method: 'GET',
        pattern: /^\/workspaces\/([^/]+)\/git\/preview$/,
        handler: (): GitPreviewAddress => ({ url: '/git/preview/mock' }),
      },
      {
        method: 'GET',
        pattern: /^\/git\/preview\//,
        handler: () => new Response('mock preview', { status: 200, headers: { 'content-type': 'text/plain' } }),
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/suggest$/,
        handler: (): GitMessageSuggestion => ({
          message: 'Add the sales report page',
          provider: 'demo',
          model: 'demo-large',
        }),
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/switch$/,
        handler: (_match, context) => {
          this.gitBranch = textOf(recordOf(context.body)['branch'], this.gitBranch);
          return { ok: true as const, branch: this.gitBranch };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/create-branch$/,
        handler: (_match, context) => {
          this.gitBranch = textOf(recordOf(context.body)['name'], this.gitBranch);
          return { ok: true as const, branch: this.gitBranch };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/worktree-add$/,
        handler: (_match, context) => {
          const name = textOf(recordOf(context.body)['name'], 'worktree');
          return { ok: true as const, path: `/tmp/harness-worktrees/${name}`, branch: `wt/${name}`, name };
        },
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/worktree-remove$/,
        handler: () => ({ ok: true as const }),
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/redaction$/,
        handler: () => ({ ok: true as const }),
      },
      {
        method: 'POST',
        pattern: /^\/workspaces\/([^/]+)\/git\/(stage|unstage|commit|discard|revert|cherry-pick)$/,
        handler: () => ({ ok: true as const }),
      },
      { method: 'GET', pattern: /^\/git\/settings$/, handler: () => ({ ...this.gitSettings, updatedAt: new Date().toISOString() }) },
      {
        method: 'PUT',
        pattern: /^\/git\/settings$/,
        handler: (_match, context) => {
          const patch = recordOf(context.body);
          if (typeof patch['enabled'] === 'boolean') this.gitSettings.enabled = patch['enabled'];
          if (typeof patch['autoIsolate'] === 'boolean') this.gitSettings.autoIsolate = patch['autoIsolate'];
          if (patch['autoBaseline'] === 'current' || patch['autoBaseline'] === 'default') {
            this.gitSettings.autoBaseline = patch['autoBaseline'];
          }
          if (typeof patch['worktreesPath'] === 'string') this.gitSettings.worktreesPath = patch['worktreesPath'];
          if (typeof patch['agentTool'] === 'boolean') this.gitSettings.agentTool = patch['agentTool'];
          if (typeof patch['commitAiEnabled'] === 'boolean') this.gitSettings.commitAiEnabled = patch['commitAiEnabled'];
          if (typeof patch['commitModel'] === 'string') this.gitSettings.commitModel = patch['commitModel'];
          if (typeof patch['redactDiff'] === 'boolean') this.gitSettings.redactDiff = patch['redactDiff'];
          return { ...this.gitSettings, updatedAt: new Date().toISOString() };
        },
      },
    ];
  }

  private browserRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/browser\/settings$/,
        handler: () => ({
          settings: this.browserSettings,
          defaults: { ...DEFAULT_BROWSER_SETTINGS, id: undefined },
          display: false,
        }),
      },
      {
        method: 'PUT',
        pattern: /^\/browser\/settings$/,
        handler: (_match, context) => {
          const patch = recordOf(recordOf(context.body)['settings']);
          this.browserSettings = { ...this.browserSettings, ...patch } as BrowserSettingsValues;
          return { settings: this.browserSettings };
        },
      },
      {
        method: 'GET',
        pattern: /^\/browser\/sessions\/([^/]+)\/tabs$/,
        handler: (): { tabs: IBrowserSessionTab[] } => ({ tabs: [] }),
      },
      {
        method: 'GET',
        pattern: /^\/browser\/chrome\/status$/,
        handler: (): IBrowserNoChromeInfo & { chrome: { source: 'none' }; activeSessions: number } => ({
          ...this.browserNoChrome(),
          chrome: { source: 'none' },
          activeSessions: 0,
        }),
      },
      {
        method: 'GET',
        pattern: /^\/browser\/chrome\/install$/,
        handler: () => ({ t: 'install', state: 'idle' }),
      },
      {
        method: 'POST',
        pattern: /^\/browser\/view\/[^/]+\/[^/]+$/,
        handler: () => ({ ok: true }),
      },
    ];
  }

  private browserNoChrome(): IBrowserNoChromeInfo {
    return {
      state: 'no-chrome',
      platform: 'linux',
      arch: 'x64',
      searched: [],
      install: { commands: [], note: '' },
    };
  }

  private voiceStatus(): VoiceStatusView {
    return {
      enabled: this.voiceSettings.enabled,
      backend: this.voiceSettings.backend,
      resolved: 'browser',
      engines: [
        { id: 'browser', usable: true },
        { id: 'native', usable: false, reason: 'voice.engine.unavailable' },
        { id: 'whisper', usable: false, reason: 'voice.engine.unavailable' },
        { id: 'parakeet', usable: false, reason: 'voice.engine.unavailable' },
        { id: 'remote', usable: false, reason: 'voice.engine.unavailable' },
      ],
      limits: { silenceSeconds: this.voiceSettings.silenceSeconds, noiseGate: this.voiceSettings.noiseGate },
      shortcut: this.voiceSettings.shortcut,
      shortcutMode: this.voiceSettings.shortcutMode,
    };
  }

  private voiceRoutes(): MockRoute[] {
    return [
      { method: 'GET', pattern: /^\/voice\/status$/, handler: () => this.voiceStatus() },
      { method: 'GET', pattern: /^\/voice\/settings$/, handler: () => this.voiceSettings },
      {
        method: 'PUT',
        pattern: /^\/voice\/settings$/,
        handler: (_match, context) => {
          const patch = recordOf(context.body);
          this.voiceSettings = { ...this.voiceSettings, ...patch } as VoiceSettingsValues;
          return this.voiceSettings;
        },
      },
      { method: 'GET', pattern: /^\/voice\/health$/, handler: (): VoiceHealthView => ({ os: 'linux', items: [] }) },
      {
        method: 'GET',
        pattern: /^\/voice\/models$/,
        handler: (): { items: VoiceModelView[] } => ({ items: [] }),
      },
      {
        method: 'GET',
        pattern: /^\/voice\/gpu$/,
        handler: (): VoiceGpuView => ({
          card: null,
          variants: [],
          enabled: false,
          variant: '',
          state: 'absent',
          failures: [],
        }),
      },
    ];
  }

  protected override onItemObserved(name: string, id: string): void {
    if (name === TERMINAL_UPDATES) {
      this.notifyItem(TERMINAL_UPDATES, id, { type: 'ready', client: id });
      this.notifyItem(TERMINAL_UPDATES, id, { type: 'settings', settings: this.terminalSettings });
      this.notifyItem(TERMINAL_UPDATES, id, { type: 'list', ...this.terminalList(id) });
    } else if (name === BROWSER_VIEW_UPDATES) {
      this.notifyItem(name, id, {
        t: 'error',
        code: 'no-chrome',
        message: 'No Chrome installation was found on this computer.',
        noChrome: this.browserNoChrome(),
      });
    }
  }

  private terminalList(client: string, scope: { workspaceId?: string; sessionId?: string } = {}): {
    terminals: TerminalInfo[];
    limit: number;
    workspaceId?: string;
    sessionId?: string;
  } {
    return {
      terminals: [...(this.terminals.get(client)?.values() ?? [])],
      limit: 4,
      ...(scope.workspaceId ? { workspaceId: scope.workspaceId } : {}),
      ...(scope.sessionId ? { sessionId: scope.sessionId } : {}),
    };
  }

  private sendTerminal(client: string, channel: string, data: unknown): void {
    this.notifyItem(TERMINAL_UPDATES, client, { type: channel, ...(data as Record<string, unknown>) });
  }

  private terminalInfoOf(client: string, context: MockRouteContext): TerminalInfo {
    const clientTerminals = this.terminals.get(client) ?? new Map<string, TerminalInfo>();
    this.terminals.set(client, clientTerminals);
    const body = recordOf(context.body);
    const id = textOf(body['id'], 'terminal');
    const existing = clientTerminals.get(id);
    const workspaceId = typeof body['workspaceId'] === 'string' ? body['workspaceId'] : existing?.workspaceId ?? null;
    const sessionId = typeof body['sessionId'] === 'string' ? body['sessionId'] : existing?.sessionId ?? null;
    const info: TerminalInfo = {
      id,
      kind: existing?.kind ?? 'user',
      title: existing?.title ?? 'bash',
      command: existing?.command ?? '',
      shell: '/bin/bash',
      shellName: 'bash',
      state: 'attached',
      exitCode: null,
      signal: null,
      pid: existing?.pid ?? 4242,
      cols: numberOf(body['cols'], existing?.cols ?? 80),
      rows: numberOf(body['rows'], existing?.rows ?? 24),
      workspaceId,
      sessionId,
      pinned: existing?.pinned ?? null,
      waiting: null,
      createdAt: existing?.createdAt ?? Date.now(),
    };
    clientTerminals.set(id, info);
    return info;
  }

  private terminalRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/terminal\/status$/,
        handler: (): TerminalStatus => ({ available: true, shell: '/bin/bash', shellName: 'bash' }),
      },
      { method: 'GET', pattern: /^\/terminal\/settings$/, handler: () => this.terminalSettings },
      {
        method: 'PUT',
        pattern: /^\/terminal\/settings$/,
        handler: (_match, context) => {
          const patch = recordOf(context.body);
          this.terminalSettings = { ...this.terminalSettings, ...patch } as TerminalSettingsData;
          this.notifyItems(TERMINAL_UPDATES, { type: 'settings', settings: this.terminalSettings });
          return this.terminalSettings;
        },
      },
      {
        method: 'POST',
        pattern: /^\/terminal\/live\/([^/]+)\/attach$/,
        handler: (match, context) => {
          const client = decodeURIComponent(match[1] ?? '');
          const info = this.terminalInfoOf(client, context);
          this.sendTerminal(client, 'list', this.terminalList(client));
          this.sendTerminal(client, 'replay', {
            id: info.id,
            data: `Mock terminal ready. Type a command.\r\n${TERMINAL_PROMPT}`,
          });
          return info;
        },
      },
      {
        method: 'POST',
        pattern: /^\/terminal\/live\/([^/]+)\/input$/,
        handler: (match, context) => {
          const client = decodeURIComponent(match[1] ?? '');
          const body = recordOf(context.body);
          const id = textOf(body['id']);
          const data = textOf(body['data']);
          this.sendTerminal(client, 'data', { id, data });
          if (data.includes('\r')) this.sendTerminal(client, 'data', { id, data: `\r\n${TERMINAL_PROMPT}` });
          return { ok: true };
        },
      },
      {
        method: 'POST',
        pattern: /^\/terminal\/live\/([^/]+)\/resize$/,
        handler: (match, context) => {
          const client = decodeURIComponent(match[1] ?? '');
          const body = recordOf(context.body);
          const info = this.terminals.get(client)?.get(textOf(body['id']));
          const cols = numberOf(body['cols'], info?.cols ?? 80);
          const rows = numberOf(body['rows'], info?.rows ?? 24);
          if (info) {
            info.cols = cols;
            info.rows = rows;
          }
          return { cols, rows };
        },
      },
      {
        method: 'POST',
        pattern: /^\/terminal\/live\/([^/]+)\/watch$/,
        handler: (match, context) => {
          const client = decodeURIComponent(match[1] ?? '');
          const body = recordOf(context.body);
          this.sendTerminal(
            client,
            'list',
            this.terminalList(client, {
              ...(typeof body['workspaceId'] === 'string' ? { workspaceId: body['workspaceId'] } : {}),
              ...(typeof body['sessionId'] === 'string' ? { sessionId: body['sessionId'] } : {}),
            })
          );
          return { ok: true };
        },
      },
      {
        method: 'POST',
        pattern: /^\/terminal\/live\/([^/]+)\/pin$/,
        handler: (match, context) => {
          const client = decodeURIComponent(match[1] ?? '');
          const body = recordOf(context.body);
          const info = this.terminals.get(client)?.get(textOf(body['id']));
          const scope = body['scope'] === 'workspace' || body['scope'] === 'global' ? body['scope'] : null;
          if (info) {
            info.pinned = scope;
            return info;
          }
          return this.terminalInfoOf(client, context);
        },
      },
      { method: 'POST', pattern: /^\/terminal\/live\/([^/]+)\/park$/, handler: () => ({ ok: true }) },
      { method: 'POST', pattern: /^\/terminal\/live\/([^/]+)\/skip-wait$/, handler: () => ({ skipped: 0 }) },
      {
        method: 'POST',
        pattern: /^\/terminal\/live\/([^/]+)\/close$/,
        handler: (match, context) => {
          const client = decodeURIComponent(match[1] ?? '');
          this.terminals.get(client)?.delete(textOf(recordOf(context.body)['id']));
          this.sendTerminal(client, 'list', this.terminalList(client));
          return { ok: true };
        },
      },
    ];
  }

  private openInAppRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/open-in-app\/apps$/,
        handler: (): OpenInAppsResponse => ({
          apps: [
            { id: 'code', name: 'Visual Studio Code', kind: 'editor', icon: null },
            { id: 'terminal', name: 'Terminal', kind: 'terminal', icon: null },
            { id: 'files', name: 'Files', kind: 'file-manager', icon: null },
          ],
        }),
      },
      {
        method: 'POST',
        pattern: /^\/open-in-app\/launch$/,
        handler: (_match, context) => this.launchResponse(context),
      },
      {
        method: 'POST',
        pattern: /^\/open-in-app\/launch-path$/,
        handler: (_match, context) => this.launchResponse(context),
      },
    ];
  }

  private launchResponse(context: MockRouteContext): OpenInAppLaunchResponse {
    const appId = textOf(recordOf(context.body)['appId'], 'code');
    const name = appId === 'terminal' ? 'Terminal' : appId === 'files' ? 'Files' : 'Visual Studio Code';
    return { opened: true, appId, appName: name };
  }

  private budgetRoutes(): MockRoute[] {
    return [
      { method: 'GET', pattern: /^\/ai\/budget$/, handler: () => this.budget },
      {
        method: 'PUT',
        pattern: /^\/ai\/budget$/,
        handler: (_match, context) => {
          const patch = recordOf(context.body);
          if (patch['scope'] === 'company' || patch['scope'] === 'project') this.budget.scope = patch['scope'];
          if (typeof patch['projectId'] === 'string' || patch['projectId'] === null) {
            this.budget.projectId = typeof patch['projectId'] === 'string' ? patch['projectId'] : null;
          }
          if (typeof patch['limit'] === 'number') this.budget.limit = patch['limit'];
          if (typeof patch['currency'] === 'string') this.budget.currency = patch['currency'];
          if (typeof patch['warningThreshold'] === 'number') this.budget.warningThreshold = patch['warningThreshold'];
          if (typeof patch['hardStopThreshold'] === 'number') this.budget.hardStopThreshold = patch['hardStopThreshold'];
          this.budget.updatedAt = new Date().toISOString();
          return this.budget;
        },
      },
    ];
  }

  /**
   * Seeds the pending approvals and questions the session events carry.
   * @summary Each `terminal/approval` and `terminal/question` event names the pending
   * interaction; it is paired with the unresolved `tool/call` of the same turn by tool
   * name and arguments, so the answer closes the matching call.
   */
  private seedInteractions(): void {
    if (this.interactionsSeeded) return;
    this.interactionsSeeded = true;
    for (const session of this.sessions) {
      const calls = new Map<string, PendingInteraction['call'] & { turnId: string }>();
      for (const event of this.sessionEventsOf(session.id)) {
        const payload = recordOf(event.payload);
        if (event.type === 'tool/call') {
          const call = recordOf(payload['call']);
          const id = textOf(call['id']);
          if (!id) continue;
          calls.set(id, {
            id,
            name: textOf(call['name'], 'tool'),
            args: recordOf(call['args']),
            turnId: textOf(payload['turnId']),
          });
          continue;
        }
        if (
          event.type !== 'terminal/approval' &&
          event.type !== 'terminal/question' &&
          event.type !== 'interaction/approval' &&
          event.type !== 'interaction/question'
        ) {
          continue;
        }
        const snapshot = payload['interaction'];
        if (!isInteractionSnapshot(snapshot) || snapshot.status !== 'pending') continue;
        const request = recordOf(snapshot.payload);
        const expectedArgs =
          snapshot.kind === 'question'
            ? { questions: Array.isArray(request['questions']) ? request['questions'] : [] }
            : recordOf(request['arguments']);
        const matched = [...calls.values()].find(
          (call) =>
            (snapshot.kind === 'question'
              ? call.name === 'ask_user' || call.name === 'ask_user_question'
              : call.name === textOf(request['toolName'])) &&
            JSON.stringify(call.args) === JSON.stringify(expectedArgs)
        );
        if (!matched) continue;
        this.interactions.set(snapshot.id, {
          snapshot,
          turnId: matched.turnId,
          call: { id: matched.id, name: matched.name, args: matched.args },
          prefix: event.type.startsWith('interaction/') ? 'interaction' : 'terminal',
        });
      }
    }
  }

  private interactionRoutes(): MockRoute[] {
    const pending = (_match: RegExpMatchArray | null, { url }: { url: URL }): TerminalInteractionSnapshot[] => {
      this.seedInteractions();
      const sessionId = url.searchParams.get('sessionId');
      return [...this.interactions.values()]
        .map((entry) => entry.snapshot)
        .filter((snapshot) => snapshot.status === 'pending')
        .filter((snapshot) => !sessionId || snapshot.sessionId === sessionId)
        .sort((left, right) => left.createdAt - right.createdAt);
    };
    const snapshot = (match: RegExpMatchArray): unknown => {
      this.seedInteractions();
      const entry = this.interactions.get(decodeURIComponent(match[1] ?? ''));
      return entry ? entry.snapshot : json({ message: 'Interaction not found' }, 404);
    };
    return [
      { method: 'GET', pattern: /^\/terminal\/interactions$/, handler: pending },
      { method: 'GET', pattern: /^\/interactions$/, handler: pending },
      { method: 'GET', pattern: /^\/terminal\/interactions\/([^/]+)$/, handler: snapshot },
      { method: 'GET', pattern: /^\/interactions\/([^/]+)$/, handler: snapshot },
      {
        method: 'POST',
        pattern: /^\/terminal\/interactions\/([^/]+)\/answer$/,
        handler: (match, context) => this.answerInteraction(decodeURIComponent(match[1] ?? ''), context),
      },
      {
        method: 'POST',
        pattern: /^\/interactions\/([^/]+)\/answer$/,
        handler: (match, context) => this.answerInteraction(decodeURIComponent(match[1] ?? ''), context),
      },
      {
        method: 'POST',
        pattern: /^\/terminal\/interactions\/([^/]+)\/cancel$/,
        handler: (match, context) => this.cancelInteraction(decodeURIComponent(match[1] ?? ''), context),
      },
      {
        method: 'POST',
        pattern: /^\/interactions\/([^/]+)\/cancel$/,
        handler: (match, context) => this.cancelInteraction(decodeURIComponent(match[1] ?? ''), context),
      },
    ];
  }

  private genuiRoutes(): MockRoute[] {
    return [
      {
        method: 'POST',
        pattern: /^\/genui\/actions$/,
        handler: (_match, context) => this.relayGenuiAction(context),
      },
      {
        method: 'GET',
        pattern: /^\/genui\/assets\/([^/]+)$/,
        handler: () => json({ message: 'The mock environment does not ship the GenUI engine assets' }, 404),
      },
    ];
  }

  /**
   * Relays one rendered-component action the way `GenuiActionService` does: it appends
   * the durable `genui/action` event, then enqueues the `[genui-action]` message through
   * the base message route so the same live turn runs and answers.
   */
  private async relayGenuiAction(context: MockRouteContext): Promise<unknown> {
    const body = recordOf(context.body);
    const sessionId = textOf(body['sessionId']).trim();
    const name = textOf(body['name']).trim();
    if (!sessionId || !name) return json({ message: 'A genui action requires a sessionId and a name' }, 400);
    if (!this.sessionRow(sessionId)) return json({ message: 'Session not found' }, 404);
    if (body['payload'] !== undefined && !isPlainPayload(body['payload'])) {
      return json({ message: 'A genui action payload must be a JSON object or array' }, 400);
    }
    const payload = body['payload'] ?? {};
    const specId = textOf(body['specId']);
    const blockId = textOf(body['blockId']);
    const seq = this.sessionEventsOf(sessionId).length;
    this.appendEvent(sessionId, {
      id: `${sessionId}:${seq}`,
      sessionId,
      seq,
      type: 'genui/action',
      payload: {
        sessionId,
        name,
        payload,
        ...(specId ? { specId } : {}),
        ...(blockId ? { blockId } : {}),
        source: GENUI_ACTION_SOURCE,
      },
      ts: Date.now(),
    });
    const message = `[genui-action] ${name}\n${JSON.stringify(payload, null, 2)}`;
    await this.fetch(`${this.apiBase}/sessions/${encodeURIComponent(sessionId)}/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ content: message }),
    });
    const receipt: GenuiActionReceipt = { accepted: true, sessionId, name, queuedAt: Date.now() };
    return receipt;
  }

  private answerInteraction(id: string, context: MockRouteContext): unknown {
    this.seedInteractions();
    const entry = this.interactions.get(id);
    if (!entry) return json({ message: 'Terminal interaction not found' }, 404);
    if (entry.snapshot.status !== 'pending') {
      return json({ message: `Terminal interaction "${id}" is already ${entry.snapshot.status}` }, 409);
    }
    const body = recordOf(context.body);
    const answer = recordOf(body['answer']);
    const reason = typeof body['reason'] === 'string' ? body['reason'] : undefined;
    if (entry.snapshot.kind === 'approval') {
      if (typeof answer['approved'] !== 'boolean') {
        return json({ message: `Approval interaction "${id}" requires a boolean answer.approved` }, 400);
      }
      const approved = answer['approved'];
      const settled = this.settleInteraction(entry, approved ? 'approved' : 'rejected', { approved }, reason);
      this.recordOutcome(entry, approved ? this.allowedOutcome(entry) : this.deniedOutcome(entry, reason));
      return settled;
    }
    const rawAnswers = answer['answers'];
    const answers: TerminalQuestionAnswer[] = [];
    if (Array.isArray(rawAnswers)) {
      for (const item of rawAnswers) {
        const record = recordOf(item);
        const selected = record['selected'];
        if (!Array.isArray(selected) || !selected.every((value) => typeof value === 'string')) {
          answers.length = 0;
          break;
        }
        const custom = typeof record['custom'] === 'string' ? record['custom'] : undefined;
        answers.push({ selected, ...(custom !== undefined ? { custom } : {}) });
      }
    }
    if (!Array.isArray(rawAnswers) || answers.length !== rawAnswers.length) {
      return json({ message: `Question interaction "${id}" requires answer.answers to be an array of { selected: string[] }` }, 400);
    }
    const settled = this.settleInteraction(entry, 'answered', { answers }, reason);
    this.recordOutcome(entry, {
      callId: entry.call.id,
      name: entry.call.name,
      args: entry.call.args,
      content: JSON.stringify({ answers }, null, 2),
      durationMs: 800,
    });
    return settled;
  }

  private cancelInteraction(id: string, context: MockRouteContext): unknown {
    this.seedInteractions();
    const entry = this.interactions.get(id);
    if (!entry) return json({ message: 'Terminal interaction not found' }, 404);
    if (entry.snapshot.status !== 'pending') return entry.snapshot;
    const reason = textOf(recordOf(context.body)['reason'], 'cancelled');
    this.settleInteraction(entry, 'cancelled', { cancelled: true }, reason);
    if (entry.snapshot.kind === 'approval') {
      this.recordOutcome(entry, {
        callId: entry.call.id,
        name: entry.call.name,
        args: entry.call.args,
        content: `Tool "${entry.call.name}" was denied: ${reason}`,
        isError: true,
        error: { name: 'ApprovalError', code: 'APPROVAL_UNAVAILABLE', message: reason },
        durationMs: 0,
      });
    } else {
      this.recordOutcome(entry, {
        callId: entry.call.id,
        name: entry.call.name,
        args: entry.call.args,
        content: 'The user cancelled the question.',
        isError: true,
        error: { name: 'UserQuestionError', code: 'ASK_CANCELLED', message: 'The question was cancelled.' },
        durationMs: 0,
      });
    }
    return entry.snapshot;
  }

  private settleInteraction(
    entry: PendingInteraction,
    status: TerminalInteractionSnapshot['status'],
    answer: Record<string, unknown>,
    reason?: string
  ): TerminalInteractionSnapshot {
    const now = Date.now();
    const snapshot: TerminalInteractionSnapshot = {
      ...entry.snapshot,
      status,
      answer,
      ...(reason ? { reason } : {}),
      updatedAt: now,
    };
    entry.snapshot = snapshot;
    const sessionId = snapshot.sessionId;
    const seq = this.sessionEventsOf(sessionId).length;
    this.appendEvent(sessionId, {
      id: `${sessionId}:${seq}`,
      sessionId,
      seq,
      type: `${entry.prefix}/${snapshot.kind === 'approval' ? 'decision' : 'answer'}`,
      payload: { interaction: snapshot },
      ts: now,
    });
    return snapshot;
  }

  private recordOutcome(entry: PendingInteraction, outcome: MockCallOutcome): void {
    const sessionId = entry.snapshot.sessionId;
    const seq = this.sessionEventsOf(sessionId).length;
    this.appendEvent(sessionId, toolResultEvent(sessionId, seq, outcome, Date.now()));
    const outcomes = this.turnOutcomes.get(entry.turnId) ?? new Map<string, MockCallOutcome>();
    outcomes.set(outcome.callId, outcome);
    this.turnOutcomes.set(entry.turnId, outcomes);
    const pending = [...this.interactions.values()].some(
      (other) => other.turnId === entry.turnId && other.snapshot.status === 'pending'
    );
    if (!pending) this.closePendingTurn(entry, outcomes);
  }

  /** Closes the open turn once every call of its pending interaction settled. */
  private closePendingTurn(entry: PendingInteraction, outcomes: Map<string, MockCallOutcome>): void {
    const sessionId = entry.snapshot.sessionId;
    const events = this.sessionEventsOf(sessionId);
    const ordered = events
      .filter((event) => event.type === 'tool/call' && textOf(recordOf(event.payload)['turnId']) === entry.turnId)
      .map((event) => textOf(recordOf(recordOf(event.payload)['call'])['id']))
      .map((id) => outcomes.get(id))
      .filter((outcome): outcome is MockCallOutcome => outcome !== undefined);
    if (ordered.length !== outcomes.size) return;
    const ask = this.openTurnAsk(events, entry.turnId);
    const answer = this.turnAnswerFor(sessionId, ask);
    const closing = closingTurnEvents(sessionId, events.length, entry.turnId, ask, ordered, answer, Date.now());
    for (const event of closing) this.appendEvent(sessionId, event);
    this.turnOutcomes.delete(entry.turnId);
  }

  private openTurnAsk(events: readonly HarnessSessionEvent[], turnId: string): string {
    const start = events.findIndex((event) => event.type === 'turn/start' && textOf(recordOf(event.payload)['turnId']) === turnId);
    if (start < 0) return '';
    for (const event of events.slice(start + 1)) {
      if (event.type === 'turn/start') break;
      if (event.type !== 'user/message') continue;
      const content = recordOf(event.payload)['content'];
      if (typeof content === 'string') return content;
    }
    return '';
  }

  private turnAnswerFor(sessionId: string, ask: string): string {
    const session: MockSession | undefined = this.sessions.find((item) => item.id === sessionId);
    return session?.turns.find((turn) => turn.ask === ask)?.answer ?? '';
  }

  private approvalOf(entry: PendingInteraction): MockApproval | undefined {
    const session = this.sessions.find((item) => item.id === entry.snapshot.sessionId);
    const request = recordOf(entry.snapshot.payload);
    const toolName = textOf(request['toolName']);
    const args = recordOf(request['arguments']);
    for (const turn of session?.turns ?? []) {
      for (const approval of turn.approvals ?? []) {
        if (approval.toolName === toolName && JSON.stringify(approval.arguments ?? {}) === JSON.stringify(args)) {
          return approval;
        }
      }
    }
    return undefined;
  }

  private allowedOutcome(entry: PendingInteraction): MockCallOutcome {
    const approval = this.approvalOf(entry);
    return {
      callId: entry.call.id,
      name: entry.call.name,
      args: entry.call.args,
      content: approval?.allow ?? `${entry.call.name} completed.`,
      durationMs: 1800,
    };
  }

  private deniedOutcome(entry: PendingInteraction, reason?: string): MockCallOutcome {
    const approval = this.approvalOf(entry);
    const message = reason ?? approval?.deny ?? 'tool execution was denied';
    return {
      callId: entry.call.id,
      name: entry.call.name,
      args: entry.call.args,
      content: `Tool "${entry.call.name}" was denied: ${message}`,
      isError: true,
      error: { name: 'ApprovalError', code: 'APPROVAL_REJECTED', message },
      durationMs: 0,
    };
  }
}

