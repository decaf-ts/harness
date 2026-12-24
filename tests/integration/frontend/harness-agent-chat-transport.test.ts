import "reflect-metadata";
import "@angular/compiler";
import "zone.js";
import {
  NgZone,
  PendingTasks,
  createEnvironmentInjector,
  type EnvironmentInjector,
} from "@angular/core";
import {
  provideHttpClient,
  withFetch,
  withNoXsrfProtection,
  ɵREQUESTS_CONTRIBUTE_TO_STABILITY as REQUESTS_CONTRIBUTE_TO_STABILITY,
} from "@angular/common/http";
import { BaseError } from "@decaf-ts/db-decorators";
import {
  ReportExpect,
  TestReporter,
  itReportsOnFailure,
  reportObjects,
  setReporter,
  getReporter,
} from "@decaf-ts/for-testing";
import { GraphExecutionEventType } from "@decaf-ts/as-graph/shared";
import type {
  AgentChatRunDescriptor,
  AgentChatTransportHandlers,
} from "@decaf-ts/harness-chat/shared";
import type { GraphRunEventEnvelope } from "@decaf-ts/as-graph/shared";
import { HarnessError } from "../../../src/shared/errors";
import {
  HarnessApiClient,
  type HarnessSessionEvent,
} from "../../../src/frontend/src/app/services/harness-api.client";
import { HarnessAgentChatTransport } from "../../../src/frontend/src/app/transport/harness-agent-chat.transport";
import {
  HarnessLoopbackServer,
  delay,
  type SseFrameSpec,
} from "./harness-loopback-server";
import { afterEach, beforeEach, describe, vi } from "vitest";

vi.setConfig({ testTimeout: 30000, hookTimeout: 30000 });

const SESSION_ID = "fixture-session";
/** Message id the loopback server answers to `POST /messages`; its turn carries it as `inputId`. */
const OWN_ID = "user-durable";

function installReporter(suite: string): TestReporter {
  const reporter = new TestReporter(suite);
  setReporter(reporter);
  return reporter;
}

async function submit(report: ReportExpect, evidence: Record<string, unknown> = {}): Promise<void> {
  const rendered = report.getReport();
  try {
    await reportObjects(getReporter(), report, { status: 200, data: evidence });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`${message}\n${rendered}`, { cause: error });
  }
}

function createInjector(baseUrl: string): { injector: EnvironmentInjector; transport: HarnessAgentChatTransport } {
  (globalThis as Record<string, unknown>)["HARNESS_API_BASE_URL"] = baseUrl;
  const zone = new NgZone({ enableLongStackTrace: false });
  const injector = createEnvironmentInjector(
    [
      { provide: NgZone, useValue: zone },
      { provide: REQUESTS_CONTRIBUTE_TO_STABILITY, useValue: false },
      {
        provide: PendingTasks,
        useValue: {
          add: () => () => undefined,
          run: (fn: () => Promise<unknown>) => void fn(),
        },
      },
      provideHttpClient(withFetch(), withNoXsrfProtection()),
      { provide: HarnessApiClient, useClass: HarnessApiClient },
      { provide: HarnessAgentChatTransport, useClass: HarnessAgentChatTransport },
    ],
    null as any,
    "harness-transport-contract"
  );
  return { injector, transport: injector.get(HarnessAgentChatTransport) };
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface Collector {
  handlers: AgentChatTransportHandlers;
  events: GraphRunEventEnvelope[];
  terminals: GraphRunEventEnvelope[];
  errors: unknown[];
  firstEvent: Promise<GraphRunEventEnvelope>;
  terminal: Promise<GraphRunEventEnvelope>;
  error: Promise<unknown>;
}

function collector(): Collector {
  const events: GraphRunEventEnvelope[] = [];
  const terminals: GraphRunEventEnvelope[] = [];
  const errors: unknown[] = [];
  const first = deferred<GraphRunEventEnvelope>();
  const terminal = deferred<GraphRunEventEnvelope>();
  const error = deferred<unknown>();
  return {
    handlers: {
      onEvent: (envelope) => {
        events.push(envelope);
        if (events.length === 1) first.resolve(envelope);
      },
      onTerminal: (envelope) => {
        terminals.push(envelope);
        terminal.resolve(envelope);
      },
      onError: (cause) => {
        errors.push(cause);
        error.resolve(cause);
      },
    },
    events,
    terminals,
    errors,
    firstEvent: first.promise,
    terminal: terminal.promise,
    error: error.promise,
  };
}

function request(sessionId = SESSION_ID) {
  return {
    message: "Hello harness",
    attachments: [],
    knowledgeSourceIds: [],
    sessionId,
    userId: null,
  };
}

/** Frames mirroring one completed harness turn, including a duplicate live `session/event`. */
function completedTurnFrames(sessionId = SESSION_ID): SseFrameSpec[] {
  return [
    { channel: "turn/start", data: { turnId: "turn-1", model: "mock-model", agentId: "tester", sessionId, inputId: OWN_ID } },
    {
      channel: "session/event",
      data: {
        type: "turn/start",
        payload: { turnId: "turn-1", model: "mock-model" },
        sessionId,
      },
    },
    { channel: "step/start", data: { stepId: "step-1", step: "llm", sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "Hello " }, sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "reasoning-delta", text: "thinking" }, sessionId } },
    { channel: "llm/stream", data: { chunk: { type: "text-delta", text: "harness" }, sessionId } },
    {
      channel: "assistant/message",
      data: {
        message: {
          content: [
            { type: "reasoning", text: "thinking" },
            { type: "text", text: "Hello harness" },
          ],
        },
        sessionId,
      },
    },
    { channel: "tool/call", data: { call: { name: "fs.read" }, arguments: { path: "README.md" }, sessionId } },
    {
      channel: "tool/result",
      data: { result: { name: "fs.read", isError: false, output: "ok" }, sessionId },
    },
    { channel: "step/end", data: { stepId: "step-1", step: "llm", finishReason: "stop", sessionId } },
    { channel: "agent/turn-stopping", data: { steps: 1, finishReason: "stop", sessionId } },
    {
      channel: "turn/end",
      data: {
        status: "completed",
        steps: 1,
        finishReason: "stop",
        usage: { inputTokens: 3, outputTokens: 2, totalTokens: 5 },
        sessionId,
      },
    },
  ];
}

