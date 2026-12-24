/**
 * @module stories/pages/mock-server
 * @description Fake harness server for the `Pages/Workspace` story.
 * @summary Replaces `globalThis.fetch` only for URLs under the harness API base; the real client,
 * transport, folder and plugins run unchanged, and every route answers from local state and the
 * story fixtures. Unknown routes answer 404 and log a warning so gaps show.
 *
 * This is the one fake server of every page story: add a missing answer here, never a second mock;
 * a new session is one data file under `sessions/` plus one line in `SESSIONS`.
 */
import { GENERAL_VALUES, WORKSPACE_VALUES } from '../../harness/testing/general-values';
import { createHarnessStoryApi, harnessStoryValue } from '../harness-story-data';
import { sessionEvents, turnEvents, type MockSession } from './session-fixture';
import type { HarnessSessionEvent } from '../../harness/workspaces/workspace-api';

/** One fake server bound to the current global `fetch` until stopped. */
export interface MockServer {
  /** Replacement for `globalThis.fetch`. */
  fetch: typeof fetch;
  /** Closes every open stream, clears timers and drops the state. */
  stop(): void;
}

interface SessionState {
  row: Record<string, any>;
  events: HarnessSessionEvent[];
}

interface OpenStream {
  sessionId?: string;
  controller: ReadableStreamDefaultController<Uint8Array>;
  encoder: TextEncoder;
}

interface ActiveTurn {
  turnId: string;
  timer: ReturnType<typeof setTimeout> | null;
}

interface RouteContext {
  request: Request;
  url: URL;
  body: any;
  method: string;
}

type RouteHandler = (match: RegExpExecArray, context: RouteContext) => unknown | Promise<unknown>;

interface Route {
  method: string;
  pattern: RegExp;
  handler: RouteHandler;
}

const DEFAULT_ANSWER = 'This is the mock environment. Try: report, trend, share or products.';
const CHUNK_SIZE = 24;
const CHUNK_DELAY_MS = 20;

