import "reflect-metadata";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as core from "../../../../src/backend/core/llm/public";
import { createChatCompletionsAdapter, createSdkAdapter } from "../../src/backend/adapters";
import { FormatServer, type Format } from "./formats-server";

const KEY = "key-of-the-row";
const messages = [{ id: "u", role: "user" as const, content: "hi" }];

function sdk(format: Format) {
  return createSdkAdapter(core, format) as new () => any;
}

describe("supported parameters of the protocol adapters", () => {
  it("[C2] openai-completions takes responseFormat, seed and both penalties, and omits webSearch", async () => {
    const sent: Array<{ body: any }> = [];
    const Adapter = createChatCompletionsAdapter(core) as new () => any;
    const service = new Adapter();
    await service.boot({
      provider: "row",
      baseUrl: "https://example.test/v1",
      model: "deepseek-test",
      apiKey: KEY,
      fetch: async (_url: any, init: any) => {
        sent.push({ body: JSON.parse(String(init.body)) });
        return new Response(
          `data: ${JSON.stringify({
            choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
            usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
          })}\n\ndata: [DONE]\n\n`,
          { status: 200, headers: { "content-type": "text/event-stream" } }
        );
      },
    });

    expect(service.supportedParameters("deepseek-test")).toEqual([
      "responseFormat",
      "seed",
      "frequencyPenalty",
      "presencePenalty",
    ]);

    await service.stream(
      {
        messages,
        responseFormat: "json",
        webSearch: { contextSize: "high" },
        seed: 7,
        frequencyPenalty: 0.3,
        presencePenalty: -0.2,
      },
      () => undefined
    );

    expect(sent[0].body).toMatchObject({
      response_format: { type: "json_object" },
      seed: 7,
      frequency_penalty: 0.3,
      presence_penalty: -0.2,
    });
    expect(sent[0].body).not.toHaveProperty("web_search");
    expect(sent[0].body).not.toHaveProperty("webSearch");
  });

  describe.each<Format>(["openai-responses", "anthropic-messages", "google-generative-ai"])(
    "%s",
    (format) => {
      let server: FormatServer;
      let service: any;
      const model =
        format === "openai-responses"
          ? "gpt-test"
          : format === "anthropic-messages"
            ? "claude-sonnet-4-5"
            : "gemini-3-flash";
      const typed =
        format === "openai-responses"
          ? "/v1"
          : format === "anthropic-messages"
            ? "/api/anthropic"
            : "/v1beta";

      beforeEach(async () => {
        server = await new FormatServer(format).start();
        const Adapter = sdk(format);
        service = new Adapter();
        await service.boot({
          provider: "row",
          baseUrl: `${server.url}${typed}`,
          model,
          apiKey: KEY,
        });
      });

      afterEach(async () => {
        await server.stop();
      });

      it(`[C${format === "openai-responses" ? 3 : format === "anthropic-messages" ? 4 : 5}] exposes only the parameters the protocol takes`, () => {
        const expected =
          format === "google-generative-ai"
            ? ["responseFormat", "webSearch", "seed", "frequencyPenalty", "presencePenalty"]
            : ["responseFormat", "webSearch"];
        expect(service.supportedParameters(model)).toEqual(expected);
        if (format === "google-generative-ai") {
          expect(service.supportedParameters("gemini-2.5-flash")).toEqual([
            "responseFormat",
            "webSearch",
            "seed",
          ]);
        }
      });

      it(`[C${format === "openai-responses" ? 3 : format === "anthropic-messages" ? 4 : 5}] sends its wire fields and omits the parameters it does not take`, async () => {
        await service.stream(
          {
            messages,
            responseFormat: "json",
            webSearch: { contextSize: "low" },
            seed: 11,
            frequencyPenalty: 0.4,
            presencePenalty: -0.1,
          },
          () => undefined
        );
        const body = server.requests[0].body;

        if (format === "openai-responses") {
          expect(body.text?.format?.type).toMatch(/json/);
          expect(body.tools).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ type: "web_search", search_context_size: "low" }),
            ])
          );
          expect(body).not.toHaveProperty("seed");
          expect(body).not.toHaveProperty("frequency_penalty");
          expect(body).not.toHaveProperty("presence_penalty");
        } else if (format === "anthropic-messages") {
          expect(body.tools).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ type: "web_search_20250305", name: "web_search" }),
            ])
          );
          expect(JSON.stringify(body)).not.toContain("search_context_size");
          expect(body).not.toHaveProperty("seed");
          expect(body).not.toHaveProperty("frequency_penalty");
          expect(body).not.toHaveProperty("presence_penalty");
        } else {
          expect(body.generationConfig).toMatchObject({
            responseMimeType: "application/json",
            seed: 11,
            frequencyPenalty: 0.4,
            presencePenalty: -0.1,
          });
          expect(body.tools).toEqual(
            expect.arrayContaining([expect.objectContaining({ googleSearch: expect.anything() })])
          );
        }
      });

      it(`[C${format === "openai-responses" ? 3 : format === "anthropic-messages" ? 4 : 5}] sends a web search with no context size where the protocol takes no size`, async () => {
        await service.stream(
          {
            messages,
            webSearch: {},
          },
          () => undefined
        );
        const body = server.requests[0].body;
        if (format === "openai-responses") {
          const tool = body.tools.find((entry: any) => entry.type === "web_search");
          expect(tool).toBeDefined();
          expect(tool.search_context_size).toBeUndefined();
        } else if (format === "anthropic-messages") {
          expect(body.tools).toEqual(
            expect.arrayContaining([
              expect.objectContaining({ type: "web_search_20250305", name: "web_search" }),
            ])
          );
          expect(JSON.stringify(body)).not.toContain("search_context_size");
        } else {
          expect(body.tools).toEqual(
            expect.arrayContaining([expect.objectContaining({ googleSearch: expect.anything() })])
          );
        }
      });

      if (format === "google-generative-ai") {
        it("[C5] a model whose capability lacks penalties omits them from the request", async () => {
          const Adapter = sdk(format);
          const bare = new Adapter();
          await bare.boot({
            provider: "row",
            baseUrl: `${server.url}${typed}`,
            model: "gemini-2.5-flash",
            apiKey: KEY,
          });
          await bare.stream(
            {
              messages,
              seed: 5,
              frequencyPenalty: 0.4,
              presencePenalty: -0.1,
            },
            () => undefined
          );
          const body = server.requests[0].body;
          expect(body.generationConfig).toMatchObject({ seed: 5 });
          expect(body.generationConfig).not.toHaveProperty("frequencyPenalty");
          expect(body.generationConfig).not.toHaveProperty("presencePenalty");
        });
      }
    }
  );
});
