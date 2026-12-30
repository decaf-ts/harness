import "reflect-metadata";
import { PassThrough } from "node:stream";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import {
  EventBus,
  SESSION_EVENT_CHANNEL,
} from "../../../src/backend/core/events/EventBus";
import { SessionNotFoundError } from "../../../src/shared/errors";
import type { SessionEvent } from "../../../src/shared/session/models";
import {
  HarnessSdkJsonRpcServer,
  serveSdkStdio,
  type HarnessSdkRuntime,
} from "../../../src/backend/sdk/server";
import {
  JsonRpcLineTransport,
  JsonRpcResponseError,
  SDK_PROTOCOL_VERSION,
  SDK_RPC_ERRORS,
  SDK_SERVER_NAME,
  TransportClosedError,
} from "../../../src/backend/sdk/protocol";
import { describe } from "vitest";

interface Frame {
  jsonrpc?: string;
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string };
}

interface Notification {
  method: string;
  params: Record<string, unknown>;
}

interface FakeState {
  closeCount: number;
  runTurnCalls: number;
  selected: Array<{ provider?: string; model?: string }>;
}

function frame(
  id: string,
  method: string,
  params: Record<string, unknown> = {}
): string {
  return JSON.stringify({ jsonrpc: "2.0", id, method, params });
}

function sleep(ms = 15): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(
  predicate: () => boolean,
  label: string,
  timeoutMs = 3000
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error(`timed out waiting for ${label}`);
    }
    await sleep(5);
  }
}

function attachFrameReader(output: PassThrough): {
  frames: Frame[];
  buffer: () => string;
} {
  const frames: Frame[] = [];
  let buffer = "";
  output.on("data", (chunk: Buffer | string) => {
    buffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    for (;;) {
      const newline = buffer.indexOf("\n");
      if (newline < 0) break;
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      frames.push(JSON.parse(line) as Frame);
    }
  });
  return { frames, buffer: () => buffer };
}

let eventSeq = 0;

function sessionEvent(sessionId: string): SessionEvent {
  const seq = eventSeq++;
  return {
    id: `${sessionId}:${seq}`,
    sessionId,
    seq,
    type: "turn/start",
    payload: { ok: true },
    ts: Date.now(),
  } as unknown as SessionEvent;
}

interface FakeRuntime {
  runtime: HarnessSdkRuntime;
  bus: EventBus;
  state: FakeState;
  created: string[];
  known: Set<string>;
  prompts: Array<{ sessionId: string; prompt: string }>;
}

function fakeRuntime(options: { hang?: boolean } = {}): FakeRuntime {
  const bus = new EventBus();
  const known = new Set<string>();
  const created: string[] = [];
  const prompts: Array<{ sessionId: string; prompt: string }> = [];
  const state: FakeState = {
    closeCount: 0,
    runTurnCalls: 0,
    selected: [],
  };

  const runtime = {
    sessions: {
      async getSession(sessionId: string) {
        if (!known.has(sessionId)) {
          throw new SessionNotFoundError(
            `Session "${sessionId}" was not found`
          );
        }
        return { id: sessionId };
      },
      async createSession(data: { sessionId: string; title?: string }) {
        known.add(data.sessionId);
        created.push(data.sessionId);
        return { ...data };
      },
    },
    agents: {
      async runTurn(sessionId: string, prompt: string) {
        state.runTurnCalls += 1;
        prompts.push({ sessionId, prompt });
        if (options.hang) {
          return new Promise<never>(() => undefined);
        }
        return {
          turnId: "turn-1",
          finishReason: "stop",
          response: {
            message: {
              role: "assistant",
              content: `Mock response: ${prompt}`,
            },
          },
          steps: 1,
          events: [sessionEvent(sessionId)],
        };
      },
    },
    bus,
    async selectModel(provider?: string, model?: string) {
      state.selected.push({ provider, model });
    },
    async close() {
      state.closeCount += 1;
    },
  } as unknown as HarnessSdkRuntime;

  return { runtime, bus, state, created, known, prompts };
}

