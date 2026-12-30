import { afterEach, beforeEach, describe, expect, vi } from "vitest";
import "reflect-metadata";
import { Adapter } from "@decaf-ts/core";
import type { RamAdapter } from "@decaf-ts/core/ram";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { LogLevel, Logging } from "@decaf-ts/logging";
import {
  ACCOUNT_MAX_BYTES,
  ACCOUNT_TIMEOUT_MS,
} from "../../src/backend/services/connection-test";
import { ProvidersService } from "../../src/backend/services/ProvidersService";
import type { AccountStatus } from "../../src/shared/accounts";
import type { ProviderWriteRequest } from "../../src/shared/contracts";
import { ProviderNotFoundError } from "../../src/shared/errors";
import {
  FakeBus,
  FakeSecrets,
  accountServer,
  bootRam,
  newSelector,
  resetProviderPersistenceCaches,
} from "./support";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 60_000 });

const KEY = "fake-key-1234567890";
const NEW_KEY = "fake-key-0987654321";
const PATH = "/user/balance?all=1";
const BINDINGS = Symbol.for("harness-effective-bindings");
const SECRET = `HARNESS_PROVIDER_${Buffer.from("acc").toString("hex").toUpperCase()}_API_KEY`;

function registryCache(): Record<PropertyKey, unknown> {
  return (Injectables.getRegistry() as unknown as { cache: Record<PropertyKey, unknown> }).cache;
}

