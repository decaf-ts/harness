import { afterAll, afterEach, beforeEach, describe, expect } from "vitest";
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer, type AddressInfo, type Socket } from "node:net";
import { randomUUID } from "node:crypto";
import { Adapter, ModelService } from "@decaf-ts/core";
import { RamAdapter } from "@decaf-ts/core/ram";
import { FilesystemAdapter } from "@decaf-ts/core/fs";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { ProvidersService } from "../../src/backend/services/ProvidersService";
import {
  ProviderConflictError,
  ProviderNotFoundError,
  ProviderValidationError,
} from "../../src/shared/errors";
import {
  PROVIDER_ADDED_EVENT,
  PROVIDER_CATALOG_CHANGED_EVENT,
  PROVIDER_DEFAULT_CHANGED_EVENT,
  PROVIDER_REMOVED_EVENT,
  PROVIDER_UPDATED_EVENT,
} from "../../src/shared/contracts";
import { CustomProvider } from "../../src/shared/models/CustomProvider";
import {
  ProviderDefault,
  PROVIDER_DEFAULT_ID,
} from "../../src/shared/models/ProviderDefault";
import type { ProviderWriteRequest } from "../../src/shared/contracts";
import {
  FakeBus,
  FakeSessions,
  bootRam,
  newSelector,
  resetProviderPersistenceCaches,
} from "./support";

const BASE_URL = "https://api.example.com/v1";

function request(overrides: Partial<ProviderWriteRequest> = {}): ProviderWriteRequest {
  return {
    id: "custom-openai",
    label: "Custom OpenAI",
    baseUrl: BASE_URL,
    models: ["model-a", "model-b"],
    defaultModel: "model-a",
    ...overrides,
  };
}

async function rawRow(id: string): Promise<CustomProvider> {
  return ModelService.forModel(CustomProvider).read(id) as Promise<CustomProvider>;
}

async function rawDefault(): Promise<ProviderDefault | undefined> {
  try {
    return (await ModelService.forModel(ProviderDefault).read(
      PROVIDER_DEFAULT_ID
    )) as ProviderDefault;
  } catch {
    return undefined;
  }
}

