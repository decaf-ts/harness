/**
 * @module harness/tests/integration/frontend/session-follow.test
 * @summary The conversation follower through the updates entry: the real server, the real entry and
 * the real follower, for SSE and for WebSocket, with an injector for each tab. Text in pieces, a reload
 * in the middle of the text or while a tool runs, two tabs, a server restart, a hidden page, a late
 * connection, cuts at each moment, five thousand events, and the browser-level claims of the chat.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { createServer, request as httpRequest, type IncomingMessage } from "node:http";
import type { AddressInfo, Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCUMENT } from "@angular/common";
import {
  provideHttpClient,
  withFetch,
  withInterceptors,
  withNoXsrfProtection,
  ɵREQUESTS_CONTRIBUTE_TO_STABILITY as REQUESTS_CONTRIBUTE_TO_STABILITY,
} from "@angular/common/http";
import {
  NgZone,
  PendingTasks,
  createEnvironmentInjector,
  type EnvironmentInjector,
  ɵChangeDetectionScheduler as ChangeDetectionScheduler,
  ɵINJECTOR_SCOPE as INJECTOR_SCOPE,
} from "@angular/core";
import { Service } from "@decaf-ts/core";
import {
  GraphExecutionEventType,
  type GraphRunEventEnvelope,
} from "@decaf-ts/as-graph/shared";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import WebSocketClient from "ws";
import { CONNECTION_TYPE } from "../../../src/shared/updates";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../plugins/core/src/ui/api/harness-api.service";
import { HarnessPreferencesService } from "../../../plugins/core/src/ui/preferences/harness-preferences.service";
import { harnessApiBaseInterceptor } from "../../../src/frontend/src/app/services/harness-api-base.interceptor";
import { DcfHarnessConversationService } from "../../../plugins/workspaces/src/ui/services/conversation.service";
import type { HarnessSessionEvent } from "../../../src/frontend/src/app/services/harness-api.client";
import { HarnessAgentChatTransport } from "../../../src/frontend/src/app/transport/harness-agent-chat.transport";
import type { HarnessSessionFollowerHandle, HarnessSessionPiece } from "../../../src/frontend/src/app/transport/session.follower";
import { HarnessSessionFollower } from "../../../src/frontend/src/app/transport/session.follower";
import { HarnessTurnFolder, type HarnessFoldResult } from "../../../src/frontend/src/app/transport/harness-event-mapping";
import type { AgentChatTransportHandlers } from "@decaf-ts/harness-chat/shared";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { CompactionService } from "../../../src/backend/core/session/CompactionService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { Tool, type ToolExecutionContext, type ToolOutput } from "../../../src/backend/core/tools/Tool";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import { bootHarness, postJson, request, serverUrl, resetHarnessProcessState } from "../server/server-support";
import { removeDir, waitFor } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const root = mkdtempSync(join(tmpdir(), "harness-session-follow-"));
const TOKEN = "session-follow-token";
const APPROVAL_TOKEN = "session-follow-approval-token";
const REWIND_PLUGIN = "@decaf-ts/harness-rewind";
const ENV: Record<string, string> = {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__HOME: join(root, "home"),
  HARNESS__TOOLS__WORKSPACE_ROOT: join(root, "workspace"),
  HARNESS__AUTH__TOKEN: TOKEN,
  HARNESS__APPROVAL__TOKEN: APPROVAL_TOKEN,
  HARNESS__APPROVAL__ACTOR: "session-follow-human",
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const originalWebSocket = globalThis.WebSocket;
const originalFetch = globalThis.fetch.bind(globalThis);
const sockets: WebSocketClient[] = [];
const sseConnections: Array<() => void> = [];
const fetchedUrls: string[] = [];

/** WebSocket of the browser, tracked so a test can cut the connection like a lost link. */
class TrackedWebSocket extends originalWebSocket {
  private handler: ((event: MessageEvent) => void) | null = null;
  private closing = false;

  constructor(url: string | URL) {
    super(url);
    sockets.push(this as unknown as WebSocketClient);
    this.addEventListener("message", (event) => {
      if (!this.closing) this.handler?.(event as MessageEvent);
    });
    Object.defineProperty(this, "onmessage", {
      configurable: true,
      get: () => this.handler,
      set: (value: ((event: MessageEvent) => void) | null) => {
        this.handler = value;
      },
    });
  }

  /** Drops this socket: nothing more of it reaches the page, and it closes. */
  cut(): void {
    this.closing = true;
    this.handler = null;
    this.close();
  }
}

/** Wraps the SSE stream of `/updates` so the test can cut it like a lost link. */
async function fetchWithCuts(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await originalFetch(input as never, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  fetchedUrls.push(url);
  let pathname: string;
  try {
    pathname = new URL(url, "http://harness.local").pathname;
  } catch {
    pathname = "";
  }
  if (!pathname.endsWith("/updates") || !response.ok || !response.body) return response;
  const reader = response.body.getReader();
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  const stream = new ReadableStream<Uint8Array>({
    start(created) {
      controller = created;
      void (async () => {
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) {
              try {
                created.close();
              } catch {
                // already closed by a cut
              }
              break;
            }
            created.enqueue(value);
          }
        } catch (error) {
          try {
            created.error(error);
          } catch {
            // already closed
          }
        }
      })();
    },
    cancel(reason) {
      return reader.cancel(reason).catch(() => undefined);
    },
  });
  let cut: () => void = () => undefined;
  cut = (): void => {
    const index = sseConnections.indexOf(cut);
    if (index >= 0) sseConnections.splice(index, 1);
    try {
      controller.error(new Error("connection cut"));
    } catch {
      // already closed
    }
    void reader.cancel().catch(() => undefined);
  };
  sseConnections.push(cut);
  init?.signal?.addEventListener(
    "abort",
    () => {
      const index = sseConnections.indexOf(cut);
      if (index >= 0) sseConnections.splice(index, 1);
      try {
        controller.close();
      } catch {
        // already closed
      }
      void reader.cancel().catch(() => undefined);
    },
    { once: true }
  );
  return new Response(stream, { status: response.status, headers: response.headers });
}

type Transport = "sse" | "websocket";

interface Tab {
  readonly injector: EnvironmentInjector;
  readonly document: EventTarget & { visibilityState: string; readonly hidden: boolean };
}

const tabs: Tab[] = [];

/** A browser document of the test, with the visibility the hidden page rule reads. */
function pageDocument(): Tab["document"] {
  const target = new EventTarget() as Tab["document"];
  let state = "visible";
  Object.defineProperties(target, {
    visibilityState: { get: () => state, set: (value: string) => (state = value) },
    hidden: { get: () => state === "hidden" },
  });
  return target;
}

