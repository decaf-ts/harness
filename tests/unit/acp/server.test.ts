import "reflect-metadata";
import { PassThrough } from "node:stream";
import { itReportsOnFailure } from "@decaf-ts/for-testing";
import {
  installReporter,
  newReport,
  submitReport,
} from "../core/tools/support";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import type { LlmStreamChunk } from "../../../src/backend/core/llm/LlmService";
import type { HarnessSdkRuntime } from "../../../src/backend/sdk/server";
import {
  JsonRpcLineTransport,
  JsonRpcResponseError,
  SDK_RPC_ERRORS,
} from "../../../src/backend/sdk/protocol";
import {
  ACP_PROTOCOL_VERSION,
  ACP_RPC_ERRORS,
  ACP_SERVER_NAME,
  type AcpSessionUpdateNotification,
} from "../../../src/backend/acp/protocol";
import { AcpJsonRpcServer } from "../../../src/backend/acp/server";
import { describe } from "vitest";

interface Frame {
  jsonrpc?: string;
  id?: string | number;
  method?: string;
  params?: Record<string, unknown>;
  result?: Record<string, any>;
  error?: { code: number; message: string };
}

interface Notification {
  method: string;
  params: Record<string, any>;
}

interface FakeState {
  closeCount: number;
  runTurnCalls: number;
  finishReason: string;
  selected: Array<{ provider?: string; model?: string }>;
  cancelledTurns: Array<{ sessionId: string; reason: unknown }>;
  pausedGoals: Array<{
    sessionId: string;
    ref: { id: string; revision: number };
  }>;
}

interface FakeRuntime {
  runtime: HarnessSdkRuntime;
  state: FakeState;
  created: string[];
  known: Set<string>;
  prompts: Array<{ sessionId: string; prompt: string }>;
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

function fakeRuntime(): FakeRuntime {
  const known = new Set<string>();
  const created: string[] = [];
  const prompts: Array<{ sessionId: string; prompt: string }> = [];
  const state: FakeState = {
    closeCount: 0,
    runTurnCalls: 0,
    finishReason: "stop",
    selected: [],
    cancelledTurns: [],
    pausedGoals: [],
  };

  const runtime = {
    sessions: {
      async getSession(sessionId: string) {
        if (!known.has(sessionId)) {
          throw new Error(`Session "${sessionId}" was not found`);
        }
        return { id: sessionId };
      },
      async createSession(data: { sessionId: string; title?: string }) {
        known.add(data.sessionId);
        created.push(data.sessionId);
        return { ...data };
      },
      cancelRunningTurns(sessionId: string, reason?: unknown) {
        state.cancelledTurns.push({ sessionId, reason });
        return 1;
      },
    },
    goals: {
      async get() {
        return { id: "goal-1", revision: 2, phase: "active" };
      },
      async pause(sessionId: string, ref: { id: string; revision: number }) {
        state.pausedGoals.push({ sessionId, ref });
        return {};
      },
    },
    agents: {
      async runTurn(
        sessionId: string,
        prompt: string,
        options: { onChunk?: (chunk: LlmStreamChunk) => void } = {}
      ) {
        state.runTurnCalls += 1;
        prompts.push({ sessionId, prompt });
        options.onChunk?.({ type: "reasoning-delta", text: "planning" });
        options.onChunk?.({ type: "text-delta", text: "Mock response: " });
        options.onChunk?.({ type: "text-delta", text: prompt });
        return {
          turnId: "turn-1",
          finishReason: state.finishReason,
          cancelled: false,
          response: {
            message: {
              role: "assistant",
              content: `Mock response: ${prompt}`,
            },
          },
          steps: 1,
          events: [],
        };
      },
    },
    bus: new EventBus(),
    async selectModel(provider?: string, model?: string) {
      state.selected.push({ provider, model });
    },
    async close() {
      state.closeCount += 1;
    },
  } as unknown as HarnessSdkRuntime;

  return { runtime, state, created, known, prompts };
}

interface Link {
  server: AcpJsonRpcServer;
  serverTransport: JsonRpcLineTransport;
  clientTransport: JsonRpcLineTransport;
  clientToServer: PassThrough;
  serverToClient: PassThrough;
  rawFrames: Frame[];
  notifications: Notification[];
  close: () => void;
}

function connect(runtime: HarnessSdkRuntime): Link {
  const clientToServer = new PassThrough();
  const serverToClient = new PassThrough();
  const rawFrames: Frame[] = [];
  let rawBuffer = "";
  serverToClient.on("data", (chunk: Buffer | string) => {
    rawBuffer += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    for (;;) {
      const newline = rawBuffer.indexOf("\n");
      if (newline < 0) break;
      const line = rawBuffer.slice(0, newline).trim();
      rawBuffer = rawBuffer.slice(newline + 1);
      if (!line) continue;
      rawFrames.push(JSON.parse(line) as Frame);
    }
  });

  const serverTransport = new JsonRpcLineTransport(
    clientToServer,
    serverToClient
  );
  const server = new AcpJsonRpcServer(serverTransport, runtime);
  serverTransport.onRequest((method, params) =>
    server.handleRequest(method, params)
  );
  serverTransport.onNotification((method, params) => {
    server.handleNotification(method, params);
  });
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
    rawFrames,
    notifications,
    close: () => {
      clientTransport.close();
      serverTransport.close();
      clientToServer.destroy();
      serverToClient.destroy();
    },
  };
}

