/**
 * @module harness/tests/unit/plugins/core/read-cache.test
 * @summary The in-memory read cache: a held key, a shared read in flight, a drop, a failure and a
 * changed bearer token. It runs without Angular.
 */
import { describe, expect, it, vi } from "vitest";
import { ReadCache } from "../../../../plugins/core/src/ui/connection/ReadCache";
import { CliClient } from "../../../../plugins/providers/src/cli/ui/transport/cli.client";
import { ProvidersClient } from "../../../../plugins/providers/src/ui/transport/providers.client";
import { OpenInAppClient } from "../../../../plugins/open-in-app/src/ui/transport/open-in-app.client";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => "application/json" },
    json: async () => body,
    text: async () => JSON.stringify(body),
    arrayBuffer: async () => new ArrayBuffer(0),
  } as unknown as Response;
}

describe("read cache", () => {
  it("shares a read in flight", async () => {
    const cache = new ReadCache();
    const gate = deferred<{ value: number }>();
    const load = vi.fn(() => gate.promise);
    const callers = Array.from({ length: 5 }, () => cache.read("Item", "key", load));
    expect(load).toHaveBeenCalledTimes(1);
    gate.resolve({ value: 1 });
    expect(await Promise.all(callers)).toEqual(Array(5).fill({ value: 1 }));
    cache.drop("Item");
    await cache.read("Item", "key", async () => ({ value: 2 }));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("answers a held key with no request", async () => {
    const cache = new ReadCache();
    const load = vi.fn(async () => ({ n: 1 }));
    expect(await cache.read("Item", "key", load)).toEqual({ n: 1 });
    expect(await cache.read("Item", "key", load)).toEqual({ n: 1 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("drop drops its item only", async () => {
    const cache = new ReadCache();
    const general = vi.fn(async () => ({ a: 1 }));
    const workspace = vi.fn(async () => ({ b: 2 }));
    await cache.read("GeneralSettings", "/general-settings", general);
    await cache.read("WorkspaceSettings", "/workspace-settings", workspace);
    cache.drop("GeneralSettings");
    await cache.read("GeneralSettings", "/general-settings", general);
    await cache.read("WorkspaceSettings", "/workspace-settings", workspace);
    expect(general).toHaveBeenCalledTimes(2);
    expect(workspace).toHaveBeenCalledTimes(1);
  });

  it("a late answer is not kept", async () => {
    const cache = new ReadCache();
    const gate = deferred<{ n: number }>();
    const load = vi.fn(async () => ({ n: 2 }));
    const late = cache.read("Item", "key", () => gate.promise);
    cache.drop("Item");
    gate.resolve({ n: 1 });
    expect(await late).toEqual({ n: 1 });
    expect(await cache.read("Item", "key", load)).toEqual({ n: 2 });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("a failure is not kept", async () => {
    const cache = new ReadCache();
    const failing = vi.fn(async () => {
      throw new Error("down");
    });
    await expect(cache.read("Item", "key", failing)).rejects.toThrow("down");
    await expect(cache.read("Item", "key", failing)).rejects.toThrow("down");
    expect(failing).toHaveBeenCalledTimes(2);
  });

  it("a changed bearer token drops everything", async () => {
    let token = "a";
    const cache = new ReadCache({ token: () => token });
    const load = vi.fn(async () => ({ n: 1 }));
    await cache.read("Item", "key", load);
    await cache.read("Item", "key", load);
    expect(load).toHaveBeenCalledTimes(1);
    token = "b";
    await cache.read("Item", "key", load);
    expect(load).toHaveBeenCalledTimes(2);
    token = "a";
    await cache.read("Item", "key", load);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it("callers get their own copy", async () => {
    const cache = new ReadCache();
    const original = { nested: { n: 1 } };
    const load = vi.fn(async () => original);
    const first = await cache.read("Item", "key", load);
    first.nested.n = 99;
    const second = await cache.read("Item", "key", load);
    expect(second).toEqual({ nested: { n: 1 } });
    expect(load).toHaveBeenCalledTimes(1);
  });
});

describe("clients read through the cache", () => {
  it("CLI list and status are held and a write drops them", async () => {
    const cache = new ReadCache();
    const fetchImpl = vi.fn(async (url: string) => {
      if (String(url).endsWith("/profiles")) return jsonResponse({ error: "no" }, 400);
      return jsonResponse(String(url).endsWith("/cli") ? [{ id: "codex" }] : { id: "codex", on: true });
    });
    const client = new CliClient("http://x", { fetchImpl: fetchImpl as unknown as typeof fetch, reads: cache });
    await client.list();
    await client.list();
    await client.get("codex");
    await client.get("codex");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    await expect(client.createProfile("codex", "work")).rejects.toThrow();
    await client.list();
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it("provider default is held, while the provider list and /ai/providers are not", async () => {
    const cache = new ReadCache();
    const fetchImpl = vi.fn(async (url: string) => {
      if (String(url).endsWith("/providers/default")) return jsonResponse({ provider: "p", model: "m" });
      return jsonResponse([]);
    });
    const client = new ProvidersClient("http://x", { fetchImpl: fetchImpl as unknown as typeof fetch, reads: cache });
    await client.getDefault();
    await client.getDefault();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await client.list();
    await client.list();
    await client.available();
    await client.available();
    expect(fetchImpl).toHaveBeenCalledTimes(5);
    await client.setDefault("q", "n");
    await client.getDefault();
    expect(fetchImpl).toHaveBeenCalledTimes(7);
  });

  it("open-in-app applications are held and a refused launch drops them", async () => {
    const cache = new ReadCache();
    const fetchImpl = vi.fn(async (url: string) =>
      String(url).endsWith("/launch")
        ? jsonResponse({ message: "[OpenInAppLaunchError][400] unknown" }, 400)
        : jsonResponse({ apps: [{ id: "code.desktop", name: "Code", kind: "editor", icon: null }] })
    );
    const client = new OpenInAppClient("http://x", { fetchImpl: fetchImpl as unknown as typeof fetch, reads: cache });
    await client.apps();
    await client.apps();
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    await client.launch("ws", "code.desktop");
    await client.apps();
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });
});