function baseProviders(baseUrl: string, transport: Transport, document: Tab["document"]): unknown[] {
  return [
    { provide: INJECTOR_SCOPE, useValue: "root" },
    { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
    { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
    { provide: REQUESTS_CONTRIBUTE_TO_STABILITY, useValue: false },
    {
      provide: PendingTasks,
      useValue: {
        add: () => () => undefined,
        run: (fn: () => Promise<unknown>) => void fn(),
      },
    },
    provideHttpClient(withFetch(), withNoXsrfProtection(), withInterceptors([harnessApiBaseInterceptor])),
    { provide: DOCUMENT, useValue: document },
    { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
    { provide: HARNESS_UI_API_TOKEN, useValue: () => TOKEN },
    {
      provide: HarnessPreferencesService,
      useValue: {
        loaded: Promise.resolve(),
        general: () => ({
          connection: transport === "websocket" ? CONNECTION_TYPE.WEBSOCKET : CONNECTION_TYPE.SSE,
        }),
      },
    },
  ];
}

function openTab(baseUrl: string, transport: Transport): Tab {
  const document = pageDocument();
  const injector = createEnvironmentInjector(
    baseProviders(baseUrl, transport, document) as never,
    null as never,
    "session-follow"
  );
  const tab = { injector, document };
  tabs.push(tab);
  return tab;
}

interface Deferred<T = void> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
}

function deferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

/** One scripted LLM step: delta parts streamed in order, with optional pauses. */
interface ScriptPart {
  text?: string;
  reasoning?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }>;
  wait?: Promise<unknown>;
}

interface LlmStep {
  parts?: ScriptPart[];
  finishReason?: string;
  finishWait?: Promise<unknown>;
}

const steps: LlmStep[] = [];

function scriptStep(step: LlmStep): void {
  steps.push(step);
}

function abortable<T>(wait: Promise<T> | undefined, signal?: AbortSignal | null): Promise<T | undefined> {
  if (!wait) return Promise.resolve(undefined);
  if (signal?.aborted) return Promise.reject(new Error("aborted"));
  return new Promise<T | undefined>((resolve, reject) => {
    const onAbort = (): void => reject(new Error("aborted"));
    signal?.addEventListener("abort", onAbort, { once: true });
    wait.then(
      (value) => {
        signal?.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (error) => {
        signal?.removeEventListener("abort", onAbort);
        reject(error);
      }
    );
  });
}

function openAiFrame(delta: Record<string, unknown>, finishReason?: string): string {
  return JSON.stringify({
    id: "mock",
    model: "mock-model",
    choices: [
      {
        index: 0,
        delta,
        ...(finishReason !== undefined ? { finish_reason: finishReason } : {}),
      },
    ],
  });
}

async function* scriptedStream(
  original: (body: Record<string, unknown>, options?: { signal?: AbortSignal }) => AsyncIterable<string>,
  body: Record<string, unknown>,
  options?: { signal?: AbortSignal }
): AsyncIterable<string> {
  const step = steps.shift();
  if (!step) {
    yield* original(body, options);
    return;
  }
  for (const part of step.parts ?? []) {
    if (part.wait) await abortable(part.wait, options?.signal);
    if (options?.signal?.aborted) throw new Error("aborted");
    const delta: Record<string, unknown> = {};
    if (part.text !== undefined) delta["content"] = part.text;
    if (part.reasoning !== undefined) delta["reasoning_content"] = part.reasoning;
    if (part.toolCalls?.length) {
      delta["tool_calls"] = part.toolCalls.map((call, index) => ({
        index,
        id: call.id,
        type: "function",
        function: { name: call.name, arguments: call.arguments },
      }));
    }
    if (Object.keys(delta).length > 0) yield openAiFrame(delta);
  }
  if (step.finishWait) await abortable(step.finishWait, options?.signal);
  if (options?.signal?.aborted) throw new Error("aborted");
  const reason = step.finishReason ?? (step.parts?.some((part) => part.toolCalls?.length) ? "tool_calls" : "stop");
  yield openAiFrame({}, reason);
  yield JSON.stringify({
    id: "mock",
    model: "mock-model",
    choices: [],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
  yield "[DONE]";
}

class EchoTool extends Tool {
  override readonly name = "echo";
  override readonly description = "Echoes its text argument";
  override readonly parameters = {
    type: "object",
    properties: { text: { type: "string" } },
  };

  override async execute(args: Record<string, any>): Promise<ToolOutput> {
    return { content: `echo:${String(args["text"] ?? "")}` };
  }
}

let gateTool: Deferred | null = null;

class GateTool extends Tool {
  override readonly name = "gate_tool";
  override readonly description = "Waits until the test lets it finish";
  override readonly parameters = { type: "object", properties: {} };

  override async execute(): Promise<ToolOutput> {
    if (gateTool) await gateTool.promise;
    return { content: "gate:done" };
  }
}

class ApprovalTool extends Tool {
  override readonly name = "gate_approval";
  override readonly description = "Asks the person to approve this call";
  override readonly parameters = { type: "object", properties: {} };

  override async execute(
    _args: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolOutput> {
    const interactions = Service.get<InteractionService>("harness-interactions");
    const decision = await interactions.requestApproval({
      sessionId: context.sessionId,
      toolName: this.name,
      arguments: {},
      reason: "the test wants approval",
      ...(context.signal ? { signal: context.signal } : {}),
    });
    return { content: decision.approved ? "approved" : `rejected:${decision.reason ?? ""}` };
  }
}

interface FollowerCapture {
  readonly tab: Tab;
  readonly handle: HarnessSessionFollowerHandle;
  readonly durable: HarnessSessionEvent[];
  readonly events: GraphRunEventEnvelope[];
  readonly terminals: GraphRunEventEnvelope[];
  readonly reads: number[];
  readonly errors: unknown[];
}

const captures: FollowerCapture[] = [];

function captureOf(
  tab: Tab,
  sessionId: string,
  options: { after?: number; runId?: string } = {},
  onDurable?: (capture: FollowerCapture) => void
): FollowerCapture {
  const follower = tab.injector.get(HarnessSessionFollower);
  const folder = new HarnessTurnFolder(options.runId ?? `harness:${sessionId}:follow`);
  const durable: HarnessSessionEvent[] = [];
  const events: GraphRunEventEnvelope[] = [];
  const terminals: GraphRunEventEnvelope[] = [];
  const reads: number[] = [];
  const errors: unknown[] = [];
  const capture: FollowerCapture = {
    tab,
    handle: undefined as unknown as HarnessSessionFollowerHandle,
    durable,
    events,
    terminals,
    reads,
    errors,
  };
  const take = (folded: HarnessFoldResult): void => {
    for (const envelope of folded.envelopes) {
      events.push(envelope);
      if (folded.terminal === envelope) terminals.push(envelope);
    }
  };
  const handle = follower.follow(
    sessionId,
    {
      onDurable: (event) => {
        durable.push(event);
        onDurable?.(capture);
        take(folder.foldSessionEvent(event));
      },
      onPiece: (piece: HarnessSessionPiece) => take(folder.foldFrame(piece)),
      onRead: () => reads.push(durable.length),
      onError: (error) => errors.push(error),
    },
    options.after !== undefined ? { after: options.after } : {}
  );
  (capture as { handle: HarnessSessionFollowerHandle }).handle = handle;
  captures.push(capture);
  return capture;
}

async function follow(
  baseUrl: string,
  transport: Transport,
  sessionId: string,
  options: { after?: number; runId?: string } = {},
  onDurable?: (capture: FollowerCapture) => void
): Promise<FollowerCapture> {
  const tab = openTab(baseUrl, transport);
  const capture = captureOf(tab, sessionId, { after: -1, ...options }, onDurable);
  await capture.handle.ready;
  return capture;
}

const until = (what: () => boolean, ms = 15_000) => waitFor(async () => what(), (done) => done, ms, 20);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const auth = () => ({ authorization: `Bearer ${TOKEN}` });

/** Cuts the `/updates` connection of the page like a lost link and waits for the follower to read again. */
async function cutConnection(transport: Transport, capture: FollowerCapture): Promise<void> {
  const before = capture.reads.length;
  if (transport === "websocket") {
    await until(() => sockets.some((socket) => socket.readyState === 1), 10_000);
    const open = sockets.filter((socket) => socket.readyState === 1);
    expect(open.length, "one open socket to cut").toBeGreaterThan(0);
    for (const socket of open) {
      (socket as unknown as { cut?: () => void }).cut?.();
    }
  } else {
    await until(() => sseConnections.length > 0, 10_000);
    expect(sseConnections.length, "one open /updates SSE to cut").toBeGreaterThan(0);
    for (const cut of [...sseConnections]) cut();
  }
  await until(() => capture.reads.length > before, 20_000);
  expect(capture.errors, "no error reached the screen for a cut").toEqual([]);
}

function outcomeOf(capture: FollowerCapture) {
  let text = "";
  let interrupted = false;
  const tools = new Map<string, Record<string, unknown>>();
  for (const envelope of capture.events) {
    if (envelope.type !== GraphExecutionEventType.NODE_OUTPUT) continue;
    const payload = envelope.payload as Record<string, any>;
    if (typeof payload["response"] === "string" && payload["streaming"] === false) {
      text = payload["response"];
      interrupted = payload["interrupted"] === true;
    }
    for (const part of (payload["parts"] ?? []) as Array<Record<string, any>>) {
      if (part["kind"] !== "tool" || typeof part["id"] !== "string") continue;
      const current = tools.get(part["id"]) ?? {};
      tools.set(part["id"], {
        ...current,
        name: part["name"] ?? current["name"],
        status: part["status"] ?? current["status"],
        ...(part["input"] !== undefined ? { input: part["input"] } : {}),
        ...(part["output"] !== undefined ? { output: part["output"] } : {}),
        ...(part["error"] !== undefined ? { error: part["error"] } : {}),
      });
    }
  }
  const terminal = capture.terminals.at(-1);
  const terminalPayload = (terminal?.payload ?? {}) as Record<string, any>;
  return {
    text,
    interrupted,
    tools: [...tools.values()].sort((left, right) =>
      `${String(left["name"])}:${JSON.stringify(left["input"])}`.localeCompare(
        `${String(right["name"])}:${JSON.stringify(right["input"])}`
      )
    ),
    terminal: terminal?.type ?? null,
    status: terminalPayload["status"] ?? null,
    finishReason: terminalPayload["finishReason"] ?? null,
    durableTypes: capture.durable.map((event) => event.type),
  };
}

function assertDurableOnce(capture: FollowerCapture): void {
  const seqs = capture.durable.map((event) => event.seq);
  expect(new Set(seqs).size, "no durable event twice").toBe(seqs.length);
  expect([...seqs].sort((left, right) => left - right), "durable events in order").toEqual(seqs);
  if (seqs.length > 0) {
    const first = seqs[0]!;
    expect(seqs, "no durable event lost in the middle").toEqual(
      seqs.map((_, index) => first + index)
    );
  }
  expect(capture.errors, "no stream error").toEqual([]);
}

/** Streaming responses of one list of envelopes: the text shown, in order. */
function shownOf(events: readonly GraphRunEventEnvelope[]): string[] {
  return events.flatMap((envelope) => {
    if (envelope.type !== GraphExecutionEventType.NODE_OUTPUT) return [];
    const payload = envelope.payload as Record<string, any>;
    return payload["streaming"] === true && typeof payload["response"] === "string"
      ? [payload["response"] as string]
      : [];
  });
}

/** Sequential streaming responses of one follower: the text it showed, in order. */
function streamingResponses(capture: FollowerCapture): string[] {
  return shownOf(capture.events);
}

/** The shown text grows by a suffix each time: nothing is shown twice. */
function assertTextGrows(capture: FollowerCapture): void {
  const shown = streamingResponses(capture);
  for (let index = 1; index < shown.length; index += 1) {
    expect(shown[index]!.startsWith(shown[index - 1]!), `text only grows: ${index}`).toBe(true);
    expect(shown[index]!.length, `text always grows: ${index}`).toBeGreaterThan(shown[index - 1]!.length);
  }
}

async function createSession(title: string): Promise<string> {
  const created = await postJson<{ sessionId: string }>(
    `${baseUrl}/sessions`,
    { title },
    auth()
  );
  expect(created.status).toBe(201);
  return created.body.sessionId;
}

async function startMessage(sessionId: string, content: string): Promise<string> {
  const sent = await postJson<{ messageId: string }>(
    `${baseUrl}/sessions/${sessionId}/messages`,
    { content },
    auth()
  );
  expect(sent.status).toBe(201);
  return sent.body.messageId;
}

async function stopTurn(sessionId: string, messageId?: string): Promise<void> {
  const stopped = await postJson<Record<string, unknown>>(
    `${baseUrl}/sessions/${sessionId}/turns/current/cancel`,
    messageId ? { messageId } : {},
    auth()
  );
  expect(stopped.status).toBe(201);
}

async function pending(sessionId: string): Promise<Array<Record<string, any>>> {
  const rows = await request<Array<Record<string, any>>>(
    `${baseUrl}/interactions?sessionId=${encodeURIComponent(sessionId)}`,
    { headers: auth() }
  );
  expect(rows.status).toBe(200);
  return rows.body;
}

async function answer(sessionId: string, body: Record<string, unknown>, approval = false): Promise<void> {
  const [row] = await waitFor(
    () => pending(sessionId),
    (rows) => Array.isArray(rows) && rows.length === 1
  );
  const response = await postJson<Record<string, any>>(
    `${baseUrl}/interactions/${row.id}/answer`,
    body,
    approval ? { ...auth(), "x-harness-approval-token": APPROVAL_TOKEN } : auth()
  );
  expect(response.status).toBe(201);
}

function streamingText(capture: FollowerCapture, text: string): boolean {
  return streamingResponses(capture).includes(text);
}

function hasTool(capture: FollowerCapture, name: string, status: string): boolean {
  return capture.events.some((envelope) => {
    if (envelope.type !== GraphExecutionEventType.NODE_OUTPUT) return false;
    const payload = envelope.payload as Record<string, any>;
    return ((payload["parts"] ?? []) as Array<Record<string, any>>).some(
      (part) => part["kind"] === "tool" && part["name"] === name && part["status"] === status
    );
  });
}

/** Requests, open update connections and upgrades the real server saw. */
const requests: Array<{ method: string; path: string }> = [];
const openConnections = new Set<unknown>();

let server: HarnessServer;
let baseUrl = "";
let port = 0;
let sessions: SessionLogService;
let llm: MockLlmService;
let agents: AgentLoopService;
let tools: ToolRegistry;
let bus: EventBus;
let disposeTools: Array<() => void> = [];
let originalStream: MockLlmService["mockClient"]["stream"] | undefined;

const previousGlobals = [globalThis.HARNESS_API_BASE_URL, globalThis.HARNESS_API_TOKEN] as const;

function trackHttp(app: { getHttpServer(): { on(event: string, listener: (...args: any[]) => void): void } }): void {
  const http = app.getHttpServer();
  http.on("request", (incoming: IncomingMessage, response: any) => {
    const path = incoming.url ?? "";
    requests.push({ method: incoming.method ?? "GET", path });
    if (incoming.method === "GET" && path.startsWith("/updates")) {
      openConnections.add(response);
      response.on("close", () => openConnections.delete(response));
    }
  });
  http.on("upgrade", (incoming: IncomingMessage, socket: Socket) => {
    const path = incoming.url ?? "";
    if (path.startsWith("/updates")) {
      openConnections.add(socket);
      socket.on("close", () => openConnections.delete(socket));
    }
  });
}

async function boot(onPort = 0): Promise<void> {
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "session-follow", root: join(root, "data") } as never,
    port: onPort,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
    pluginDirs: [join(process.cwd(), "plugins/rewind")],
    enabledPlugins: [REWIND_PLUGIN],
  });
  baseUrl = serverUrl(server);
  port = Number(new URL(baseUrl).port);
  trackHttp(server.app);
  sessions = Service.get<SessionLogService>("harness-sessions");
  llm = Service.get<MockLlmService>("harness-llm-mock");
  agents = Service.get<AgentLoopService>("harness-agents");
  tools = Service.get<ToolRegistry>("harness-tools");
  bus = Service.get<EventBus>("harness-event-bus");
  disposeTools = [tools.register(new EchoTool()), tools.register(new GateTool()), tools.register(new ApprovalTool())];
  originalStream = llm.mockClient.stream;
  llm.mockClient.stream = (body, options) =>
    scriptedStream(originalStream!.bind(llm.mockClient), body, options);
}

/** A transport page over the real server, with the workspace service replaced by what the transport reads. */
interface Page {
  readonly injector: EnvironmentInjector;
  readonly document: Tab["document"];
  readonly transport: HarnessAgentChatTransport;
}

const pages: Page[] = [];

function openPage(baseUrlForConnection: string, transport: Transport): Page {
  const document = pageDocument();
  const injector = createEnvironmentInjector(
    [
      ...(baseProviders(baseUrlForConnection, transport, document) as never[]),
      {
        provide: DcfHarnessConversationService,
        useValue: {
          workspaceOf: () => undefined,
          activeWorkspaceId: () => undefined,
          recordLiveFrame: () => undefined,
          followedStreamOpens: () => undefined,
          lastSeqOf: () => -1,
        },
      },
    ],
    null as never,
    "session-follow-page"
  );
  const page = { injector, document, transport: injector.get(HarnessAgentChatTransport) };
  pages.push(page);
  tabs.push({ injector, document });
  return page;
}

interface Collected {
  readonly handlers: AgentChatTransportHandlers;
  readonly events: GraphRunEventEnvelope[];
  readonly terminals: GraphRunEventEnvelope[];
  readonly durables: HarnessSessionEvent[];
  readonly errors: unknown[];
}

function collector(): Collected {
  const events: GraphRunEventEnvelope[] = [];
  const terminals: GraphRunEventEnvelope[] = [];
  const durables: HarnessSessionEvent[] = [];
  const errors: unknown[] = [];
  return {
    handlers: {
      onEvent: (envelope) => events.push(envelope),
      onTerminal: (envelope) => terminals.push(envelope),
      onError: (error) => errors.push(error),
    },
    events,
    terminals,
    durables,
    errors,
  };
}

function sendRequest(sessionId: string, message = "go") {
  return {
    message,
    attachments: [],
    knowledgeSourceIds: [],
    sessionId,
    userId: null,
  };
}

/** An HTTP/WebSocket proxy in front of the server whose `/updates` answers 503 until the gate opens. */
async function entryGate(target: string) {
  const url = new URL(target);
  const gate = { open: false };
  const listener = createServer((req, res) => {
    if (!gate.open && (req.url ?? "").startsWith("/updates")) {
      res.statusCode = 503;
      res.end("busy");
      return;
    }
    const up = httpRequest(
      {
        host: url.hostname,
        port: Number(url.port),
        path: req.url,
        method: req.method,
        headers: { ...req.headers, host: url.host },
      },
      (answer) => {
        res.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(res);
      }
    );
    up.on("error", () => {
      if (!res.headersSent) res.statusCode = 502;
      res.end();
    });
    req.pipe(up);
  });
  listener.on("upgrade", (req, socket, head) => {
    if (!gate.open) {
      socket.write("HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }
    const up = httpRequest({
      host: url.hostname,
      port: Number(url.port),
      path: req.url,
      method: req.method,
      headers: { ...req.headers, host: url.host },
    });
    up.on("upgrade", (answer, upSocket, upHead) => {
      const lines: string[] = [];
      const raw = answer.rawHeaders ?? [];
      for (let index = 0; index + 1 < raw.length; index += 2) lines.push(`${raw[index]}: ${raw[index + 1]}`);
      socket.write(`HTTP/1.1 101 Switching Protocols\r\n${lines.join("\r\n")}\r\n\r\n`);
      if (upHead?.length) socket.write(upHead);
      if (head?.length) upSocket.write(head);
      upSocket.pipe(socket);
      socket.pipe(upSocket);
      socket.on("error", () => undefined);
      upSocket.on("error", () => undefined);
      socket.on("close", () => upSocket.destroy());
      upSocket.on("close", () => socket.destroy());
    });
    up.on("response", (answer) => {
      socket.write(`HTTP/1.1 ${answer.statusCode} ${answer.statusMessage}\r\nConnection: close\r\n\r\n`);
      answer.pipe(socket);
    });
    up.on("error", () => socket.destroy());
    up.end();
  });
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(listener.address() as AddressInfo).port}`,
    open(): void {
      gate.open = true;
    },
    async close(): Promise<void> {
      await new Promise<void>((resolve) => listener.close(() => resolve()));
    },
  };
}

beforeAll(async () => {
  Object.assign(process.env, ENV);
  vi.stubGlobal("WebSocket", TrackedWebSocket);
  vi.stubGlobal("fetch", fetchWithCuts);
  await boot(0);
  (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;
  (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"] = TOKEN;
});

beforeEach(() => {
  steps.length = 0;
  fetchedUrls.length = 0;
  requests.length = 0;
  gateTool = null;
});

afterEach(async () => {
  for (const capture of captures.splice(0)) {
    try {
      capture.handle.close();
    } catch {
      // already closed
    }
  }
  for (const page of pages.splice(0)) {
    try {
      page.transport.detach();
    } catch {
      // already detached
    }
  }
  for (const { injector } of tabs.splice(0)) injector.destroy();
  await pause(50);
  for (const socket of sockets.splice(0)) {
    try {
      socket.close();
    } catch {
      // already closed
    }
  }
  sseConnections.length = 0;
  steps.length = 0;
});

afterAll(async () => {
  if (llm && originalStream) llm.mockClient.stream = originalStream;
  for (const dispose of disposeTools.splice(0)) dispose();
  await server?.close();
  resetHarnessProcessState();
  vi.unstubAllGlobals();
  const [previousBase, previousToken] = previousGlobals;
  if (previousBase === undefined) delete (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"];
  else (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = previousBase;
  if (previousToken === undefined) delete (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"];
  else (globalThis as Record<string, unknown>)["HARNESS_API_TOKEN"] = previousToken;
  await removeDir(root);
  for (const [name, value] of previous) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

async function appendTurn(
  sessionId: string,
  index: number,
  userText: string,
  assistantText: string
): Promise<void> {
  const turnId = `turn-${index}`;
  const userId = `user-${index}`;
  const assistantId = `assistant-${index}`;
  const stepId = `step-${index}`;
  await sessions.append(sessionId, "turn/start", {
    turnId,
    agentId: "agent-follow",
    sessionId,
    model: "mock-model",
    inputId: userId,
  });
  await sessions.append(sessionId, "user/message", {
    id: userId,
    role: "user",
    content: userText,
  });
  await sessions.append(sessionId, "step/start", { turnId, step: 0, stepId });
  await sessions.append(sessionId, "assistant/message", {
    message: {
      id: assistantId,
      role: "assistant",
      content: [{ type: "text", text: assistantText }],
    },
    finishReason: "stop",
    stepId,
    sessionId,
  });
  await sessions.append(sessionId, "step/end", { turnId, step: 0, stepId, finishReason: "stop" });
  await sessions.append(sessionId, "turn/end", {
    turnId,
    agentId: "agent-follow",
    sessionId,
    status: "done",
    steps: 1,
    finishReason: "stop",
    usage: {},
  });
}

describe.each(["sse", "websocket"] as const)("session follower on %s", (transport) => {
  it("text in pieces", async () => {
    const pieces = Array.from({ length: 50 }, (_, index) => `p${index}.`);
    const full = pieces.join("");
    scriptStep({ parts: pieces.map((text) => ({ text })), finishReason: "stop" });
    const sessionId = await createSession(`text in pieces ${transport}`);
    const state = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "go");
    await until(() => state.terminals.length === 1);
    const shown = streamingResponses(state);
    expect(shown, "one change per piece").toHaveLength(50);
    expect(shown.at(-1)).toBe(full);
    expect(outcomeOf(state).text).toBe(full);
    const messages = state.durable.filter((event) => event.type === "assistant/message");
    expect(messages).toHaveLength(1);
    const stored = messages[0]!.payload["message"] as { content: Array<{ text: string }> };
    expect(stored.content.map((block) => block.text).join("")).toBe(outcomeOf(state).text);
    assertDurableOnce(state);
  });

  it("reload in the middle of the text", async () => {
    const chunks = Array.from({ length: 50 }, (_, index) => `c${index}.`);
    const full = chunks.join("");
    const reloadAt = async (stopAt: number): Promise<void> => {
      const gate = deferred();
      scriptStep({
        parts: chunks.map((text, index) => (index === stopAt ? { text, wait: gate.promise } : { text })),
        finishReason: "stop",
      });
      const sessionId = await createSession(`reload at ${stopAt} ${transport}`);
      const first = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "go");
      const shownSoFar = chunks.slice(0, stopAt).join("");
      await until(() => (stopAt === 0 ? first.durable.length > 0 : streamingText(first, shownSoFar)));
      const second = await follow(baseUrl, transport, sessionId);
      await until(() => (stopAt === 0 ? second.durable.length > 0 : streamingText(second, shownSoFar)));
      gate.resolve();
      await until(() => first.terminals.length === 1 && second.terminals.length === 1);
      expect(outcomeOf(second).text, `reload at ${stopAt}: final text`).toBe(full);
      expect(outcomeOf(second), `reload at ${stopAt}: same end`).toEqual(outcomeOf(first));
      if (stopAt > 0) {
        const repeated = streamingResponses(second).filter((text) => text === shownSoFar);
        expect(repeated, `reload at ${stopAt}: text so far shown once`).toHaveLength(1);
      }
      assertTextGrows(second);
      assertDurableOnce(second);
      first.handle.close();
      second.handle.close();
    };
    await reloadAt(20);
    await reloadAt(1);
    await reloadAt(49);

    // With a cut, the text is not repeated either.
    const gate = deferred();
    scriptStep({
      parts: chunks.map((text, index) => (index === 20 ? { text, wait: gate.promise } : { text })),
      finishReason: "stop",
    });
    const sessionId = await createSession(`cut in the text ${transport}`);
    const state = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "go");
    const first20 = chunks.slice(0, 20).join("");
    await until(() => streamingText(state, first20));
    await cutConnection(transport, state);
    gate.resolve();
    await until(() => state.terminals.length === 1);
    expect(outcomeOf(state).text).toBe(full);
    assertTextGrows(state);
    const repeated = streamingResponses(state).filter((text) => text === first20);
    expect(repeated, "the text shown before the cut is not repeated").toHaveLength(1);
    assertDurableOnce(state);
  });

  it("a failed read does not let a live event pass the ones it missed", async () => {
    // One /history answer fails (502) after a cut, as behind a proxy or during a busy moment.
    let failing = 0;
    const inner = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (failing > 0 && url.includes("/history")) {
        failing -= 1;
        return new Response("busy", { status: 502 });
      }
      return inner(input as never, init);
    }) as typeof fetch;
    try {
      const sessionId = await createSession(`failed read ${transport}`);
      await sessions.append(sessionId, "user/message", { id: "u0", role: "user", content: "zero" });
      const state = await follow(baseUrl, transport, sessionId);
      await until(() => state.reads.length >= 2 && state.durable.length > 0);
      const start = state.durable.at(-1)!.seq;
      const opened = (): number =>
        transport === "sse"
          ? sseConnections.length
          : sockets.filter((socket) => socket.readyState === 1).length;
      failing = 1;
      if (transport === "sse") {
        for (const cut of [...sseConnections]) cut();
      } else {
        for (const socket of sockets) (socket as unknown as { cut?: () => void }).cut?.();
      }
      await sessions.append(sessionId, "user/message", { id: "u1", role: "user", content: "written during the cut" });
      await until(() => failing === 0 && opened() > 0, 20_000);
      await pause(50);
      await sessions.append(sessionId, "user/message", { id: "u2", role: "user", content: "written after it" });
      await pause(4_000);
      const log = (
        await request<{ records: HarnessSessionEvent[] }>(
          `${baseUrl}/sessions/${sessionId}/history?after=${start}`,
          { headers: auth() }
        )
      ).body.records.map((record) => record.seq);
      const page = state.durable.map((event) => event.seq).filter((seq) => seq > start);
      expect(log.length, "two events after the start").toBe(2);
      expect(page).toEqual(log);
    } finally {
      globalThis.fetch = inner;
    }
  });

  it("a tab opened before the first piece of a step shows its text", async () => {
    const gate = deferred();
    const end = deferred();
    scriptStep({
      parts: [{ text: "one ", wait: gate.promise }, { text: "two " }, { text: "three" }],
      finishWait: end.promise,
      finishReason: "stop",
    });
    const sessionId = await createSession(`opened before the first piece ${transport}`);
    const first = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "go");
    await until(() => first.durable.some((event) => event.type === "step/start"));
    await pause(200);
    // What the screen does on a reload: replay() of the open turn.
    const page = openPage(baseUrl, transport);
    const seen = collector();
    await page.transport.replay(
      { runId: "r", eventsUrl: `/events/stream?sessionId=${sessionId}&after=-1` } as never,
      seen.handlers
    );
    await pause(700);
    gate.resolve();
    await until(() => streamingText(first, "one two three"));
    await pause(1_500);
    const during = shownOf(seen.events);
    end.resolve();
    await until(() => seen.terminals.length === 1);
    expect(during, "the reloaded tab shows the text while it is written").toEqual([
      "one ",
      "one two ",
      "one two three",
    ]);
    expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
  });

  it("the link is down while the turn ends", async () => {
    const gate = await entryGate(baseUrl);
    const realFetch = globalThis.fetch;
    const RealSocket = globalThis.WebSocket;
    let down = true;
    try {
      gate.open();
      const wait = deferred();
      scriptStep({
        parts: [{ text: "half " }, { text: "and the rest", wait: wait.promise }],
        finishReason: "stop",
      });
      const page = openPage(gate.url, transport);
      const seen = collector();
      const sessionId = `link-down-${randomUUID()}`;
      await page.transport.send(sendRequest(sessionId), seen.handlers);
      await until(() => shownOf(seen.events).includes("half "));
      await pause(300);
      // Only the connection of the updates falls, for 3 s; REST answers.
      if (transport === "sse") {
        globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
          const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
          if (down && new URL(url).pathname === "/updates") throw new TypeError("network");
          return realFetch(input as never, init);
        }) as typeof fetch;
        for (const cut of [...sseConnections]) cut();
      } else {
        for (const socket of sockets) (socket as unknown as { cut?: () => void }).cut?.();
        vi.stubGlobal(
          "WebSocket",
          class extends TrackedWebSocket {
            constructor(url: string | URL) {
              super(down ? "ws://127.0.0.1:9/updates" : url);
            }
          }
        );
      }
      wait.resolve();
      await pause(3_000);
      down = false;
      await until(() => seen.terminals.length === 1, 25_000);
      expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
      expect(JSON.stringify(seen.events)).toContain("half and the rest");
    } finally {
      down = false;
      globalThis.fetch = realFetch;
      vi.stubGlobal("WebSocket", RealSocket);
      await gate.close();
    }
  });

  it("Stop shows the end of the log when the turn ended while the link is down", async () => {
    const realFetch = globalThis.fetch;
    const RealSocket = globalThis.WebSocket;
    let down = false;
    try {
      const gate = deferred();
      scriptStep({
        parts: [{ text: "finished " }, { text: "answer" }],
        finishWait: gate.promise,
        finishReason: "stop",
      });
      const page = openPage(baseUrl, transport);
      const seen = collector();
      const sessionId = `stop-end-${randomUUID()}`;
      await page.transport.send(sendRequest(sessionId), seen.handlers);
      await until(() => shownOf(seen.events).includes("finished "));
      // The updates link falls before the turn ends and stays down.
      down = true;
      if (transport === "sse") {
        globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
          const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
          if (down && new URL(url).pathname === "/updates") throw new TypeError("network");
          return realFetch(input as never, init);
        }) as typeof fetch;
        for (const cut of [...sseConnections]) cut();
      } else {
        for (const socket of sockets) (socket as unknown as { cut?: () => void }).cut?.();
        vi.stubGlobal(
          "WebSocket",
          class extends TrackedWebSocket {
            constructor(url: string | URL) {
              super(down ? "ws://127.0.0.1:9/updates" : url);
            }
          }
        );
      }
      gate.resolve();
      // Wait until the log has the end of the turn, while the page cannot hear it.
      let ended = false;
      for (let attempt = 0; attempt < 200 && !ended; attempt += 1) {
        const log = await request<{ records: HarnessSessionEvent[] }>(
          `${baseUrl}/sessions/${sessionId}/history`,
          { headers: auth() }
        );
        ended = log.body.records.some((event) => event.type === "turn/end");
        if (!ended) await pause(25);
      }
      expect(ended, "the log has the end of the turn").toBe(true);
      await page.transport.stop();
      expect(seen.terminals).toHaveLength(1);
      expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
      expect(JSON.stringify(seen.events)).toContain("finished answer");
    } finally {
      down = false;
      globalThis.fetch = realFetch;
      vi.stubGlobal("WebSocket", RealSocket);
    }
  });

  it("retries a failed look at the session after a restart and leaves the turn interrupted", async () => {
    const realFetch = globalThis.fetch;
    const page = openPage(baseUrl, transport);
    const gate = deferred();
    scriptStep({
      parts: [{ text: "before " }, { text: "x", wait: gate.promise }],
      finishReason: "stop",
    });
    const sessionId = `failed-look-${randomUUID()}`;
    const seen = collector();
    await page.transport.send(sendRequest(sessionId), seen.handlers);
    await until(() => shownOf(seen.events).includes("before "));
    await pause(300);
    let failing = 1;
    let looks = 0;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      if (url.pathname === `/sessions/${sessionId}`) {
        looks += 1;
        if (failing > 0) {
          failing -= 1;
          return new Response("starting", { status: 503 });
        }
      }
      return realFetch(input as never, init);
    }) as typeof fetch;
    try {
      for (const dispose of disposeTools.splice(0)) {
        try {
          dispose();
        } catch {
          // already gone with the server
        }
      }
      failing = 0;
      await server.close();
      resetHarnessProcessState();
      failing = 1;
      looks = 0;
      await boot(port);
      (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;
      await until(() => seen.terminals.length === 1, 20_000);
      expect(looks, "the failed look was tried again").toBeGreaterThanOrEqual(2);
      expect(failing, "the failed look was consumed").toBe(0);
      expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_FAILED);
      expect((seen.terminals[0]!.payload as Record<string, unknown>)["message"]).toBe(
        "harness.workspace.chat.error.interrupted"
      );
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("asks the session once per read and reads the log before judging a turn gone", async () => {
    const wait = deferred();
    scriptStep({ parts: [{ text: "a", wait: wait.promise }], finishReason: "stop" });
    const page = openPage(baseUrl, transport);
    const seen = collector();
    const sessionId = `quiet-${randomUUID()}`;
    await page.transport.send(sendRequest(sessionId), seen.handlers);
    await pause(1_000);
    requests.length = 0;
    await pause(5_000);
    const asked = requests.filter(
      (entry) => entry.method === "GET" && entry.path === `/sessions/${sessionId}`
    ).length;
    expect(asked, "one GET /sessions/:id in 5 s of a quiet turn").toBeLessThan(5);
    wait.resolve();
    await until(() => seen.terminals.length === 1);
    expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
  });

  it("reload while a tool runs", async () => {
    const gate = deferred();
    gateTool = gate;
    scriptStep({
      parts: [{ toolCalls: [{ id: "gate-call", name: "gate_tool", arguments: "{}" }] }],
      finishReason: "tool_calls",
    });
    scriptStep({ parts: [{ text: "after the tool" }], finishReason: "stop" });
    const sessionId = await createSession(`reload while tool runs ${transport}`);
    const first = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "run the tool");
    await until(() => hasTool(first, "gate_tool", "running"));
    const second = await follow(baseUrl, transport, sessionId);
    await until(() => hasTool(second, "gate_tool", "running"));
    gate.resolve();
    await until(() => first.terminals.length === 1 && second.terminals.length === 1);
    expect(outcomeOf(second), "same end").toEqual(outcomeOf(first));
    expect(outcomeOf(second).text).toBe("after the tool");
    expect(outcomeOf(second).tools.map((tool) => tool["status"])).toEqual(["succeeded"]);
    expect(hasTool(second, "gate_tool", "succeeded")).toBe(true);
    expect(
      second.durable.filter((event) => event.type === "tool/result"),
      "the result once"
    ).toHaveLength(1);
    assertDurableOnce(second);
    first.handle.close();
    second.handle.close();
  });

  it("two tabs", async () => {
    const chunks = Array.from({ length: 30 }, (_, index) => `t${index}.`);
    const full = chunks.join("");
    const gate = deferred();
    scriptStep({
      parts: chunks.map((text, index) => (index === 10 ? { text, wait: gate.promise } : { text })),
      finishReason: "stop",
    });
    const sessionId = await createSession(`two tabs ${transport}`);
    const first = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "from one tab");
    const first10 = chunks.slice(0, 10).join("");
    await until(() => streamingText(first, first10));
    const second = await follow(baseUrl, transport, sessionId);
    await until(() => streamingText(second, first10));
    gate.resolve();
    await until(() => first.terminals.length === 1 && second.terminals.length === 1);
    expect(outcomeOf(second)).toEqual(outcomeOf(first));
    expect(outcomeOf(second).text).toBe(full);
    const repeated = streamingResponses(first).filter((text, index, list) => index > 0 && text === list[index - 1]);
    expect(repeated, "the first tab shows no piece twice when the other joins").toEqual([]);
    const secondRepeated = streamingResponses(second).filter(
      (text, index, list) => index > 0 && text === list[index - 1]
    );
    expect(secondRepeated, "the second tab shows no piece twice").toEqual([]);
    assertTextGrows(first);
    assertTextGrows(second);
    assertDurableOnce(first);
    assertDurableOnce(second);
  });

  it("the server restarts", async () => {
    const page = openPage(baseUrl, transport);
    const gate = deferred();
    scriptStep({
      parts: [{ text: "before " }, { text: "the restart", wait: gate.promise }],
      finishReason: "stop",
    });
    const sessionId = `restart-${randomUUID()}`;
    const seen = collector();
    await page.transport.send(sendRequest(sessionId), seen.handlers);
    await until(() => shownOf(seen.events).includes("before "));
    const before = seen.events.length;
    expect(before).toBeGreaterThan(0);

    for (const dispose of disposeTools.splice(0)) {
      try {
        dispose();
      } catch {
        // already gone with the server
      }
    }
    await server.close();
    resetHarnessProcessState();
    await boot(port);
    (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;

    await until(() => seen.terminals.length === 1, 25_000);
    const interrupted = seen.terminals[0]!;
    expect(interrupted.type).toBe(GraphExecutionEventType.WORKFLOW_FAILED);
    expect((interrupted.payload as Record<string, unknown>)["message"]).toBe(
      "harness.workspace.chat.error.interrupted"
    );
    const history = await request<{ records: HarnessSessionEvent[] }>(
      `${baseUrl}/sessions/${sessionId}/history`,
      { headers: auth() }
    );
    expect(
      JSON.stringify(history.body.records),
      "what the log has: the user message"
    ).toContain("go");

    // The next message is answered.
    scriptStep({ parts: [{ text: "answered again" }], finishReason: "stop" });
    const again = collector();
    await page.transport.send(sendRequest(sessionId, "again"), again.handlers);
    await until(() => again.terminals.length === 1, 20_000);
    expect(again.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
    expect(again.events.some((envelope) => JSON.stringify(envelope.payload).includes("answered again"))).toBe(true);
  });

  it.runIf(transport === "sse")("hidden page", async () => {
    const page = openPage(baseUrl, transport);
    page.document.visibilityState = "hidden";
    page.document.dispatchEvent(new Event("visibilitychange"));
    await pause(300);
    scriptStep({ parts: [{ text: "one " }, { text: "two " }, { text: "three" }], finishReason: "stop" });
    const sessionId = `hidden-${randomUUID()}`;
    const seen = collector();
    await page.transport.send(sendRequest(sessionId), seen.handlers);
    await until(() => seen.terminals.length === 1, 20_000);
    expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
    expect(shownOf(seen.events)).toEqual(["one ", "one two ", "one two three"]);
    await until(() => openConnections.size === 0, 10_000);
    expect(openConnections.size, "no connection left after the turn").toBe(0);

    // A send made while hidden runs to its end.
    scriptStep({ parts: [{ text: "hidden answer" }], finishReason: "stop" });
    const second = collector();
    await page.transport.send(sendRequest(sessionId, "while hidden"), second.handlers);
    await until(() => second.terminals.length === 1, 20_000);
    expect(second.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
    expect(JSON.stringify(second.events)).toContain("hidden answer");
  });

  it("the connection comes late", async () => {
    const gate = await entryGate(baseUrl);
    try {
      const page = openPage(gate.url, transport);
      scriptStep({ parts: [{ text: "delayed " }, { text: "answer" }], finishReason: "stop" });
      const sessionId = `late-${randomUUID()}`;
      const seen = collector();
      await page.transport.send(sendRequest(sessionId), seen.handlers);
      const posts = (): number =>
        requests.filter((entry) => entry.method === "POST" && entry.path === `/sessions/${sessionId}/messages`).length;
      await until(() => posts() === 1);
      await pause(1200);
      expect(seen.terminals, "nothing shown while the entry is out of reach").toHaveLength(0);
      expect(posts(), "the message was posted once").toBe(1);
      gate.open();
      await until(() => seen.terminals.length === 1, 25_000);
      expect(seen.terminals[0]!.type).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
      expect(JSON.stringify(seen.events)).toContain("delayed answer");
      expect(posts(), "still one post").toBe(1);

      // A refused post shows the reason of the server.
      const refusal = await page.transport.send(sendRequest(sessionId, "   "), collector().handlers).then(
        () => {
          throw new Error("Expected the blank message to be refused");
        },
        (error: unknown) => error
      );
      expect((refusal as { code?: number }).code).toBe(400);
      expect(String((refusal as Error).message)).toContain("non-empty content");
    } finally {
      await gate.close();
    }
  });

  it("cut before the first event", async () => {
    const baseline = await (async () => {
      const sessionId = await createSession(`before first baseline ${transport}`);
      scriptStep({ parts: [{ text: "first " }, { text: "event" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "go");
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession(`before first cut ${transport}`);
    const gate = deferred();
    scriptStep({ parts: [{ text: "first ", wait: gate.promise }, { text: "event" }], finishReason: "stop" });
    const state = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "go");
    await until(() => state.durable.some((event) => event.type === "step/start"));
    await cutConnection(transport, state);
    gate.resolve();
    await until(() => state.terminals.length === 1);
    assertDurableOnce(baseline);
    assertDurableOnce(state);
    expect(outcomeOf(state)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(state).text).toBe("first event");
  });

  it("cut right before the end", async () => {
    const baseline = await (async () => {
      const sessionId = await createSession(`before end baseline ${transport}`);
      scriptStep({ parts: [{ text: "Finished" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "go");
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession(`before end cut ${transport}`);
    scriptStep({ parts: [{ text: "Finished" }], finishReason: "stop" });
    const state = await follow(baseUrl, transport, sessionId);
    let triggered = false;
    let cutting: Promise<void> | undefined;
    const off = bus.register(
      "assistant/message",
      "emit",
      async (payload: any) => {
        if (triggered || payload?.sessionId !== sessionId) return;
        triggered = true;
        cutting = cutConnection(transport, state);
        await cutting;
      }
    );
    try {
      await startMessage(sessionId, "go");
      await until(() => state.terminals.length === 1);
      expect(cutting).toBeDefined();
      await cutting;
    } finally {
      off();
    }
    assertDurableOnce(baseline);
    assertDurableOnce(state);
    expect(outcomeOf(state)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(state).text).toBe("Finished");
    expect(state.durable.at(-1)?.type).toBe("turn/end");
  });

  it("cut after a Stop", async () => {
    const baseline = await (async () => {
      const sessionId = await createSession(`stop baseline ${transport}`);
      const never = deferred();
      scriptStep({ parts: [{ text: "partial " }, { text: "tail", wait: never.promise }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      const messageId = await startMessage(sessionId, "go");
      await until(() => streamingText(state, "partial "));
      await stopTurn(sessionId, messageId);
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession(`stop cut ${transport}`);
    const never = deferred();
    scriptStep({ parts: [{ text: "partial " }, { text: "tail", wait: never.promise }], finishReason: "stop" });
    const state = await follow(baseUrl, transport, sessionId);
    const messageId = await startMessage(sessionId, "go");
    await until(() => streamingText(state, "partial "));
    const stopping = stopTurn(sessionId, messageId);
    await cutConnection(transport, state);
    await stopping;
    await until(() => state.terminals.length === 1);
    assertDurableOnce(baseline);
    assertDurableOnce(state);
    expect(outcomeOf(state)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(state).text).toBe("partial ");
    expect(outcomeOf(state).interrupted).toBe(true);
    expect(outcomeOf(state).terminal).toBe(GraphExecutionEventType.WORKFLOW_CANCELLED);
    expect(outcomeOf(state).status).toBe("cancelled");
  });

  it("cut during a question", async () => {
    const run = async (sessionId: string, cut: boolean) => {
      const gate = deferred();
      scriptStep({
        parts: [
          {
            toolCalls: [
              {
                id: "question-call",
                name: "ask_user",
                arguments: JSON.stringify({ questions: [{ question: "Pick one" }] }),
              },
            ],
          },
        ],
        finishReason: "tool_calls",
      });
      scriptStep({ parts: [{ text: "question " }, { text: "answered", wait: gate.promise }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "ask me");
      await until(() => hasTool(state, "ask_user", "running"));
      if (cut) await cutConnection(transport, state);
      await answer(sessionId, { answer: { answers: [{ selected: [], custom: "blue" }] } });
      await until(() => streamingText(state, "question "), 15_000);
      gate.resolve();
      await until(() => state.terminals.length === 1);
      return state;
    };
    const baseline = await run(await createSession(`question baseline ${transport}`), false);
    const cut = await run(await createSession(`question cut ${transport}`), true);
    assertDurableOnce(baseline);
    assertDurableOnce(cut);
    expect(outcomeOf(cut)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(cut).text).toBe("question answered");
    expect(streamingText(cut, "question "), "live text of the step that started after the cut").toBe(true);
  });

  it("cut during an approval", async () => {
    const run = async (sessionId: string, cut: boolean) => {
      scriptStep({
        parts: [{ toolCalls: [{ id: "approval-call", name: "gate_approval", arguments: "{}" }] }],
        finishReason: "tool_calls",
      });
      scriptStep({ parts: [{ text: "approval done" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "approve please");
      await until(() => hasTool(state, "gate_approval", "running"));
      if (cut) await cutConnection(transport, state);
      await answer(sessionId, { answer: { approved: true } }, true);
      await until(() => state.terminals.length === 1);
      return state;
    };
    const baseline = await run(await createSession(`approval baseline ${transport}`), false);
    const cut = await run(await createSession(`approval cut ${transport}`), true);
    assertDurableOnce(baseline);
    assertDurableOnce(cut);
    expect(outcomeOf(cut)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(cut).text).toBe("approval done");
  });

  it("five thousand events", async () => {
    const sessionId = await createSession(`five thousand ${transport}`);
    await sessions.append(sessionId, "turn/start", {
      turnId: "turn-big",
      agentId: "agent-big",
      sessionId,
      model: "mock-model",
      inputId: "user-big",
    });
    await sessions.append(sessionId, "user/message", {
      id: "user-big",
      role: "user",
      content: "all",
    });
    for (let index = 2; index < 4998; index += 1) {
      await sessions.append(sessionId, "context/note", { index });
    }
    await sessions.append(sessionId, "assistant/message", {
      message: {
        id: "assistant-big",
        role: "assistant",
        content: [{ type: "text", text: "the end" }],
      },
      stepId: "step-big",
      sessionId,
    });
    await sessions.append(sessionId, "turn/end", {
      turnId: "turn-big",
      agentId: "agent-big",
      sessionId,
      status: "done",
      steps: 1,
      finishReason: "stop",
      usage: {},
    });
    let cutStarted = false;
    let cutting: Promise<void> | undefined;
    const state = await follow(baseUrl, transport, sessionId, {}, (capture) => {
      if (cutStarted || capture.durable.length < 100) return;
      cutStarted = true;
      cutting = cutConnection(transport, capture);
    });
    await until(() => cutStarted && cutting !== undefined, 30_000);
    await cutting;
    await until(() => state.durable.length === 5000 && state.terminals.length === 1, 60_000);
    assertDurableOnce(state);
    expect(state.durable.map((event) => event.seq)).toEqual(Array.from({ length: 5000 }, (_, index) => index));
    expect(outcomeOf(state).text).toBe("the end");
    expect(outcomeOf(state).terminal).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);
  });

  it("an idle conversation follows a turn from another tab and one outside the page", async () => {
    const sessionId = await createSession(`idle ${transport}`);
    const state = await follow(baseUrl, transport, sessionId);
    await pause(50);
    const reads = state.reads.length;
    expect(reads).toBeGreaterThanOrEqual(1);
    const socketsBefore = sockets.length;

    scriptStep({
      parts: [{ toolCalls: [{ id: "idle-call", name: "echo", arguments: JSON.stringify({ text: "tool" }) }] }],
      finishReason: "tool_calls",
    });
    scriptStep({ parts: [{ text: "from another tab" }], finishReason: "stop" });
    await startMessage(sessionId, "another tab");
    await until(() => state.terminals.length === 1);
    expect(outcomeOf(state).text).toBe("from another tab");
    expect(hasTool(state, "echo", "succeeded")).toBe(true);

    scriptStep({
      parts: [{ toolCalls: [{ id: "auto-call", name: "echo", arguments: JSON.stringify({ text: "auto" }) }] }],
      finishReason: "tool_calls",
    });
    scriptStep({ parts: [{ text: "from auto resume" }], finishReason: "stop" });
    await agents.runTurn(sessionId, { id: "auto-input", content: "auto resume" });
    await until(() => state.terminals.length === 2);
    expect(outcomeOf(state).text).toBe("from auto resume");
    expect(hasTool(state, "echo", "succeeded")).toBe(true);
    assertDurableOnce(state);
    expect(state.reads.length, "kept open, no new read").toBe(reads);
    if (transport === "websocket") expect(sockets.length).toBe(socketsBefore);
  });

  it("two conversations open one after the other keep their own events and cursor", async () => {
    const firstSession = await createSession(`first conversation ${transport}`);
    const secondSession = await createSession(`second conversation ${transport}`);
    const tab = openTab(baseUrl, transport);
    const first = captureOf(tab, firstSession, { after: -1 });
    await first.handle.ready;
    const second = captureOf(tab, secondSession, { after: -1 });
    await second.handle.ready;

    scriptStep({ parts: [{ text: "answer one" }], finishReason: "stop" });
    await startMessage(firstSession, "one");
    await until(() => first.terminals.length === 1);
    scriptStep({ parts: [{ text: "answer two" }], finishReason: "stop" });
    await startMessage(secondSession, "two");
    await until(() => second.terminals.length === 1);

    const firstCount = first.durable.length;
    const secondCount = second.durable.length;
    expect(outcomeOf(first).text).toBe("answer one");
    expect(outcomeOf(second).text).toBe("answer two");
    expect(second.durable.every((event) => event.sessionId === secondSession)).toBe(true);
    expect(first.durable.every((event) => event.sessionId === firstSession)).toBe(true);
    expect(first.handle.cursor).toBe(first.durable.at(-1)?.seq);
    expect(second.handle.cursor).toBe(second.durable.at(-1)?.seq);
    assertDurableOnce(first);
    assertDurableOnce(second);

    first.handle.close();
    scriptStep({ parts: [{ text: "answer two again" }], finishReason: "stop" });
    await startMessage(secondSession, "two again");
    await until(() => second.terminals.length === 2);
    expect(outcomeOf(second).text).toBe("answer two again");
    expect(first.durable.length).toBe(firstCount);
    expect(second.durable.length).toBeGreaterThan(secondCount);
    assertDurableOnce(second);
  });

  it("asks the second opening from the last durable order", async () => {
    const sessionId = await createSession(`second opening ${transport}`);
    for (let index = 0; index < 4; index += 1) {
      await sessions.append(sessionId, "context/note", { index });
    }
    const state = await follow(baseUrl, transport, sessionId, { after: 0 });
    await until(() => state.durable.length === 3);
    expect(state.durable.map((event) => event.seq)).toEqual([1, 2, 3]);
    await cutConnection(transport, state);
    const reads = requests.filter((entry) => entry.path.includes(`/sessions/${sessionId}/history`));
    expect(reads.length, "the read after the cut").toBeGreaterThanOrEqual(2);
    const last = new URL(reads.at(-1)!.path, "http://harness.local");
    expect(last.searchParams.get("after")).toBe("3");
  });

  it("refuses an unknown session with 404 once", async () => {
    const missing = `missing-${randomUUID()}`;
    const tab = openTab(baseUrl, transport);
    const state = captureOf(tab, missing, { after: -1 });
    const refusal = await Promise.race([
      state.handle.ready.then(
        () => "resolved",
        (error: unknown) => error
      ),
      pause(5_000).then(() => "timeout"),
    ]);
    expect(refusal, "a refused conversation settles").toMatchObject({ code: 404 });
    const reads = (): number =>
      requests.filter((entry) => entry.path.includes(`/sessions/${missing}/history`)).length;
    const atReject = reads();
    await pause(900);
    expect(state.errors).toHaveLength(1);
    expect(state.errors[0]).toMatchObject({ code: 404 });
    expect(reads(), "a 4xx is not retried").toBe(atReject);
  });

  it("compaction, fork and rewind while connected", async () => {
    const sessionId = await createSession(`connected lifecycle ${transport}`);
    for (let index = 0; index < 4; index += 1) {
      await appendTurn(
        sessionId,
        index,
        `${index}: ${"u".repeat(600)}`,
        `${index}: ${"a".repeat(600)}`
      );
    }
    const source = await follow(baseUrl, transport, sessionId);
    await until(() => source.durable.length === 24);
    assertDurableOnce(source);

    const compaction = Service.get<CompactionService>("harness-compaction-basic");
    const compacted = await compaction.compact(sessionId, { reason: "manual", force: true });
    expect(compacted.compacted).toBe(true);
    await until(() => source.durable.some((event) => event.type === "session/compacted"));
    expect(source.durable.filter((event) => event.type === "session/compacted")).toHaveLength(1);

    const fork = await postJson<{ sessionId: string }>(
      `${baseUrl}/sessions/${sessionId}/fork`,
      { messageId: "assistant-0", title: "forked conversation" },
      auth()
    );
    expect(fork.status).toBe(200);
    const childId = fork.body.sessionId;
    const child = captureOf(source.tab, childId, { after: -1 });
    await child.handle.ready;
    await until(() => child.durable.length >= 7);
    expect(child.durable.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(child.durable.at(-1)?.type).toBe("session/end-seed");
    await sessions.append(childId, "context/child-only", { mark: 1 });
    await until(() => child.durable.some((event) => event.type === "context/child-only"));
    expect(source.durable.some((event) => event.type === "context/child-only")).toBe(false);

    const rewind = await postJson<Record<string, any>>(
      `${baseUrl}/sessions/${sessionId}/rewind`,
      { retractedUserMessageId: "user-1" },
      auth()
    );
    expect(rewind.status).toBe(200);
    const rewindChildId = String(rewind.body?.newSessionId ?? rewind.body?.childSessionId ?? "");
    expect(rewindChildId.length).toBeGreaterThan(0);
    await until(() => source.durable.some((event) => event.type === "session/rewind"));
    expect(source.durable.filter((event) => event.type === "session/rewind")).toHaveLength(1);
    expect(source.errors).toEqual([]);
    assertDurableOnce(source);
    assertDurableOnce(child);

    const rewindChild = captureOf(source.tab, rewindChildId, { after: -1 });
    await rewindChild.handle.ready;
    await until(() => rewindChild.durable.length >= 7);
    expect(rewindChild.durable.map((event) => event.seq)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(rewindChild.durable.at(-1)?.type).toBe("session/end-seed");
    assertDurableOnce(rewindChild);
  });
});