describe("ACP JSON-RPC server protocol (unit)", () => {
  const reporter = installReporter("unit-acp-server");

  void itReportsOnFailure(
    "STEP 1 - initialize returns protocolVersion 1, the ACP agent identity, capabilities and authMethods in a JSON-RPC 2.0 frame",
    async () => {
      const report = newReport();
      const link = connect(fakeRuntime().runtime);
      try {
        const init = (await link.clientTransport.request("initialize", {
          protocolVersion: 1,
        })) as Record<string, any>;

        report.assertToBe(
          ACP_PROTOCOL_VERSION,
          init.protocolVersion,
          "initialize negotiates ACP protocol version 1"
        );
        report.assertToBe(
          ACP_SERVER_NAME,
          init.agentInfo?.name,
          "initialize reports the decaf-harness-acp agent name"
        );
        report.assertToBe(
          "string",
          typeof init.agentInfo?.version,
          "initialize reports an agent version string"
        );
        report.assertToBe(
          "object",
          typeof init.agentCapabilities,
          "initialize reports an agentCapabilities object"
        );
        report.assertToBe(
          "object",
          typeof init.agentCapabilities?.mcpCapabilities,
          "agentCapabilities carries mcpCapabilities"
        );
        report.assertToBe(
          true,
          Array.isArray(init.authMethods),
          "initialize reports an authMethods array"
        );

        await waitFor(
          () => link.rawFrames.some((item) => item.result?.protocolVersion === 1),
          "initialize response frame"
        );
        const raw = link.rawFrames.find(
          (item) => item.result?.protocolVersion === 1
        ) as Frame;
        report.assertToBe(
          "2.0",
          raw.jsonrpc,
          "raw response frame declares JSON-RPC 2.0"
        );
        report.assertToBeDefined(raw.id, "raw response frame carries an id");
        report.assertToBeDefined(
          raw.result,
          "raw response frame carries a result"
        );
        report.assertToBe(
          undefined,
          raw.error,
          "raw response frame carries no error"
        );
      } finally {
        link.close();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { protocolVersion: ACP_PROTOCOL_VERSION },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 2 - session/new returns a sessionId and session/prompt returns end_turn while streaming session/update agent_message_chunk frames",
    async () => {
      const report = newReport();
      const fake = fakeRuntime();
      const link = connect(fake.runtime);
      try {
        await link.clientTransport.request("initialize", {
          protocolVersion: 1,
        });

        const session = (await link.clientTransport.request("session/new", {
          cwd: process.cwd(),
          mcpServers: [],
        })) as Record<string, any>;
        report.assertToBe(
          "string",
          typeof session.sessionId,
          "session/new returns a string sessionId"
        );
        report.assertToBe(
          true,
          session.sessionId.length > 0,
          "session/new returns a non-empty sessionId"
        );
        report.assertToEqual(
          [session.sessionId],
          fake.created,
          "session/new creates the runtime session with the returned id"
        );

        const prompt = (await link.clientTransport.request("session/prompt", {
          sessionId: session.sessionId,
          prompt: [{ type: "text", text: "hello acp" }],
        })) as Record<string, any>;
        report.assertToBe(
          "end_turn",
          prompt.stopReason,
          "session/prompt returns stopReason end_turn"
        );
        report.assertToBe(
          1,
          fake.state.runTurnCalls,
          "session/prompt runs exactly one agent turn"
        );
        report.assertToEqual(
          [{ sessionId: session.sessionId, prompt: "hello acp" }],
          fake.prompts,
          "session/prompt forwards the joined prompt text to the runtime"
        );

        await waitFor(
          () =>
            link.notifications.some(
              (item) => item.method === "session/update"
            ),
          "session/update notification"
        );
        const updates = link.notifications.filter(
          (item): item is Notification & {
            params: AcpSessionUpdateNotification;
          } => item.method === "session/update"
        );
        const messageChunks = updates.filter(
          (item) =>
            item.params.update?.sessionUpdate === "agent_message_chunk"
        );
        report.assertToBe(
          true,
          messageChunks.length >= 1,
          "at least one session/update agent_message_chunk frame is emitted"
        );
        report.assertToBe(
          session.sessionId,
          messageChunks[0].params.sessionId,
          "session/update notification carries the session id"
        );
        report.assertToBe(
          "text",
          (messageChunks[0].params.update.content as Record<string, unknown>)
            ?.type,
          "agent_message_chunk content is a text block"
        );
        const streamed = messageChunks
          .map(
            (item) =>
              (item.params.update.content as Record<string, unknown>)
                ?.text as string
          )
          .join("");
        report.assertToBe(
          true,
          streamed.length > 0,
          "agent_message_chunk frames carry non-empty text"
        );
        report.assertToContain(
          streamed,
          "hello acp",
          "the streamed agent message reflects the prompt"
        );
        report.assertToBe(
          true,
          updates.some(
            (item) =>
              item.params.update?.sessionUpdate === "agent_thought_chunk"
          ),
          "reasoning deltas are forwarded as agent_thought_chunk frames"
        );
      } finally {
        link.close();
      }
      await submitReport(reporter, report, {
        status: 200,
        data: { sessionId: "acp-unit" },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 3 - JSON-RPC errors: prompt before initialize is -32600, unknown method is -32601, missing session params are -32602",
    async () => {
      const report = newReport();

      const early = connect(fakeRuntime().runtime);
      try {
        let failure: unknown;
        try {
          await early.clientTransport.request("session/prompt", {
            sessionId: "s1",
            prompt: [{ type: "text", text: "too soon" }],
          });
        } catch (error) {
          failure = error;
        }
        report.assertToBe(
          true,
          failure instanceof JsonRpcResponseError,
          "prompt before initialize rejects with a JSON-RPC response error"
        );
        report.assertToBe(
          SDK_RPC_ERRORS.invalidRequest,
          (failure as JsonRpcResponseError)?.jsonRpcCode,
          "prompt before initialize carries JSON-RPC -32600"
        );
      } finally {
        early.close();
      }

      const link = connect(fakeRuntime().runtime);
      try {
        await link.clientTransport.request("initialize", {
          protocolVersion: 1,
        });

        let unknown: unknown;
        try {
          await link.clientTransport.request("does/not/exist", {});
        } catch (error) {
          unknown = error;
        }
        report.assertToBe(
          true,
          unknown instanceof JsonRpcResponseError,
          "unknown method rejects with a JSON-RPC response error"
        );
        report.assertToBe(
          SDK_RPC_ERRORS.methodNotFound,
          (unknown as JsonRpcResponseError)?.jsonRpcCode,
          "unknown method carries JSON-RPC -32601"
        );

        let noSessionId: unknown;
        try {
          await link.clientTransport.request("session/prompt", {
            prompt: [{ type: "text", text: "no session id" }],
          });
        } catch (error) {
          noSessionId = error;
        }
        report.assertToBe(
          true,
          noSessionId instanceof JsonRpcResponseError,
          "session/prompt without a sessionId rejects with a JSON-RPC response error"
        );
        report.assertToBe(
          ACP_RPC_ERRORS.invalidParams,
          (noSessionId as JsonRpcResponseError)?.jsonRpcCode,
          "session/prompt without a sessionId carries JSON-RPC -32602"
        );

        let unknownSession: unknown;
        try {
          await link.clientTransport.request("session/prompt", {
            sessionId: "not-a-real-session",
            prompt: [{ type: "text", text: "ghost" }],
          });
        } catch (error) {
          unknownSession = error;
        }
        report.assertToBe(
          true,
          unknownSession instanceof JsonRpcResponseError,
          "session/prompt for an unknown session rejects with a JSON-RPC response error"
        );
        report.assertToBe(
          ACP_RPC_ERRORS.invalidParams,
          (unknownSession as JsonRpcResponseError)?.jsonRpcCode,
          "session/prompt for an unknown session carries JSON-RPC -32602"
        );
      } finally {
        link.close();
      }

      await submitReport(reporter, report, {
        status: 200,
        data: { errors: "invalidRequest/methodNotFound/invalidParams" },
      });
    }
  );

  void itReportsOnFailure(
    "STEP 4 - session/cancel and session/close stop the running turns and pause the active goal",
    async () => {
      const report = newReport();
      const fake = fakeRuntime();
      const link = connect(fake.runtime);
      try {
        await link.clientTransport.request("initialize", {
          protocolVersion: 1,
        });
        const session = (await link.clientTransport.request("session/new", {
          cwd: process.cwd(),
          mcpServers: [],
        })) as Record<string, any>;
        const sessionId = session.sessionId as string;

        await link.clientTransport.request("session/cancel", { sessionId });
        report.assertToBe(
          1,
          fake.state.cancelledTurns.length,
          "cancel stops the running turns"
        );
        report.assertToBe(
          sessionId,
          fake.state.cancelledTurns[0]?.sessionId,
          "cancel targets the session"
        );
        report.assertToEqual(
          [{ sessionId, ref: { id: "goal-1", revision: 2 } }],
          fake.state.pausedGoals,
          "cancel pauses the active goal"
        );

        await link.clientTransport.request("session/close", { sessionId });
        report.assertToBe(
          2,
          fake.state.cancelledTurns.length,
          "close stops the running turns"
        );
        report.assertToEqual(
          [
            { sessionId, ref: { id: "goal-1", revision: 2 } },
            { sessionId, ref: { id: "goal-1", revision: 2 } },
          ],
          fake.state.pausedGoals,
          "close pauses the active goal"
        );
      } finally {
        link.close();
      }
      await submitReport(reporter, report, { status: 200, data: { ok: true } });
    }
  );

  void itReportsOnFailure(
    "STEP 5 - a prompt cut by the step limit reports max_turn_requests",
    async () => {
      const report = newReport();
      const fake = fakeRuntime();
      fake.state.finishReason = "max-steps";
      const link = connect(fake.runtime);
      try {
        await link.clientTransport.request("initialize", {
          protocolVersion: 1,
        });
        const session = (await link.clientTransport.request("session/new", {
          cwd: process.cwd(),
          mcpServers: [],
        })) as Record<string, any>;
        const prompt = (await link.clientTransport.request("session/prompt", {
          sessionId: session.sessionId,
          prompt: [{ type: "text", text: "keep going" }],
        })) as Record<string, any>;
        report.assertToBe(
          "max_turn_requests",
          prompt.stopReason,
          "step limit maps to the ACP max_turn_requests stop reason"
        );
      } finally {
        link.close();
      }
      await submitReport(reporter, report, { status: 200, data: { ok: true } });
    }
  );
});
