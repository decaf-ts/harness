import "reflect-metadata";
import { LlmSelector } from "../../../../src/core/llm/LlmSelector";
import {
  BaseLlmService,
  DeepSeekHttpClient,
  resolveLlmConfig,
  type LlmClient,
  type LlmServiceConfig,
  type LlmStreamChunk,
} from "../../../../src/core/llm/LlmService";
import { LlmServiceError } from "../../../../src/shared/errors";
import type {
  LlmProviderContribution,
  LlmProviderServiceConstructor,
} from "../../../../src/shared/llm/decorators";

const CONTRIBUTED_ID = "fixture-contributed";

class FixtureContributedService extends BaseLlmService {
  protected readonly providerId = CONTRIBUTED_ID;

  protected resolveConfig(explicit?: LlmServiceConfig): LlmServiceConfig {
    const resolved = resolveLlmConfig(CONTRIBUTED_ID, explicit);
    return {
      ...resolved,
      provider: CONTRIBUTED_ID,
      baseUrl: resolved.baseUrl || "https://fixture.example/v1",
      model: resolved.model || "fixture-mini",
    };
  }

  protected createClient(config: LlmServiceConfig): LlmClient {
    return new DeepSeekHttpClient(config);
  }
}

const contributed: LlmProviderContribution = {
  kind: "llm-provider",
  id: CONTRIBUTED_ID,
  label: "Fixture Contributed",
  models: ["fixture-mini", "fixture-large"],
  defaultModel: "fixture-mini",
  baseUrl: "https://fixture.example/v1",
  order: 55,
  settings: {
    fields: [
      {
        key: "apiKey",
        label: "API key",
        type: "secret",
        required: true,
        envVar: "FIXTURE_LLM_API_KEY",
      },
    ],
  },
  service: FixtureContributedService as LlmProviderServiceConstructor,
};

function sseResponse(frames: string[]): Response {
  return new Response(frames.join(""), {
    status: 200,
    headers: { "content-type": "text/event-stream" },
  });
}

function streamFrames(text: string, model: string): string[] {
  return [
    `data: ${JSON.stringify({
      model,
      choices: [{ delta: { content: text } }],
      usage: { prompt_tokens: 2, completion_tokens: 3, total_tokens: 5 },
    })}\n\n`,
    "data: [DONE]\n\n",
  ];
}

