import "reflect-metadata";
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { inspect } from "node:util";
import { ChatCompletionsLlmService } from "../../../support/llm-adapters";
import { LLM_STREAM_CHANNEL } from "../../../../src/backend/core/llm/constants";
import { type LlmStreamChunk } from "../../../../src/backend/core/llm/types";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { LlmServiceError } from "../../../../src/shared/errors";
import { captureRejection } from "../helpers";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";

interface CapturedRequest {
  method: string;
  path: string;
  headers: IncomingHttpHeaders;
  rawBody: string;
  body: Record<string, any>;
}

type Responder = (
  request: CapturedRequest,
  response: ServerResponse
) => void | Promise<void>;

interface LoopbackServer {
  baseUrl: string;
  requests: CapturedRequest[];
  close: () => Promise<void>;
}

async function startLoopback(responder: Responder): Promise<LoopbackServer> {
  const requests: CapturedRequest[] = [];
  const server: Server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) {
      chunks.push(Buffer.from(chunk as Buffer));
    }
    const rawBody = Buffer.concat(chunks).toString("utf8");
    const captured: CapturedRequest = {
      method: request.method ?? "",
      path: request.url ?? "",
      headers: request.headers,
      rawBody,
      body: rawBody ? JSON.parse(rawBody) : {},
    };
    requests.push(captured);
    await responder(captured, response);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as AddressInfo;
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    requests,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

function sseFrames(frames: Array<Record<string, any> | string>): string {
  return frames
    .map((frame) =>
      typeof frame === "string"
        ? `data: ${frame}\n\n`
        : `data: ${JSON.stringify(frame)}\n\n`
    )
    .join("");
}

function writeSse(
  response: ServerResponse,
  frames: Array<Record<string, any> | string>
): void {
  response.writeHead(200, {
    "content-type": "text/event-stream",
    "cache-control": "no-cache",
    connection: "keep-alive",
  });
  response.end(sseFrames(frames));
}

function chunkTypes(chunks: LlmStreamChunk[]): string[] {
  return chunks.map((chunk) => chunk.type);
}

function captureConsole(): { messages: string[]; restore: () => void } {
  const messages: string[] = [];
  const methods = ["log", "info", "warn", "error", "debug"] as const;
  const spies = methods.map((method) =>
    vi.spyOn(console, method).mockImplementation((...args: unknown[]) => {
      messages.push(
        args
          .map((value) =>
            typeof value === "string"
              ? value
              : inspect(value, { depth: 6, breakLength: Infinity })
          )
          .join(" ")
      );
    })
  );
  return {
    messages,
    restore: () => spies.forEach((spy) => spy.mockRestore()),
  };
}

