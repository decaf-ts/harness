import type {
  ModlensImage,
  ModlensProviderOptions,
  VisionResult,
} from "../../../../plugins/modlens/src/contracts";
import { ModlensProviderError } from "../../../../plugins/modlens/src/errors";
import { executeAnthropicApi } from "../../../../plugins/modlens/src/providers/anthropicApi";
import {
  executeAntigravityCli,
  parseAntigravityOutput,
} from "../../../../plugins/modlens/src/providers/antigravity";
import {
  executeClaudeCli,
  parseClaudeCliOutput,
} from "../../../../plugins/modlens/src/providers/claudeCli";
import { executeGeminiApi } from "../../../../plugins/modlens/src/providers/geminiApi";
import { executeOpenaiCompat } from "../../../../plugins/modlens/src/providers/openaiCompat";
import { visionResultSchemaJson } from "../../../../plugins/modlens/src/schema";
import * as spawnUtil from "../../../../plugins/modlens/src/backend/util/spawn";
import { describe, it, expect, afterEach, vi, type Mock } from "vitest";

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from("payload"),
]);

const image: ModlensImage = {
  source: "/tmp/modlens-adapters.png",
  kind: "local",
  bytes: PNG,
  mimeType: "image/png",
};

function visionResult(overrides: Record<string, unknown> = {}): VisionResult {
  return {
    summary: "A chart.",
    ocr: { full_text: "Sales", lines: [{ text: "Sales" }] },
    layout: {
      regions: [{ type: "chart", reading_order: 1, text: "bars" }],
    },
    semantics: { scene: "chart", entities: [] },
    visual: {},
    uncertainty: [],
    ...overrides,
  } as VisionResult;
}

function options(
  overrides: Partial<ModlensProviderOptions> = {}
): ModlensProviderOptions {
  return {
    image,
    model: "test-model",
    timeoutMs: 5000,
    settings: {},
    apiKeySecrets: [],
    ...overrides,
  };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
  } as unknown as Response;
}

function installFetch(response: Response): Mock {
  const mock = vi.fn(async () => response);
  globalThis.fetch = mock as unknown as typeof fetch;
  return mock;
}

function callBody(mock: Mock, index = 0): Record<string, any> {
  const calls = mock.mock.calls as unknown as Array<[string, RequestInit]>;
  const init = calls[index][1];
  return JSON.parse(String(init.body)) as Record<string, any>;
}

function callUrl(mock: Mock, index = 0): string {
  const calls = mock.mock.calls as unknown as Array<[string, RequestInit]>;
  return calls[index][0];
}

