/**
 * @module harness/tests/integration/server/session-updates.test
 * @summary The conversation on the updates entry and the text so far in the history
 * route, against the real server: a step paused between pieces, the present state,
 * the refusal of an unknown conversation, cancel, failure and a fall to another provider.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { AgentLoopService, LlmServiceLike } from "../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../src/backend/core/events/EventBus";
import { LLM_STREAM_CHANNEL } from "../../../src/backend/core/llm/constants";
import { type LlmRequest, type LlmResponse } from "../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { LlmRoutingService } from "../../../src/backend/core/ai/routing/LlmRoutingService";
import { attachPartial, buildHistoryPage } from "../../../src/backend/server/events/frames";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { Tool, type ToolOutput } from "../../../src/backend/core/tools/Tool";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { SESSION_UPDATES } from "../../../src/shared/session/info";
import { CONNECTION_TYPE, updateTopic } from "../../../src/shared/updates";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, postJson, request, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const TOKEN = "session-updates-token";
const bearer = { authorization: `Bearer ${TOKEN}` };
const root = mkdtempSync(join(tmpdir(), "harness-session-updates-"));
const ENV: Record<string, string> = {
  HARNESS__AUTH__TOKEN: TOKEN,
  HARNESS__HOME: join(root, "home"),
  HARNESS__LLM__PROVIDER: "mock",
  HARNESS__GUARD: "auto",
  HARNESS__TOOLS__WORKSPACE_ROOT: root,
};
const previous = Object.keys(ENV).map((name) => [name, process.env[name]] as const);

function deferred<T = void>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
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

interface ScriptPart {
  text?: string;
  toolCalls?: Array<{ id: string; name: string; arguments: string }>;
  wait?: Promise<unknown>;
}

interface LlmStep {
  parts?: ScriptPart[];
  gate?: Promise<unknown>;
  fail?: Error;
  finishReason?: string;
}

const steps: LlmStep[] = [];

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
  if (step.gate) await abortable(step.gate, options?.signal);
  if (step.fail) throw step.fail;
  if (options?.signal?.aborted) throw new Error("aborted");
  yield openAiFrame({}, step.finishReason ?? "stop");
  yield JSON.stringify({
    id: "mock",
    model: "mock-model",
    choices: [],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  });
  yield "[DONE]";
}

class UpdatesEchoTool extends Tool {
  override readonly name = "updates_echo";
  override readonly description = "Echoes its text argument";
  override readonly parameters = {
    type: "object",
    properties: { text: { type: "string" } },
  };

  override async execute(args: Record<string, any>): Promise<ToolOutput> {
    return { content: `echo:${String(args["text"] ?? "")}` };
  }
}

let server: HarnessServer;
let baseUrl = "";
let llm: MockLlmService;
let agents: AgentLoopService;
let bus: EventBus;
let disposeEcho: (() => void) | undefined;
let originalStream: MockLlmService["mockClient"]["stream"] | undefined;
const pieces: Array<{ stepId: string; piece: number }> = [];
let stopPieces: (() => void) | undefined;

beforeAll(async () => {
  Object.assign(process.env, ENV);
  server = await bootHarness({
    persistence: { adapter: "fs", alias: "session-updates", root: join(root, "data") } as never,
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [],
  });
  baseUrl = serverUrl(server);
  llm = Service.get<MockLlmService>("harness-llm-mock");
  agents = Service.get<AgentLoopService>("harness-agents");
  bus = Service.get<EventBus>("harness-event-bus");
  disposeEcho = Service.get<ToolRegistry>("harness-tools").register(new UpdatesEchoTool());
  originalStream = llm.mockClient.stream;
  llm.mockClient.stream = (body, options) =>
    scriptedStream(originalStream!.bind(llm.mockClient), body, options);
});

afterEach(() => {
  steps.length = 0;
  pieces.length = 0;
  stopPieces?.();
  stopPieces = undefined;
});

afterAll(async () => {
  disposeEcho?.();
  if (llm && originalStream) llm.mockClient.stream = originalStream;
  await server?.close();
  resetHarnessProcessState();
  await removeDir(root);
  for (const [name, value] of previous) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
});

async function createSession(title: string): Promise<string> {
  const created = await postJson<{ sessionId?: string; session?: { sessionId: string } }>(
    `${baseUrl}/sessions`,
    { title },
    bearer
  );
  expect(created.status).toBe(201);
  return created.body.sessionId ?? created.body.session!.sessionId;
}

function historyOf(sessionId: string, query = "", headers: Record<string, string> = bearer) {
  return request<{
    records: Array<{ seq: number; type: string; payload: Record<string, any> }>;
    hasMore: boolean;
    cursor: number;
    partial?: { stepId: string; startSeq: number; pieces: number; blocks: Array<{ type: string; text: string }> };
  }>(`${baseUrl}/sessions/${sessionId}/history${query}`, { headers });
}

async function send(sessionId: string, content: string): Promise<void> {
  const sent = await postJson(`${baseUrl}/sessions/${sessionId}/messages`, { content }, bearer);
  expect(sent.status).toBe(201);
}

function spyPieces(): void {
  const subscription = bus.observable<any>(LLM_STREAM_CHANNEL).subscribe((payload) => {
    if (typeof payload.piece !== "number") return;
    pieces.push({ stepId: payload.stepId, piece: payload.piece });
  });
  stopPieces = () => subscription.unsubscribe();
}

describe("C42 the text so far in the history route", () => {
  it("C42 the last page carries partial while a step writes; none with hasMore, after the message, after a cancel, after a failure, or for a step that began after the page", async () => {
    spyPieces();
    const sessionId = await createSession("partial");
    const gateOne = deferred();
    const gateTwo = deferred();
    steps.push({
      parts: [{ text: "Hel" }, { wait: gateOne.promise }, { text: "lo" }],
      gate: gateTwo.promise,
    });

    await send(sessionId, "write it");
    let first: Awaited<ReturnType<typeof historyOf>> | undefined;
    await waitFor(
      async () => {
        const answer = await historyOf(sessionId);
        first = answer;
        return answer.body.partial;
      },
      (partial) => Boolean(partial),
      15_000,
      25
    );
    const partial = first!.body.partial!;
    expect(partial.blocks).toEqual([{ type: "text", text: "Hel" }]);
    expect(partial.pieces).toBeGreaterThanOrEqual(1);
    expect(pieces.at(-1)?.piece).toBe(partial.pieces);
    expect(partial.stepId).toMatch(/:0$/);
    expect(partial.startSeq).toBe(
      first!.body.records.find((event) => event.type === "step/start")?.seq
    );

    const shorter = await historyOf(sessionId, "?limit=1");
    expect(shorter.body.hasMore).toBe(true);
    expect(shorter.body.partial).toBeUndefined();

    gateOne.resolve();
    await waitFor(
      async () => (await historyOf(sessionId)).body.partial,
      (current) => current?.blocks.map((block) => block.text).join("") === "Hello",
      15_000,
      25
    );
    const grown = (await historyOf(sessionId)).body.partial!;
    expect(grown.pieces).toBe(pieces.at(-1)?.piece);
    expect(grown.pieces).toBeGreaterThan(partial.pieces);

    gateTwo.resolve();
    await waitFor(
      async () => (await historyOf(sessionId)).body.records.some((event) => event.type === "assistant/message"),
      (seen) => seen,
      15_000,
      25
    );
    const answered = await historyOf(sessionId);
    expect(answered.body.partial).toBeUndefined();

    // Cancel: a turn paused while writing leaves no partial.
    const cancelledId = await createSession("cancelled");
    const never = deferred();
    steps.push({ parts: [{ text: "half" }], gate: never.promise });
    await send(cancelledId, "stop me");
    await waitFor(
      async () => (await historyOf(cancelledId)).body.partial,
      (current) => current?.blocks[0]?.text === "half",
      15_000,
      25
    );
    const cancelled = await postJson(
      `${baseUrl}/sessions/${cancelledId}/turns/current/cancel`,
      {},
      bearer
    );
    expect(cancelled.status).toBeLessThan(300);
    await waitFor(
      async () => (await historyOf(cancelledId)).body.records.some((event) => event.type === "turn/end"),
      (seen) => seen,
      15_000,
      25
    );
    expect((await historyOf(cancelledId)).body.partial).toBeUndefined();

    // Failure: a provider that fails after writing leaves no partial.
    const failedId = await createSession("failed");
    const gateFail = deferred();
    steps.push({ parts: [{ text: "before" }], gate: gateFail.promise, fail: new Error("provider down") });
    await send(failedId, "fail me");
    await waitFor(
      async () => (await historyOf(failedId)).body.partial,
      (current) => current?.blocks[0]?.text === "before",
      15_000,
      25
    );
    gateFail.resolve();
    await waitFor(
      async () => (await historyOf(failedId)).body.records.some((event) => event.type === "turn/end"),
      (seen) => seen,
      15_000,
      25
    );
    expect((await historyOf(failedId)).body.partial).toBeUndefined();

    // A step that began after the log read: the pure function refuses it.
    const page = buildHistoryPage(
      "plain",
      [{ id: "plain:0", sessionId: "plain", seq: 0, type: "step/start", payload: { stepId: "t:0" }, ts: 1 } as never],
      -1,
      100
    );
    expect(
      attachPartial(page, [{ id: "plain:0", sessionId: "plain", seq: 0, type: "step/start", payload: { stepId: "t:0" }, ts: 1 } as never], {
        stepId: "t:1",
        startSeq: 1,
        pieces: 1,
        blocks: [{ type: "text", text: "later" }],
      })
    ).toEqual(page);
    expect(
      attachPartial(page, [{ id: "plain:0", sessionId: "plain", seq: 0, type: "step/start", payload: { stepId: "t:0" }, ts: 1 } as never], {
        stepId: "t:0",
        startSeq: 0,
        pieces: 1,
        blocks: [{ type: "text", text: "now" }],
      }).partial
    ).toEqual({ stepId: "t:0", startSeq: 0, pieces: 1, blocks: [{ type: "text", text: "now" }] });
  });

  it("C42 answers 400 for a bad cursor, 401 without the token and 404 for an unknown conversation", async () => {
    const sessionId = await createSession("codes");
    expect((await historyOf(sessionId, "?after=not-a-number")).status).toBe(400);
    expect((await historyOf(sessionId, "", {})).status).toBe(401);
    expect((await historyOf(`unknown-${randomUUID()}`)).status).toBe(404);
  });

  it("C42 after a fall to another provider the partial carries only the present text and the numbers go on", async () => {
    spyPieces();
    const sessionId = await createSession("fallback");
    const primaryModel = "primary-model";
    const routing = Service.get<LlmRoutingService>("harness-ai-routing");
    routing.setGlobalPolicy({
      cheap: { provider: "cheap-provider", model: "cheap-model" },
      fallback: { provider: "fallback-provider", model: "fallback-model" },
    });
    const gate = deferred();
    const attempts: string[] = [];
    const response = (text: string): LlmResponse =>
      ({
        message: { id: `assistant-${randomUUID()}`, role: "assistant", content: text },
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        finishReason: "stop",
        logprobs: [],
      }) as LlmResponse;
    const llmLike: LlmServiceLike = {
      modelName: primaryModel,
      async stream(request: LlmRequest, onChunk) {
        attempts.push(request.model);
        if (request.model === primaryModel) {
          await onChunk({ type: "text-delta", text: "lost " });
          await onChunk({ type: "text-delta", text: "text" });
          throw new Error("429 rate limit exceeded");
        }
        await onChunk({ type: "text-delta", text: "kept" });
        await gate.promise;
        return response("kept");
      },
    };
    try {
      const turning = agents.runTurn(sessionId, "hello", {
        llm: llmLike,
        model: { provider: "custom", model: primaryModel },
      });
      await waitFor(
        async () => (await historyOf(sessionId)).body.partial,
        (current) => current?.blocks[0]?.text === "kept",
        15_000,
        25
      );
      const partial = (await historyOf(sessionId)).body.partial!;
      expect(partial.blocks).toEqual([{ type: "text", text: "kept" }]);
      expect(partial.pieces).toBe(3);
      expect(attempts).toEqual([primaryModel, "cheap-model"]);
      expect(pieces.map((entry) => entry.piece)).toEqual([1, 2, 3]);
      gate.resolve();
      await turning;
      expect((await historyOf(sessionId)).body.partial).toBeUndefined();
    } finally {
      routing.setGlobalPolicy({});
    }
  });
});

describe.each([CONNECTION_TYPE.SSE, CONNECTION_TYPE.WEBSOCKET])(
  "session updates %s",
  (type) => {
    it("C40 a page receives each session/event once in order and llm/stream with piece from 1 in each step; nothing of another conversation", async () => {
      const followed = await createSession("followed");
      const other = await createSession("other");
      const adapter = new ConnectionAdapter(type, { baseUrl, token: () => TOKEN });
      const callbacks: unknown[] = [];
      const got: Array<{ channel: string; data: any }> = [];
      const stop = adapter.item(SESSION_UPDATES, followed, (piece) => {
        callbacks.push(piece);
        if (piece !== undefined && piece !== null) got.push(piece as { channel: string; data: any });
      });
      try {
        await waitFor(async () => callbacks.length, (count) => count >= 1, 10_000, 20);
        steps.push({
          parts: [
            { text: "one " },
            { text: "two" },
            {
              toolCalls: [
                {
                  id: "call-updates",
                  name: "updates_echo",
                  arguments: JSON.stringify({ text: "hi" }),
                },
              ],
            },
          ],
          finishReason: "tool_calls",
        });
        steps.push({ parts: [{ text: "three " }, { text: "four" }], finishReason: "stop" });
        await send(followed, "answer in two steps");
        await waitFor(
          async () => (await historyOf(followed)).body.records.some((event) => event.type === "turn/end"),
          (seen) => seen,
          20_000,
          25
        );
        await waitFor(
          async () => got.filter((entry) => entry.channel === "llm/stream").length,
          (count) => count >= 2,
          20_000,
          25
        );
        const history = await waitFor(
          async () => ({
            records: (await historyOf(followed)).body.records,
            seqs: got.filter((entry) => entry.channel === "session/event").map((entry) => entry.data.seq),
          }),
          ({ records, seqs }) =>
            seqs.length === records.length && seqs.every((seq, index) => seq === records[index].seq),
          20_000,
          25
        );
        expect(got.every((entry) => entry.channel === "session/event" || entry.channel === "llm/stream")).toBe(true);
        const durable = got.filter((entry) => entry.channel === "session/event");
        expect(durable.every((entry) => entry.data.sessionId === followed)).toBe(true);
        expect(durable.map((entry) => entry.data.seq)).toEqual(history.records.map((event) => event.seq));
        const streams = got.filter((entry) => entry.channel === "llm/stream");
        expect(streams.every((entry) => entry.data.sessionId === followed)).toBe(true);
        const byStep = new Map<string, Array<{ piece: number; chunk: any }>>();
        for (const entry of streams) {
          const stepId = String(entry.data.stepId);
          const list = byStep.get(stepId) ?? [];
          list.push({ piece: entry.data.piece, chunk: entry.data.chunk });
          byStep.set(stepId, list);
        }
        const stepIds = [...byStep.keys()].sort();
        expect(stepIds.map((stepId) => stepId.slice(stepId.lastIndexOf(":")))).toEqual([":0", ":1"]);
        for (const [, list] of byStep) {
          expect(list.map((entry) => entry.piece)).toEqual(
            Array.from({ length: list.length }, (_, index) => index + 1)
          );
        }
        const texts = (stepId: string) =>
          (byStep.get(stepId) ?? [])
            .map((entry) => entry.chunk)
            .filter((chunk) => chunk?.type === "text-delta")
            .map((chunk) => chunk.text);
        expect(texts(stepIds[0])).toEqual(["one ", "two"]);
        expect(texts(stepIds[1])).toEqual(["three ", "four"]);

        const beforeOther = got.length;
        steps.push({ parts: [{ text: "elsewhere" }], finishReason: "stop" });
        await send(other, "another conversation");
        await waitFor(
          async () => (await historyOf(other)).body.records.some((event) => event.type === "turn/end"),
          (seen) => seen,
          20_000,
          25
        );
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect(got.length).toBe(beforeOther);
      } finally {
        stop();
      }
    });

    it("C41 an unknown conversation is refused and nothing is opened", async () => {
      const unknown = `unknown-${randomUUID()}`;
      const topic = `${updateTopic(SESSION_UPDATES, unknown)}.*`;
      const answer = await postJson<{ topics?: string[] }>(
        `${baseUrl}/updates/subscribe`,
        { topics: [topic] },
        bearer
      );
      expect([answer.status, answer.body.topics]).toEqual([201, []]);
      await postJson(`${baseUrl}/updates/unsubscribe`, {}, bearer);
      const adapter = new ConnectionAdapter(type, { baseUrl, token: () => TOKEN });
      const callbacks: unknown[] = [];
      const stop = adapter.item(SESSION_UPDATES, unknown, (piece) => callbacks.push(piece));
      try {
        await new Promise((resolve) => setTimeout(resolve, 600));
        expect(callbacks).toEqual([]);
      } finally {
        stop();
      }
    });
  }
);
