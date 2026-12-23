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
import { createSdkAdapter } from "../../src/backend/adapters";
import { answerCall, answerHalf, answerText, FormatServer, type Format } from "./formats-server";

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

const FORMATS: Array<{ format: Format; model: string; typed: string[]; path: string; header: [string, string] }> = [
  {
    format: "openai-responses",
    model: "gpt-test",
    typed: ["/v1"],
    path: "/v1/responses",
    header: ["authorization", `Bearer ${KEY}`],
  },
  {
    format: "anthropic-messages",
    model: "claude-sonnet-4-5",
    typed: ["/api/anthropic", "/api/anthropic/v1"],
    path: "/api/anthropic/v1/messages",
    header: ["x-api-key", KEY],
  },
  {
    format: "google-generative-ai",
    model: "gemini-3-flash",
    typed: ["/v1beta"],
    path: "/v1beta/models/gemini-3-flash:streamGenerateContent?alt=sse",
    header: ["x-goog-api-key", KEY],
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

describe.each(FORMATS)("$format", ({ format, model, typed, path, header }) => {
  const alias = `formats-${randomUUID()}`;
  const server = new FormatServer(format);
  let sessions: SessionLogService;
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
            efforts: ["high", "off", "mine"],
            reasoningParameters: { mine: { custom_field: { budget: 7 } } },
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
    const tools = new ToolRegistry();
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
});