describe("modlens provider adapters", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  describe("gemini-api", () => {
    it("parses the Gemini candidate text as the structured result", async () => {
      const result = visionResult();
      const fetchMock = installFetch(
        jsonResponse({
          candidates: [{ content: { parts: [{ text: JSON.stringify(result) }] } }],
          usageMetadata: { promptTokenCount: 7 },
        })
      );

      const parsed = await executeGeminiApi(
        options({
          settings: { apiKey: "gemini-key-abcdef", structuredOutput: true },
        })
      );

      expect(parsed.result).toEqual(result);
      expect(parsed.meta.conversationId).toBeNull();
      expect(parsed.meta.usage).toEqual({ promptTokenCount: 7 });
      expect(Number.isFinite(parsed.meta.durationSeconds)).toBe(true);

      expect(callUrl(fetchMock)).toBe(
        "https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent"
      );
      const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe(
        "gemini-key-abcdef"
      );
      const body = callBody(fetchMock);
      expect(body.contents[0].parts[0].inline_data).toEqual({
        mime_type: "image/png",
        data: PNG.toString("base64"),
      });
      expect(body.contents[0].parts[1].text).toContain(
        "Analyze the image at this path: /tmp/modlens-adapters.png"
      );
      expect(body.generationConfig.responseMimeType).toBe("application/json");
      expect(body.generationConfig.responseJsonSchema).toBeDefined();
    });

    it("rejects non-JSON candidate text", async () => {
      installFetch(
        jsonResponse({
          candidates: [{ content: { parts: [{ text: "not valid json" }] } }],
        })
      );

      await expect(
        executeGeminiApi(options({ settings: { apiKey: "gemini-key-abcdef" } }))
      ).rejects.toBeInstanceOf(ModlensProviderError);
    });

    it("rejects a response with no candidate text", async () => {
      installFetch(jsonResponse({ candidates: [] }));

      await expect(
        executeGeminiApi(options({ settings: { apiKey: "gemini-key-abcdef" } }))
      ).rejects.toThrow("returned no text candidate");
    });
  });

  describe("openai-compatible", () => {
    it("extracts fenced JSON, normalizes empty optionals and sends the response format", async () => {
      const raw = visionResult({
        semantics: {
          scene: "chart",
          entities: [],
          intent: null,
          relations: null,
        },
        visual: { style: "flat", notes: null },
      });
      const content = `Here is the evidence:\n\n\`\`\`json\n${JSON.stringify(raw)}\n\`\`\``;
      const fetchMock = installFetch(
        jsonResponse({
          choices: [{ message: { content }, finish_reason: "stop" }],
          usage: { total_tokens: 11 },
        })
      );

      const parsed = await executeOpenaiCompat(
        options({
          settings: {
            apiKey: "openai-key-abcdef",
            baseUrl: "https://gateway.example/v1",
            structuredOutput: true,
          },
        })
      );

      const result = parsed.result as Record<string, any>;
      expect(result.summary).toBe("A chart.");
      expect(result.semantics.intent).toBeUndefined();
      expect(result.semantics.relations).toBeUndefined();
      expect(result.visual.notes).toBeUndefined();
      expect(result.visual.style).toBe("flat");
      expect(parsed.meta.usage).toEqual({ total_tokens: 11 });

      expect(callUrl(fetchMock)).toBe(
        "https://gateway.example/v1/chat/completions"
      );
      const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
      expect((init.headers as Record<string, string>).Authorization).toBe(
        "Bearer openai-key-abcdef"
      );
      const body = callBody(fetchMock);
      expect(body.model).toBe("test-model");
      expect(body.stream).toBe(false);
      expect(body.messages[0].content[0].type).toBe("image_url");
      expect(body.messages[0].content[0].image_url.url).toBe(
        `data:image/png;base64,${PNG.toString("base64")}`
      );
      expect(body.response_format.type).toBe("json_schema");
      expect(body.response_format.json_schema.strict).toBe(true);
    });

    it("rejects non-JSON model output", async () => {
      installFetch(
        jsonResponse({
          choices: [
            {
              message: { content: "I cannot read this image." },
              finish_reason: "stop",
            },
          ],
        })
      );

      await expect(
        executeOpenaiCompat(
          options({
            settings: {
              apiKey: "openai-key-abcdef",
              baseUrl: "https://gateway.example/v1",
              structuredOutput: true,
            },
          })
        )
      ).rejects.toThrow("non-JSON output");
    });

    it("rejects JSON that does not match the vision schema", async () => {
      const incomplete = {
        summary: "missing required sections",
      };
      installFetch(
        jsonResponse({
          choices: [
            {
              message: { content: JSON.stringify(incomplete) },
              finish_reason: "stop",
            },
          ],
        })
      );

      await expect(
        executeOpenaiCompat(
          options({
            settings: {
              apiKey: "openai-key-abcdef",
              baseUrl: "https://gateway.example/v1",
              structuredOutput: true,
            },
          })
        )
      ).rejects.toThrow("does not match the vision schema");
    });
  });

  describe("anthropic", () => {
    it("reads the tool_use input and sends the forced tool schema", async () => {
      const result = visionResult();
      const fetchMock = installFetch(
        jsonResponse({
          content: [
            { type: "text", text: "calling tool" },
            { type: "tool_use", input: result },
          ],
          usage: { input_tokens: 4 },
        })
      );

      const parsed = await executeAnthropicApi(
        options({ settings: { apiKey: "anthropic-key-abcdef" } })
      );

      expect(parsed.result).toEqual(result);
      expect(parsed.meta.usage).toEqual({ input_tokens: 4 });
      expect(callUrl(fetchMock)).toBe("https://api.anthropic.com/v1/messages");
      const init = (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1];
      const headers = init.headers as Record<string, string>;
      expect(headers["x-api-key"]).toBe("anthropic-key-abcdef");
      expect(headers["anthropic-version"]).toBe("2023-06-01");
      const body = callBody(fetchMock);
      expect(body.tool_choice).toEqual({
        type: "tool",
        name: "report_vision_evidence",
      });
      expect(body.tools[0].input_schema).toBeDefined();
      expect(body.messages[0].content[0].type).toBe("image");
      expect(body.messages[0].content[0].source.data).toBe(
        PNG.toString("base64")
      );
    });

    it("rejects a response without a tool_use block", async () => {
      installFetch(
        jsonResponse({ content: [{ type: "text", text: "no tool call" }] })
      );

      await expect(
        executeAnthropicApi(
          options({ settings: { apiKey: "anthropic-key-abcdef" } })
        )
      ).rejects.toThrow("no tool_use block");
    });
  });

  describe("claude-cli", () => {
    it("runs the fixed CLI argv and parses the JSON envelope", async () => {
      const result = visionResult();
      const run = vi.spyOn(spawnUtil, "runFixedCommand").mockResolvedValue({
        stdout: JSON.stringify({
          type: "result",
          subtype: "success",
          structured_output: result,
          session_id: "session-1",
          duration_ms: 2500,
          usage: { input_tokens: 3 },
        }),
        stderr: "",
      });

      const parsed = await executeClaudeCli(
        options({
          providerBin: "/fake/claude",
          model: undefined,
          settings: { model: "haiku" },
        })
      );

      expect(parsed.result).toEqual(result);
      expect(parsed.meta.conversationId).toBe("session-1");
      expect(parsed.meta.durationSeconds).toBe(2.5);
      expect(parsed.meta.usage).toEqual({ input_tokens: 3 });
      expect(run).toHaveBeenCalledTimes(1);

      const invocation = run.mock.calls[0][1];
      expect(invocation.command).toBe("/fake/claude");
      expect(invocation.args).toContain("--output-format");
      expect(invocation.args).toContain("json");
      expect(invocation.args).toContain("--json-schema");
      expect(invocation.args).toContain(visionResultSchemaJson());
      expect(invocation.args).toContain("--allowedTools");
      expect(invocation.args).toContain("Read");
      expect(invocation.args).toContain("--model");
      expect(invocation.args).toContain("haiku");
      expect(invocation.cwd).toContain("decaf-modlens-work-");
    });

    it("parses a result string and rejects malformed envelopes", () => {
      const result = visionResult();
      const fromString = parseClaudeCliOutput(
        JSON.stringify({
          type: "result",
          subtype: "success",
          result: `\`\`\`json\n${JSON.stringify(result)}\n\`\`\``,
        })
      );
      expect(fromString.result).toEqual(result);
      expect(fromString.meta.conversationId).toBeNull();

      expect(() =>
        parseClaudeCliOutput(
          JSON.stringify({ is_error: true, result: "login required" })
        )
      ).toThrow("login required");
      expect(() => parseClaudeCliOutput("not json")).toThrow(
        "Failed to parse Claude CLI JSON output"
      );
      expect(() =>
        parseClaudeCliOutput(
          JSON.stringify({ type: "result", subtype: "success", result: "plain text" })
        )
      ).toThrow("non-JSON result");
    });

    it("rejects non-JSON stdout from the execute seam", async () => {
      vi.spyOn(spawnUtil, "runFixedCommand").mockResolvedValue({
        stdout: "not json at all",
        stderr: "",
      });

      await expect(
        executeClaudeCli(options({ providerBin: "/fake/claude" }))
      ).rejects.toBeInstanceOf(ModlensProviderError);
    });
  });

  describe("antigravity-cli", () => {
    it("runs the fixed CLI argv and parses the envelope metadata", async () => {
      const result = visionResult();
      const run = vi.spyOn(spawnUtil, "runFixedCommand").mockResolvedValue({
        stdout: JSON.stringify({
          status: "SUCCESS",
          structured_output: result,
          conversation_id: "agy-session",
          duration_seconds: 1.25,
          usage: { total_tokens: 9 },
        }),
        stderr: "",
      });

      const parsed = await executeAntigravityCli(
        options({ providerBin: "/fake/agy" })
      );

      expect(parsed.result).toEqual(result);
      expect(parsed.meta.conversationId).toBe("agy-session");
      expect(parsed.meta.durationSeconds).toBe(1.25);
      expect(parsed.meta.usage).toEqual({ total_tokens: 9 });

      const invocation = run.mock.calls[0][1];
      expect(invocation.command).toBe("/fake/agy");
      expect(invocation.args).toContain("--output-format");
      expect(invocation.args).toContain("json");
      expect(invocation.args).toContain("--json-schema");
      expect(invocation.args).toContain(visionResultSchemaJson());
      expect(invocation.args).toContain("--model");
      expect(invocation.args).toContain("test-model");
      expect(invocation.cwd).toContain("decaf-modlens-work-");
    });

    it("parses the response string form and rejects bad envelopes", () => {
      const result = visionResult();
      const fromString = parseAntigravityOutput(
        JSON.stringify({ status: "SUCCESS", response: JSON.stringify(result) })
      );
      expect(fromString.result).toEqual(result);
      expect(fromString.meta.conversationId).toBeNull();

      expect(() =>
        parseAntigravityOutput(JSON.stringify({ status: "FAILED" }))
      ).toThrow("reported status FAILED");
      expect(() =>
        parseAntigravityOutput(JSON.stringify({ status: "SUCCESS" }))
      ).toThrow("no structured result");
      expect(() => parseAntigravityOutput("garbage output")).toThrow(
        "Failed to parse Antigravity CLI JSON output"
      );
    });

    it("rejects a non-JSON execute seam output", async () => {
      vi.spyOn(spawnUtil, "runFixedCommand").mockResolvedValue({
        stdout: "not json at all",
        stderr: "",
      });

      await expect(
        executeAntigravityCli(options({ providerBin: "/fake/agy" }))
      ).rejects.toBeInstanceOf(ModlensProviderError);
    });
  });
});
