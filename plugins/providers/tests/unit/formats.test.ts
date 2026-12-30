import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { Adapter } from "@decaf-ts/core";
import { AgentLoopService } from "../../../../src/backend/core/agent/AgentLoopService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import {
  LatestReminderService,
  LATEST_REMINDER_REQUEST_CHANNEL,
  registerLatestReminderEventType,
} from "../../../../src/backend/core/context/latest-reminder";
import * as core from "../../../../src/backend/core/llm/public";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { TokenMeterService } from "../../../../src/backend/core/llm/TokenMeterService";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { Tool, type ToolOutput } from "../../../../src/backend/core/tools/Tool";
import { ToolRegistry } from "../../../../src/backend/core/tools/ToolRegistry";
import { SystemPromptService } from "../../../../src/backend/core/prompt/SystemPromptService";
import { InteractionService } from "../../../../src/backend/core/interaction/InteractionService";
import { AskUserQuestionTool } from "../../../../src/backend/core/interaction/tools";
import { registerInteractionEventTypes } from "../../../../src/backend/core/events/interaction-events";
import { waitFor } from "../../../../tests/unit/core/tools/support";
import { createSdkAdapter } from "../../src/backend/adapters";
import {
  listProviderModels,
  testProviderConnection,
  testProviderModel,
} from "../../src/backend/services/connection-test";
import { providerApiBase } from "../../src/shared/address";
import { answerCall, answerCut, answerHalf, answerText, answerThinking, answerWithTier, FormatServer, type Format } from "./formats-server";

const MARKER = "MARKER-FROM-THE-ENVIRONMENT";
const ENVIRONMENT = [
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "ANTHROPIC_AUTH_TOKEN",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "OPENAI_BASE_URL",
  "ANTHROPIC_BASE_URL",
];
const KEY = "key-of-the-row";

const FORMATS: Array<{
  format: Format;
  model: string;
  typed: string[];
  path: string;
  header: [string, string];
  fast: Record<string, string>;
}> = [
  {
    format: "openai-responses",
    model: "gpt-test",
    typed: ["/v1"],
    path: "/v1/responses",
    header: ["authorization", `Bearer ${KEY}`],
    fast: { service_tier: "priority" },
  },
  {
    format: "anthropic-messages",
    model: "claude-sonnet-4-5",
    typed: ["/api/anthropic", "/api/anthropic/v1"],
    path: "/api/anthropic/v1/messages",
    header: ["x-api-key", KEY],
    fast: { speed: "fast" },
  },
  {
    format: "google-generative-ai",
    model: "gemini-3-flash",
    typed: ["/v1beta"],
    path: "/v1beta/models/gemini-3-flash:streamGenerateContent?alt=sse",
    header: ["x-goog-api-key", KEY],
    fast: { serviceTier: "priority" },
  },
];

class PingTool extends Tool {
  override readonly name = "ping";
  override readonly description = "Returns pong";
  override readonly parameters = {
    type: "object",
    properties: { word: { type: "string" } },
  };

  override async execute(): Promise<ToolOutput> {
    return { content: "pong" };
  }
}

const saved = Object.fromEntries(ENVIRONMENT.map((name) => [name, process.env[name]]));
beforeAll(() => ENVIRONMENT.forEach((name) => (process.env[name] = MARKER)));
afterAll(() =>
  ENVIRONMENT.forEach((name) =>
    saved[name] === undefined ? delete process.env[name] : (process.env[name] = saved[name])
  )
);

