import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import {
  LLM_PROVIDER_FIXTURE,
  LLM_PROVIDER_FIXTURE_ID,
  PLUGIN_FIXTURES_ROOT,
  type CatalogBody,
} from "./plugins-v2-support";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-llm-provider-fixture-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-llm-provider-fixture-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

const FIXTURE_LLM_API_KEY_VALUE = "fixture-api-key-value-never-catalogued";
process.env.FIXTURE_LLM_API_KEY = FIXTURE_LLM_API_KEY_VALUE;

jest.setTimeout(90000);

interface LlmProviderDescriptorLike {
  id: string;
  models: string[];
  label?: string;
  defaultModel?: string;
  baseUrl?: string;
  order?: number;
  pluginId?: string;
  settings?: {
    fields: Array<Record<string, any>>;
  };
}

interface LlmSelectorLike {
  providers(): LlmProviderDescriptorLike[];
  models(providerId?: string): string[];
  selectProvider(
    providerId: string,
    options?: Record<string, any>
  ): Promise<LlmProviderDescriptorLike>;
  stream(
    request: {
      messages: Array<{ id: string; role: string; content: string }>;
    },
    onChunk: (chunk: Record<string, any>) => void
  ): Promise<{
    message: { content: string };
    finishReason: string;
  }>;
  readonly provider: string;
  readonly modelName: string;
}

function hasFunction(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (Array.isArray(value)) return value.some(hasFunction);
  if (value && typeof value === "object") {
    return Object.values(value as Record<string, unknown>).some(hasFunction);
  }
  return false;
}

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