interface Link {
  server: HarnessSdkJsonRpcServer;
  serverTransport: JsonRpcLineTransport;
  clientTransport: JsonRpcLineTransport;
  clientToServer: PassThrough;
  serverToClient: PassThrough;
  notifications: Notification[];
  close: () => void;
}

function connect(runtime: HarnessSdkRuntime): Link {
  const clientToServer = new PassThrough();
  const serverToClient = new PassThrough();
  const serverTransport = new JsonRpcLineTransport(
    clientToServer,
    serverToClient
  );
  const server = new HarnessSdkJsonRpcServer(serverTransport, runtime);
  serverTransport.onRequest((method, params) =>
    server.handleRequest(method, params)
  );
  serverTransport.start();

  const clientTransport = new JsonRpcLineTransport(
    serverToClient,
    clientToServer
  );
  clientTransport.start();
  const notifications: Notification[] = [];
  clientTransport.onNotification((method, params) => {
    notifications.push({ method, params });
  });

  return {
    server,
    serverTransport,
    clientTransport,
    clientToServer,
    serverToClient,
    notifications,
    close: () => {
      clientTransport.close();
      serverTransport.close();
      clientToServer.destroy();
      serverToClient.destroy();
    },
  };
}

describe("SDK JSON-RPC server protocol (unit)", () => {
  const reporter = installReporter("unit-sdk-server");

  void itReportsOnFailure(
    "STEP 3 - initialize, ping and session/prompt return the documented shapes; session/prompt before initialize is -32600",
    async () => {
      const report = newReport();
      const fake = fakeRuntime();
      const link = connect(fake.runtime);
      try {
        const init = (await link.clientTransport.request("initialize", {
          protocolVersion: "1.2.3",
          provider: "mock",
          model: "mock",
        })) as Record<string, any>;
        report.assertToBe(
          SDK_SERVER_NAME,
          init.serverInfo?.name,
          "initialize server name"
        );
        report.assertToBe(
          "string",
          typeof init.serverInfo?.version,
          "initialize server version is a string"
        );
        report.assertToBe(
          "1.2.3",
          init.protocolVersion,
          "initialize negotiates a compatible 1.x version"
        );
        report.assertToEqual(
          [{ provider: "mock", model: "mock" }],
          fake.state.selected,
          "initialize forwards provider and model to the selector"
        );

        const ping = (await link.clientTransport.request("ping", {})) as Record<
          string,
          any
        >;
        report.assertToBe(true, ping.pong, "ping returns pong true");
        report.assertToBe(
          "number",
          typeof ping.at,
          "ping returns a numeric timestamp"
        );

        const prompt = (await link.clientTransport.request("session/prompt", {
          sessionId: "s1",
          prompt: "hello world",
        })) as Record<string, any>;
        report.assertToBe("s1", prompt.sessionId, "prompt sessionId");
        report.assertToBe("turn-1", prompt.turnId, "prompt turnId");
        report.assertToBe("stop", prompt.finishReason, "prompt finish reason");
        report.assertToContain(
          prompt.text,
          "hello world",
          "prompt text reflects the mock response"
        );
        report.assertToBe(1, prompt.steps, "prompt steps");
        report.assertToBe(1, prompt.events, "prompt events count");
        report.assertToEqual(
          ["s1"],
          fake.created,
          "prompt creates the session on demand"
        );
        report.assertToBe(
          1,
          fake.state.runTurnCalls,
          "prompt runs exactly one agent turn"
        );

        const fresh = connect(fakeRuntime().runtime);
        try {
          let early: unknown;
          try {
            await fresh.clientTransport.request("session/prompt", {
              sessionId: "s2",
              prompt: "too soon",
            });
          } catch (error) {
            early = error;
          }
          report.assertToBe(
            true,
            early instanceof JsonRpcResponseError,
            "prompt before initialize rejects with a JSON-RPC response error"
          );
          report.assertToBe(
            SDK_RPC_ERRORS.invalidRequest,
            (early as JsonRpcResponseError)?.jsonRpcCode,
            "prompt before initialize carries JSON-RPC -32600"
          );
        } finally {
          fresh.close();
        }
      } finally {
        link.close();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId: "s1" },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2b - a mismatched major version over the wire rejects with JSON-RPC code -32010",
    async () => {
      const report = newReport();
      const link = connect(fakeRuntime().runtime);
      try {
        let failure: unknown;
        try {
          await link.clientTransport.request("initialize", {
            protocolVersion: "2.0.0",
          });
        } catch (error) {
          failure = error;
        }
        report.assertToBe(
          true,
          failure instanceof JsonRpcResponseError,
          "wire-level version mismatch rejects with JsonRpcResponseError"
        );
        report.assertToBe(
          SDK_RPC_ERRORS.versionMismatch,
          (failure as JsonRpcResponseError)?.jsonRpcCode,
          "wire-level version mismatch carries -32010"
        );
        report.assertToContain(
          (failure as Error)?.message ?? "",
          "mismatch",
          "wire-level mismatch message explains the rejection"
        );
      } finally {
        link.close();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { protocolVersion: SDK_PROTOCOL_VERSION },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4a - shutdown stops session.event notifications and closes the runtime exactly once",
    async () => {
      const report = newReport();
      const fake = fakeRuntime();
      const input = new PassThrough();
      const output = new PassThrough();
      const reader = attachFrameReader(output);
      const exits: number[] = [];
      const handle = await serveSdkStdio({
        input,
        output,
        runtime: fake.runtime,
        exit: (code: number) => exits.push(code),
        serverInfo: { name: SDK_SERVER_NAME },
      });
      try {
        input.write(`${frame("i1", "initialize", {})}\n`);
        await waitFor(
          () => reader.frames.some((item) => item.id === "i1"),
          "initialize response"
        );

        await fake.bus.dispatch(SESSION_EVENT_CHANNEL, sessionEvent("s1"));
        await waitFor(
          () =>
            reader.frames.some(
              (item) => item.method === "session.event" && item.id === undefined
            ),
          "session.event notification before shutdown"
        );
        report.assertToBe(
          1,
          reader.frames.filter((item) => item.method === "session.event")
            .length,
          "one notification before shutdown"
        );

        input.write(`${frame("sh1", "shutdown", {})}\n`);
        await waitFor(
          () => reader.frames.some((item) => item.id === "sh1"),
          "shutdown response"
        );
        await handle.done;
        const afterShutdown = reader.frames.length;

        report.assertToEqual([0], exits, "exit is called once with code 0");
        report.assertToBe(
          1,
          fake.state.closeCount,
          "runtime is closed exactly once"
        );

        await fake.bus.dispatch(SESSION_EVENT_CHANNEL, sessionEvent("s1"));
        await sleep(25);
        report.assertToBe(
          afterShutdown,
          reader.frames.length,
          "no session.event frames arrive after shutdown"
        );

        await handle.shutdown();
        report.assertToEqual(
          [0],
          exits,
          "shutdown is idempotent for the exit callback"
        );
        report.assertToBe(
          1,
          fake.state.closeCount,
          "runtime is not closed a second time"
        );
      } finally {
        input.destroy();
        output.destroy();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { exitCodes: exits, closeCount: fake.state.closeCount },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4b - pending requests reject with TransportClosedError when the transport input closes",
    async () => {
      const report = newReport();
      const fake = fakeRuntime({ hang: true });
      const link = connect(fake.runtime);
      try {
        await link.clientTransport.request("initialize", {});
        const pending = link.clientTransport.request("session/prompt", {
          sessionId: "s1",
          prompt: "never resolves",
        });
        await sleep(20);

        link.serverToClient.end();
        let failure: unknown;
        try {
          await pending;
        } catch (error) {
          failure = error;
        }
        report.assertToBe(
          true,
          failure instanceof TransportClosedError,
          "pending request rejects with TransportClosedError"
        );
        report.assertToContain(
          (failure as Error)?.message ?? "",
          "closed",
          "pending request rejection names the closed transport"
        );
      } finally {
        link.close();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { pendingRejected: true },
      });
    }
  );
});