describe.each(FORMATS)("$format", ({ format, model, typed, path, header, fast }) => {
  const alias = `formats-${randomUUID()}`;
  const server = new FormatServer(format);
  let sessions: SessionLogService;
  let tools: ToolRegistry;
  let selector: LlmSelector;
  let meter: TokenMeterService;
  const undo: Array<() => void> = [];

  const base = createSdkAdapter(core, format as never) as new () => any;

  /** The adapter of the protocol with the key of a row, as the selector gives it. */
  class Keyed extends base {
    resolveConfig(explicit: any): any {
      return {
        ...super.resolveConfig(explicit),
        apiKey: KEY,
        modelSettings: {
          [model]: {
            efforts: ["high", "off", "mine", "nested"],
            reasoningParameters: {
              mine: { custom_field: { budget: 7 } },
              nested: { generationConfig: { thinkingConfig: { thinkingBudget: 3 } } },
            },
          },
        },
      };
    }
  }

  /** A bare service of one address, outside the agent loop. */
  const service = async (apiKey: string | undefined, address = `${server.url}${typed[0]}`): Promise<any> => {
    const Bare = base as new () => any;
    const bare = new Bare();
    await bare.boot({ provider: "row", baseUrl: address, model, apiKey });
    return bare;
  };
  const say = (text: string): any => ({ messages: [{ id: "u", role: "user", content: text }] });

  beforeAll(async () => {
    await server.start();
    new EventBus().clear();
    sessions = new SessionLogService();
    await sessions.initialize({ adapter: "ram", alias });
    meter = new TokenMeterService();
    meter.initialize({ sessions });
    tools = new ToolRegistry();
    tools.configure({ guardMode: "auto", workspaceRoot: process.cwd(), maxConcurrent: 1 });
    undo.push(tools.register(new PingTool()));
    // The server adds a dated reminder to the request: it must not undo the signatures.
    undo.push(registerLatestReminderEventType());
    const reminder = new LatestReminderService({ sessions });
    undo.push(
      new EventBus().register(LATEST_REMINDER_REQUEST_CHANNEL, "serial", async (request: any) => {
        const message = await reminder.prepare(request.sessionId, request);
        return message ? { ...request, messages: [...request.messages, message] } : request;
      })
    );
    selector = new LlmSelector();
    undo.push(
      selector.registerProvider({
        kind: "llm-provider",
        id: "row",
        models: [model, `${model}-other`],
        fastModels: [model],
        baseUrl: `${server.url}${typed[0]}`,
        service: Keyed,
      })
    );
    await selector.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
  });

  afterAll(async () => {
    undo.forEach((dispose) => dispose());
    meter.dispose();
    Adapter.unregister(alias);
    await server.stop();
  });

  beforeEach(() => server.reset());

  const run = (sessionId: string, using = model) =>
    new AgentLoopService().runTurn(sessionId, "hello", {
      model: { provider: "row", model: using },
      systemPrompt: "You answer briefly.",
    });
  const sent = (): string => JSON.stringify(server.requests);

  it("runs a turn with a tool call, and sends the result with what the model signed", async () => {
    server.replies.push({ frames: answerCall(format) }, { frames: answerText(format, "done") });
    const { sessionId } = await sessions.createSession({ model });
    const result = await run(sessionId);

    expect(result.finishReason).toBe("stop");
    expect(server.requests.map((request) => request.url)).toEqual([path, path]);
    expect(server.requests[0].headers[header[0]]).toBe(header[1]);
    expect(sent()).not.toContain(MARKER);
    const second = JSON.stringify(server.requests[1].body);
    expect(second).toContain("pong");
    const history = await sessions.history(sessionId);
    const answers = history.filter((entry) => entry.type === "assistant/message");
    expect(answers[0].payload.message.toolCalls).toEqual([
      expect.objectContaining({ name: "ping", arguments: expect.stringContaining('"hi"') }),
    ]);
    expect(answers[0].payload.message.reasoningContent).toBe("thinking it over");
    expect(answers[0].payload.usage).toMatchObject({
      inputTokens: format === "anthropic-messages" ? 10 : 12,
      outputTokens: 7,
      cacheReadTokens: 4,
    });
    expect(answers[1].payload.message.content).toEqual([{ type: "text", text: "done" }]);
    expect(JSON.stringify(history)).not.toMatch(/SIGNED-|ENCRYPTED-REASONING|providerReplay/);

    if (format === "anthropic-messages") {
      expect(second).toContain('{"type":"thinking","thinking":"thinking it over","signature":"SIGNED-THINKING"}');
    } else if (format === "openai-responses") {
      expect(second).toContain("ENCRYPTED-REASONING");
      expect(server.requests[1].body.store).toBe(false);
      expect(server.requests[1].body.include).toContain("reasoning.encrypted_content");
    } else {
      expect(second).toContain('"thoughtSignature":"SIGNED-THOUGHT"');
    }

    expect(second).toContain("<system-reminder>");

    // The next turn still sends what was signed two requests ago.
    server.reset();
    await run(sessionId);
    expect(sent()).toMatch(/SIGNED-|ENCRYPTED-REASONING/);

    // Another model of the same provider gets neither the signature nor the reasoning.
    server.reset();
    await run(sessionId, `${model}-other`);
    expect(sent()).not.toMatch(/SIGNED-|ENCRYPTED-REASONING|thinking it over/);
  });

  it("drops the signed thinking of Anthropic once what came before it changed", async () => {
    if (format !== "anthropic-messages") return;
    server.replies.push({ frames: answerCall(format) }, { frames: answerText(format, "done") });
    const { sessionId } = await sessions.createSession({ model });
    await run(sessionId);
    const messages = await sessions.deriveMessages(sessionId);
    const bare = await service(KEY);
    const ask = async (history: typeof messages): Promise<string> => {
      server.reset();
      await bare.stream({ messages: history, tools: [new PingTool().definition()] }, () => undefined);
      return JSON.stringify(server.requests[0].body);
    };
    const compacted = messages.map((message) =>
      message.role === "user" && message.content === "hello" ? { ...message, content: "a summary" } : message
    );
    const after = await ask(compacted);
    expect(after).not.toContain("SIGNED-THINKING");
    expect(after).toContain('"type":"tool_use"');
  });

  it("sends the fast tier in the field of its format only for a fast-capable model", async () => {
    const field = Object.keys(fast)[0];
    server.replies.push({ frames: answerWithTier(format, "fast ok", "priority") });
    const { sessionId } = await sessions.createSession({ model });
    await new AgentLoopService().runTurn(sessionId, "hello", {
      model: { provider: "row", model },
      fastMode: true,
    });
    expect(server.requests[0].body).toMatchObject(fast);
    if (format === "anthropic-messages") {
      expect(String(server.requests[0].headers["anthropic-beta"])).toContain("fast-mode-2026-02-01");
    }
    const assistant = (await sessions.history(sessionId)).find((entry) => entry.type === "assistant/message");
    expect(assistant?.payload.usage).toMatchObject({ serviceTier: "priority" });

    server.reset();
    server.replies.push({ frames: answerText(format, "ok") });
    await new AgentLoopService().runTurn(sessionId, "other", {
      model: { provider: "row", model: `${model}-other` },
      fastMode: true,
    });
    expect(server.requests[0].body).not.toHaveProperty(field);

    server.reset();
    server.replies.push({ frames: answerText(format, "ok") });
    await new AgentLoopService().runTurn(sessionId, "standard", {
      model: { provider: "row", model },
    });
    expect(server.requests[0].body).not.toHaveProperty(field);
  });

  it("sends a level as the option of the format, or as the body fields the model maps it to", async () => {
    const bare = new Keyed();
    await bare.boot({ provider: "row", baseUrl: `${server.url}${typed[0]}`, model });
    const body = async (effort: string): Promise<any> => {
      server.reset();
      await bare.stream({ ...say("hi"), reasoning: { effort } }, () => undefined);
      return server.requests[0].body;
    };
    const native = await body("high");
    if (format === "openai-responses") expect(native.reasoning).toMatchObject({ effort: "high" });
    else if (format === "anthropic-messages") expect(native.thinking).toBeDefined();
    else expect(native.generationConfig.thinkingConfig).toMatchObject({ thinkingLevel: "high" });
    expect((await body("mine")).custom_field).toEqual({ budget: 7 });
    for (const nothing of ["off", "not-a-level"]) {
      const plain = await body(nothing);
      expect(plain.reasoning).toBeUndefined();
      expect(plain.thinking).toBeUndefined();
      expect(plain.generationConfig?.thinkingConfig).toBeUndefined();
    }
  });

  it("merges a mapping into what the format already builds", async () => {
    if (format !== "google-generative-ai") return;
    const bare = new Keyed();
    await bare.boot({ provider: "row", baseUrl: `${server.url}${typed[0]}`, model });
    await bare.stream({ ...say("hi"), maxTokens: 9, reasoning: { effort: "nested" } }, () => undefined);
    expect(server.requests[0].body.generationConfig).toMatchObject({
      maxOutputTokens: 9,
      thinkingConfig: { thinkingBudget: 3 },
    });
  });

  it("keeps a reasoning item of two summaries", async () => {
    if (format !== "openai-responses") return;
    server.replies.push({ frames: answerCall(format, ["first ", "second"]) });
    const bare = await service(KEY);
    const answer = await bare.stream(say("hi"), () => undefined);
    server.reset();
    await bare.stream(
      {
        messages: [
          ...say("hi").messages,
          answer.message,
          { id: "t", role: "tool", toolCallId: "call_1", content: "pong" },
        ],
      },
      () => undefined
    );
    const items = server.requests[0].body.input.filter((item: any) => item.type === "reasoning");
    expect(items).toEqual([
      {
        type: "reasoning",
        id: "rs_1",
        encrypted_content: "ENCRYPTED-REASONING",
        summary: [
          { type: "summary_text", text: "first " },
          { type: "summary_text", text: "second" },
        ],
      },
    ]);
  });

  it("keeps the thinking of the open tool round when it is by budget", async () => {
    if (format !== "anthropic-messages") return;
    for (const [using, kept] of [
      ["claude-sonnet-4-5", true],
      ["claude-sonnet-4-6", false],
      ["glm-5", true],
    ] as const) {
      server.reset();
      server.replies.push({ frames: answerCall(format) });
      const bare = new (base as new () => any)();
      await bare.boot({
        provider: "row",
        baseUrl: `${server.url}${typed[0]}`,
        model: using,
        apiKey: KEY,
        modelSettings: { [using]: { efforts: ["high"] } },
      });
      const ask = { ...say("hi"), reasoning: { effort: "high" } };
      const answer = await bare.stream(ask, () => undefined);
      // the exception is for what the SDK sends as thinking by budget, and only for that
      expect(server.requests[0].body.thinking?.type === "enabled").toBe(kept);
      server.reset();
      await bare.stream(
        {
          ...ask,
          system: "changed since",
          messages: [...ask.messages, answer.message, { id: "t", role: "tool", toolCallId: "toolu_1", content: "pong" }],
        },
        () => undefined
      );
      expect(JSON.stringify(server.requests[0].body).includes("SIGNED-THINKING")).toBe(kept);
    }
  });

  it("sends an output limit of its own for a model that is no Claude, under its context window", async () => {
    if (format !== "anthropic-messages") return;
    const limit = async (model: string, settings?: Record<string, unknown>, asked?: number): Promise<number> => {
      const bare = new (base as new () => any)();
      await bare.boot({
        provider: "row",
        baseUrl: `${server.url}${typed[0]}`,
        model,
        apiKey: KEY,
        modelSettings: settings ? { [model]: settings } : {},
      });
      server.reset();
      await bare.stream({ ...say("hi"), ...(asked ? { maxTokens: asked } : {}) }, () => undefined);
      return server.requests[0].body.max_tokens;
    };
    expect(await limit("glm-5.2")).toBe(32000);
    // half of a smaller window, so the prompt still fits
    for (const [contextWindow, output] of [[8000, 4000], [32768, 16384], [40960, 20480]]) {
      expect(await limit("glm-5.2", { contextWindow })).toBe(output);
    }
    expect(await limit("glm-5.2", { contextWindow: 200000 })).toBe(32000);
    expect(await limit("glm-5.2", { maxTokens: 64000 })).toBe(64000);
    expect(await limit("glm-5.2", undefined, 100)).toBe(100);
    // the SDK knows the limit of a Claude model
    expect(await limit("claude-sonnet-4-5")).toBe(64000);
  });

  it("does not run a tool call the token limit cut, and says why", async () => {
    if (format === "google-generative-ai") return; // its calls arrive whole
    const executed = vi.spyOn(PingTool.prototype, "execute");
    // also a call cut before its first argument
    for (const fragments of [['{"word":"h'], []]) {
      executed.mockClear();
      server.reset();
      server.replies.push({ frames: answerCut(format, fragments) });
      const { sessionId } = await sessions.createSession({ model });
      await expect(run(sessionId)).rejects.toThrow(/output token limit.*ping/s);
      expect(executed).not.toHaveBeenCalled();
      expect(server.requests).toHaveLength(1);
      // the session goes on: no call is left without its result
      server.reset();
      await run(sessionId);
      expect(JSON.stringify(server.requests[0].body)).not.toMatch(/"tool_use"|"function_call"/);
    }
    executed.mockRestore();
  });

  it("sends an Anthropic key as a bearer token too, except to Anthropic itself", async () => {
    if (format !== "anthropic-messages") return;
    const headersTo = async (address: string): Promise<Array<string | null>> => {
      let sent = new Headers();
      const bare = new (base as new () => any)();
      await bare.boot({
        provider: "row",
        baseUrl: address,
        model,
        apiKey: KEY,
        fetch: async (_url: string, init: RequestInit) => {
          sent = new Headers(init.headers);
          return new Response("no", { status: 418 });
        },
      });
      await bare.stream(say("hi"), () => undefined).catch(() => undefined);
      return [sent.get("x-api-key"), sent.get("authorization")];
    };
    expect(await headersTo("https://gateway.test/api/anthropic")).toEqual([KEY, `Bearer ${KEY}`]);
    expect(await headersTo("https://api.anthropic.com")).toEqual([KEY, null]);
    server.replies.push({ frames: answerText(format, "ok") });
    await (await service(KEY)).stream(say("hi"), () => undefined);
    expect(server.requests[0].headers["authorization"]).toBe(`Bearer ${KEY}`);
  });

  it("rejects a stream that closes before the answer finished", async () => {
    server.replies.push({ frames: answerHalf(format) });
    const bare = await service(KEY);
    await expect(bare.stream(say("hi"), () => undefined)).rejects.toThrow("closed the stream before it finished");
  });

  it("gives Anthropic valid ids for the tool calls of another provider", async () => {
    if (format !== "anthropic-messages") return;
    const call = (id: string): any => ({ id, name: "ping", arguments: "{}" });
    const round = (n: number, ids: string[]): any[] => [
      { id: `a${n}`, role: "assistant", content: "", toolCalls: ids.map(call) },
      ...ids.map((id) => ({ id: `t${n}${id}`, role: "tool", toolCallId: id, content: `of ${id}` })),
    ];
    // two ids that clean alike, and one that a later turn uses again
    const messages = [
      ...say("hi").messages,
      ...round(1, ["functions.ping:0", "functions_ping_0"]),
      ...round(2, ["functions.ping:0"]),
    ];
    const bare = await service(KEY);
    const ids = async (): Promise<{ calls: string[]; results: string[] }> => {
      server.reset();
      await bare.stream({ messages }, () => undefined);
      const blocks = server.requests[0].body.messages.flatMap((message: any) => message.content);
      return {
        calls: blocks.filter((b: any) => b.type === "tool_use").map((b: any) => b.id),
        results: blocks.filter((b: any) => b.type === "tool_result").map((b: any) => b.tool_use_id),
      };
    };
    const first = await ids();
    expect(first.results).toEqual(first.calls);
    expect(new Set(first.calls).size).toBe(3);
    for (const id of first.calls) expect(id).toMatch(/^[a-zA-Z0-9_-]+$/);
    expect(await ids()).toEqual(first);
  });

  it("takes the address with or without the version", async () => {
    for (const suffix of typed) {
      server.reset();
      await (await service(KEY, `${server.url}${suffix}`)).stream(say("hi"), () => undefined);
      expect(server.requests[0].url).toBe(path);
    }
  });

  it("refuses to call without the key of the row, whatever the environment has", async () => {
    const bare = await service(undefined);
    await expect(bare.stream(say("hi"), () => undefined)).rejects.toThrow("API key is not configured");
    expect(server.requests).toHaveLength(0);
  });

  it("refuses fill-in-the-middle", async () => {
    const bare = await service(KEY);
    await expect(bare.stream({ fim: { prompt: "a" } }, () => undefined)).rejects.toThrow("Fill-in-the-middle");
    expect(server.requests).toHaveLength(0);
  });

  it("keeps the status and the cause of an error, never the key", async () => {
    server.replies.push({ status: 401, body: JSON.stringify({ error: { message: `bad key ${KEY}`, type: "auth" } }) });
    const bare = await service(KEY);
    const error: any = await bare.stream(say("hi"), () => undefined).catch((e: unknown) => e);
    expect(error.message).toMatch(/status 401/);
    expect(error.message).toContain("[redacted]");
    expect(error.message).not.toContain(KEY);
    expect(error.cause).toBeUndefined();
  });

  it("does not follow a redirect with the key", async () => {
    const other = await new FormatServer(format).start();
    server.replies.push({ status: 307, headers: { location: `${other.url}/away` } });
    const bare = await service(KEY);
    await expect(bare.stream(say("hi"), () => undefined)).rejects.toThrow();
    expect(other.requests).toHaveLength(0);
    await other.stop();
  });

  it("goes on after a stop while the model was thinking, without an empty answer", async () => {
    server.replies.push({ frames: answerThinking(format), hang: true });
    const { sessionId } = await sessions.createSession({ model });
    const controller = new AbortController();
    const stopped = await new AgentLoopService().runTurn(sessionId, "hello", {
      model: { provider: "row", model },
      signal: controller.signal,
      onChunk: (chunk: any) => {
        if (chunk.type === "reasoning-delta") controller.abort();
      },
    });
    expect(stopped.cancelled).toBe(true);
    const kept = (await sessions.history(sessionId)).find((entry) => entry.type === "assistant/message");
    expect(kept?.payload).toMatchObject({ interrupted: true, message: { reasoningContent: "thinking it over" } });

    server.reset();
    const next = await run(sessionId);
    expect(next.finishReason).toBe("stop");
    const body = server.requests[0].body;
    const roles = (body.input ?? body.messages ?? body.contents).map((entry: any) => entry.role);
    expect(roles.filter((role: string) => role === "assistant" || role === "model")).toEqual([]);
    expect(sent()).not.toContain("thinking it over");
  });

  it("stops when the caller aborts in the middle of the answer", async () => {
    server.replies.push({ frames: answerHalf(format), hang: true });
    const bare = await service(KEY);
    const controller = new AbortController();
    const seen: string[] = [];
    await expect(
      bare.stream({ ...say("hi"), signal: controller.signal }, (chunk: any) => {
        if (chunk.type === "text-delta") {
          seen.push(chunk.text);
          controller.abort();
        }
      })
    ).rejects.toThrow("aborted");
    expect(seen).toEqual(["half"]);
  });

  it("sends a forced tool choice in the words of its format", async () => {
    const bare = await service(KEY);
    server.replies.push({ frames: answerCall(format) });
    await bare.stream(
      {
        ...say("hi"),
        tools: [new PingTool().definition()],
        toolChoice: { type: "function", function: { name: "ping" } },
      },
      () => undefined
    );
    const body = server.requests[0].body;
    if (format === "openai-responses") {
      expect(body.tool_choice).toEqual({ type: "function", name: "ping" });
    } else if (format === "anthropic-messages") {
      expect(body.tool_choice).toEqual({ type: "tool", name: "ping" });
    } else {
      expect(body.toolConfig).toMatchObject({
        functionCallingConfig: { mode: "ANY", allowedFunctionNames: ["ping"] },
      });
    }
  });

  it("accepts the fallback answer history in the prompt of its format", async () => {
    const bare = await service(KEY);
    const answer = {
      id: "u2",
      role: "user",
      content: 'The user answered your question "Which color do you prefer?": blue',
    };
    server.replies.push({ frames: answerText(format, "ok") });
    await bare.stream(
      {
        messages: [
          { id: "u1", role: "user", content: "hello" },
          { id: "a1", role: "assistant", content: "Which color do you prefer?" },
          answer,
        ],
      },
      () => undefined
    );
    const plain = JSON.stringify(server.requests[0].body);
    expect(plain).toContain("Which color do you prefer?");
    expect(plain).toContain("blue");

    server.reset();
    server.replies.push({ frames: answerText(format, "ok") });
    await bare.stream(
      {
        messages: [
          { id: "u1", role: "user", content: "hello" },
          {
            id: "a2",
            role: "assistant",
            content: "",
            toolCalls: [{ id: "call-1", name: "ask_user", arguments: "{" }],
          },
          {
            id: "t1",
            role: "tool",
            toolCallId: "call-1",
            content: "questions must be a non-empty array",
          },
          answer,
        ],
      },
      () => undefined
    );
    expect(JSON.stringify(server.requests[0].body)).toContain("blue");
  });

  it("falls back to the card when thinking on keeps the forced choice from calling the tool", async () => {
    if (format !== "anthropic-messages") return;
    const disposeEvents = registerInteractionEventTypes();
    const interactions = new InteractionService();
    const interactionAlias = `formats-ask-${randomUUID()}`;
    await interactions.initialize({
      adapter: "ram",
      alias: interactionAlias,
      questionTimeoutMs: 0,
    });
    const detach = interactions.attachSurface();
    const prompts = new SystemPromptService();
    const disposeSchemas = prompts.tools(() => ({ schemas: tools.list() }));
    const disposeAsk = tools.register(new AskUserQuestionTool(interactions));
    try {
      server.replies.push(
        { frames: answerText(format, "Thinking done. Which color do you prefer?") },
        { frames: answerText(format, "Thinking more. Which color do you prefer?") },
        { frames: answerText(format, "Using blue.") }
      );
      const { sessionId } = await sessions.createSession({ model });
      const pending = new AgentLoopService().runTurn(sessionId, "hello", {
        model: { provider: "row", model },
        reasoningEffort: "high",
      });
      const [row] = await waitFor(
        () => interactions.listPending(sessionId),
        (rows) => rows.length === 1
      );
      expect(row.payload.questions).toEqual([
        { question: "Which color do you prefer?" },
      ]);
      await interactions.submit(row.id, {
        answer: { answers: [{ selected: [], custom: "blue" }] },
      });

      const result = await pending;
      expect(result.finishReason).toBe("stop");
      expect(result.steps).toBe(3);
      // The AI SDK drops the forced choice to `auto` while thinking is on and
      // sends only ask_user; the text answer then reaches the fallback card.
      const forced = server.requests[1].body;
      expect(forced.thinking).toBeDefined();
      expect(forced.tool_choice).toEqual({ type: "auto" });
      expect(forced.tools.map((tool: any) => tool.name)).toEqual(["ask_user"]);
      expect(JSON.stringify(server.requests[2].body)).toContain("blue");
    } finally {
      disposeAsk();
      disposeSchemas();
      detach();
      await interactions.dispose();
      Adapter.unregister(interactionAlias);
      disposeEvents();
    }
  });
});

