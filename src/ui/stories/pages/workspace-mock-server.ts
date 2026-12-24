/**
 * @module stories/pages/workspace-mock-server
 * @description Answers of the Workspace page story: the plugin routes the page, its panels and the
 * settings screens call. Extends {@link MockServer}; nothing of a plugin lives in the base.
 */
import { DEFAULT_BROWSER_SETTINGS, type IBrowserNoChromeInfo, type IBrowserSettings, type IBrowserSessionTab } from '@decaf-ts/harness-browser/shared';
import {
  type FileQuote,
  type FilesExtraSummary,
  type WorkspaceFilesContent,
  type WorkspaceFilesSearchResult,
  type WorkspaceFilesTreeEntry,
  type WorkspaceFilesTreeResult,
} from '@decaf-ts/harness-files/shared';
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
  type GitWorktreeList,
} from '@decaf-ts/harness-git/shared';
import { type OpenWithAppsResponse, type OpenWithLaunchResponse } from '@decaf-ts/harness-open-with/shared';
import {
  DEFAULT_TERMINAL_SETTINGS,
  type TerminalInfo,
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
import { type OpenStream, MockServer, type MockRoute, type MockRouteContext } from './mock-server';

type GitSettingsValues = { -readonly [K in keyof typeof DEFAULT_GIT_SETTINGS]: (typeof DEFAULT_GIT_SETTINGS)[K] };
type BrowserSettingsValues = IBrowserSettings & { id: string };
type VoiceSettingsValues = { -readonly [K in keyof typeof DEFAULT_VOICE_SETTINGS]: (typeof DEFAULT_VOICE_SETTINGS)[K] };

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

/**
 * @description Mock server of the Workspace page story and its settings.
 * @class WorkspaceMockServer
 * @extends MockServer
 * @memberOf module:stories/pages/workspace-mock-server
 */
export class WorkspaceMockServer extends MockServer {
  private readonly quotes = new Map<string, FileQuote[]>();
  private readonly terminalStreams = new Map<string, OpenStream>();
  private readonly terminals = new Map<string, Map<string, TerminalInfo>>();
  private gitBranch = 'main';
  private gitSettings: GitSettingsValues = { ...DEFAULT_GIT_SETTINGS };
  private browserSettings: BrowserSettingsValues = { ...DEFAULT_BROWSER_SETTINGS };
  private voiceSettings: VoiceSettingsValues = { ...DEFAULT_VOICE_SETTINGS };
  private terminalSettings: TerminalSettingsData = { ...DEFAULT_TERMINAL_SETTINGS };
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
    _url: URL,
    method: string,
    signal?: AbortSignal | null
  ): Response | null {
    const match = /^\/terminal\/live\/([^/]+)$/.exec(path);
    if (method === 'GET' && match) return this.openTerminalStream(decodeURIComponent(match[1] ?? ''), signal);
    return null;
  }

  protected override stopExtra(): void {
    this.terminalStreams.clear();
    this.terminals.clear();
  }

  protected override routes(): MockRoute[] {
    return [
      ...this.fileRoutes(),
      ...this.gitRoutes(),
      ...this.browserRoutes(),
      ...this.voiceRoutes(),
      ...this.terminalRoutes(),
      ...this.openWithRoutes(),
      ...this.budgetRoutes(),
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
          state: 'no-chrome',
          platform: 'linux',
          arch: 'x64',
          searched: [],
          install: { commands: [], note: '' },
          chrome: { source: 'none' },
          activeSessions: 0,
        }),
      },
    ];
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

  private openTerminalStream(client: string, signal?: AbortSignal | null): Response {
    const encoder = new TextEncoder();
    let entry: OpenStream | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start: (controller) => {
        entry = { controller, encoder };
        this.streams.add(entry);
        this.terminalStreams.set(client, entry);
        this.sendFrame(entry, 'ready', { client });
        this.sendFrame(entry, 'settings', { settings: this.terminalSettings });
        this.sendFrame(entry, 'list', this.terminalList(client));
        if (signal && entry) {
          const current = entry;
          signal.addEventListener(
            'abort',
            () => {
              this.streams.delete(current);
              if (this.terminalStreams.get(client) === current) this.terminalStreams.delete(client);
              try {
                controller.error(signal.reason);
              } catch {
                // The stream is already closed.
              }
            },
            { once: true }
          );
        }
      },
      cancel: () => {
        if (entry) {
          this.streams.delete(entry);
          if (this.terminalStreams.get(client) === entry) this.terminalStreams.delete(client);
        }
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
    });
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
    const entry = this.terminalStreams.get(client);
    if (entry) this.sendFrame(entry, channel, data);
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
          for (const entry of this.terminalStreams.values()) {
            this.sendFrame(entry, 'settings', { settings: this.terminalSettings });
          }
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
          this.sendTerminal(client, 'replay', { id: info.id, data: TERMINAL_PROMPT });
          this.sendTerminal(client, 'data', { id: info.id, data: 'Mock terminal ready. Type a command.\r\n' });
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

  private openWithRoutes(): MockRoute[] {
    return [
      {
        method: 'GET',
        pattern: /^\/open-with\/apps$/,
        handler: (): OpenWithAppsResponse => ({
          apps: [
            { id: 'code', name: 'Visual Studio Code', kind: 'editor', icon: null },
            { id: 'terminal', name: 'Terminal', kind: 'terminal', icon: null },
            { id: 'files', name: 'Files', kind: 'file-manager', icon: null },
          ],
        }),
      },
      {
        method: 'POST',
        pattern: /^\/open-with\/launch$/,
        handler: (_match, context) => this.launchResponse(context),
      },
      {
        method: 'POST',
        pattern: /^\/open-with\/launch-path$/,
        handler: (_match, context) => this.launchResponse(context),
      },
    ];
  }

  private launchResponse(context: MockRouteContext): OpenWithLaunchResponse {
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
}

