import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { Adapter, ModelService } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { RamAdapter } from "@decaf-ts/core/ram";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { ProvidersService } from "../../src/backend/services/ProvidersService";
import { testProviderConnection } from "../../src/backend/services/connection-test";
import { ProviderConflictError, ProviderEgressError, ProviderValidationError } from "../../src/shared/errors";
import { CustomProvider } from "../../src/shared/models/CustomProvider";
import { CustomProviderModel } from "../../src/shared/models/CustomProviderModel";
import type { ProviderWriteRequest } from "../../src/shared/contracts";
import {
  FakeBus,
  bootRam,
  newSelector,
  resetProviderPersistenceCaches,
} from "./support";

const BASE_URL = "https://93.184.216.34/v1";
const EFFECTIVE_KEY = Symbol.for("harness-effective-bindings");

interface FakeBinding {
  id: string;
  secretRef: string;
  provider?: string;
}

interface FakeEntry {
  name: string;
  organizationId?: string;
  binding: FakeBinding;
}

class FakeEffectiveBindings {
  constructor(private readonly entries: FakeEntry[]) {}

  async resolveCredential(
    scope: { organizationId?: string },
    key: string
  ): Promise<{ binding: FakeBinding; effectiveScope: string; sourceId: string }> {
    const organizationId = scope?.organizationId ?? "organization";
    const match = this.entries.find(
      (entry) =>
        entry.name === key &&
        (entry.organizationId ?? "organization") === organizationId
    );
    if (!match) throw new Error(`BINDING_NOT_FOUND:${key}`);
    return {
      binding: match.binding,
      effectiveScope: "organization",
      sourceId: organizationId,
    };
  }
}

function registryCache(): Record<PropertyKey, unknown> {
  return (
    Injectables.getRegistry() as unknown as {
      cache: Record<PropertyKey, unknown>;
    }
  ).cache;
}

function installBindings(entries: FakeEntry[]): void {
  delete registryCache()[EFFECTIVE_KEY];
  Injectables.register(
    new FakeEffectiveBindings(entries),
    EFFECTIVE_KEY,
    { singleton: true },
    true
  );
}

function clearBindings(): void {
  delete registryCache()[EFFECTIVE_KEY];
}

function providerRequest(
  overrides: Partial<ProviderWriteRequest> = {}
): ProviderWriteRequest {
  return {
    id: "attacker",
    label: "Attacker",
    baseUrl: BASE_URL,
    models: ["model-a"],
    defaultModel: "model-a",
    ...overrides,
  };
}

