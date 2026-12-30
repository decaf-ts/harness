import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { fakeProvider, startServer, type FakeProvider, type ServerLife } from "./providers-driver-support";
import { postJson, request } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const TOKEN = "accounts-token";
const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";

describe("the accounts of the providers on the built server", () => {
  let fake: FakeProvider;
  let root: string;
  let server: ServerLife;

  // No plugin is enabled by name: the usage plugin must be on by default.
  const start = async (overrides: Record<string, string> = {}): Promise<void> => {
    server = await startServer(root, {
      NODE_EXTRA_CA_CERTS: fake.certificate!,
      HARNESS__PROVIDERS__ALLOWED_HOSTS: "127.0.0.1",
      ...overrides,
    });
  };
  const get = <T = any>(path: string, headers: Record<string, string> = {}) =>
    request<T>(`${server.url}${path}`, { headers });
  const listed = { id: "unknown", label: "Unknown host", kind: "key", status: "unsupported", alert: "normal", stale: false };

  beforeAll(async () => {
    fake = await fakeProvider();
    root = mkdtempSync(join(tmpdir(), "harness-usage-accounts-"));
    mkdirSync(join(root, "home"));
    await start();
    const provider = { baseUrl: fake.url, models: ["some-model"], apiKey: "key" };
    for (const [id, label, enabled] of [["unknown", "Unknown host", true], ["idle", "Turned off", false]]) {
      expect((await postJson(`${server.url}/providers`, { ...provider, id, label, enabled })).status).toBe(201);
    }
  });
  afterAll(async () => {
    await server.close();
    fake.close();
    await removeDir(root);
  });

  it("C29 the usage plugin is on by default", async () => {
    expect((await get("/usage/accounts")).status).toBe(200);
  });

  it("C21 lists a provider without a reader", async () => {
    const before = fake.seen.length;
    expect((await get("/usage/accounts?refresh=1")).body).toEqual({ accounts: [listed] });
    expect(fake.seen.length).toBe(before);
  });

  it("C30 answers one account or 404", async () => {
    const one = await get("/usage/accounts/unknown");
    expect([one.status, one.body]).toEqual([200, listed]);
    for (const id of ["idle", "nobody"]) {
      expect([id, (await get(`/usage/accounts/${id}`)).status]).toEqual([id, 404]);
    }
  });

  describe("with a token", () => {
    beforeAll(async () => {
      await server.close();
      await start({ HARNESS__AUTH__TOKEN: TOKEN });
    });

    it("C31 refuses a caller without the token", async () => {
      const day = "from=2026-12-01&to=2026-12-31";
      for (const path of ["/usage/accounts", "/usage/accounts/unknown", `/ai/cost/days?${day}`]) {
        expect([path, (await get(path)).status]).toEqual([path, 401]);
        expect([path, (await get(path, { authorization: `Bearer ${TOKEN}` })).status]).toEqual([path, 200]);
      }
    });
  });

  describe("with the providers plugin turned off", () => {
    beforeAll(async () => {
      await server.close();
      await start({ PLUGINS__DISABLED__0: PROVIDERS_PLUGIN });
    });

    it("C28 answers no account without the providers plugin", async () => {
      const { status, body } = await get("/usage/accounts");
      expect([status, body]).toEqual([200, { accounts: [] }]);
      expect((await get("/usage/accounts/unknown")).status).toBe(404);
    });
  });
});
