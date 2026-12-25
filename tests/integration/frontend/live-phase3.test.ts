/**
 * @module harness/tests/integration/frontend/live-phase3.test
 * @summary Phase 3 of the one live channel: the `session` stream and the follower that
 * goes on after a cut, on both carriers over the real server; cuts before the first
 * event, in the middle of the text, before the end, after Stop, during a question and
 * an approval, 5000-event replay, an idle conversation following a turn started by
 * another tab and outside the page routes, two conversations, compaction, fork and
 * rewind while connected.
 */
import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DOCUMENT } from "@angular/common";
import {
  NgZone,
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
import { LIVE_TRANSPORT, type LiveTransport } from "../../../plugins/core/src/ui/services/live.service";
import { HARNESS_UI_API_BASE, HARNESS_UI_API_TOKEN } from "../../../src/ui/harness/api/harness-api.service";
import type { HarnessSessionEvent } from "../../../src/frontend/src/app/services/harness-api.client";
import type { HarnessSessionFollowerHandle } from "../../../src/frontend/src/app/transport/session.follower";
import { HarnessSessionFollower } from "../../../src/frontend/src/app/transport/session.follower";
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

const root = mkdtempSync(join(tmpdir(), "harness-live-phase3-"));
const TOKEN = "phase3-live-token";
const APPROVAL_TOKEN = "phase3-approval-token";
const REWIND_PLUGIN = "@decaf-ts/harness-rewind";
const ENV: Record<string, string> = {
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__HOME: join(root, "home"),
  HARNESS__TOOLS__WORKSPACE_ROOT: join(root, "workspace"),
  HARNESS__AUTH__TOKEN: TOKEN,
  HARNESS__APPROVAL__TOKEN: APPROVAL_TOKEN,
  HARNESS__APPROVAL__ACTOR: "phase3-human",
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const originalWebSocket = globalThis.WebSocket;
const originalFetch = globalThis.fetch.bind(globalThis);
const sockets: WebSocketClient[] = [];
const sseConnections = new Map<string, Array<() => void>>();
const sseOpenCount = new Map<string, number>();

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

/** Wraps one SSE session stream response so the test can cut it like a lost link. */
async function fetchWithCuts(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await originalFetch(input as never, init);
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  let pathname: string;
  try {
    pathname = new URL(url, "http://harness.local").pathname;
  } catch {
    pathname = "";
  }
  const match = /^\/sessions\/([^/]+)\/stream$/.exec(pathname);
  if (!match || !response.ok || !response.body) return response;
  const sessionId = decodeURIComponent(match[1]);
  sseOpenCount.set(sessionId, (sseOpenCount.get(sessionId) ?? 0) + 1);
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
  const cut = (): void => {
    const list = sseConnections.get(sessionId);
    if (list) {
      const index = list.indexOf(cut);
      if (index >= 0) list.splice(index, 1);
    }
    try {
      controller.error(new Error("connection cut"));
    } catch {
      // already closed
    }
    void reader.cancel().catch(() => undefined);
  };
  sseConnections.set(sessionId, [...(sseConnections.get(sessionId) ?? []), cut]);
  init?.signal?.addEventListener(
    "abort",
    () => {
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

interface Tab {
  readonly injector: EnvironmentInjector;
  readonly document: EventTarget & { visibilityState: string; baseURI: string };
}

const tabs: Tab[] = [];

function openTab(baseUrl: string, transport: LiveTransport): Tab {
  const document = Object.assign(new EventTarget(), {
    visibilityState: "visible",
    baseURI: "https://harness.example/app/",
  });
  const injector = createEnvironmentInjector(
    [
      { provide: INJECTOR_SCOPE, useValue: "root" },
      { provide: NgZone, useValue: new NgZone({ enableLongStackTrace: false }) },
      { provide: ChangeDetectionScheduler, useValue: { notify: () => undefined, runningTick: false } },
      { provide: DOCUMENT, useValue: document },
      { provide: HARNESS_UI_API_BASE, useValue: baseUrl },
      { provide: HARNESS_UI_API_TOKEN, useValue: () => TOKEN },
      { provide: LIVE_TRANSPORT, useValue: transport },
    ],
    null as never,
    "live-phase3"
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
  readonly opened: Array<{ again: boolean; seq?: number }>;
  readonly durableAtOpened: number[];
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
  const durable: HarnessSessionEvent[] = [];
  const events: GraphRunEventEnvelope[] = [];
  const terminals: GraphRunEventEnvelope[] = [];
  const opened: Array<{ again: boolean; seq?: number }> = [];
  const durableAtOpened: number[] = [];
  const errors: unknown[] = [];
  const capture: FollowerCapture = {
    tab,
    handle: undefined as unknown as HarnessSessionFollowerHandle,
    durable,
    events,
    terminals,
    opened,
    durableAtOpened,
    errors,
  };
  const handle = follower.follow(
    sessionId,
    {
      onDurable: (event) => {
        durable.push(event);
        onDurable?.(capture);
      },
      onEvent: (envelope) => events.push(envelope),
      onTerminal: (envelope) => terminals.push(envelope),
      onOpened: (again, seq) => {
        durableAtOpened.push(durable.length);
        opened.push({ again, ...(seq !== undefined ? { seq } : {}) });
      },
      onError: (error) => errors.push(error),
    },
    {
      ...(options.after !== undefined ? { after: options.after } : {}),
      ...(options.runId ? { runId: options.runId } : {}),
    }
  );
  (capture as { handle: HarnessSessionFollowerHandle }).handle = handle;
  captures.push(capture);
  return capture;
}

async function follow(
  baseUrl: string,
  transport: LiveTransport,
  sessionId: string,
  options: { after?: number; runId?: string } = {},
  onDurable?: (capture: FollowerCapture) => void
): Promise<FollowerCapture> {
  const tab = openTab(baseUrl, transport);
  const capture = captureOf(tab, sessionId, options, onDurable);
  await capture.handle.ready;
  return capture;
}

const until = (what: () => boolean, ms = 15_000) => waitFor(async () => what(), (done) => done, ms, 20);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const auth = () => ({ authorization: `Bearer ${TOKEN}` });

async function cutConnection(
  baseUrl: string,
  transport: LiveTransport,
  sessionId: string,
  capture: FollowerCapture
): Promise<void> {
  const before = capture.opened.length;
  if (transport === "socket") {
    const open = sockets.filter((socket) => socket.readyState === 1);
    expect(open.length, "one open socket to cut").toBeGreaterThan(0);
    for (const socket of open) {
      // Nothing more of the dead connection reaches the page, as on a lost link.
      (socket as unknown as { cut?: () => void }).cut?.();
    }
  } else {
    const list = sseConnections.get(sessionId);
    expect(list?.length ?? 0, "one open session SSE to cut").toBeGreaterThan(0);
    list!.at(-1)!();
  }
  await until(() => capture.opened.length > before, 15_000);
  expect(capture.opened.at(-1)?.again, "the follower reconnected and heard opened again").toBe(true);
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
  return capture.events.some((envelope) => {
    if (envelope.type !== GraphExecutionEventType.NODE_OUTPUT) return false;
    const payload = envelope.payload as Record<string, any>;
    return payload["streaming"] === true && payload["response"] === text;
  });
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

let server: Awaited<ReturnType<typeof bootHarness>>;
let baseUrl = "";
let sessions: SessionLogService;
let llm: MockLlmService;
let agents: AgentLoopService;
let tools: ToolRegistry;
let bus: EventBus;
let live: { find(name: string): { description?: string } | undefined };
let disposeTools: Array<() => void> = [];
let originalStream: MockLlmService["mockClient"]["stream"] | undefined;

beforeAll(async () => {
  Object.assign(process.env, ENV);
  vi.stubGlobal("WebSocket", TrackedWebSocket);
  vi.stubGlobal("fetch", fetchWithCuts);
  server = await bootHarness({
    persistence: { adapter: "ram", alias: `live-phase3-${randomUUID()}` } as never,
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
    pluginDirs: [join(process.cwd(), "plugins/rewind")],
    enabledPlugins: [REWIND_PLUGIN],
  });
  baseUrl = serverUrl(server);
  sessions = Service.get<SessionLogService>("harness-sessions");
  llm = Service.get<MockLlmService>("harness-llm-mock");
  agents = Service.get<AgentLoopService>("harness-agents");
  tools = Service.get<ToolRegistry>("harness-tools");
  bus = Service.get<EventBus>("harness-event-bus");
  live = Service.get<{ find(name: string): { description?: string } | undefined }>("harness-live");
  disposeTools = [tools.register(new EchoTool()), tools.register(new ApprovalTool())];
  originalStream = llm.mockClient.stream;
  llm.mockClient.stream = (body, options) =>
    scriptedStream(originalStream!.bind(llm.mockClient), body, options);
});

beforeEach(() => {
  steps.length = 0;
});

afterEach(async () => {
  for (const capture of captures.splice(0)) {
    try {
      capture.handle.close();
    } catch {
      // already closed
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
  sseConnections.clear();
  sseOpenCount.clear();
  steps.length = 0;
});

afterAll(async () => {
  if (llm && originalStream) llm.mockClient.stream = originalStream;
  for (const dispose of disposeTools.splice(0)) dispose();
  await server?.close();
  resetHarnessProcessState();
  vi.unstubAllGlobals();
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
    agentId: "agent-phase3",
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
    agentId: "agent-phase3",
    sessionId,
    status: "done",
    steps: 1,
    finishReason: "stop",
    usage: {},
  });
}

describe("the session stream", () => {
  it("is in the catalogue with a user-facing description and answers to the token", async () => {
    const stream = live.find("session");
    expect(stream).toBeDefined();
    expect((stream?.description ?? "").trim().length).toBeGreaterThan(8);
    expect(stream?.description).not.toContain("No description provided");
    const socket = new WebSocketClient(`${baseUrl.replace(/^http/, "ws")}/live`);
    const closed = new Promise<number>((resolve) => socket.on("close", (code) => resolve(code)));
    await new Promise<void>((resolve, reject) => {
      socket.once("open", resolve);
      socket.once("error", reject);
    });
    socket.send(JSON.stringify({ t: "hello", v: 1 }));
    expect(await closed).toBe(4401);
  });

  it("replays after an exclusive cursor and opens live from now with opened.seq", async () => {
    for (const transport of ["sse", "socket"] as const) {
      const sessionId = await createSession(`cursor ${transport}`);
      for (let index = 0; index < 3; index += 1) {
        await sessions.append(sessionId, "context/note", { index });
      }
      const replay = await follow(baseUrl, transport, sessionId, { after: 0 });
      await until(() => replay.durable.length === 2);
      expect(replay.durable.map((event) => event.seq), `${transport} replay`).toEqual([1, 2]);
      const liveNow = await follow(baseUrl, transport, sessionId);
      expect(liveNow.opened[0]?.seq, `${transport} opened.seq`).toBe(2);
      expect(liveNow.durable).toEqual([]);
      await sessions.append(sessionId, "context/note", { index: 3 });
      await until(() => liveNow.durable.length === 1 && replay.durable.length === 3);
      expect(liveNow.durable[0]?.seq).toBe(3);
      expect(replay.durable.map((event) => event.seq)).toEqual([1, 2, 3]);
      assertDurableOnce(replay);
      assertDurableOnce(liveNow);
      replay.handle.close();
      liveNow.handle.close();
    }
  });

  it("refuses an invalid cursor with 400", async () => {
    const sessionId = await createSession("bad cursor");
    const tab = openTab(baseUrl, "socket");
    const capture = captureOf(tab, sessionId, { after: -2 });
    await expect(capture.handle.ready).rejects.toMatchObject({ code: 400 });
    expect(capture.errors.length).toBeGreaterThan(0);
  });
});

describe.each(["sse", "socket"] as const)("session follower on %s", (transport) => {
  it("cut before the first event", async () => {
    const baseline = await (async () => {
      const sessionId = await createSession("before first baseline");
      scriptStep({ parts: [{ text: "first " }, { text: "event" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "go");
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession("before first cut");
    const gate = deferred();
    scriptStep({ parts: [{ text: "first ", wait: gate.promise }, { text: "event" }], finishReason: "stop" });
    const state = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "go");
    await until(() => state.durable.some((event) => event.type === "step/start"));
    await cutConnection(baseUrl, transport, sessionId, state);
    gate.resolve();
    await until(() => state.terminals.length === 1);
    assertDurableOnce(baseline);
    assertDurableOnce(state);
    expect(outcomeOf(state)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(state).text).toBe("first event");
  });

  it("cut in the middle of the text", async () => {
    const baseline = await (async () => {
      const sessionId = await createSession("middle baseline");
      scriptStep({ parts: [{ text: "Hello " }, { text: "world" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "go");
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession("middle cut");
    const gate = deferred();
    scriptStep({ parts: [{ text: "Hello " }, { text: "world", wait: gate.promise }], finishReason: "stop" });
    const state = await follow(baseUrl, transport, sessionId);
    await startMessage(sessionId, "go");
    await until(() => streamingText(state, "Hello "));
    await cutConnection(baseUrl, transport, sessionId, state);
    gate.resolve();
    await until(() => state.terminals.length === 1);
    assertDurableOnce(baseline);
    assertDurableOnce(state);
    expect(outcomeOf(state)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(state).text).toBe("Hello world");
    expect(state.durable.filter((event) => event.type === "assistant/message")).toHaveLength(1);
  });

  it("cut right before the end", async () => {
    const baseline = await (async () => {
      const sessionId = await createSession("before end baseline");
      scriptStep({ parts: [{ text: "Finished" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "go");
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession("before end cut");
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
        cutting = cutConnection(baseUrl, transport, sessionId, state);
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
      const sessionId = await createSession("stop baseline");
      const never = deferred();
      scriptStep({ parts: [{ text: "partial " }, { text: "tail", wait: never.promise }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      const messageId = await startMessage(sessionId, "go");
      await until(() => streamingText(state, "partial "));
      await stopTurn(sessionId, messageId);
      await until(() => state.terminals.length === 1);
      return state;
    })();
    const sessionId = await createSession("stop cut");
    const never = deferred();
    scriptStep({ parts: [{ text: "partial " }, { text: "tail", wait: never.promise }], finishReason: "stop" });
    const state = await follow(baseUrl, transport, sessionId);
    const messageId = await startMessage(sessionId, "go");
    await until(() => streamingText(state, "partial "));
    const stopping = stopTurn(sessionId, messageId);
    await cutConnection(baseUrl, transport, sessionId, state);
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
      scriptStep({ parts: [{ text: "question answered" }], finishReason: "stop" });
      const state = await follow(baseUrl, transport, sessionId);
      await startMessage(sessionId, "ask me");
      await until(() => hasTool(state, "ask_user", "running"));
      if (cut) await cutConnection(baseUrl, transport, sessionId, state);
      await answer(sessionId, { answer: { answers: [{ selected: [], custom: "blue" }] } });
      await until(() => state.terminals.length === 1);
      return state;
    };
    const baseline = await run(await createSession("question baseline"), false);
    const cut = await run(await createSession("question cut"), true);
    assertDurableOnce(baseline);
    assertDurableOnce(cut);
    expect(outcomeOf(cut)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(cut).text).toBe("question answered");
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
      if (cut) await cutConnection(baseUrl, transport, sessionId, state);
      await answer(sessionId, { answer: { approved: true } }, true);
      await until(() => state.terminals.length === 1);
      return state;
    };
    const baseline = await run(await createSession("approval baseline"), false);
    const cut = await run(await createSession("approval cut"), true);
    assertDurableOnce(baseline);
    assertDurableOnce(cut);
    expect(outcomeOf(cut)).toEqual(outcomeOf(baseline));
    expect(outcomeOf(cut).text).toBe("approval done");
  });

  it("five thousand events replay once each in order, and a cut during the replay resumes without a hole", async () => {
    const sessionId = await createSession("five thousand");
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
    const baseline = await follow(baseUrl, transport, sessionId, { after: -1 });
    await until(() => baseline.durable.length === 5000 && baseline.terminals.length === 1, 30_000);
    assertDurableOnce(baseline);
    expect(baseline.durable.map((event) => event.seq)).toEqual(Array.from({ length: 5000 }, (_, index) => index));
    expect(outcomeOf(baseline).text).toBe("the end");
    expect(outcomeOf(baseline).terminal).toBe(GraphExecutionEventType.WORKFLOW_COMPLETED);

    let cutStarted = false;
    let cutting: Promise<void> | undefined;
    const cut = await follow(baseUrl, transport, sessionId, { after: -1 }, (state) => {
      if (cutStarted || state.durable.length < 100) return;
      cutStarted = true;
      cutting = cutConnection(baseUrl, transport, sessionId, state);
    });
    await until(() => cutStarted && cutting !== undefined, 30_000);
    await cutting;
    const durableAtReconnect = cut.durableAtOpened[1] ?? -1;
    expect(durableAtReconnect).toBeGreaterThanOrEqual(100);
    expect(durableAtReconnect, "the cut happened during the replay").toBeLessThan(5000);
    await until(() => cut.durable.length === 5000 && cut.terminals.length === 1, 30_000);
    assertDurableOnce(cut);
    expect(cut.durable.map((event) => event.seq)).toEqual(Array.from({ length: 5000 }, (_, index) => index));
    expect(outcomeOf(cut)).toEqual(outcomeOf(baseline));
    expect(cut.opened.length).toBeGreaterThanOrEqual(2);
  });

  it("an idle conversation follows a turn from another tab and one outside the page, without reopening", async () => {
    const sessionId = await createSession("idle");
    const state = await follow(baseUrl, transport, sessionId);
    expect(state.opened).toHaveLength(1);
    expect(state.opened[0]?.seq).toBe(-1);
    const requestsBefore = sseOpenCount.get(sessionId) ?? 0;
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
    expect(state.opened).toHaveLength(1);
    expect(state.opened.every(({ again }) => again === false)).toBe(true);
    if (transport === "socket") {
      expect(sockets.length).toBe(socketsBefore);
    } else {
      expect(sseOpenCount.get(sessionId) ?? 0).toBe(requestsBefore);
    }
  });

  it("two conversations open one after the other keep their own events and cursor", async () => {
    const firstSession = await createSession("first conversation");
    const secondSession = await createSession("second conversation");
    const tab = openTab(baseUrl, transport);
    const first = captureOf(tab, firstSession);
    await first.handle.ready;
    const second = captureOf(tab, secondSession);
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

  it("compaction, fork and rewind while connected", async () => {
    const sessionId = await createSession("connected lifecycle");
    for (let index = 0; index < 4; index += 1) {
      await appendTurn(
        sessionId,
        index,
        `${index}: ${"u".repeat(600)}`,
        `${index}: ${"a".repeat(600)}`
      );
    }
    const tail = await sessions.flush(sessionId);
    const source = await follow(baseUrl, transport, sessionId);
    expect(source.opened[0]?.seq).toBe(tail);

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
    expect(source.opened).toHaveLength(1);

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
    expect(source.opened).toHaveLength(1);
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