describe("LlmSelector provider registration", () => {
  let selector: LlmSelector;
  const disposers: Array<() => void> = [];

  const register = (
    contribution: LlmProviderContribution
  ): (() => void) => {
    const dispose = selector.registerProvider(contribution);
    disposers.push(dispose);
    return dispose;
  };

  beforeEach(() => {
    selector = new LlmSelector();
    disposers.length = 0;
  });

  afterEach(async () => {
    while (disposers.length) disposers.pop()!();
    await selector.shutdown().catch(() => undefined);
  });

  it("starts with the built-in deepseek, mock, and custom providers only", () => {
    expect(selector.providers().map((provider) => provider.id)).toEqual([
      "deepseek",
      "mock",
      "custom",
    ]);
  });

  it("registers a contributed provider and exposes its descriptor and models", () => {
    register(contributed);

    const descriptor = selector
      .providers()
      .find((provider) => provider.id === CONTRIBUTED_ID);

    expect(descriptor).toMatchObject({
      id: CONTRIBUTED_ID,
      label: "Fixture Contributed",
      models: ["fixture-mini", "fixture-large"],
      defaultModel: "fixture-mini",
      baseUrl: "https://fixture.example/v1",
      order: 55,
    });
    expect(descriptor).not.toHaveProperty("service");
    expect(selector.models(CONTRIBUTED_ID)).toEqual([
      "fixture-mini",
      "fixture-large",
    ]);
    expect(selector.models()).toEqual(
      expect.arrayContaining([
        "deepseek-flash",
        "deepseek-v4-pro",
        "mock-model",
        "fixture-mini",
        "fixture-large",
      ])
    );
  });

  it("restores the previous state when the registration disposer runs", () => {
    const dispose = register(contributed);
    expect(selector.models(CONTRIBUTED_ID)).toHaveLength(2);

    dispose();

    expect(selector.models(CONTRIBUTED_ID)).toEqual([]);
    expect(selector.providers().map((provider) => provider.id)).toEqual([
      "deepseek",
      "mock",
      "custom",
    ]);
  });

  it("replaces an existing provider id and restores it on dispose", () => {
    const disposeFirst = register(contributed);
    const disposeSecond = register({
      ...contributed,
      label: "Replacement",
      models: ["replacement-model"],
      defaultModel: "replacement-model",
    });

    expect(
      selector.providers().find((provider) => provider.id === CONTRIBUTED_ID)
        ?.models
    ).toEqual(["replacement-model"]);

    disposeSecond();
    expect(selector.models(CONTRIBUTED_ID)).toEqual([
      "fixture-mini",
      "fixture-large",
    ]);

    disposeFirst();
    expect(selector.models(CONTRIBUTED_ID)).toEqual([]);
  });

  it("rejects an empty id, empty models, unknown kind, and invalid service", () => {
    expect(() =>
      selector.registerProvider({ ...contributed, id: "  " })
    ).toThrow(LlmServiceError);
    expect(() =>
      selector.registerProvider({ ...contributed, models: [] })
    ).toThrow(LlmServiceError);
    expect(() =>
      selector.registerProvider({
        ...contributed,
        kind: "other-kind" as never,
      })
    ).toThrow(LlmServiceError);
    expect(() =>
      selector.registerProvider({
        ...contributed,
        service: "not-a-constructor" as never,
      })
    ).toThrow(LlmServiceError);
  });

  it("selects a contributed provider and streams through the injected fetch", async () => {
    register(contributed);
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const stubFetch = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return sseResponse(
        streamFrames("fixture-streamed completion", "fixture-large")
      );
    };

    const descriptor = await selector.selectProvider(CONTRIBUTED_ID, {
      model: "fixture-large",
      baseUrl: "https://fixture.example/v1",
      apiKey: "fixture-secret-key",
      fetch: stubFetch as never,
    });

    expect(descriptor.id).toBe(CONTRIBUTED_ID);
    expect(selector.provider).toBe(CONTRIBUTED_ID);
    expect(selector.modelName).toBe("fixture-large");
    expect(selector.providerService).toBeInstanceOf(FixtureContributedService);

    const chunks: LlmStreamChunk[] = [];
    const response = await selector.stream(
      {
        messages: [
          { id: "user-1", role: "user", content: "hello fixture" },
        ],
      },
      (chunk) => {
        chunks.push(chunk);
      }
    );

    expect(response.message.content).toBe("fixture-streamed completion");
    expect(response.finishReason).toBe("stop");
    expect(chunks.map((chunk) => chunk.type)).toContain("text-delta");
    expect(chunks.map((chunk) => chunk.type)).toContain("finish");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://fixture.example/v1/chat/completions"
    );
    expect(
      (calls[0].init.headers as Record<string, string>).authorization
    ).toBe("Bearer fixture-secret-key");
  });

  it("rejects an unknown provider id", async () => {
    await expect(
      selector.selectProvider("does-not-exist")
    ).rejects.toBeInstanceOf(LlmServiceError);
  });

  it("keeps deepseek and mock selectable alongside a contributed provider", async () => {
    register(contributed);

    await selector.selectProvider("mock", {
      responses: [{ text: "mock still works", finishReason: "stop" }],
    });
    expect(selector.provider).toBe("mock");
    const response = await selector.stream(
      { messages: [{ id: "user-1", role: "user", content: "hi" }] },
      () => undefined
    );
    expect(response.message.content).toBe("mock still works");

    await selector.selectProvider("deepseek", {
      baseUrl: "https://api.deepseek.com",
      apiKey: "deepseek-key",
      model: "deepseek-flash",
    });
    expect(selector.provider).toBe("deepseek");
    expect(selector.modelName).toBe("deepseek-flash");
    expect(selector.providerService).toBeInstanceOf(BaseLlmService);
    expect(selector.providers().map((provider) => provider.id)).toEqual(
      expect.arrayContaining(["deepseek", "mock", "custom", CONTRIBUTED_ID])
    );
  });
});
