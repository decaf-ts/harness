import { afterEach, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository } from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import {
  getDefaultLlmCredentialResolver,
  setDefaultLlmCredentialResolver,
} from "../../../../src/backend/core/credentials";
import * as llmCore from "../../../../src/backend/core/llm/public";
import { createChatCompletionsAdapter } from "../../src/backend/adapters";
import { testProviderModel } from "../../src/backend/services/connection-test";
import { ProvidersService } from "../../src/backend/services/ProvidersService";
import { ProviderEgressError, ProviderValidationError } from "../../src/shared/errors";
import { CustomProvider } from "../../src/shared/models/CustomProvider";
import type { ProviderWriteRequest } from "../../src/shared/contracts";
import { newSelector, resetProviderPersistenceCaches } from "./support";

const BASE_URL = "https://api.example.com/v1";
const ALIAS = "providers-models";

/** One request `/models` would have received. */
interface Call {
  url: string;
  auth: string | null;
}

describe("model records, protocol and listing of a provider", () => {
  let root: string;
  let adapter: HarnessFilesystemAdapter;
  let service: ProvidersService;
  let llm: LlmSelector;
  let answer: (init: RequestInit) => Promise<Response>;
  let calls: Call[];

  /** Starts a life of the service on the data folder: nothing else survives. */
  const start = async (): Promise<void> => {
    adapter = new HarnessFilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      ALIAS
    );
    await adapter.initialize();
    Adapter.setCurrent(ALIAS);
    resetProviderPersistenceCaches();
    Repository.forModel(CustomProvider, ALIAS);
    llm = newSelector();
    service = new ProvidersService();
    llm.registerAdapter("*", createChatCompletionsAdapter(llmCore));
    await service.attach({
      llm,
      llmCore,
      egress: {
        resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
        fetchImpl: (async (url: unknown, init: RequestInit = {}) => {
          calls.push({
            url: String(url),
            auth: new Headers(init.headers).get("authorization"),
          });
          return answer(init);
        }) as typeof fetch,
      },
    });
  };
  const stop = async (): Promise<void> => {
    service.dispose();
    await adapter.shutdown();
    Adapter.unregister(ALIAS);
    resetProviderPersistenceCaches();
  };
  const restart = async (): Promise<void> => {
    await stop();
    await start();
  };

  beforeEach(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-provider-models-"));
    calls = [];
    answer = async () => Response.json({ data: [] });
    await start();
  });
  afterEach(async () => {
    await stop();
    await rm(root, { recursive: true, force: true });
  });

  const request = (more: Partial<ProviderWriteRequest> = {}): ProviderWriteRequest => ({
    id: "acme",
    label: "Acme",
    baseUrl: BASE_URL,
    models: ["alpha"],
    ...more,
  });
  const file = (): string => join(root, ALIAS, "harness_provider_settings", "acme.json");
  const list = (more: Record<string, unknown> = {}) =>
    service.listModels({ baseUrl: BASE_URL, ...more });

  it("[C26-models] reads the plain ids of an older row as records, and keeps listing it", async () => {
    await service.create(request({ models: ["alpha", "beta"] }));
    await stop();
    const stored = JSON.parse(readFileSync(file(), "utf8"));
    stored.record.models = ["alpha", "beta"];
    delete stored.record.protocol;
    const old = JSON.stringify(stored);
    writeFileSync(file(), old);

    await start();
    expect((await service.get("acme")).models).toEqual([{ id: "alpha" }, { id: "beta" }]);
    expect(llm.configuredProviders()).toMatchObject([{ id: "acme", models: ["alpha", "beta"] }]);
    // reading does not write; saving does, in the new shape
    expect(readFileSync(file(), "utf8")).toBe(old);
    await service.update("acme", { label: "Renamed" });
    expect(JSON.parse(readFileSync(file(), "utf8")).record).toMatchObject({
      label: "Renamed",
      models: [{ id: "alpha" }, { id: "beta" }],
      protocol: "openai-completions",
    });
  });

  it("[C26-protocol] reads an older row without a protocol as chat completions", async () => {
    await service.create(request());
    await stop();
    const stored = JSON.parse(readFileSync(file(), "utf8"));
    delete stored.record.protocol;
    writeFileSync(file(), JSON.stringify(stored));
    await start();
    expect((await service.list()).map((row) => row.protocol)).toEqual(["openai-completions"]);
  });

  it("loads and saves a row stored without the fields that became required", async () => {
    await service.create(request());
    await stop();
    const stored = JSON.parse(readFileSync(file(), "utf8"));
    delete stored.record.protocol;
    delete stored.record.createdAt;
    delete stored.record.updatedAt;
    delete stored.record.enabled;
    writeFileSync(file(), JSON.stringify(stored));

    await start();
    // Without the switch it stays off, as before.
    expect((await service.get("acme")).enabled).toBe(false);
    expect(llm.configuredProviders()).toEqual([]);
    await service.update("acme", { label: "Renamed" });
    expect(JSON.parse(readFileSync(file(), "utf8")).record).toMatchObject({
      label: "Renamed",
      enabled: false,
      createdAt: expect.any(Number),
      updatedAt: expect.any(Number),
    });
  });

  it("[C16] keeps fetched and typed records, and offers exactly their ids", async () => {
    const models = [
      { id: "fetched", name: "Fetched", contextWindow: 262_144, maxTokens: 8_192 },
      { id: "typed" },
    ];
    await service.create(request({ models, enabled: true }));
    await service.update("acme", { order: 3 });
    // a connection test writes the row again
    answer = async () =>
      Response.json({ data: [{ id: "fetched", additional_speed_tiers: ["fast"] }] });
    expect((await service.test("acme")).ok).toBe(true);
    await restart();
    expect(await service.get("acme")).toMatchObject({
      models,
      protocol: "openai-completions",
      fastModels: ["fetched"],
    });
    expect(llm.configuredProviders()).toMatchObject([{ id: "acme", models: ["fetched", "typed"] }]);
  });

  it("keeps a row disabled after a restart", async () => {
    await service.create(request({ enabled: false }));
    await restart();
    expect((await service.get("acme")).enabled).toBe(false);
    expect(llm.configuredProviders()).toEqual([]);
  });

  it("refuses a record that is not a model", async () => {
    for (const models of [[{ name: "no id" }], [{ id: "a", contextWindow: -1 }], [{ id: "a b" }]]) {
      await expect(service.create(request({ models: models as never }))).rejects.toBeInstanceOf(
        ProviderValidationError
      );
    }
  });

  it.each(["smoke-signals"])(
    "refuses the protocol %s and stores nothing",
    async (protocol) => {
      await expect(service.create(request({ protocol }))).rejects.toMatchObject({ code: 400 });
      expect(await service.list()).toEqual([]);
      await service.create(request());
      await expect(service.update("acme", { protocol })).rejects.toMatchObject({ code: 400 });
      expect((await service.get("acme")).protocol).toBe("openai-completions");
      calls.length = 0;
      await expect(list({ protocol })).rejects.toMatchObject({ code: 400 });
      expect(calls).toEqual([]);
    }
  );

  /** The body a turn on `model` would send, through the registered adapter. */
  const bodyOf = async (model: string, more: Record<string, unknown> = {}) => {
    await llm.ensureReady();
    const client = (await llm.clientFor("acme", model)) as unknown as {
      buildRequestBody(request: unknown): Record<string, unknown>;
    };
    return client.buildRequestBody({ messages: [], ...more });
  };
  const thinker = {
    id: "alpha",
    maxTokens: 500,
    vision: true,
    reasoningEfforts: ["low", "deep"],
    reasoningParameters: { deep: { thinking: { budget: 9 } } },
  };

  it("keeps the model fields on disk and sends what the model declares", async () => {
    await service.create(request({ models: [thinker, { id: "plain" }] }));
    await restart();
    expect((await service.get("acme")).models).toEqual([thinker, { id: "plain" }]);
    expect(llm.providerDescriptor("acme")).toMatchObject({
      modelCapabilities: { alpha: { efforts: ["low", "deep"], vision: true } },
    });
    expect(llm.providerDescriptor("acme")?.efforts).toBeUndefined();

    const deep = await bodyOf("alpha", { reasoning: { effort: "deep" } });
    expect(deep).toMatchObject({ thinking: { budget: 9 }, max_tokens: 500 });
    expect(deep).not.toHaveProperty("reasoning_effort");
    expect(await bodyOf("alpha", { reasoning: { effort: "low" }, maxTokens: 9 })).toMatchObject({
      reasoning_effort: "low",
      max_tokens: 9,
    });
    expect((await bodyOf("alpha", { maxTokens: 900 })).max_tokens).toBe(500);
    const plain = await bodyOf("plain", { reasoning: { effort: "low" } });
    expect(plain).not.toHaveProperty("reasoning_effort");
    expect(plain).not.toHaveProperty("max_tokens");
  });

  it("publishes the registered context window of a model", async () => {
    await service.create(request({ models: [{ id: "alpha", contextWindow: 32000 }] }));
    expect(llm.providerDescriptor("acme")?.modelCapabilities).toEqual({
      alpha: { contextWindow: 32000 },
    });
  });

  it("keeps the effort table for a provider whose models bring no level", async () => {
    await service.create(request({ id: "openai" }));
    expect(llm.effortsOf("openai", "alpha")).toContain("high");
    expect(llm.providerDescriptor("openai")?.efforts).toContain("high");
  });

  it("refuses a reasoning mapping that the server or the model does not allow", async () => {
    const mappings = [
      ...["model", "messages", "stream", "stream_options", "tools", "tool_choice", "max_tokens", "max_completion_tokens"].map(
        (key) => ({ deep: { [key]: 1 } })
      ),
      { other: {} },
      { deep: 1 },
      { deep: { at: new Date() } },
      { deep: { text: "x".repeat(5000) } },
      [],
    ];
    for (const reasoningParameters of mappings) {
      await expect(
        service.create(request({ models: [{ ...thinker, reasoningParameters } as never] }))
      ).rejects.toBeInstanceOf(ProviderValidationError);
    }
  });

  it("offers the enabled models in order and takes the first as the default", async () => {
    const created = await service.create(
      request({ models: [{ id: "off", enabled: false }, { id: "beta" }, { id: "gamma" }] })
    );
    expect(created.defaultModel).toBe("beta");
    expect(llm.providers().find((entry) => entry.id === "acme")?.models).toEqual(["beta", "gamma"]);
    const none = await service.update("acme", { models: [{ id: "beta", enabled: false }] });
    expect(none).toMatchObject({ defaultModel: "beta", models: [{ id: "beta", enabled: false }] });
    expect(llm.hasProvider("acme")).toBe(false);
  });

  it("stores a provider without models and offers it only with an enabled one", async () => {
    const created = await service.create(request({ models: [] }));
    expect(created).toMatchObject({ models: [], enabled: true });
    expect(created.defaultModel).toBeUndefined();
    expect(llm.hasProvider("acme")).toBe(false);

    answer = async () => Response.json({ data: [{ id: "alpha" }] });
    await restart();
    expect(llm.hasProvider("acme")).toBe(false);
    expect(await service.test("acme")).toMatchObject({ ok: true });
    expect((await list({ id: "acme" })).models).toEqual([{ id: "alpha" }]);

    // The first enabled model registers it, with the switch untouched.
    await service.update("acme", { models: ["alpha"] });
    expect(llm.hasProvider("acme")).toBe(true);
    await service.setDefault("acme", "alpha");

    const emptied = await service.update("acme", { models: [] });
    expect(emptied.models).toEqual([]);
    expect(emptied.defaultModel).toBeUndefined();
    expect(llm.hasProvider("acme")).toBe(false);
    expect(await service.getDefault()).toBeUndefined();
    await restart();
    expect((await service.get("acme")).models).toEqual([]);
  });

  it("keeps a save made while a connection test ran", async () => {
    await service.create(request({ models: ["m1", "m2"] }));
    let held!: (response: Response) => void;
    answer = () => new Promise<Response>((resolve) => (held = resolve));
    const test = service.test("acme");
    while (!held) await new Promise((resolve) => setImmediate(resolve));
    answer = async () => Response.json({ data: [] });
    await service.update("acme", {
      baseUrl: "https://new.example.com/v1",
      models: [{ id: "m1", enabled: false }, { id: "m2" }],
    });
    held(Response.json({ data: [{ id: "m1", service_tiers: [{ id: "priority" }] }] }));
    await test;
    expect(await service.get("acme")).toMatchObject({
      baseUrl: "https://new.example.com/v1",
      models: [{ id: "m1", enabled: false }, { id: "m2" }],
    });
  });

  it("moves the chat off a default model that is turned off", async () => {
    await service.create(request({ models: ["alpha", "beta"] }));
    await service.setDefault("acme", "alpha");
    await service.update("acme", { models: [{ id: "alpha", enabled: false }, { id: "beta" }] });
    expect(await service.getDefault()).toBeUndefined();
    expect(llm.resolveSelection()).toMatchObject({ provider: "acme", model: "beta" });
  });

  it("asks the provider again only when the address or the key changes", async () => {
    await service.create(request());
    calls.length = 0;
    await service.update("acme", { label: "B", enabled: false, order: 2 });
    await service.update("acme", { models: ["beta", "alpha"] });
    expect(calls).toEqual([]);
    await service.update("acme", { baseUrl: `${BASE_URL}/other` });
    expect(calls).toHaveLength(1);
  });

  it("gives up on a model that starts to answer and stalls", async () => {
    const result = await testProviderModel({
      llmCore,
      providerId: "acme",
      model: "alpha",
      baseUrl: BASE_URL,
      apiKey: "typed-key",
      timeoutMs: 50,
      resolveHost: async () => [{ address: "93.184.216.34", family: 4 }],
      fetchImpl: (async () => new Response(new ReadableStream())) as typeof fetch,
    });
    expect(result).toMatchObject({ ok: false, timedOut: true, status: 200 });
  });

  it("makes a free id from the name, once", async () => {
    const make = (label: string) =>
      service.create({ label, baseUrl: BASE_URL, models: ["alpha"] });
    expect((await make("Ácme Gateway!")).id).toBe("acme-gateway");
    expect((await make("Acme  gateway")).id).toBe("acme-gateway-2");
    expect((await make("Mock")).id).toBe("mock-2");
    expect((await make("123")).id).toBe("provider");
    expect((await make("constructor")).id).toBe("constructor-2");
    expect((await service.update("acme-gateway", { label: "Other" })).id).toBe("acme-gateway");
  });

  it("tests one model with a minimal message and repeats nothing of a refusal", async () => {
    await service.create(
      request({ models: [{ id: "alpha", enabled: false }], apiKey: undefined })
    );
    expect(await service.testModel("acme", "alpha")).toMatchObject({
      ok: false,
      reason: "The provider has no API key",
    });
    process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = "MODEL_TEST_KEY";
    process.env.MODEL_TEST_KEY = "secret-key";
    try {
      await service.update("acme", { credentialRef: "${credential:MODEL_TEST_KEY}" });
      calls.length = 0;
      let sent: unknown;
      answer = async (init) => {
        sent = JSON.parse(String(init.body));
        return new Response('data: {"choices":[]}\n\n');
      };
      expect(await service.testModel("acme", "alpha")).toMatchObject({ ok: true, status: 200 });
      expect(sent).toMatchObject({ model: "alpha", max_tokens: 1 });
      expect(calls).toEqual([{ url: `${BASE_URL}/chat/completions`, auth: "Bearer secret-key" }]);

      for (const [reply, reason] of [
        [new Response("echo secret-key", { status: 401 }), "rejected"],
        [new Response("echo secret-key", { status: 500 }), "status 500"],
        [new Response('data: {"error":"echo secret-key"}\n\n'), "did not answer"],
      ] as const) {
        answer = async () => reply;
        const result = await service.testModel("acme", "alpha");
        expect(result).toMatchObject({ ok: false, reason: expect.stringContaining(reason) });
        expect(JSON.stringify(result)).not.toContain("secret-key");
      }
      await expect(service.testModel("acme", "ghost")).rejects.toBeInstanceOf(
        ProviderValidationError
      );
    } finally {
      delete process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS;
      delete process.env.MODEL_TEST_KEY;
    }
  });

  it("tests one model with the values of the form and stores nothing", async () => {
    let sent: unknown;
    answer = async (init) => {
      sent = JSON.parse(String(init.body));
      return new Response('data: {"choices":[]}\n\n');
    };
    const result = await service.testModelInForm({
      model: "alpha",
      baseUrl: BASE_URL,
      protocol: "openai-completions",
      apiKey: "typed-key",
      apiKeyOrigin: BASE_URL,
    });
    expect(result).toMatchObject({ ok: true, status: 200, model: "alpha" });
    expect(sent).toMatchObject({ model: "alpha", max_tokens: 1 });
    expect(calls).toEqual([{ url: `${BASE_URL}/chat/completions`, auth: "Bearer typed-key" }]);
    expect(await service.list()).toEqual([]);
    await expect(
      service.testModelInForm({ model: "", baseUrl: BASE_URL, apiKey: "typed-key" })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    await expect(
      service.testModelInForm({
        model: "alpha",
        baseUrl: BASE_URL,
        apiKey: "typed-key",
        apiKeyOrigin: "https://other.example.com/v1",
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    await expect(
      service.testModelInForm({
        model: "alpha",
        baseUrl: BASE_URL,
        credentialRef: "${credential:MODEL_TEST_KEY}",
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("reads vision and reasoning levels the listing tells, and no other", async () => {
    answer = async () =>
      Response.json({
        data: [
          { id: "a", architecture: { input_modalities: ["text", "image"] }, reasoning: { supported_efforts: ["high", "low"] } },
          { id: "b", input_modalities: ["text"] },
          { id: "c", capabilities: { vision: true }, reasoning: { supported_efforts: null } },
          { id: "vision-thinking", supported_parameters: ["reasoning"] },
        ],
      });
    expect((await list()).models).toEqual([
      { id: "a", vision: true, reasoningEfforts: ["low", "high"] },
      { id: "b", vision: false },
      { id: "c", vision: true },
      { id: "vision-thinking" },
    ]);
  });

  it("lists the records with the fields the provider gives", async () => {
    answer = async () =>
      Response.json({
        data: [
          { id: "one", display_name: "One", context_length: 1000, max_completion_tokens: 10 },
          { id: "two", name: "Two", context_window: 2000, max_output_tokens: 20 },
          { id: "three", context_window: "many" },
          { id: "one" },
          { name: "no id" },
        ],
      });
    expect(await list({ apiKey: "typed-key" })).toEqual({
      supported: true,
      status: 200,
      models: [
        { id: "one", name: "One", contextWindow: 1000, maxTokens: 10 },
        { id: "two", name: "Two", contextWindow: 2000, maxTokens: 20 },
        { id: "three" },
      ],
    });
    expect(calls).toEqual([{ url: `${BASE_URL}/models`, auth: "Bearer typed-key" }]);
  });

  it.each([404, 405])("[C14-%s] says the provider has no listing", async (status) => {
    answer = async () => new Response("no", { status });
    expect(await list()).toEqual({ supported: false, models: [] });
  });

  it.each([401, 403])("[C14-%s] gives the reason of a refused key", async (status) => {
    answer = async () => new Response("no", { status });
    expect(await list({ apiKey: "wrong" })).toEqual({
      supported: true,
      status,
      models: [],
      reason: expect.stringContaining("rejected"),
    });
  });

  it("[C14-timeout] gives the reason of a provider that does not answer", async () => {
    answer = () => Promise.reject(new DOMException("late", "TimeoutError"));
    expect(await list()).toEqual({
      supported: true,
      models: [],
      timedOut: true,
      reason: expect.stringContaining("timed out"),
    });
  });

  it("[C14-400] refuses an invalid request", async () => {
    for (const body of [
      {},
      { baseUrl: "ftp://api.example.com" },
      { baseUrl: "two words" },
      { baseUrl: BASE_URL, apiKey: "a", credentialRef: "${credential:B}" },
      { baseUrl: BASE_URL, apiKey: "a\r\nx: y" },
    ]) {
      await expect(service.listModels(body as never)).rejects.toMatchObject({ code: 400 });
    }
    expect(calls).toEqual([]);
  });

  it("refuses a link-local address", async () => {
    await expect(list({ baseUrl: "http://169.254.0.8/v1" })).rejects.toBeInstanceOf(
      ProviderEgressError
    );
    expect(calls).toEqual([]);
  });

  it("gives each protocol its adapter, and keeps a selected provider answering when saved", async () => {
    await service.create(request({ protocol: "anthropic-messages" }));
    await llm.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
    const adapterOf = async (): Promise<string> => (await llm.clientFor("acme", "alpha")).constructor.name;
    expect(await adapterOf()).toBe("SdkLlmService");
    await llm.selectProvider("acme");

    await service.update("acme", { label: "Renamed" });
    expect([llm.bound, llm.provider]).toEqual([true, "acme"]);
    for (const [protocol, adapter] of [
      ["openai-completions", "ChatCompletionsLlmService"],
      ["google-generative-ai", "SdkLlmService"],
    ] as const) {
      await service.update("acme", { protocol });
      expect([llm.bound, llm.provider, llm.providerService.constructor.name]).toEqual([true, "acme", adapter]);
    }
    await service.remove("acme");
    expect(llm.providerDescriptor("acme")).toBeUndefined();
  });

  it("binds the selected provider again when its key or address changes, on the same model", async () => {
    const before = getDefaultLlmCredentialResolver();
    setDefaultLlmCredentialResolver({ resolve: async (value) => `key-of-${value}` });
    try {
      await service.create(request({ models: ["alpha", "beta"], credentialRef: "${credential:FIRST}" }));
      await llm.boot({ provider: "mock", baseUrl: "mock://llm", model: "mock-model" });
      await llm.selectProvider("acme", { model: "beta" });
      const bound = (): Record<string, any> => (llm.providerService as any).config;

      await service.update("acme", { credentialRef: "${credential:SECOND}" });
      expect(bound().apiKey).toContain("SECOND");
      expect(llm.modelName).toBe("beta");

      await service.update("acme", { baseUrl: `${BASE_URL}/other`, credentialRef: "${credential:SECOND}" });
      expect([bound().baseUrl, llm.modelName]).toEqual([`${BASE_URL}/other`, "beta"]);
    } finally {
      setDefaultLlmCredentialResolver(before);
    }
  });
});