describe("ProvidersService accounts", () => {
  let adapter: RamAdapter;
  let alias: string;
  let service: ProvidersService;
  let secrets: FakeSecrets;
  let provider: Awaited<ReturnType<typeof accountServer>>;

  const create = (overrides: Partial<ProviderWriteRequest> = {}) =>
    service.create({
      id: "acc",
      label: "Account",
      baseUrl: provider.baseUrl,
      models: ["model-a"],
      apiKey: KEY,
      ...overrides,
    } as ProviderWriteRequest);

  /** Every request from now on gets this status, body and headers. */
  const answerWith = (status: number, body: string, headers: Record<string, string> = {}) => {
    provider.answer.with = (_request, response) => void response.writeHead(status, headers).end(body);
  };

  /** Moves the clock without running any timer. */
  const clock = () => {
    const start = Date.now();
    const now = vi.spyOn(Date, "now").mockReturnValue(start);
    return { start, at: (ms: number) => void now.mockReturnValue(start + ms) };
  };

  const until = async (done: () => boolean) => {
    while (!done()) await new Promise((resolve) => setImmediate(resolve));
  };

  beforeEach(async () => {
    ({ adapter, alias } = await bootRam());
    provider = await accountServer();
    secrets = new FakeSecrets();
    service = new ProvidersService();
    await service.attach({ llm: newSelector(), bus: new FakeBus(), secrets });
    const binding = { id: "b1", key: SECRET, secretRef: `secretRef:${SECRET}`, provider: "acc" };
    vi.spyOn(service as any, "credentialBindings").mockReturnValue({
      list: async () => [],
      get: async () => binding,
      create: async () => binding,
      delete: async () => ({ deleted: true }),
    });
    delete registryCache()[BINDINGS];
    Injectables.register(
      { resolveCredential: async () => ({ binding, effectiveScope: "organization" }) },
      BINDINGS,
      { singleton: true },
      true
    );
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    service.dispose();
    await provider.close();
    await adapter.shutdown();
    Adapter.unregister(alias);
    delete registryCache()[BINDINGS];
    resetProviderPersistenceCaches();
  });

  it("C11 sends the key in the asked form", async () => {
    await create();
    expect(await service.queryAccount("acc", { path: PATH })).toEqual({
      status: "ok",
      body: { left: 7 },
      fetchedAt: expect.any(Number),
      stale: false,
    });
    await service.queryAccount("acc", { path: PATH, auth: "raw" });
    expect(provider.seen).toEqual([
      { method: "GET", url: PATH, authorization: `Bearer ${KEY}` },
      { method: "GET", url: PATH, authorization: KEY },
    ]);
  });

  it("C12 refuses another origin before the key is read", async () => {
    await create();
    secrets.reads = 0;
    const paths = ["//other.host/x", "/\\other.host", "https://other.host", "x", "/\t/other.host", "", undefined];
    for (const path of paths) {
      expect(await service.queryAccount("acc", { path: path as string })).toEqual({
        status: "blocked",
        stale: false,
      });
    }
    expect(secrets.reads).toBe(0);
    expect(provider.seen).toEqual([]);
  });

  it("C13 does not follow a redirect", async () => {
    await create();
    answerWith(302, "", { location: "/elsewhere" });
    expect(await service.queryAccount("acc", { path: PATH })).toEqual({
      status: "unavailable",
      stale: false,
    });
    expect(provider.seen).toHaveLength(1);
  });

  it("C14 bounds the time and the size", async () => {
    await create();
    expect([ACCOUNT_TIMEOUT_MS, ACCOUNT_MAX_BYTES]).toEqual([15_000, 1024 * 1024]);
    const ofSize = (bytes: number) => `"${"a".repeat(bytes - 2)}"`;
    answerWith(200, ofSize(1024 * 1024 + 1));
    expect((await service.queryAccount("acc", { path: "/large" })).status).toBe("unreadable");
    answerWith(200, ofSize(1024 * 1024));
    expect((await service.queryAccount("acc", { path: "/fits" })).status).toBe("ok");

    // one never answers, the other starts its body and stops
    for (const path of ["/silent", "/stalled"]) {
      provider.answer.with = (_request, response) => {
        if (path === "/stalled") response.write("{");
      };
      const timeouts: Array<() => void> = [];
      const real = globalThis.setTimeout;
      const spy = vi.spyOn(globalThis, "setTimeout").mockImplementation(((run: () => void, ms: number) =>
        ms === 15_000 ? void timeouts.push(run) : real(run, ms)) as never);
      const before = provider.seen.length;
      const asked = service.queryAccount("acc", { path });
      await until(() => provider.seen.length > before);
      await new Promise((resolve) => real(resolve, 50));
      expect(timeouts).toHaveLength(1);
      timeouts[0]();
      expect((await asked).status).toBe("timeout");
      spy.mockRestore();
    }
  });

  it("C15 never shows the key or the headers", async () => {
    const lines: string[] = [];
    for (const method of ["log", "info", "debug", "warn", "error", "trace"] as const) {
      vi.spyOn(console, method).mockImplementation((...parts) => void lines.push(parts.map(String).join(" ")));
    }
    const level = Logging.getConfig().level;
    Logging.setConfig({ level: LogLevel.silly });
    try {
      await create();
      const answers: unknown[] = [];
      const ask = async (path: string) =>
        answers.push(await service.queryAccount("acc", { path }).catch((error: unknown) => String(error)));
      const echo = JSON.stringify({ error: KEY, headers: { authorization: `Bearer ${KEY}` } });
      answerWith(500, echo);
      await ask("/500");
      answerWith(200, echo);
      await ask("/200");
      answerWith(200, `{"echo":"\\u0066${KEY.slice(1)}"}`);
      await ask("/escaped");
      (service as any).deps.egress = {
        fetchImpl: async () => {
          throw new Error(`invalid header "Bearer ${KEY}"`);
        },
      };
      await ask("/transport");
      expect(answers).toEqual([
        { status: "unavailable", stale: false },
        { status: "unreadable", stale: false },
        { status: "unreadable", stale: false },
        { status: "unavailable", stale: false },
      ]);
    } finally {
      Logging.setConfig({ level });
    }
    expect(lines.filter((line) => line.includes("about its account"))).toHaveLength(4);
    expect(lines.join("\n")).not.toContain(KEY);
    expect(lines.join("\n")).not.toContain("Bearer");
  });

  it("C16 refuses a provider that changed meanwhile", async () => {
    await create();
    const moved = await accountServer();
    try {
      for (const patch of [{ apiKey: NEW_KEY }, { baseUrl: moved.baseUrl, apiKey: KEY }]) {
        const release = secrets.hold();
        const reads = secrets.reads;
        const asked = service.queryAccount("acc", { path: PATH });
        await until(() => secrets.reads > reads);
        await service.update("acc", patch);
        release();
        expect(await asked).toEqual({ status: "unavailable", stale: false });
        expect([...provider.seen, ...moved.seen]).toEqual([]);
      }
      // the refusal is not kept: the next one goes to the new address with its key
      expect((await service.queryAccount("acc", { path: PATH })).status).toBe("ok");
      expect(moved.seen).toEqual([{ method: "GET", url: PATH, authorization: `Bearer ${KEY}` }]);
    } finally {
      await moved.close();
    }
  });

  it("C17 joins two calls for one account", async () => {
    await create();
    const [one, two] = await Promise.all([
      service.queryAccount("acc", { path: PATH, refresh: true }),
      service.queryAccount("acc", { path: PATH, refresh: true }),
    ]);
    expect(provider.seen).toHaveLength(1);
    expect(one.status).toBe("ok");
    expect(two).toEqual(one);
  });

  it("C18 reuses an answer for five minutes", async () => {
    await create();
    const time = clock();
    const first = await service.queryAccount("acc", { path: PATH });
    time.at(4 * 60_000 + 59_000);
    expect(await service.queryAccount("acc", { path: PATH })).toEqual(first);
    expect(provider.seen).toHaveLength(1);
    await service.queryAccount("acc", { path: PATH, refresh: true });
    expect(provider.seen).toHaveLength(2);
    time.at(4 * 60_000 + 59_000 + 5 * 60_000);
    await service.queryAccount("acc", { path: PATH });
    expect(provider.seen).toHaveLength(3);

    // another name keeps the answer, another key does not
    await service.update("acc", { label: "Renamed" });
    await service.queryAccount("acc", { path: PATH });
    expect(provider.seen).toHaveLength(3);
    await service.update("acc", { apiKey: NEW_KEY });
    await service.queryAccount("acc", { path: PATH });
    expect(provider.seen.at(-1)?.authorization).toBe(`Bearer ${NEW_KEY}`);
    expect(provider.seen).toHaveLength(4);
  });

  it("C19 keeps the last good answer", async () => {
    await create();
    const time = clock();
    await service.queryAccount("acc", { path: PATH });
    answerWith(500, "{}");
    for (const later of [5 * 60_000, 10 * 60_000]) {
      time.at(later);
      expect(await service.queryAccount("acc", { path: PATH })).toEqual({
        status: "unavailable",
        body: { left: 7 },
        fetchedAt: time.start,
        stale: true,
      });
    }
    expect(provider.seen).toHaveLength(3);
  });

  it("C20 waits the time the provider asked", async () => {
    await create();
    const time = clock();
    answerWith(429, "{}", { "retry-after": "120" });
    await service.queryAccount("acc", { path: PATH });
    answerWith(200, "{}");
    time.at(119_999);
    for (const path of [PATH, "/another"]) {
      for (const refresh of [false, true]) {
        expect((await service.queryAccount("acc", { path, refresh })).status).toBe("rate-limited");
      }
    }
    expect(provider.seen).toHaveLength(1);
    time.at(120_000);
    expect((await service.queryAccount("acc", { path: PATH })).status).toBe("ok");
    expect(provider.seen).toHaveLength(2);

    // the header can be a date
    const asked = Math.floor(Date.now() / 1000) * 1000 + 60_000;
    answerWith(429, "{}", { "retry-after": new Date(asked).toUTCString() });
    await service.queryAccount("acc", { path: PATH, refresh: true });
    answerWith(200, "{}");
    time.at(asked - 1 - time.start);
    expect((await service.queryAccount("acc", { path: PATH, refresh: true })).status).toBe("rate-limited");
    time.at(asked - time.start);
    expect((await service.queryAccount("acc", { path: PATH })).status).toBe("ok");
  });

  it("C26 maps every answer to a status", async () => {
    await create();
    const expected: Array<[number, AccountStatus]> = [
      [200, "ok"],
      [401, "unauthorized"],
      [403, "unauthorized"],
      [404, "unavailable"],
      [500, "unavailable"],
      [429, "rate-limited"],
    ];
    for (const [status, name] of expected) {
      answerWith(status, "{}");
      expect([status, (await service.queryAccount("acc", { path: `/${status}` })).status]).toEqual([status, name]);
    }
    answerWith(200, "<html>");
    await service.update("acc", { apiKey: NEW_KEY });
    expect((await service.queryAccount("acc", { path: "/html" })).status).toBe("unreadable");

    // refused by the egress policy: the key is not read
    await service.update("acc", { baseUrl: "http://169.254.169.254/v1", apiKey: KEY });
    secrets.reads = 0;
    expect((await service.queryAccount("acc", { path: PATH })).status).toBe("blocked");
    expect(secrets.reads).toBe(0);
  });

  it("lists the providers that are on, and sends nothing without a key or with the plugin off", async () => {
    await create();
    await create({ id: "bare", label: "Bare", apiKey: undefined });
    await create({ id: "off", label: "Off", apiKey: undefined, enabled: false });
    const { host } = new URL(provider.baseUrl);
    expect(await service.accounts()).toEqual([
      { id: "acc", label: "Account", host },
      { id: "bare", label: "Bare", host },
    ]);
    expect(await service.queryAccount("bare", { path: PATH })).toEqual({ status: "unauthorized", stale: false });
    for (const id of ["off", "unknown"]) {
      await expect(service.queryAccount(id, { path: PATH })).rejects.toBeInstanceOf(ProviderNotFoundError);
    }
    service.dispose();
    expect(await service.accounts()).toEqual([]);
    await expect(service.queryAccount("acc", { path: PATH })).rejects.toBeInstanceOf(ProviderNotFoundError);
    expect(provider.seen).toEqual([]);
  });
});