/** JSON response with the given body and status. */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** Parse a request body as JSON; an empty or unparseable body yields `undefined`. */
async function readBody(input: RequestInfo | URL, init?: RequestInit): Promise<any> {
  try {
    const rawInit = init?.body;
    if (typeof rawInit === 'string') return rawInit.trim() ? JSON.parse(rawInit) : undefined;
    if (rawInit instanceof Uint8Array || rawInit instanceof ArrayBuffer) {
      const text = new TextDecoder().decode(rawInit);
      return text.trim() ? JSON.parse(text) : undefined;
    }
    if (input instanceof Request && input.body) {
      const text = await input.text();
      return text.trim() ? JSON.parse(text) : undefined;
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/**
 * @description Create a fake harness server over the API base.
 * @param {string} base - the harness API base URL (for example `http://127.0.0.1:3480`).
 * @param {readonly MockSession[]} sessions - the mock sessions shown in the sidebar and on disk.
 * @param {readonly string[]} pluginIds - plugin ids the `/plugins` route reports enabled.
 * @param {typeof fetch} real - the real fetch used for URLs outside the base.
 * @return {MockServer} the replacement fetch and its stop function.
 * @function createMockServer
 * @memberOf module:stories/pages/mock-server
 */
export function createMockServer(
  base: string,
  sessions: readonly MockSession[],
  pluginIds: readonly string[],
  real: typeof fetch
): MockServer {
  const apiBase = base.replace(/\/+$/, '');
  const basePath = safePathname(apiBase);
  const storyApi = createHarnessStoryApi();
  const state = new Map<string, SessionState>();
  const streams = new Set<OpenStream>();
  const activeTurns = new Map<string, ActiveTurn>();
  const timers = new Set<ReturnType<typeof setTimeout>>();
  let messageCounter = 0;
  let sessionCounter = 0;

  for (const session of sessions) {
    state.set(session.id, {
      row: {
        sessionId: session.id,
        title: session.title,
        createdAt: session.at,
        updatedAt: session.at,
        model: 'demo-large',
        provider: 'demo',
        status: 'idle',
        workspaceId: 'ws-ops',
      },
      events: sessionEvents(session),
    });
  }

  const settingsValues: Record<string, any> = {};
  let generalSettings: Record<string, any> = { ...GENERAL_VALUES, language: 'en' };
  let workspaceSettings: Record<string, any> = { ...WORKSPACE_VALUES };
  let filesSettings: Record<string, any> = { enabled: true, ignoreFiles: [], workspaceIgnoreFiles: [] };
  let providerDefault: Record<string, any> = { provider: 'demo', model: 'demo-large' };

  function safePathname(url: string): string {
    try {
      return new URL(url).pathname.replace(/\/+$/, '');
    } catch {
      return '';
    }
  }

  function apiPath(pathname: string): string {
    if (basePath && pathname.startsWith(basePath)) return pathname.slice(basePath.length) || '/';
    return pathname;
  }

  function sendFrame(entry: OpenStream, channel: string, data: unknown): void {
    try {
      entry.controller.enqueue(entry.encoder.encode(`event: ${channel}\ndata: ${JSON.stringify(data)}\n\n`));
    } catch {
      streams.delete(entry);
    }
  }

  function broadcast(sessionId: string, channel: string, data: unknown): void {
    for (const entry of streams) {
      if (entry.sessionId === sessionId) sendFrame(entry, channel, data);
    }
  }

  function emitEvent(sessionId: string, event: HarnessSessionEvent): void {
    state.get(sessionId)?.events.push(event);
    broadcast(sessionId, 'session/event', event);
    broadcast(sessionId, event.type, event.payload);
  }

  function schedule(fn: () => void, ms: number): ReturnType<typeof setTimeout> {
    const handle = setTimeout(() => {
      timers.delete(handle);
      fn();
    }, ms);
    timers.add(handle);
    return handle;
  }

  function answerFor(message: string): string {
    const lower = message.toLowerCase();
    for (const session of sessions) {
      for (const turn of session.turns) {
        if (turn.words.some((word) => lower.includes(word.toLowerCase()))) return turn.answer;
      }
    }
    return DEFAULT_ANSWER;
  }

  function startTurn(sessionId: string, messageId: string, content: string): void {
    const current = state.get(sessionId);
    if (!current) return;
    const answer = answerFor(content);
    const built = turnEvents(sessionId, current.events.length, messageId, { ask: content, answer }, Date.now());
    const turnId = String(built[0]?.payload?.['turnId'] ?? `${sessionId}:turn`);
    const stepId = String(built[1]?.payload?.['stepId'] ?? `${turnId}:0`);
    for (const event of built.slice(0, 3)) emitEvent(sessionId, event);
    const tail = built.slice(3);
    const chunks: string[] = [];
    for (let index = 0; index < answer.length; index += CHUNK_SIZE) chunks.push(answer.slice(index, index + CHUNK_SIZE));
    const active: ActiveTurn = { turnId, timer: null };
    activeTurns.set(sessionId, active);
    let chunkIndex = 0;
    const tick = (): void => {
      if (activeTurns.get(sessionId) !== active) return;
      if (chunkIndex < chunks.length) {
        const text = chunks[chunkIndex++] ?? '';
        broadcast(sessionId, 'llm/stream', {
          chunk: { type: 'text-delta', text },
          turnId,
          stepId,
          agentId: 'harness',
          sessionId,
        });
        active.timer = schedule(tick, CHUNK_DELAY_MS);
        return;
      }
      active.timer = null;
      activeTurns.delete(sessionId);
      for (const event of tail) emitEvent(sessionId, event);
    };
    active.timer = schedule(tick, CHUNK_DELAY_MS);
  }

  function cancelTurn(sessionId: string): boolean {
    const active = activeTurns.get(sessionId);
    if (!active) return false;
    if (active.timer) {
      clearTimeout(active.timer);
      timers.delete(active.timer);
    }
    activeTurns.delete(sessionId);
    const current = state.get(sessionId);
    if (current) {
      const seq = current.events.length;
      const event: HarnessSessionEvent = {
        id: `${sessionId}:${seq}`,
        sessionId,
        seq,
        type: 'turn/end',
        payload: { turnId: active.turnId, sessionId, status: 'cancelled', steps: 1, finishReason: 'cancelled' },
        ts: Date.now(),
      };
      current.events.push(event);
      broadcast(sessionId, 'session/event', event);
      broadcast(sessionId, event.type, event.payload);
    }
    return true;
  }

  function workspaceList(): Array<{ workspaceId: string; title: string; path: string }> {
    const list = harnessStoryValue(storyApi.workspaces()) as Array<{ workspaceId: string; title: string; path: string }>;
    return list.map(({ workspaceId, title, path }) => ({ workspaceId, title, path }));
  }

  const routes: Route[] = [
    { method: 'GET', pattern: /^\/sessions$/, handler: () => [...state.values()].map((entry) => entry.row) },
    {
      method: 'POST',
      pattern: /^\/sessions$/,
      handler: (_match, { body }) => {
        const id =
          typeof body?.sessionId === 'string' && body.sessionId.length > 0
            ? body.sessionId
            : `mock-session-${++sessionCounter}`;
        const existing = state.get(id);
        if (existing) return existing.row;
        const now = new Date().toISOString();
        const row = {
          sessionId: id,
          title: typeof body?.title === 'string' && body.title.length > 0 ? body.title : 'New conversation',
          createdAt: now,
          updatedAt: now,
          model: typeof body?.model === 'string' && body.model.length > 0 ? body.model : 'demo-large',
          provider: typeof body?.provider === 'string' && body.provider.length > 0 ? body.provider : 'demo',
          status: 'idle',
          workspaceId: typeof body?.workspaceId === 'string' && body.workspaceId.length > 0 ? body.workspaceId : 'ws-ops',
        };
        state.set(id, { row, events: [] });
        return row;
      },
    },
    { method: 'GET', pattern: /^\/sessions\/last-used-models$/, handler: () => ({ workspaces: {}, providers: {} }) },
    {
      method: 'GET',
      pattern: /^\/sessions\/([^/]+)$/,
      handler: (match) => {
        const entry = state.get(decodeURIComponent(match[1] ?? ''));
        return entry ? entry.row : json({ message: 'Session not found' }, 404);
      },
    },
    {
      method: 'GET',
      pattern: /^\/sessions\/([^/]+)\/events$/,
      handler: (match) => state.get(decodeURIComponent(match[1] ?? ''))?.events ?? [],
    },
    {
      method: 'GET',
      pattern: /^\/sessions\/([^/]+)\/history$/,
      handler: (match) => {
        const id = decodeURIComponent(match[1] ?? '');
        const events = state.get(id)?.events ?? [];
        return {
          sessionId: id,
          records: events,
          hasMore: false,
          cursor: events.length ? events[events.length - 1]!.seq : -1,
        };
      },
    },
    {
      method: 'GET',
      pattern: /^\/sessions\/([^/]+)\/permission$/,
      handler: () => ({ mode: 'edits', enforced: true }),
    },
    {
      method: 'POST',
      pattern: /^\/sessions\/([^/]+)\/permission$/,
      handler: (_match, { body }) => ({ mode: body?.mode ?? 'edits', enforced: true }),
    },
    {
      method: 'GET',
      pattern: /^\/sessions\/([^/]+)\/approvals$/,
      handler: () => [],
    },
    {
      method: 'GET',
      pattern: /^\/sessions\/([^/]+)\/commands$/,
      handler: () => [],
    },
    { method: 'GET', pattern: /^\/commands$/, handler: () => [] },
    { method: 'GET', pattern: /^\/skills$/, handler: () => [] },
    { method: 'GET', pattern: /^\/terminal\/interactions$/, handler: () => [] },
    {
      method: 'POST',
      pattern: /^\/sessions\/([^/]+)\/messages$/,
      handler: (match, { body }) => {
        const id = decodeURIComponent(match[1] ?? '');
        if (!state.has(id)) return json({ message: 'Session not found' }, 404);
        const content = typeof body?.content === 'string' ? body.content : '';
        const messageId = `mock-msg-${++messageCounter}`;
        startTurn(id, messageId, content);
        return { messageId };
      },
    },
    {
      method: 'POST',
      pattern: /^\/sessions\/([^/]+)\/turns\/current\/cancel$/,
      handler: (match) => {
        const id = decodeURIComponent(match[1] ?? '');
        return { sessionId: id, cancelled: cancelTurn(id) };
      },
    },
    { method: 'GET', pattern: /^\/workspaces$/, handler: () => workspaceList() },
    { method: 'GET', pattern: /^\/projects$/, handler: () => harnessStoryValue(storyApi.projects()) },
    {
      method: 'GET',
      pattern: /^\/workspaces\/([^/]+)\/files\/list$/,
      handler: (match, { url }) => {
        const id = decodeURIComponent(match[1] ?? '');
        const path = url.searchParams.get('path') ?? '.';
        const depth = Number(url.searchParams.get('depth'));
        return harnessStoryValue(
          storyApi.workspaceFiles(id, { path, ...(Number.isFinite(depth) && url.searchParams.has('depth') ? { depth } : {}) })
        );
      },
    },
    {
      method: 'GET',
      pattern: /^\/workspaces\/([^/]+)\/files\/read$/,
      handler: (match, { url }) => {
        const id = decodeURIComponent(match[1] ?? '');
        const path = url.searchParams.get('path') ?? undefined;
        const offset = url.searchParams.has('offset') ? Number(url.searchParams.get('offset')) : undefined;
        const limit = url.searchParams.has('limit') ? Number(url.searchParams.get('limit')) : undefined;
        return harnessStoryValue(
          storyApi.workspaceFile(id, {
            ...(path !== undefined ? { path } : {}),
            ...(offset !== undefined && Number.isFinite(offset) ? { offset } : {}),
            ...(limit !== undefined && Number.isFinite(limit) ? { limit } : {}),
          })
        );
      },
    },
    {
      method: 'GET',
      pattern: /^\/workspaces\/([^/]+)\/branch$/,
      handler: () => ({ branch: 'main' }),
    },
    {
      method: 'GET',
      pattern: /^\/plugins$/,
      handler: () => pluginIds.map((id) => ({ id, name: id, version: '0.0.0', directory: '', bundles: [], enabled: true })),
    },
    {
      method: 'GET',
      pattern: /^\/plugins\/ui-contributions$/,
      handler: () => ({
        catalogRevision: 0,
        panels: [],
        pages: [],
        flow: [],
        theme: [],
        locales: [],
        settings: [],
      }),
    },
    {
      method: 'GET',
      pattern: /^\/ai\/providers$/,
      handler: () => [{ id: 'demo', label: 'Demo', models: ['demo-large'], defaultModel: 'demo-large', active: true }],
    },
    { method: 'GET', pattern: /^\/providers\/default$/, handler: () => providerDefault },
    {
      method: 'PUT',
      pattern: /^\/providers\/default$/,
      handler: (_match, { body }) => {
        providerDefault = {
          provider: typeof body?.provider === 'string' ? body.provider : providerDefault['provider'],
          model: typeof body?.model === 'string' ? body.model : providerDefault['model'],
        };
        return providerDefault;
      },
    },
    {
      method: 'GET',
      pattern: /^\/settings$/,
      handler: () => ({ id: 'harness', values: settingsValues, updatedAt: new Date().toISOString() }),
    },
    {
      method: 'PUT',
      pattern: /^\/settings$/,
      handler: (_match, { body }) => {
        if (body?.values && typeof body.values === 'object') Object.assign(settingsValues, body.values);
        return { id: 'harness', values: settingsValues, updatedAt: new Date().toISOString() };
      },
    },
    {
      method: 'GET',
      pattern: /^\/general-settings$/,
      handler: () => generalSettings,
    },
    {
      method: 'PUT',
      pattern: /^\/general-settings$/,
      handler: (_match, { body }) => {
        if (body && typeof body === 'object') generalSettings = { ...generalSettings, ...body };
        return generalSettings;
      },
    },
    {
      method: 'GET',
      pattern: /^\/workspace-settings$/,
      handler: () => workspaceSettings,
    },
    {
      method: 'PUT',
      pattern: /^\/workspace-settings$/,
      handler: (_match, { body }) => {
        if (body && typeof body === 'object') workspaceSettings = { ...workspaceSettings, ...body };
        return workspaceSettings;
      },
    },
    {
      method: 'GET',
      pattern: /^\/files\/settings$/,
      handler: () => filesSettings,
    },
    {
      method: 'PUT',
      pattern: /^\/files\/settings$/,
      handler: (_match, { body }) => {
        if (typeof body?.field === 'string') filesSettings = { ...filesSettings, [body.field]: body.value };
        return filesSettings;
      },
    },
    { method: 'GET', pattern: /^\/files\/search$/, handler: () => ({ files: [], truncated: false }) },
    {
      method: 'GET',
      pattern: /^\/ai\/cost\/totals$/,
      handler: () => ({ totalCost: 0, currency: 'USD', inputTokens: 0, outputTokens: 0, calls: 0 }),
    },
  ];

  function openStream(sessionId: string | undefined, signal?: AbortSignal | null): Response {
    const encoder = new TextEncoder();
    let entry: OpenStream | null = null;
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        entry = { sessionId, controller, encoder };
        streams.add(entry);
        if (signal) {
          const current = entry;
          signal.addEventListener(
            'abort',
            () => {
              streams.delete(current);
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
      cancel() {
        if (entry) streams.delete(entry);
      },
    });
    return new Response(stream, {
      status: 200,
      headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' },
    });
  }

  const mockFetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const isApi = rawUrl === apiBase || rawUrl.startsWith(`${apiBase}/`);
    if (!isApi) return real(input, init);
    const url = new URL(rawUrl);
    const path = apiPath(url.pathname);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const signal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const acceptsEventStream = (headers.get('accept') ?? '').includes('text/event-stream');
    if (acceptsEventStream || path.endsWith('/stream') || path.endsWith('/git/events')) {
      const sessionMatch = /^\/sessions\/([^/]+)\/stream$/.exec(path);
      const sessionId = sessionMatch
        ? decodeURIComponent(sessionMatch[1] ?? '')
        : url.searchParams.get('sessionId') ?? undefined;
      return openStream(sessionId ?? undefined, signal);
    }
    const body = method === 'GET' || method === 'HEAD' ? undefined : await readBody(input, init);
    const request = input instanceof Request ? input : new Request(rawUrl, { method });
    for (const route of routes) {
      if (route.method !== method) continue;
      const match = route.pattern.exec(path);
      if (!match) continue;
      const result = await route.handler(match, { request, url, body, method });
      return result instanceof Response ? result : json(result);
    }
    console.warn(`[mock] ${method} ${path} has no answer`);
    return json({ message: `No mock answer for ${method} ${path}` }, 404);
  }) as typeof fetch;

  return {
    fetch: mockFetch,
    stop(): void {
      for (const timer of timers) clearTimeout(timer);
      timers.clear();
      activeTurns.clear();
      for (const entry of streams) {
        try {
          entry.controller.error(new DOMException('Mock server stopped', 'AbortError'));
        } catch {
          // The stream is already closed.
        }
      }
      streams.clear();
      state.clear();
    },
  };
}