describe("harness server integration: @llmProvider loader v2 scan and selection", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let selector: LlmSelectorLike;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2256-llm-provider" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [LLM_PROVIDER_FIXTURE],
    });
    baseUrl = serverUrl(server);
    selector = await libService<LlmSelectorLike>("harness-llm");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("registers the built-in openai provider and both models on a default-profile boot", async () => {
    const catalog = await request<CatalogBody>(
      `${baseUrl}/plugins/ui-contributions`
    );
    expect(catalog.status).toBe(200);
    expect(Array.isArray(catalog.body.llmProviders)).toBe(true);

    const openai = catalog.body.llmProviders!.find(
      (entry) => entry.id === "openai"
    );
    expect(openai).toBeDefined();
    expect(openai?.models).toEqual(["gpt-5-mini", "gpt-5"]);
    expect(openai?.label).toBe("OpenAI");
    expect(openai?.defaultModel).toBe("gpt-5-mini");
    expect(openai).not.toHaveProperty("service");
    expect(hasFunction(openai)).toBe(false);
    expect(selector.models("openai")).toEqual(["gpt-5-mini", "gpt-5"]);

    const listed = selector
      .providers()
      .find((entry) => entry.id === "openai");
    expect(listed).toMatchObject({
      id: "openai",
      models: ["gpt-5-mini", "gpt-5"],
      defaultModel: "gpt-5-mini",
      baseUrl: "https://api.openai.com/v1",
    });
    expect(listed).not.toHaveProperty("service");
  });

  it("activates the v2 fixture and exposes its decorated provider in the selector and catalog", async () => {
    const statuses = await server.loader.status();
    const fixtureStatus = statuses.find(
      (entry) => entry.name === LLM_PROVIDER_FIXTURE
    );
    expect(fixtureStatus).toBeDefined();
    expect(fixtureStatus?.enabled).toBe(true);
    expect(fixtureStatus?.error).toBeUndefined();

    const descriptor = selector
      .providers()
      .find((entry) => entry.id === LLM_PROVIDER_FIXTURE_ID);
    expect(descriptor).toMatchObject({
      id: LLM_PROVIDER_FIXTURE_ID,
      label: "Fixture Contributed",
      models: ["fixture-mini", "fixture-large"],
      defaultModel: "fixture-mini",
      baseUrl: "https://fixture.example/v1",
      order: 55,
      pluginId: "llm-provider-fixture",
    });
    expect(descriptor).not.toHaveProperty("service");
    expect(hasFunction(descriptor)).toBe(false);

    const catalog = await request<CatalogBody>(
      `${baseUrl}/plugins/ui-contributions`
    );
    expect(catalog.status).toBe(200);

    const catalogued = catalog.body.llmProviders!.find(
      (entry) => entry.id === LLM_PROVIDER_FIXTURE_ID
    );
    expect(catalogued).toMatchObject({
      id: LLM_PROVIDER_FIXTURE_ID,
      pluginId: "llm-provider-fixture",
      models: ["fixture-mini", "fixture-large"],
      defaultModel: "fixture-mini",
    });
    expect(catalogued).not.toHaveProperty("service");
    expect(hasFunction(catalogued)).toBe(false);

    const apiKeyField = catalogued?.settings?.fields.find(
      (field: Record<string, any>) => field.key === "apiKey"
    );
    expect(apiKeyField).toMatchObject({
      key: "apiKey",
      type: "secret",
      required: true,
      envVar: "FIXTURE_LLM_API_KEY",
    });
    expect(apiKeyField).not.toHaveProperty("value");

    const modelField = catalogued?.settings?.fields.find(
      (field: Record<string, any>) => field.key === "model"
    );
    expect(modelField).toMatchObject({
      key: "model",
      type: "select",
      default: "fixture-mini",
    });
    expect(modelField?.options).toEqual([
      { value: "fixture-mini", label: "Fixture Mini" },
      { value: "fixture-large", label: "Fixture Large" },
    ]);

    const catalogText = JSON.stringify(catalog.body);
    expect(catalogText).not.toContain("fixture-secret-key");
    expect(catalogText).not.toContain(FIXTURE_LLM_API_KEY_VALUE);
  });

  it("selects the contributed provider with a stubbed fetch and streams the completion", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const stubFetch = async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return sseResponse(
        streamFrames("fixture-streamed completion", "fixture-large")
      );
    };

    const descriptor = await selector.selectProvider(
      LLM_PROVIDER_FIXTURE_ID,
      {
        model: "fixture-large",
        baseUrl: "https://fixture.example/v1",
        apiKey: "fixture-secret-key",
        fetch: stubFetch,
      }
    );

    expect(descriptor.id).toBe(LLM_PROVIDER_FIXTURE_ID);
    expect(selector.provider).toBe(LLM_PROVIDER_FIXTURE_ID);
    expect(selector.modelName).toBe("fixture-large");

    const chunks: Array<Record<string, any>> = [];
    const response = await selector.stream(
      { messages: [{ id: "user-1", role: "user", content: "hello fixture" }] },
      (chunk) => {
        chunks.push(chunk);
      }
    );

    expect(response.message.content).toBe("fixture-streamed completion");
    expect(response.finishReason).toBe("stop");
    expect(chunks.map((chunk) => chunk.type)).toContain("text-delta");
    expect(chunks.map((chunk) => chunk.type)).toContain("finish");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://fixture.example/v1/chat/completions");
    expect(
      (calls[0].init.headers as Record<string, string>).authorization
    ).toBe("Bearer fixture-secret-key");

    const afterSelection = await request<CatalogBody>(
      `${baseUrl}/plugins/ui-contributions`
    );
    expect(JSON.stringify(afterSelection.body)).not.toContain(
      "fixture-secret-key"
    );
  });

  it("keeps the built-in deepseek and mock providers selectable", async () => {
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
      model: "deepseek-chat",
    });
    expect(selector.provider).toBe("deepseek");
    expect(selector.modelName).toBe("deepseek-chat");

    expect(selector.providers().map((entry) => entry.id)).toEqual(
      expect.arrayContaining([
        "deepseek",
        "mock",
        "openai",
        LLM_PROVIDER_FIXTURE_ID,
      ])
    );
  });

  it("unwinds the contributed provider from the selector and catalog on disable and advances catalogRevision", async () => {
    const before = await request<CatalogBody>(
      `${baseUrl}/plugins/ui-contributions`
    );
    expect(
      before.body.llmProviders!.some(
        (entry) => entry.id === LLM_PROVIDER_FIXTURE_ID
      )
    ).toBe(true);
    expect(selector.models(LLM_PROVIDER_FIXTURE_ID)).toEqual([
      "fixture-mini",
      "fixture-large",
    ]);

    const disabled = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(LLM_PROVIDER_FIXTURE)}/disable`
    );
    expect(disabled.status).toBe(201);

    const after = await request<CatalogBody>(
      `${baseUrl}/plugins/ui-contributions`
    );
    expect(after.status).toBe(200);
    expect(after.body.catalogRevision).toBeGreaterThan(
      before.body.catalogRevision
    );

    expect(
      after.body.llmProviders!.some(
        (entry) => entry.id === LLM_PROVIDER_FIXTURE_ID
      )
    ).toBe(false);
    expect(
      selector
        .providers()
        .some((entry) => entry.id === LLM_PROVIDER_FIXTURE_ID)
    ).toBe(false);
    expect(selector.models(LLM_PROVIDER_FIXTURE_ID)).toEqual([]);

    const statuses = await server.loader.status();
    expect(
      statuses.find((entry) => entry.name === LLM_PROVIDER_FIXTURE)?.enabled
    ).toBe(false);
  });

  it("re-registers the provider when the plugin is enabled again", async () => {
    const enabled = await postJson(
      `${baseUrl}/plugins/${encodeURIComponent(LLM_PROVIDER_FIXTURE)}/enable`
    );
    expect(enabled.status).toBe(201);

    expect(selector.models(LLM_PROVIDER_FIXTURE_ID)).toEqual([
      "fixture-mini",
      "fixture-large",
    ]);
    const catalog = await request<CatalogBody>(
      `${baseUrl}/plugins/ui-contributions`
    );
    const catalogued = catalog.body.llmProviders!.find(
      (entry) => entry.id === LLM_PROVIDER_FIXTURE_ID
    );
    expect(catalogued).toMatchObject({
      id: LLM_PROVIDER_FIXTURE_ID,
      pluginId: "llm-provider-fixture",
    });
    expect(catalogued).not.toHaveProperty("service");
  });
});