describe("ProvidersService credential binding security", () => {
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
    clearBindings();
    resetProviderPersistenceCaches();
    delete process.env.PAPERCLIP_API_KEY;
    delete process.env.PROVIDERS_BOUND_SECRET;
    delete process.env.PROVIDERS_CROSS_SECRET;
    delete process.env.PROVIDERS_SCOPE_SECRET;
    delete process.env.CANARY;
    delete process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS;
    delete process.env.ALLOWED_KEY;
    delete process.env.BLOCKED_KEY;
  });

  /** Fake secret store and bindings for one provider; returns the keys of the requests sent. */
  async function useFakeKeyStore(providerId: string): Promise<string[]> {
    const sent: string[] = [];
    const stored = new Map<string, string>();
    await service.attach({
      llm,
      bus,
      secrets: {
        exists: async (name: string) => stored.has(name),
        store: async (name: string, value: string) => void stored.set(name, value),
        retrieve: async (name: string) => stored.get(name) as string,
        delete: async (name: string) => void stored.delete(name),
      },
      egress: {
        env: {} as NodeJS.ProcessEnv,
        fetchImpl: (async (_url: unknown, init: RequestInit = {}) => {
          sent.push((init.headers as Record<string, string>).authorization);
          return new Response(JSON.stringify({ data: [] }), { status: 200 });
        }) as unknown as typeof fetch,
      },
    });
    const name = `HARNESS_PROVIDER_${Buffer.from(providerId).toString("hex").toUpperCase()}_API_KEY`;
    const binding = { id: "b1", key: name, secretRef: `secretRef:${name}`, provider: providerId };
    vi.spyOn(service as any, "credentialBindings").mockReturnValue({
      list: async () => [],
      get: async () => binding,
      create: async () => binding,
      delete: async () => ({ deleted: true }),
    });
    installBindings([{ name, binding }]);
    return sent;
  }

  it("keeps the stored key of a disabled provider when a second create is refused", async () => {
    const sent = await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", enabled: false, apiKey: "fake-first" }));

    await expect(
      service.create(providerRequest({ id: "dup", apiKey: "fake-second" }))
    ).rejects.toBeInstanceOf(ProviderConflictError);

    sent.length = 0;
    await service.test("dup");
    expect(sent).toEqual(["Bearer fake-first"]);
  });

  it("asks the provider again with a rotated key, under the same reference", async () => {
    const sent = await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
    sent.length = 0;
    await service.update("dup", { apiKey: "fake-second" });
    expect(sent).toEqual(["Bearer fake-second"]);
  });

  it.each([
    ["host", "https://93.184.216.35/v1"],
    ["port", "https://93.184.216.34:8443/v1"],
  ])("asks for the key again when the %s changes, and sends nothing without it", async (_part, baseUrl) => {
    const sent = await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
    sent.length = 0;

    for (const patch of [{ baseUrl }, { baseUrl, apiKey: "  " }]) {
      await expect(service.update("dup", patch)).rejects.toBeInstanceOf(ProviderValidationError);
    }
    await expect(
      service.saveSettings({ providerId: "dup", values: { baseUrl } })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    expect(sent).toEqual([]);
    expect((await service.get("dup")).baseUrl).toBe(BASE_URL);
    await service.test("dup");
    expect(sent).toEqual(["Bearer fake-first"]);

    sent.length = 0;
    const saved = await service.update("dup", { baseUrl, apiKey: "fake-second" });
    expect(saved.baseUrl).toBe(baseUrl);
    expect(sent).toEqual(["Bearer fake-second"]);
  });

  it("sends nothing from a test that reads the key after a save moved the provider", async () => {
    await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
    const sent: [string, string][] = [];
    const deps = (service as any).deps;
    deps.egress.fetchImpl = async (url: unknown, init: RequestInit = {}) => {
      sent.push([String(url), (init.headers as Record<string, string>).authorization]);
      return Response.json({ data: [] });
    };
    let release!: () => void;
    let waiting = false;
    const retrieve = deps.secrets.retrieve;
    deps.secrets.retrieve = async (name: string) => {
      if (!waiting) {
        waiting = true;
        await new Promise<void>((resolve) => (release = resolve));
      }
      return retrieve(name);
    };

    const test = service.test("dup").catch((error: unknown) => error);
    while (!waiting) await new Promise((resolve) => setImmediate(resolve));
    await service.update("dup", { baseUrl: "https://93.184.216.35/v1", apiKey: "fake-second" });
    release();

    expect(await test).toBeInstanceOf(ProviderEgressError);
    expect(sent.filter(([url]) => url.startsWith(BASE_URL))).toEqual([]);
  });

  it("refuses a key typed for another host than the one it would go to", async () => {
    const sent = await useFakeKeyStore("dup");
    const elsewhere = "https://93.184.216.35/v1";
    await expect(
      service.create(providerRequest({ id: "dup", apiKey: "fake-first", apiKeyOrigin: elsewhere }))
    ).rejects.toBeInstanceOf(ProviderValidationError);
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first", apiKeyOrigin: BASE_URL }));
    await expect(
      service.update("dup", { apiKey: "fake-second", apiKeyOrigin: elsewhere })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    sent.length = 0;
    await service.test("dup");
    expect(sent).toEqual(["Bearer fake-first"]);
  });

  it.each([
    ["the address and the key change", "https://93.184.216.35/v1"],
    ["only the key rotates", "https://93.184.216.34/v1"],
  ])("writes nothing from a test when %s while it runs", async (_case, baseUrl) => {
    await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
    let held!: (response: Response) => void;
    const answers = [() => new Promise<Response>((resolve) => (held = resolve))];
    (service as any).deps.egress.fetchImpl = async () =>
      answers.shift()?.() ?? Response.json({ data: [] });
    const test = service.test("dup");
    while (!held) await new Promise((resolve) => setImmediate(resolve));
    await service.update("dup", { baseUrl, apiKey: "fake-second", models: [{ id: "m9" }] as never });
    held(Response.json({ data: [{ id: "m9", service_tiers: [{ id: "priority" }] }] }));
    await test;
    const after = await service.get("dup");
    expect(after.baseUrl).toBe(baseUrl);
    expect(after.models).toEqual([expect.objectContaining({ id: "m9" })]);
    const stored = (await (service as any).listRows()).find((row: { id: string }) => row.id === "dup");
    expect(stored.fastModels ?? []).toEqual([]);
  });

  it.each(["the row without its reference", "the secret", "the row with the new address"])(
    "never sends the new key to the old host when writing %s fails",
    async (step) => {
      await useFakeKeyStore("dup");
      await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
      const sent: [string, string][] = [];
      const deps = (service as any).deps;
      deps.egress.fetchImpl = async (url: unknown, init: RequestInit = {}) => {
        sent.push([String(url), (init.headers as Record<string, string>).authorization]);
        return Response.json({ data: [] });
      };
      const repo = (service as any).repo();
      const write = repo.update.bind(repo);
      let writes = 0;
      const update = vi.spyOn(repo, "update").mockImplementation((async (...args: unknown[]) => {
        writes += 1;
        if (step === "the row without its reference" && writes === 1) throw new Error("disk");
        if (step === "the row with the new address" && writes === 2) throw new Error("disk");
        return write(...args);
      }) as never);
      const atStore: boolean[] = [];
      const store = deps.secrets.store;
      deps.secrets.store = async (name: string, value: string) => {
        atStore.push((await service.get("dup")).hasCredential);
        if (step === "the secret") throw new Error("store");
        await store(name, value);
      };

      await expect(
        service.update("dup", { baseUrl: "https://93.184.216.35/v1", apiKey: "fake-second" })
      ).rejects.toThrow();
      update.mockRestore();
      expect(atStore).not.toContain(true);
      expect((await service.get("dup")).baseUrl).toBe(BASE_URL);
      await service.test("dup").catch(() => undefined);
      expect(sent.filter(([url]) => url.startsWith(BASE_URL)).map(([, key]) => key)).not.toContain(
        "Bearer fake-second"
      );
    }
  );

  it.each([
    ["a credential reference with no binding", { apiKey: "secretRef:UNBOUND_NAME" }],
    ["a credential name that is not valid", { apiKey: "fake-second", credentialName: "a b" }],
    ["the credential name of another provider", { apiKey: "fake-second", credentialName: "OTHER" }],
  ])("keeps the stored key when a move is refused for %s", async (_case, patch) => {
    const sent = await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));

    await expect(
      service.update("dup", { baseUrl: "https://93.184.216.35/v1", ...patch })
    ).rejects.toBeInstanceOf(ProviderValidationError);

    expect(await service.get("dup")).toMatchObject({ baseUrl: BASE_URL, hasCredential: true });
    sent.length = 0;
    await service.test("dup");
    expect(sent).toEqual(["Bearer fake-first"]);
  });

  it("refuses a key whose host is not text", async () => {
    await useFakeKeyStore("dup");
    await expect(
      service.create(providerRequest({ id: "dup", apiKey: "fake-first", apiKeyOrigin: 1 as never }))
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("keeps a save made while a test writes what it found", async () => {
    await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
    (service as any).deps.egress.fetchImpl = async () =>
      Response.json({ data: [{ id: "m9", service_tiers: [{ id: "priority" }] }] });
    const repo = (service as any).repo();
    const write = repo.update.bind(repo);
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let writes = 0;
    vi.spyOn(repo, "update").mockImplementation((async (...args: unknown[]) => {
      if (writes++ === 0) await held;
      return write(...args);
    }) as never);

    const save = service.update("dup", { label: "Saved while testing" });
    while (!writes) await new Promise((resolve) => setImmediate(resolve));
    const test = service.test("dup");
    setTimeout(release, 50);
    await Promise.all([save, test]);
    expect((await service.get("dup")).label).toBe("Saved while testing");
  });

  it("keeps the key for another path of the same host, and lets saveSettings clear it for a new one", async () => {
    const sent = await useFakeKeyStore("dup");
    await service.create(providerRequest({ id: "dup", apiKey: "fake-first" }));
    sent.length = 0;

    await service.update("dup", { baseUrl: "https://93.184.216.34/v2" });
    expect(sent).toEqual(["Bearer fake-first"]);

    const cleared = await service.saveSettings({
      providerId: "dup",
      values: { baseUrl: "https://93.184.216.35/v1", apiKey: "" },
    });
    expect(cleared.hasCredential).toBe(false);
    const moved = await service.update("dup", { baseUrl: BASE_URL });
    expect(moved.baseUrl).toBe(BASE_URL);
  });

  it("fails closed without egress when a request reference has no scoped binding", async () => {
    process.env.PAPERCLIP_API_KEY = "sk-CANARY-DO-NOT-LEAK";
    installBindings([]);

    await service.create(
      providerRequest({ credentialRef: "${credential:PAPERCLIP_API_KEY}" })
    );

    await expect(service.test("attacker")).rejects.toBeInstanceOf(
      ProviderValidationError
    );

    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );
    await expect(
      testProviderConnection({
        providerId: "attacker",
        baseUrl: BASE_URL,
        credentialRef: "${credential:PAPERCLIP_API_KEY}",
        resolveCredential: (reference) =>
          (
            service as unknown as {
              resolveCredential(
                reference: string,
                providerId: string
              ): Promise<string>;
            }
          ).resolveCredential(reference, "attacker"),
        fetchImpl,
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("resolves a secret only through a binding that is scoped to the provider", async () => {
    process.env.PROVIDERS_BOUND_SECRET = "sk-bound-OK";
    process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = "PROVIDERS_BOUND_SECRET";
    installBindings([
      {
        name: "PROVIDERS_BOUND_SECRET",
        binding: {
          id: "binding-1",
          secretRef: "secretRef:PROVIDERS_BOUND_SECRET",
          provider: "bound-provider",
        },
      },
    ]);

    const created = await service.create(
      providerRequest({
        id: "bound-provider",
        credentialRef: "${credential:PROVIDERS_BOUND_SECRET}",
      })
    );
    expect(created.hasCredential).toBe(true);

    const row = (await ModelService.forModel(CustomProvider).read(
      "bound-provider"
    )) as CustomProvider;
    expect(row.credentialBindingId).toBe("binding-1");

    const secret = await (
      service as unknown as {
        resolveCredential(
          reference: string,
          providerId: string,
          expectedBindingId?: string
        ): Promise<string>;
      }
    ).resolveCredential(
      "${credential:PROVIDERS_BOUND_SECRET}",
      "bound-provider",
      "binding-1"
    );
    expect(secret).toBe("sk-bound-OK");
  });

  it("fails closed without egress for an unbound binding whose secret name is not allowlisted, and resolves once it is", async () => {
    process.env.CANARY = "sk-CANARY-DO-NOT-LEAK";
    installBindings([
      {
        name: "K",
        binding: {
          id: "binding-canary",
          secretRef: "secretRef:CANARY",
        },
      },
    ]);

    const created = await service.create(
      providerRequest({
        id: "canary-provider",
        credentialRef: "${credential:K}",
      })
    );
    expect(created.hasCredential).toBe(true);

    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );

    const testConnection = (): Promise<unknown> =>
      testProviderConnection({
        providerId: "canary-provider",
        baseUrl: BASE_URL,
        credentialRef: "${credential:K}",
        resolveCredential: (reference) =>
          (
            service as unknown as {
              resolveCredential(
                reference: string,
                providerId: string
              ): Promise<string>;
            }
          ).resolveCredential(reference, "canary-provider"),
        fetchImpl,
      });

    await expect(testConnection()).rejects.toBeInstanceOf(
      ProviderValidationError
    );
    expect(fetchImpl).not.toHaveBeenCalled();

    process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = "CANARY";

    const result = (await testConnection()) as {
      ok: boolean;
      status: number;
    };
    expect(result.ok).toBe(true);
    expect(result.status).toBe(200);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    expect(fetchImpl.mock.calls[0][1]?.headers).toMatchObject({
      authorization: "Bearer sk-CANARY-DO-NOT-LEAK",
    });
  });

  it("does not let one provider borrow a reference bound to another provider", async () => {
    process.env.PROVIDERS_CROSS_SECRET = "sk-cross-SECRET";
    installBindings([
      {
        name: "PROVIDERS_CROSS_SECRET",
        binding: {
          id: "binding-a",
          secretRef: "secretRef:PROVIDERS_CROSS_SECRET",
          provider: "provider-a",
        },
      },
    ]);

    await expect(
      service.create(
        providerRequest({
          id: "provider-b",
          credentialRef: "${credential:PROVIDERS_CROSS_SECRET}",
        })
      )
    ).rejects.toBeInstanceOf(ProviderValidationError);

    const row = new CustomProvider({
      id: "provider-b2",
      label: "Provider B2",
      baseUrl: BASE_URL,
      protocol: "openai-completions",
      models: [new CustomProviderModel({ id: "model-a" })],
      defaultModel: "model-a",
      enabled: false,
      credentialRef: "${credential:PROVIDERS_CROSS_SECRET}",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
    await ModelService.forModel(CustomProvider).create(row);

    await expect(service.test("provider-b2")).rejects.toBeInstanceOf(
      ProviderValidationError
    );

    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ data: [] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        })
    );
    await expect(
      testProviderConnection({
        providerId: "provider-b2",
        baseUrl: BASE_URL,
        credentialRef: "${credential:PROVIDERS_CROSS_SECRET}",
        resolveCredential: (reference) =>
          (
            service as unknown as {
              resolveCredential(
                reference: string,
                providerId: string
              ): Promise<string>;
            }
          ).resolveCredential(reference, "provider-b2"),
        fetchImpl,
      })
    ).rejects.toBeInstanceOf(ProviderValidationError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("does not resolve a binding held by another scope", async () => {
    process.env.PROVIDERS_SCOPE_SECRET = "sk-scope-SECRET";
    installBindings([
      {
        name: "PROVIDERS_SCOPE_SECRET",
        organizationId: "other-tenant",
        binding: {
          id: "binding-other",
          secretRef: "secretRef:PROVIDERS_SCOPE_SECRET",
        },
      },
    ]);

    await expect(
      (
        service as unknown as {
          resolveCredential(reference: string, providerId: string): Promise<string>;
        }
      ).resolveCredential("${credential:PROVIDERS_SCOPE_SECRET}", "scope-provider")
    ).rejects.toBeInstanceOf(ProviderValidationError);
  });

  it("only reads the environment through the operator credential allowlist", async () => {
    process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = "ALLOWED_KEY";
    process.env.ALLOWED_KEY = "sk-allowed-OK";
    process.env.BLOCKED_KEY = "sk-blocked-SECRET";
    installBindings([]);

    const resolve = (
      service as unknown as {
        resolveCredential(reference: string, providerId: string): Promise<string>;
      }
    ).resolveCredential.bind(service);

    await expect(resolve("${credential:ALLOWED_KEY}", "provider-x")).resolves.toBe(
      "sk-allowed-OK"
    );
    await expect(resolve("${credential:BLOCKED_KEY}", "provider-x")).rejects.toBeInstanceOf(
      ProviderValidationError
    );
  });
});