describe.each([
  {
    format: "openai-responses" as const,
    typed: ["/v1"],
    url: "/v1/models",
    header: ["authorization", `Bearer ${KEY}`],
    listing: { data: [{ id: "gpt-test", context_length: 1000 }] },
    record: { id: "gpt-test", contextWindow: 1000 },
  },
  {
    format: "anthropic-messages" as const,
    typed: ["/api/anthropic", "/api/anthropic/v1", "/api/anthropic/v1/messages"],
    url: "/api/anthropic/v1/models?limit=1000",
    header: ["x-api-key", KEY],
    listing: {
      data: [
        {
          type: "model",
          id: "claude-test",
          display_name: "Claude Test",
          max_input_tokens: 2000,
          max_tokens: 300,
          capabilities: { image_input: { supported: true } },
        },
      ],
    },
    record: { id: "claude-test", name: "Claude Test", contextWindow: 2000, maxTokens: 300, vision: true },
  },
  {
    format: "google-generative-ai" as const,
    typed: ["/v1beta"],
    url: "/v1beta/models?pageSize=1000",
    header: ["x-goog-api-key", KEY],
    listing: {
      models: [
        {
          name: "models/gemini-test",
          displayName: "Gemini Test",
          inputTokenLimit: 4000,
          outputTokenLimit: 500,
          supportedGenerationMethods: ["generateContent"],
        },
        { name: "models/embedding", supportedGenerationMethods: ["embedContent"] },
      ],
    },
    record: { id: "gemini-test", name: "Gemini Test", contextWindow: 4000, maxTokens: 500 },
  },
])("$format listing and tests", ({ format, typed, url, header, listing, record }) => {
  const server = new FormatServer(format);
  beforeAll(async () => void (await server.start()));
  afterAll(() => server.stop());
  beforeEach(() => server.reset());

  const options = (suffix = typed[0]) => ({
    providerId: "row",
    protocol: format,
    baseUrl: `${server.url}${suffix}`,
    apiKey: KEY,
  });
  const answerListing = () =>
    server.replies.push({
      status: 200,
      headers: { "content-type": "application/json" },
      body: JSON.stringify(listing),
    });

  it("lists by the endpoint and header of the format, with what the endpoint tells", async () => {
    for (const suffix of typed) {
      server.reset();
      answerListing();
      // the form cuts a pasted endpoint to its base before it gets here
      const result = await listProviderModels(options(suffix));
      expect(result.models).toEqual([record]);
      expect(server.requests[0].url).toBe(url);
      expect(server.requests[0].headers[header[0]]).toBe(header[1]);
      // a gateway may read the key of Anthropic as a bearer token
      expect(server.requests[0].headers["authorization"]).toBe(
        format === "google-generative-ai" ? undefined : `Bearer ${KEY}`
      );
    }
    answerListing();
    await expect(testProviderConnection(options())).resolves.toMatchObject({ ok: true });
  });

  it("tests a model with the client of the format", async () => {
    server.replies.push({ frames: answerText(format, "p") });
    await expect(testProviderModel({ ...options(), model: record.id, llmCore: core })).resolves.toMatchObject({
      ok: true,
      status: 200,
    });
    expect(server.requests[0].headers[header[0]]).toBe(header[1]);
    server.replies.push({ status: 401, body: JSON.stringify({ error: { message: `no ${KEY}` } }) });
    const refused = await testProviderModel({ ...options(), model: record.id, llmCore: core });
    expect(refused).toMatchObject({ ok: false, status: 401 });
    expect(JSON.stringify(refused)).not.toContain(KEY);
  });
});

it("adds the version to the public Gemini host only when the address names none", () => {
  const host = "https://generativelanguage.googleapis.com";
  expect(providerApiBase("google-generative-ai", host)).toBe(`${host}/v1beta`);
  expect(providerApiBase("google-generative-ai", `${host}/v1beta`)).toBe(`${host}/v1beta`);
  expect(providerApiBase("google-generative-ai", "https://gateway.test/google")).toBe("https://gateway.test/google");
  expect(providerApiBase("anthropic-messages", "https://api.anthropic.com")).toBe("https://api.anthropic.com/v1");
  expect(providerApiBase("openai-responses", "https://api.openai.com/v1")).toBe("https://api.openai.com/v1");
});
