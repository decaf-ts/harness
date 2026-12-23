import "reflect-metadata";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository } from "@decaf-ts/core";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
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
    await service.attach({
      llm,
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

  it.each(["openai-responses", "anthropic-messages", "google-generative-ai", "smoke-signals"])(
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
      models: [],
      reason: expect.stringContaining("rejected"),
    });
  });

  it("[C14-timeout] gives the reason of a provider that does not answer", async () => {
    answer = () => Promise.reject(new DOMException("late", "TimeoutError"));
    expect(await list()).toEqual({
      supported: true,
      models: [],
      reason: expect.stringContaining("timed out"),
    });
  });

  it("[C14-400] refuses an invalid request", async () => {
    for (const body of [
      {},
      { baseUrl: "http://api.example.com" },
      { baseUrl: "two words" },
      { baseUrl: BASE_URL, apiKey: "a", credentialRef: "${credential:B}" },
      { baseUrl: BASE_URL, apiKey: "a\r\nx: y" },
    ]) {
      await expect(service.listModels(body as never)).rejects.toMatchObject({ code: 400 });
    }
    expect(calls).toEqual([]);
  });

  it("refuses a private address", async () => {
    await expect(list({ baseUrl: "https://10.0.0.8/v1" })).rejects.toBeInstanceOf(
      ProviderEgressError
    );
    expect(calls).toEqual([]);
  });
});