describe("ProvidersService descriptor validation and CRUD", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let llm: LlmSelector;
  let bus: FakeBus;
  let sessions: FakeSessions;

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    bus = new FakeBus();
    sessions = new FakeSessions();
    llm = newSelector();
    service = new ProvidersService();
    await service.attach({ llm, bus, sessions });
    bus.reset();
  });

  afterEach(async () => {
    service?.dispose();
    await adapter.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });

  it("creates, lists, reads, updates, and removes a custom provider", async () => {
    const created = await service.create(request());
    expect(created).toMatchObject({
      id: "custom-openai",
      label: "Custom OpenAI",
      baseUrl: BASE_URL,
      models: [{ id: "model-a" }, { id: "model-b" }],
      defaultModel: "model-a",
      enabled: true,
      hasCredential: false,
    });
    expect(typeof created.createdAt).toBe("number");
    expect(typeof created.updatedAt).toBe("number");
    expect(llm.hasProvider("custom-openai")).toBe(true);

    const list = await service.list();
    expect(list.map((entry) => entry.id)).toEqual(["custom-openai"]);
    expect((await service.get("custom-openai")).label).toBe("Custom OpenAI");

    const updated = await service.update("custom-openai", { label: "Renamed" });
    expect(updated.label).toBe("Renamed");
    expect(updated.baseUrl).toBe(BASE_URL);
    expect(updated.models).toEqual([{ id: "model-a" }, { id: "model-b" }]);
    expect(updated.defaultModel).toBe("model-a");

    const removed = await service.remove("custom-openai");
    expect(removed).toEqual({
      deleted: true,
      providerId: "custom-openai",
      sessionsPinned: [],
    });
    expect(await service.list()).toEqual([]);
    expect(llm.hasProvider("custom-openai")).toBe(false);

    await expect(service.get("custom-openai")).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
  });

  it("sorts list results by order then id", async () => {
    await service.create(request({ id: "z-provider", models: ["m"], defaultModel: "m" }));
    await service.create(
      request({ id: "a-provider", models: ["m"], defaultModel: "m", order: 10 })
    );
    await service.create(
      request({ id: "b-provider", models: ["m"], defaultModel: "m", order: 10 })
    );

    expect((await service.list()).map((entry) => entry.id)).toEqual([
      "a-provider",
      "b-provider",
      "z-provider",
    ]);
  });

  it.each([
    ["too short", "a"],
    ["starts with a digit", "1provider"],
    ["starts with a hyphen", "-provider"],
    ["path separator", "ab/cd"],
    ["space", "ab cd"],
  ])("rejects an invalid provider id (%s)", async (_label, id) => {
    await expect(service.create(request({ id }))).rejects.toBeInstanceOf(
      ProviderValidationError
    );
  });

  it("accepts an interior-dot provider id such as pdm.ai", async () => {
    const created = await service.create(
      request({
        id: "pdm.ai",
        label: "pdm.ai",
        baseUrl: "https://router.example.com/v1",
        models: ["pdm-flash"],
        defaultModel: "pdm-flash",
      })
    );
    expect(created.id).toBe("pdm.ai");
    expect(created.baseUrl).toBe("https://router.example.com/v1");
    expect(llm.hasProvider("pdm.ai")).toBe(true);
    expect((await service.get("pdm.ai")).id).toBe("pdm.ai");
  });

  it("normalizes an id to lowercase", async () => {
    const created = await service.create(request({ id: "Custom-Provider" }));
    expect(created.id).toBe("custom-provider");
  });

  it.each(["mock"])(
    "rejects the reserved built-in id %s with a conflict",
    async (id) => {
      await expect(service.create(request({ id }))).rejects.toBeInstanceOf(
        ProviderConflictError
      );
    }
  );

  it("refuses an id that names an object member, on create and on delete", async () => {
    await expect(service.create(request({ id: "constructor" }))).rejects.toBeInstanceOf(
      ProviderValidationError
    );
    await expect(service.remove("constructor")).rejects.toBeInstanceOf(
      ProviderValidationError
    );
  });

  it("rejects a duplicate enabled provider id with a conflict", async () => {
    await service.create(request());
    await expect(service.create(request())).rejects.toBeInstanceOf(
      ProviderConflictError
    );
  });

  it.each([
    ["another scheme", "ftp://api.example.com/v1"],
    ["embedded credentials", "https://user:pass@api.example.com/v1"],
    ["query string", "https://api.example.com/v1?key=1"],
    ["fragment", "https://api.example.com/v1#frag"],
    ["not a url", "not a url"],
  ])("rejects an invalid base URL (%s)", async (_label, baseUrl) => {
    await expect(service.create(request({ baseUrl }))).rejects.toBeInstanceOf(
      ProviderValidationError
    );
  });

  it("stores the scheme and the address apart and reads them back whole", async () => {
    const baseUrl = "http://127.0.0.1:11434/v1";
    const created = await service.create(request({ baseUrl }));
    expect(created.baseUrl).toBe(baseUrl);
    expect(await rawRow(created.id)).toMatchObject({ scheme: "http", baseUrl: "127.0.0.1:11434/v1" });

    const renamed = await service.update(created.id, { label: "Local" });
    expect(renamed.baseUrl).toBe(baseUrl);
    expect(await rawRow(created.id)).toMatchObject({ scheme: "http", baseUrl: "127.0.0.1:11434/v1" });

    // A restart: a new selector and service over the same rows.
    service.dispose();
    llm = newSelector();
    service = new ProvidersService();
    await service.attach({ llm, bus, sessions });
    expect(llm.hasProvider(created.id)).toBe(true);
    expect((await service.get(created.id)).baseUrl).toBe(baseUrl);
  });

  it("reads a row whose stored address still has its scheme", async () => {
    const created = await service.create(request());
    const row = await rawRow(created.id);
    await ModelService.forModel(CustomProvider).update(
      new CustomProvider({ ...row, scheme: undefined, baseUrl: "http://old.example.com/v1" })
    );
    expect((await service.get(created.id)).baseUrl).toBe("http://old.example.com/v1");
  });

  it("asks for the key again when only the scheme changes", async () => {
    const created = await service.create(request());
    const row = await rawRow(created.id);
    await ModelService.forModel(CustomProvider).update(
      new CustomProvider({ ...row, credentialRef: "${credential:EXAMPLE_KEY}" })
    );
    await expect(
      service.update(created.id, { baseUrl: "http://api.example.com/v1" })
    ).rejects.toThrow("enter its API key again");
    expect(await rawRow(created.id)).toMatchObject({ scheme: "https", baseUrl: "api.example.com/v1" });
  });

  it("accepts a provider without models and keeps each model once", async () => {
    const none = await service.create(
      request({ id: "bare", models: ["  ", ""], defaultModel: undefined })
    );
    expect(none.models).toEqual([]);
    expect(none.defaultModel).toBeUndefined();
    await expect(
      service.create(request({ models: 5 as unknown as string[] }))
    ).rejects.toBeInstanceOf(ProviderValidationError);

    const created = await service.create(
      request({ models: ["model-a", "model-a", " model-b "] })
    );
    expect(created.models).toEqual([{ id: "model-a" }, { id: "model-b" }]);
  });

  it("accepts a comma/newline separated model string and rejects non-string entries", async () => {
    const created = await service.create(
      request({ models: "model-a,model-b\nmodel-c" as unknown as string[] })
    );
    expect(created.models).toEqual([{ id: "model-a" }, { id: "model-b" }, { id: "model-c" }]);

    await expect(
      service.create(
        request({ id: "invalid-models", models: [1] as unknown as string[] })
      )
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("defaults defaultModel to the first model and requires it to be offered", async () => {
    const created = await service.create(
      request({ defaultModel: undefined, models: ["first", "second"] })
    );
    expect(created.defaultModel).toBe("first");

    await expect(
      service.create(
        request({ id: "bad-default", models: ["model-a"], defaultModel: "model-b" })
      )
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("coerces enabled and order values", async () => {
    const disabled = await service.create(
      request({ enabled: "false" as unknown as boolean })
    );
    expect(disabled.enabled).toBe(false);
    expect(llm.hasProvider("custom-openai")).toBe(false);

    const enabled = await service.create(
      request({ id: "second", enabled: 1 as unknown as boolean, order: "5" as unknown as number })
    );
    expect(enabled.enabled).toBe(true);
    expect(enabled.order).toBe(5);

    await expect(
      service.create(request({ id: "third", enabled: "yes" as unknown as boolean }))
    ).rejects.toBeInstanceOf(ProviderValidationError);
    await expect(
      service.create(request({ id: "fourth", order: -1 }))
    ).rejects.toBeInstanceOf(ProviderValidationError);
    await expect(
      service.create(request({ id: "fifth", order: "abc" as unknown as number }))
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("merges only the supplied fields on update", async () => {
    await service.create(
      request({ order: 3, credentialRef: "${credential:OPENAI_KEY}" })
    );

    const updated = await service.update("custom-openai", { order: 9 });
    expect(updated).toMatchObject({
      label: "Custom OpenAI",
      baseUrl: BASE_URL,
      models: [{ id: "model-a" }, { id: "model-b" }],
      defaultModel: "model-a",
      order: 9,
      credentialRef: "${credential:OPENAI_KEY}",
      enabled: true,
    });

    const disabled = await service.update("custom-openai", { enabled: false });
    expect(disabled.enabled).toBe(false);
    expect(llm.hasProvider("custom-openai")).toBe(false);

    const reenabled = await service.update("custom-openai", { enabled: true });
    expect(reenabled.enabled).toBe(true);
    expect(llm.hasProvider("custom-openai")).toBe(true);
  });

  it("emits secret-free lifecycle events", async () => {
    await service.create(request({ credentialRef: "${credential:OPENAI_KEY}" }));
    await service.update("custom-openai", { label: "Renamed" });
    await service.remove("custom-openai");

    expect(bus.channels()).toEqual(
      expect.arrayContaining([
        PROVIDER_ADDED_EVENT,
        PROVIDER_UPDATED_EVENT,
        PROVIDER_REMOVED_EVENT,
        PROVIDER_CATALOG_CHANGED_EVENT,
      ])
    );
    const payload = JSON.stringify(bus.events);
    expect(payload).not.toContain("OPENAI_KEY");
    expect(payload).not.toContain("credential:");
  });

  it("saves quickly against a silent host and keeps its fast models", async () => {
    const sockets: Socket[] = [];
    const server = createServer((socket) => sockets.push(socket));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS = "127.0.0.1";
    try {
      const baseUrl = `https://127.0.0.1:${port}/v1`;
      const started = Date.now();
      await service.create(request({ baseUrl }));
      expect(Date.now() - started).toBeLessThan(3_000);
      expect(sockets.length).toBe(1);

      const row = await rawRow("custom-openai");
      await ModelService.forModel(CustomProvider).update(
        new CustomProvider({ ...row, fastModels: ["model-a"] })
      );
      await service.update("custom-openai", { label: "Renamed" });
      expect((await rawRow("custom-openai")).fastModels).toEqual(["model-a"]);
    } finally {
      delete process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS;
      sockets.forEach((socket) => socket.destroy());
      server.close();
    }
  }, 30_000);

  it("maps an unknown id to ProviderNotFoundError", async () => {
    await expect(service.get("missing")).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
    await expect(service.update("missing", { label: "x" })).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
    await expect(service.remove("missing")).rejects.toBeInstanceOf(
      ProviderNotFoundError
    );
  });
});

describe("ProvidersService secret redaction", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let llm: LlmSelector;
  let bus: FakeBus;

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    bus = new FakeBus();
    llm = newSelector();
    service = new ProvidersService();
    await service.attach({ llm, bus });
    bus.reset();
  });

  afterEach(async () => {
    service?.dispose();
    await adapter.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });

  it.each([
    ["${credential:OPENAI_KEY}", "${credential:OPENAI_KEY}"],
    ["secretRef:OPENAI_KEY", "${credential:OPENAI_KEY}"],
  ])("normalizes %s to a credential token on create", async (input, expected) => {
    const created = await service.create(request({ credentialRef: input }));
    expect(created.credentialRef).toBe(expected);
    expect(created.hasCredential).toBe(true);

    const row = await rawRow(created.id);
    expect(row.credentialRef).toBe(expected);
    expect(JSON.stringify(row)).not.toContain("sk-live");
  });

  it.each([
    ["create", "sk-live-create"],
    ["update", "sk-live-update"],
  ])("rejects raw key material on %s", async (operation, raw) => {
    await service.create(request());
    if (operation === "create") {
      await expect(
        service.create(request({ id: "other", credentialRef: raw }))
      ).rejects.toBeInstanceOf(ProviderValidationError);
    } else {
      await expect(
        service.update("custom-openai", { credentialRef: raw })
      ).rejects.toBeInstanceOf(ProviderValidationError);
    }
  });

  it("normalizes secretRef and rejects raw keys on update", async () => {
    await service.create(request());
    const updated = await service.update("custom-openai", {
      credentialRef: "secretRef:UPDATED_KEY",
    });
    expect(updated.credentialRef).toBe("${credential:UPDATED_KEY}");

    await expect(
      service.update("custom-openai", { credentialRef: "sk-live-update" })
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("rejects a raw apiKey and accepts a token in saveSettings", async () => {
    await service.create(request());

    await expect(
      service.saveSettings({
        providerId: "custom-openai",
        values: { apiKey: "sk-live-form" },
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);

    const saved = await service.saveSettings({
      providerId: "custom-openai",
      values: { apiKey: "${credential:FORM_KEY}", model: "model-b" },
    });
    expect(saved.credentialRef).toBe("${credential:FORM_KEY}");
    // The order of the list sets the default; a submitted one is only checked.
    expect(saved.defaultModel).toBe("model-a");
  });

  // saveSettings maps an empty apiKey to a cleared credential reference, so the
  // stored value is no longer retained after the SAA-4577 remediation.
  it(
    "an empty apiKey clears the stored credential reference",
    async () => {
      await service.create(request({ credentialRef: "${credential:FORM_KEY}" }));

      const cleared = await service.saveSettings({
        providerId: "custom-openai",
        values: { apiKey: "" },
      });
      expect(cleared.credentialRef).toBeUndefined();
      expect(cleared.hasCredential).toBe(false);
    }
  );

  it("normalizes a secretRef credentialRef supplied through saveSettings", async () => {
    await service.create(request());
    const saved = await service.saveSettings({
      providerId: "custom-openai",
      values: { credentialRef: "secretRef:FORM_KEY" },
    });
    expect(saved.credentialRef).toBe("${credential:FORM_KEY}");
  });

  it("never exposes a raw key in list, get, persisted rows, or events", async () => {
    const previous = process.env.PROVIDERS_UNIT_SECRET;
    process.env.PROVIDERS_UNIT_SECRET = "sk-live-NEVER-LEAK";
    try {
      const created = await service.create(
        request({ credentialRef: "${credential:PROVIDERS_UNIT_SECRET}" })
      );
      await service.update("custom-openai", { label: "Still secret safe" });

      const views = JSON.stringify([created, await service.get("custom-openai"), await service.list()]);
      expect(views).not.toContain("sk-live-NEVER-LEAK");
      expect(views).toContain("${credential:PROVIDERS_UNIT_SECRET}");

      const persisted = JSON.stringify(
        (await ModelService.forModel(CustomProvider)
          .select()
          .execute()) as unknown[]
      );
      expect(persisted).not.toContain("sk-live-NEVER-LEAK");

      const events = JSON.stringify(bus.events);
      expect(events).not.toContain("sk-live-NEVER-LEAK");
    } finally {
      if (previous === undefined) delete process.env.PROVIDERS_UNIT_SECRET;
      else process.env.PROVIDERS_UNIT_SECRET = previous;
    }
  });
});

describe("ProvidersService default selection", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let llm: LlmSelector;
  let bus: FakeBus;

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    bus = new FakeBus();
    llm = newSelector();
    service = new ProvidersService();
    await service.attach({ llm, bus });
    bus.reset();
  });

  afterEach(async () => {
    service?.dispose();
    await adapter.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });

  it("rejects an unknown provider or model", async () => {
    await service.create(request());

    await expect(
      service.setDefault("ghost", "model-a")
    ).rejects.toBeInstanceOf(ProviderValidationError);
    await expect(service.setDefault("ghost")).rejects.toThrow();
    await expect(
      service.setDefault("custom-openai", "model-z")
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("persists and reads back a validated default", async () => {
    await service.create(request());

    const set = await service.setDefault("custom-openai", "model-b");
    expect(set).toMatchObject({ provider: "custom-openai", model: "model-b" });
    expect(llm.defaultSelectionSnapshot).toEqual({
      provider: "custom-openai",
      model: "model-b",
    });

    expect(await service.getDefault()).toMatchObject({
      provider: "custom-openai",
      model: "model-b",
    });
    expect(await rawDefault()).toMatchObject({
      provider: "custom-openai",
      model: "model-b",
    });
    expect(bus.channels()).toContain(PROVIDER_DEFAULT_CHANGED_EVENT);
  });

  it("uses the provider default model when no model is supplied", async () => {
    await service.create(request());
    const set = await service.setDefault("custom-openai");
    expect(set.model).toBe("model-a");
  });

  it("clears the persisted default when the provider is removed", async () => {
    await service.create(request());
    await service.setDefault("custom-openai", "model-b");

    await service.remove("custom-openai");

    expect(llm.defaultSelectionSnapshot).toBeUndefined();
    expect(await service.getDefault()).toBeUndefined();
    expect(await rawDefault()).toBeUndefined();
  });

  it("clears the default when an edit stops offering its model", async () => {
    await service.create(request());
    await service.setDefault("custom-openai", "model-a");

    await service.update("custom-openai", {
      models: [{ id: "model-b" }, { id: "model-c" }],
      defaultModel: "model-b",
    });

    expect(llm.defaultSelectionSnapshot).toBeUndefined();
    expect(await service.getDefault()).toBeUndefined();
  });

  it("clears an invalid persisted default safely on boot and accepts a new one", async () => {
    service.dispose();
    await ModelService.forModel(ProviderDefault).create(
      new ProviderDefault({
        id: PROVIDER_DEFAULT_ID,
        provider: "ghost",
        model: "model-x",
        updatedAt: Date.now(),
      })
    );

    const nextSelector = newSelector();
    service = new ProvidersService();
    await expect(service.attach({ llm: nextSelector, bus: new FakeBus() })).resolves.toBeUndefined();
    expect(nextSelector.defaultSelectionSnapshot).toBeUndefined();

    const recovered = await service.setDefault("mock", "mock-model");
    expect(recovered).toMatchObject({ provider: "mock", model: "mock-model" });
    expect(nextSelector.defaultSelectionSnapshot).toEqual({
      provider: "mock",
      model: "mock-model",
    });
    llm = nextSelector;
  });
});

describe("ProvidersService removal reports pinned sessions", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let llm: LlmSelector;
  let bus: FakeBus;
  let sessions: FakeSessions;

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    bus = new FakeBus();
    sessions = new FakeSessions([
      { sessionId: "s-a", title: "Pinned A", model: "model-a" },
      { sessionId: "s-b", model: "model-b" },
      { sessionId: "s-c", title: "Unrelated", model: "model-z" },
      { sessionId: "s-d", title: "Pinned D", model: "model-a" },
    ]);
    llm = newSelector();
    service = new ProvidersService();
    await service.attach({ llm, bus, sessions });
    bus.reset();
  });

  afterEach(async () => {
    service?.dispose();
    await adapter.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });

  it("names only the sessions whose model belongs to the removed provider", async () => {
    await service.create(request());

    const removed = await service.remove("custom-openai");

    expect(removed.sessionsPinned).toEqual([
      { sessionId: "s-a", title: "Pinned A", model: "model-a" },
      { sessionId: "s-b", title: "s-b", model: "model-b" },
      { sessionId: "s-d", title: "Pinned D", model: "model-a" },
    ]);
    expect(removed.sessionsPinned.map((entry) => entry.sessionId)).not.toContain(
      "s-c"
    );
    expect(bus.payloads(PROVIDER_REMOVED_EVENT)[0]).toMatchObject({
      providerId: "custom-openai",
      sessionsPinned: ["s-a", "s-b", "s-d"],
    });
  });
});

describe("ProvidersService default persistence survives a restart (fs)", () => {
  const root = mkdtempSync(join(tmpdir(), "providers-fs-"));
  const alias = `providers-fs-${randomUUID()}`;

  afterAll(async () => {
    try {
      await rm(root, { recursive: true, force: true });
    } catch {
      // best effort cleanup
    }
  });

  it("replays providers and the default selection after a fresh boot", async () => {
    const adapter1 = new FilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      alias
    );
    await adapter1.initialize();
    Adapter.setCurrent(alias);
    resetProviderPersistenceCaches();

    const llm1 = newSelector();
    const service1 = new ProvidersService();
    await service1.attach({ llm: llm1, bus: new FakeBus() });
    await service1.create(
      request({
        credentialRef: "secretRef:OPENAI_KEY",
        defaultModel: "model-a",
      })
    );
    await service1.setDefault("custom-openai", "model-b");
    expect(llm1.defaultSelectionSnapshot).toEqual({
      provider: "custom-openai",
      model: "model-b",
    });
    service1.dispose();
    await adapter1.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();

    const adapter2 = new FilesystemAdapter(
      { user: "harness", rootDir: root, watch: false },
      alias
    );
    await adapter2.initialize();
    Adapter.setCurrent(alias);
    resetProviderPersistenceCaches();

    const llm2 = newSelector();
    const service2 = new ProvidersService();
    await service2.attach({ llm: llm2, bus: new FakeBus() });

    const providers = await service2.list();
    expect(providers).toHaveLength(1);
    expect(providers[0]).toMatchObject({
      id: "custom-openai",
      credentialRef: "${credential:OPENAI_KEY}",
      hasCredential: true,
      models: [{ id: "model-a" }, { id: "model-b" }],
    });
    expect(llm2.hasProvider("custom-openai")).toBe(true);
    expect(llm2.defaultSelectionSnapshot).toEqual({
      provider: "custom-openai",
      model: "model-b",
    });
    expect(await service2.getDefault()).toMatchObject({
      provider: "custom-openai",
      model: "model-b",
    });

    service2.dispose();
    await adapter2.shutdown();
    Adapter.unregister(alias);
    resetProviderPersistenceCaches();
  });
});