function durableEvents(sessionId = SESSION_ID): HarnessSessionEvent[] {
  return [
    {
      id: `${sessionId}:0`,
      sessionId,
      seq: 0,
      type: "turn/start",
      payload: { turnId: "turn-replay", model: "mock-model" },
      ts: 1700000000000,
    },
    {
      id: `${sessionId}:1`,
      sessionId,
      seq: 1,
      type: "llm/stream",
      payload: { chunk: { type: "text-delta", text: "Replayed " } },
      ts: 1700000000010,
    },
    {
      id: `${sessionId}:2`,
      sessionId,
      seq: 2,
      type: "assistant/message",
      payload: { message: { content: [{ type: "text", text: "Replayed answer" }] } },
      ts: 1700000000020,
    },
    {
      id: `${sessionId}:3`,
      sessionId,
      seq: 3,
      type: "turn/end",
      payload: { status: "completed", steps: 1, finishReason: "stop" },
      ts: 1700000000030,
    },
  ];
}

const EVENT_TYPES = new Set<string>(Object.values(GraphExecutionEventType));

describe("HarnessAgentChatTransport contract over a real loopback harness server", () => {
  installReporter("integration-harness-agent-chat-transport");
  let server: HarnessLoopbackServer;

  beforeEach(async () => {
    server = await new HarnessLoopbackServer().start();
  });

  afterEach(async () => {
    await server?.stop();
  });

  void itReportsOnFailure(
    "STEP 1 - send opens the stream first, enqueues the message, and folds a completed turn into standard envelopes",
    async () => {
      const report = new ReportExpect();
      server.behavior = {
        sessionExists: false,
        frames: completedTurnFrames(),
        closeStreamAfterFrames: true,
      };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        const descriptor = await transport.send(request(), seen.handlers);
        const terminal = await seen.terminal;

        const streamIndex = server.requests.findIndex((entry) => entry.path.startsWith("/events/stream"));
        const messageIndex = server.requests.findIndex(
          (entry) => entry.method === "POST" && entry.path === `/sessions/${SESSION_ID}/messages`
        );

        report.assertToBe(true, descriptor.runId.startsWith(`harness:${SESSION_ID}:`), "run id is harness-scoped");
        report.assertToContain(descriptor.eventsUrl, `sessionId=${SESSION_ID}`, "descriptor events url carries the session id");
        report.assertToBe(0, server.requests[0].method === "GET" ? 0 : 1, "session lookup precedes the stream");
        report.assertToBe(true, streamIndex >= 0, "send opened the SSE stream");
        report.assertToBe(true, messageIndex > streamIndex, "message enqueue happens after the stream is open");

        const types = seen.events.map((envelope) => envelope.type);
        report.assertToBe(GraphExecutionEventType.WORKFLOW_STARTED, types[0], "first envelope is workflow.started");
        report.assertToBe(OWN_ID, (seen.events[0].payload as { inputId?: string }).inputId, "the start names the message the turn answers");
        report.assertToBe(GraphExecutionEventType.WORKFLOW_COMPLETED, terminal.type, "turn end folds to workflow.completed");
        report.assertToBe(1, types.filter((type) => type === GraphExecutionEventType.WORKFLOW_STARTED).length, "session/event duplicate is ignored");
        report.assertToBe(1, types.filter((type) => type === GraphExecutionEventType.NODE_QUEUED).length, "step/start folds once");
        report.assertToBe(4, types.filter((type) => type === GraphExecutionEventType.NODE_OUTPUT).length, "live deltas and the assistant message fold to node.output");
        report.assertToBe(3, types.filter((type) => type === GraphExecutionEventType.GRAPH_RUN_LOG).length, "tool call/result and turn-stopping fold to run logs");
        report.assertToBe(1, types.filter((type) => type === GraphExecutionEventType.NODE_COMPLETED).length, "step/end folds to node.completed");

        report.assertToBe(1, seen.terminals.length, "onTerminal fires exactly once");
        report.assertToBe(true, seen.events.includes(terminal), "terminal is also delivered through onEvent");
        report.assertToBe(0, seen.errors.length, "no stream errors on a clean turn");

        const sequences = seen.events.map((envelope) => envelope.sequence);
        report.assertToBe(
          [...sequences].sort((a, b) => a - b).join(","),
          sequences.join(","),
          "envelope sequence is strictly ordered"
        );
        report.assertToBe(new Set(sequences).size, sequences.length, "sequence values are unique");
        report.assertToBe("harness", seen.events[0].workflowId, "workflow id is the harness id");
        report.assertToBe("turn-1", seen.events[0].nodeId, "turn id is exposed as the standard node id");

        for (const envelope of seen.events) {
          report.assertToBe(true, EVENT_TYPES.has(envelope.type), `standard envelope type "${envelope.type}"`);
          report.assertToBe(false, Object.prototype.hasOwnProperty.call(envelope, "channel"), "no SSE channel leaks into the UI envelope");
          report.assertToBe(false, JSON.stringify(envelope).includes("session/event"), "no harness session/event wire type leaks into the UI envelope");
          report.assertToBe(false, JSON.stringify(envelope).includes("\"llm/stream\""), "no harness llm/stream wire type leaks into the UI envelope");
        }

        await submit(report, {
          runId: descriptor.runId,
          eventsUrl: descriptor.eventsUrl,
          types,
          terminal: terminal.type,
          requests: server.requests.map((entry) => `${entry.method} ${entry.path}`),
        });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 2 - replay reads the durable session log and re-streams it as run envelopes with a terminal",
    async () => {
      const report = new ReportExpect();
      server.behavior = { history: durableEvents() };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        const descriptor: AgentChatRunDescriptor = {
          runId: `harness:${SESSION_ID}:replay`,
          eventsUrl: `/events/stream?sessionId=${encodeURIComponent(SESSION_ID)}`,
        };
        await transport.replay(descriptor, seen.handlers);
        const terminal = await seen.terminal;

        const types = seen.events.map((envelope) => envelope.type);
        report.assertToBe(
          true,
          server.requests.some(
            (entry) => entry.method === "GET" && entry.path === `/sessions/${SESSION_ID}/events`
          ),
          "replay reads GET /sessions/:id/events"
        );
        report.assertToBe(GraphExecutionEventType.WORKFLOW_STARTED, types[0], "durable turn/start folds to workflow.started");
        report.assertToBe(GraphExecutionEventType.NODE_OUTPUT, types[1], "durable stream chunk folds to node.output");
        report.assertToBe(GraphExecutionEventType.NODE_OUTPUT, types[2], "durable assistant message folds to node.output");
        report.assertToBe(GraphExecutionEventType.WORKFLOW_COMPLETED, terminal.type, "durable turn end folds to workflow.completed");
        report.assertToBe(descriptor.runId, seen.events[0].runId, "replayed envelopes carry the descriptor run id");
        report.assertToBe(true, seen.events[0].timestamp.startsWith("2023-11-14"), "durable timestamps are preserved");
        report.assertToBe(1, seen.terminals.length, "replay delivers one terminal");
        report.assertToBe(0, seen.errors.length, "replay succeeds without stream errors");

        await submit(report, {
          types,
          terminal: terminal.type,
          requests: server.requests.map((entry) => `${entry.method} ${entry.path}`),
        });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 3 - Stop calls the server cancel endpoint before settling the local terminal",
    async () => {
      const report = new ReportExpect();
      const cancelPath = `/sessions/${SESSION_ID}/turns/current/cancel`;
      server.behavior = {
        sessionExists: false,
        frames: [{ channel: "turn/start", data: { turnId: "turn-cancel", sessionId: SESSION_ID, inputId: OWN_ID } }],
        closeStreamAfterFrames: false,
        cancelDelayMs: 60,
      };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      let requestsAtTerminal: string[] = [];
      const handlers: AgentChatTransportHandlers = {
        ...seen.handlers,
        onTerminal: (envelope) => {
          requestsAtTerminal = server.requests.map((entry) => `${entry.method} ${entry.path}`);
          seen.handlers.onTerminal(envelope);
        },
      };
      try {
        const descriptor = await transport.send(request(), handlers);
        await seen.firstEvent;
        const cancelStarted = Date.now();
        await transport.cancel(descriptor.runId);
        const cancelElapsed = Date.now() - cancelStarted;
        const terminal = await seen.terminal;

        const types = seen.events.map((envelope) => envelope.type);
        report.assertToBe(GraphExecutionEventType.WORKFLOW_CANCELLED, terminal.type, "cancel settles workflow.cancelled");
        report.assertToBe("cancelled", (terminal.payload as Record<string, unknown>)["status"], "terminal payload marks the run cancelled");
        report.assertToBe(true, types.includes(GraphExecutionEventType.WORKFLOW_STARTED), "the live start frame was folded before cancellation");
        report.assertToBe(1, seen.terminals.length, "cancel delivers exactly one terminal");
        report.assertToBe(0, seen.errors.length, "client cancellation is not surfaced as a stream error");
        report.assertToBe(
          true,
          server.requests.some((entry) => entry.method === "POST" && entry.path === cancelPath),
          "Stop posts the server cancel route"
        );
        report.assertToBe(
          OWN_ID,
          (server.requests.find((entry) => entry.path === cancelPath)?.body as { messageId?: string })?.messageId,
          "Stop names the message this tab sent"
        );
        report.assertToBe(
          true,
          requestsAtTerminal.includes(`POST ${cancelPath}`),
          "the server cancel request is recorded before the local terminal settles"
        );
        report.assertToBeGreaterThan(
          50,
          cancelElapsed,
          "Stop awaits the server cancel response before aborting the stream"
        );
        await delay(20);
        report.assertToBe(0, seen.errors.length, "the aborted stream does not emit a late stream error");

        // Failure path: a rejected server cancel still stops the local run.
        server.behavior = {
          sessionExists: false,
          frames: [{ channel: "turn/start", data: { turnId: "turn-cancel-fail", sessionId: SESSION_ID, inputId: OWN_ID } }],
          closeStreamAfterFrames: false,
          cancelStatus: 500,
        };
        const failedSeen = collector();
        const failedDescriptor = await transport.send(request(), failedSeen.handlers);
        await failedSeen.firstEvent;
        await transport.cancel(failedDescriptor.runId);
        const failedTerminal = await failedSeen.terminal;
        report.assertToBe(
          GraphExecutionEventType.WORKFLOW_CANCELLED,
          failedTerminal.type,
          "failed cancel POST still settles workflow.cancelled"
        );
        report.assertToBe(0, failedSeen.errors.length, "failed cancel POST is not surfaced as a stream error");

        await submit(report, {
          types,
          terminal: terminal.type,
          requestsAtTerminal,
          failedTerminal: failedTerminal.type,
        });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 4 - a stream closed before the terminal surfaces a harness BaseError through onError",
    async () => {
      const report = new ReportExpect();
      server.behavior = {
        sessionExists: false,
        frames: [{ channel: "turn/start", data: { turnId: "turn-cut", sessionId: SESSION_ID, inputId: OWN_ID } }],
        closeStreamAfterFrames: true,
      };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        const descriptor = await transport.send(request(), seen.handlers);
        const error = await seen.error;
        await delay(10);

        report.assertToBe(true, error instanceof BaseError, "the surfaced error is a decaf BaseError");
        report.assertToBe(true, error instanceof HarnessError, "the surfaced error is a harness HarnessError");
        report.assertToContain((error as Error).message, "EventStreamClosedError", "the error names the cut stream");
        // Only a terminal ends the chat turn: without one the UI keeps running after the cut.
        report.assertToBe(1, seen.terminals.length, "a closed stream settles exactly one terminal");
        report.assertToBe(
          GraphExecutionEventType.WORKFLOW_FAILED,
          seen.terminals[0]?.type,
          "the closed stream terminal is workflow.failed"
        );
        report.assertToBe(1, seen.errors.length, "the stream close is surfaced exactly once");
        report.assertToContain(descriptor.eventsUrl, "sessionId=", "the descriptor still identifies the session");

        await submit(report, {
          errorMessage: (error as Error).message,
          errorCode: (error as BaseError).code,
          types: seen.events.map((envelope) => envelope.type),
        });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a REST failure rejects send with a harness BaseError and never folds a terminal",
    async () => {
      const report = new ReportExpect();
      server.behavior = {
        sessionExists: false,
        messageStatus: 500,
        frames: completedTurnFrames(),
      };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        const rejection = await transport.send(request(), seen.handlers).then(
          () => {
            throw new Error("Expected send to reject when the message enqueue fails");
          },
          (error: unknown) => error
        );
        await delay(20);

        report.assertToBe(true, rejection instanceof BaseError, "the rejection is a decaf BaseError");
        report.assertToBe(true, rejection instanceof HarnessError, "the rejection is a harness HarnessError");
        report.assertToBe(500, (rejection as BaseError).code, "the harness error carries the REST status");
        report.assertToBe(0, seen.terminals.length, "a failed REST enqueue never produces a terminal");
        report.assertToBe(0, seen.events.length, "no frames are folded after the message enqueue fails");

        await submit(report, {
          errorMessage: (rejection as Error).message,
          errorCode: (rejection as BaseError).code,
          requests: server.requests.map((entry) => `${entry.method} ${entry.path}`),
        });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 6 - a rejected SSE connection surfaces through onError and rejects send with the harness error hierarchy",
    async () => {
      const report = new ReportExpect();
      server.behavior = { sessionExists: false, streamStatus: 503 };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        const rejection = await transport.send(request(), seen.handlers).then(
          () => {
            throw new Error("Expected send to reject when the SSE connection is rejected");
          },
          (error: unknown) => error
        );
        const streamError = await seen.error;

        report.assertToBe(true, streamError instanceof BaseError, "onError receives a decaf BaseError");
        report.assertToBe(true, streamError instanceof HarnessError, "onError receives a harness HarnessError");
        report.assertToContain((streamError as Error).message, "EventStreamError", "the stream rejection names the SSE failure");
        report.assertToBe(503, (streamError as BaseError).code, "the stream rejection keeps the HTTP status");
        report.assertToBe(true, rejection instanceof HarnessError, "send rejects with the harness error");
        report.assertToBe(0, seen.terminals.length, "a rejected stream never folds a terminal");

        await submit(report, {
          onErrorMessage: (streamError as Error).message,
          rejectionMessage: (rejection as Error).message,
          errorCode: (streamError as BaseError).code,
        });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 7 - a live turn carries the durable ids of its user message and of its last assistant message",
    async () => {
      const report = new ReportExpect();
      const assistant = (seq: number, text: string): SseFrameSpec[] => {
        const payload = { message: { content: [{ type: "text", text }] } };
        return [
          {
            channel: "session/event",
            data: { id: `${SESSION_ID}:${seq}`, seq, type: "assistant/message", payload, sessionId: SESSION_ID },
          },
          { channel: "assistant/message", data: { ...payload, sessionId: SESSION_ID } },
        ];
      };
      const user = (seq: number, id: string, content: string): SseFrameSpec => ({
        channel: "session/event",
        data: {
          id: `${SESSION_ID}:${seq}`,
          seq,
          type: "user/message",
          payload: { id, role: "user", content },
          sessionId: SESSION_ID,
        },
      });
      server.behavior = {
        frames: [
          user(1, "user-of-another-client", "Something else"),
          { channel: "turn/start", data: { turnId: "turn-1", sessionId: SESSION_ID, inputId: OWN_ID } },
          user(3, "user-durable", "Hello harness"),
          ...assistant(5, "step one"),
          ...assistant(9, "step two"),
          { channel: "turn/end", data: { status: "done", sessionId: SESSION_ID } },
        ],
        closeStreamAfterFrames: true,
      };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      const stored: string[] = [];
      try {
        await transport.send(request(), {
          ...seen.handlers,
          onUserMessageStored: (durableId) => stored.push(durableId),
        });
        await seen.terminal;
        const ids = seen.events
          .filter((envelope) => envelope.type === GraphExecutionEventType.NODE_OUTPUT)
          .map((envelope) => (envelope.payload as Record<string, unknown>)["durableMessageId"]);
        report.assertToEqual(["user-durable"], stored, "durable id of the sent user message only");
        report.assertToEqual([`${SESSION_ID}:5`, `${SESSION_ID}:9`], ids, "durable assistant event ids");
        await submit(report, { stored, ids });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 8 - another tab's running turn is not folded: the run shows its own turn only",
    async () => {
      const report = new ReportExpect();
      const turn = (turnId: string, inputId: string, text: string): SseFrameSpec[] => [
        { channel: "turn/start", data: { turnId, inputId, sessionId: SESSION_ID } },
        { channel: "llm/stream", data: { chunk: { type: "text-delta", text }, sessionId: SESSION_ID } },
        { channel: "turn/end", data: { status: "completed", sessionId: SESSION_ID } },
      ];
      server.behavior = {
        // the stream joins the foreign turn half way through
        frames: [...turn("turn-a", "user-a", "reply to A").slice(1), ...turn("turn-b", OWN_ID, "reply to mine")],
        closeStreamAfterFrames: true,
      };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        await transport.send(request(), seen.handlers);
        const terminal = await seen.terminal;
        const events = JSON.stringify(seen.events);
        report.assertToBe(false, events.includes("reply to A"), "the foreign reply is not shown");
        report.assertToBe(true, events.includes("reply to mine"), "the own reply is shown");
        report.assertToBe("turn-b", terminal.nodeId, "the run ends at its own turn/end");
        await submit(report, { types: seen.events.map((envelope) => envelope.type) });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 9 - leaving while the message is on its way still sends it, and cancels nothing",
    async () => {
      const report = new ReportExpect();
      server.behavior = { sessionExists: true, frames: completedTurnFrames(), closeStreamAfterFrames: false };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        const sending = transport.send(request(), seen.handlers);
        transport.detach();
        await sending;
        await delay(30);
        const paths = server.requests.map((entry) => `${entry.method} ${entry.path}`);
        report.assertToBe(true, paths.includes(`POST /sessions/${SESSION_ID}/messages`), "the message is sent");
        report.assertToBe(false, paths.some((path) => path.endsWith("/cancel")), "the turn is not cancelled");
        report.assertToBe(0, seen.events.length + seen.terminals.length + seen.errors.length, "nobody reads it here");
        await submit(report, { paths });
      } finally {
        injector.destroy();
      }
    }
  );

  void itReportsOnFailure(
    "STEP 10 - a server that refuses the stream of a running turn ends the run with one error",
    async () => {
      const report = new ReportExpect();
      // The loopback server has no `/sessions/:id/stream`: it answers 404.
      server.behavior = { history: durableEvents().slice(0, 3) };
      const { injector, transport } = createInjector(server.baseUrl);
      const seen = collector();
      try {
        await transport.replay(
          { runId: "follow", eventsUrl: `/events/stream?sessionId=${SESSION_ID}&after=-1` },
          seen.handlers
        );
        const terminal = await seen.terminal;
        await delay(700);
        const streams = server.requests.filter((entry) => entry.path.startsWith(`/sessions/${SESSION_ID}/stream`));
        report.assertToBe(GraphExecutionEventType.WORKFLOW_FAILED, terminal.type, "the run ends as failed");
        report.assertToEqual([`/sessions/${SESSION_ID}/stream?after=2`], streams.map((entry) => entry.path), "asked once, after the last event read");
        await submit(report, { terminal: terminal.type });
      } finally {
        injector.destroy();
      }
    }
  );
});