describe("ChatCompletionsLlmService wire contract (real HTTP loopback)", () => {
  const apiKey = "sk-test-secret-do-not-log";
  const model = "deepseek-chat";

  let bus: EventBus;
  let service: InstanceType<typeof ChatCompletionsLlmService>;
  let loopback: LoopbackServer | undefined;

  const boot = async (baseUrl: string): Promise<void> => {
    service = new ChatCompletionsLlmService();
    await service.boot({
      provider: "deepseek",
      baseUrl,
      apiKey,
      model,
    });
  };

  beforeEach(() => {
    bus = new EventBus();
    bus.clear();
  });

  afterEach(async () => {
    if (loopback) {
      await loopback.close();
      loopback = undefined;
    }
    bus.clear();
  });

  it("POSTs the OpenAI-compatible chat body with tools, and the effort of an id that takes one", async () => {
    loopback = await startLoopback((_request, response) => {
      writeSse(response, [
        { id: "1", model, choices: [{ index: 0, delta: { content: "ok" } }] },
        { id: "1", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        "[DONE]",
      ]);
    });
    await boot(loopback.baseUrl);

    await service.stream(
      {
        system: "You are a test harness.",
        messages: [
          {
            id: "user-1",
            role: "user",
            content: "echo hello",
          },
          {
            id: "assistant-1",
            role: "assistant",
            content: "",
            toolCalls: [
              {
                id: "call_1",
                name: "echo",
                arguments: '{"text":"hello"}',
              },
            ],
          },
          {
            id: "tool-1",
            role: "tool",
            name: "echo",
            toolCallId: "call_1",
            content: "Echo(hello)",
          },
        ],
        tools: [
          {
            name: "echo",
            description: "Echo the supplied text",
            parameters: {
              type: "object",
              required: ["text"],
              properties: { text: { type: "string" } },
            },
          },
        ],
        toolChoice: { type: "function", function: { name: "echo" } },
        temperature: 0.2,
        maxTokens: 32,
        stop: ["END"],
        prefix: true,
        logprobs: true,
        topLogprobs: 3,
        reasoning: { effort: "high" },
      },
      () => undefined
    );

    expect(loopback.requests).toHaveLength(1);
    const [captured] = loopback.requests;
    expect(captured.method).toBe("POST");
    expect(captured.path).toBe("/chat/completions");
    expect(captured.headers.authorization).toBe(`Bearer ${apiKey}`);
    expect(captured.body).toMatchObject({
      model,
      stream: true,
      stream_options: { include_usage: true },
      tool_choice: { type: "function", function: { name: "echo" } },
      temperature: 0.2,
      max_tokens: 32,
      stop: ["END"],
      prefix: true,
      logprobs: true,
      top_logprobs: 3,
      reasoning_effort: "high",
    });
    expect(captured.body.tools).toEqual([
      {
        type: "function",
        function: {
          name: "echo",
          description: "Echo the supplied text",
          parameters: {
            type: "object",
            required: ["text"],
            properties: { text: { type: "string" } },
          },
        },
      },
    ]);
    expect(captured.body.messages).toEqual([
      { role: "system", content: "You are a test harness." },
      { role: "user", content: "echo hello" },
      {
        role: "assistant",
        content: "",
        tool_calls: [
          {
            id: "call_1",
            type: "function",
            function: { name: "echo", arguments: '{"text":"hello"}' },
          },
        ],
      },
      {
        role: "tool",
        content: "Echo(hello)",
        name: "echo",
        tool_call_id: "call_1",
      },
    ]);
  });

  it("omits reasoning_effort when effort is off", async () => {
    loopback = await startLoopback((_request, response) => {
      writeSse(response, [
        { id: "1", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        "[DONE]",
      ]);
    });
    await boot(loopback.baseUrl);

    await service.stream(
      {
        messages: [{ id: "user-1", role: "user", content: "hi" }],
        reasoning: { effort: "off" },
      },
      () => undefined
    );

    expect(loopback.requests[0].body).not.toHaveProperty("reasoning_effort");
  });

  it("parses reasoning, text and split tool-call frames into the documented chunk order", async () => {
    loopback = await startLoopback((_request, response) => {
      writeSse(response, [
        {
          id: "1",
          model,
          choices: [{ index: 0, delta: { reasoning_content: "Let me " } }],
        },
        {
          id: "1",
          model,
          choices: [{ index: 0, delta: { reasoning_content: "think." } }],
        },
        {
          id: "1",
          model,
          choices: [{ index: 0, delta: { content: "Hello " } }],
        },
        {
          id: "1",
          model,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  {
                    index: 0,
                    id: "call_abc",
                    type: "function",
                    function: { name: "echo", arguments: '{"te' },
                  },
                ],
              },
            },
          ],
        },
        {
          id: "1",
          model,
          choices: [
            {
              index: 0,
              delta: {
                tool_calls: [
                  { index: 0, function: { arguments: 'xt":"hi"}' } },
                ],
              },
            },
          ],
        },
        {
          id: "1",
          model,
          choices: [
            { index: 0, delta: {}, finish_reason: "tool_calls" },
          ],
        },
        {
          id: "1",
          model,
          choices: [],
          usage: {
            prompt_tokens: 12,
            completion_tokens: 7,
            total_tokens: 19,
            prompt_cache_hit_tokens: 3,
            prompt_cache_miss_tokens: 2,
            completion_tokens_details: { reasoning_tokens: 4 },
          },
        },
        "[DONE]",
      ]);
    });
    await boot(loopback.baseUrl);

    const chunks: LlmStreamChunk[] = [];
    const busChunks: LlmStreamChunk[] = [];
    const subscription = bus
      .observable<LlmStreamChunk>(LLM_STREAM_CHANNEL)
      .subscribe((chunk) => busChunks.push(chunk));

    const response = await service
      .stream(
        {
          messages: [{ id: "user-1", role: "user", content: "hi" }],
        },
        (chunk) => {
          chunks.push(chunk);
        }
      )
      .finally(() => subscription.unsubscribe());

    const types = chunkTypes(chunks);
    expect(types).toEqual([
      "reasoning-delta",
      "reasoning-delta",
      "text-delta",
      "tool-call-delta",
      "tool-call-delta",
      "tool-call",
      "usage",
      "finish",
    ]);
    expect([...new Set(types)]).toEqual([
      "reasoning-delta",
      "text-delta",
      "tool-call-delta",
      "tool-call",
      "usage",
      "finish",
    ]);
    expect(chunkTypes(busChunks)).toEqual(types);

    const reasoning = chunks
      .filter(
        (chunk): chunk is Extract<LlmStreamChunk, { type: "reasoning-delta" }> =>
          chunk.type === "reasoning-delta"
      )
      .map((chunk) => chunk.text)
      .join("");
    expect(reasoning).toBe("Let me think.");

    const responseUsage = {
      inputTokens: 9,
      outputTokens: 7,
      totalTokens: 19,
      cacheReadTokens: 3,
      reasoningTokens: 4,
    };
    expect(response.usage).toEqual(responseUsage);
    expect(response.finishReason).toBe("tool-calls");
    expect(response.message.content).toBe("Hello ");
    expect(response.message.reasoningContent).toBe("Let me think.");
    expect(response.message.toolCalls).toEqual([
      { id: "call_abc", name: "echo", arguments: '{"text":"hi"}' },
    ]);

    const usageChunk = chunks.find((chunk) => chunk.type === "usage");
    expect(usageChunk).toEqual({ type: "usage", usage: responseUsage });
    expect(chunks[chunks.length - 1]).toEqual({
      type: "finish",
      reason: "tool-calls",
    });
  });

  it("maps FIM completion text deltas and calls the beta endpoint", async () => {
    loopback = await startLoopback((_request, response) => {
      writeSse(response, [
        { id: "1", model, choices: [{ index: 0, text: "fim-" }] },
        { id: "1", model, choices: [{ index: 0, text: "chunk" }] },
        { id: "1", model, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
        "[DONE]",
      ]);
    });
    await boot(loopback.baseUrl);

    const chunks: LlmStreamChunk[] = [];
    const response = await service.stream(
      {
        fim: { prompt: "function add(", suffix: ") {}", maxTokens: 9 },
        temperature: 0,
      },
      (chunk) => {
        chunks.push(chunk);
      }
    );

    const [captured] = loopback.requests;
    expect(captured.path).toBe("/beta/completions");
    expect(captured.body).toMatchObject({
      model,
      prompt: "function add(",
      suffix: ") {}",
      max_tokens: 9,
      temperature: 0,
      stream: true,
      stream_options: { include_usage: true },
    });
    expect(captured.body).not.toHaveProperty("messages");

    const textDeltas = chunks
      .filter(
        (chunk): chunk is Extract<LlmStreamChunk, { type: "text-delta" }> =>
          chunk.type === "text-delta"
      )
      .map((chunk) => chunk.text);
    expect(textDeltas).toEqual(["fim-", "chunk"]);
    expect(response.message.content).toBe("fim-chunk");
    expect(response.finishReason).toBe("stop");
  });

  it("raises LlmServiceError on a non-2xx response without leaking the API key", async () => {
    loopback = await startLoopback((_request, response) => {
      response.writeHead(500, { "content-type": "application/json" });
      response.end(JSON.stringify({ error: { message: "provider exploded" } }));
    });
    await boot(loopback.baseUrl);

    const capturedConsole = captureConsole();
    let error: unknown;
    try {
      error = await captureRejection(
        service.stream(
          { messages: [{ id: "user-1", role: "user", content: "hi" }] },
          () => undefined
        )
      );
    } finally {
      capturedConsole.restore();
    }

    expect(error).toBeInstanceOf(LlmServiceError);
    expect((error as Error).message).toContain("status 500");
    expect((error as Error).message).toContain("provider exploded");
    expect((error as Error).message).not.toContain(apiKey);
    expect(capturedConsole.messages.join("\n")).not.toContain(apiKey);
  });

  it("raises LlmServiceError on an error frame without leaking the API key", async () => {
    loopback = await startLoopback((_request, response) => {
      writeSse(response, [{ error: { message: "frame exploded" } }]);
    });
    await boot(loopback.baseUrl);

    const capturedConsole = captureConsole();
    let error: unknown;
    try {
      error = await captureRejection(
        service.stream(
          { messages: [{ id: "user-1", role: "user", content: "hi" }] },
          () => undefined
        )
      );
    } finally {
      capturedConsole.restore();
    }

    expect(error).toBeInstanceOf(LlmServiceError);
    expect((error as Error).message).toContain("LLM provider error: frame exploded");
    expect((error as Error).message).not.toContain(apiKey);
    expect(capturedConsole.messages.join("\n")).not.toContain(apiKey);
  });
});
