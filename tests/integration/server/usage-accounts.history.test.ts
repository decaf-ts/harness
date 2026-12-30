import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { localDay } from "../../../src/backend/core/cost/days";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { fakeProvider, startServer, type FakeProvider, type ServerLife } from "./providers-driver-support";
import { postJson, request } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const TOKEN = "history-token";
const USAGE_PLUGIN = "@decaf-ts/harness-usage";
// The turn may end on the other side of midnight.
const range = `from=${localDay(Date.now())}&to=${localDay(Date.now() + 86_400_000)}`;

describe("the calls of the built server after a restart", () => {
  let fake: FakeProvider;
  let root: string;
  let server: ServerLife;
  let before: { days: any; calls: any[]; spent: number; usagePlugin: any };

  const start = async (overrides: Record<string, string> = {}): Promise<void> => {
    server = await startServer(root, {
      NODE_EXTRA_CA_CERTS: fake.certificate!,
      HARNESS__PROVIDERS__ALLOWED_HOSTS: "127.0.0.1",
      PLUGINS__ENABLED__0: USAGE_PLUGIN,
      ...overrides,
    });
  };
  const usagePlugin = async (headers: Record<string, string> = {}) =>
    (await get<any[]>("/plugins", headers)).body.find((plugin) => plugin.name === USAGE_PLUGIN);
  const get = <T = any>(path: string, headers: Record<string, string> = {}) =>
    request<T>(`${server.url}${path}`, { headers });

  beforeAll(async () => {
    fake = await fakeProvider();
    root = mkdtempSync(join(tmpdir(), "harness-usage-history-"));
    mkdirSync(join(root, "home"));
    await start();
    // A model with a price, so that the budget of the first life is above zero.
    const provider = { id: "deepseek", label: "Paid", baseUrl: fake.url, models: ["deepseek-chat"], apiKey: "key" };
    expect((await postJson(`${server.url}/providers`, provider)).status).toBe(201);
    const { sessionId } = (await postJson<{ sessionId: string }>(`${server.url}/sessions`, {})).body;
    const message = { content: "hello", provider: "deepseek", model: "deepseek-chat" };
    expect((await postJson(`${server.url}/sessions/${sessionId}/messages`, message)).status).toBe(201);
    const calls = await waitFor(
      async () => (await get<any[]>("/ai/cost")).body,
      (rows) => rows.length > 0,
      20000
    );
    before = {
      calls,
      days: (await get(`/ai/cost/days?${range}`)).body,
      spent: (await get("/ai/budget")).body.spent,
      usagePlugin: await usagePlugin(),
    };
    await server.close();
    await start();
  });
  afterAll(async () => {
    await server.close();
    fake.close();
    await removeDir(root);
  });

  it("C3 the days are the same after a restart", async () => {
    expect(before.days.days).toEqual([
      {
        day: localDay(before.calls[0].createdAt),
        calls: before.calls.length,
        callsWithoutPrice: 0,
        inputTokens: 100 * before.calls.length,
        outputTokens: before.calls.length,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        cost: { USD: expect.any(Number) },
      },
    ]);
    const after = await get(`/ai/cost/days?${range}`);
    expect([after.status, after.body]).toEqual([200, before.days]);
    expect((await get(`/ai/cost/days?${range}&provider=other`)).body).toEqual({ days: [] });
  });

  it("C43 answers the saved calls of a period", async () => {
    const saved = await get<any[]>(`/ai/cost?${range}`);
    expect([saved.status, saved.body]).toEqual([200, before.calls]);
    const session = before.calls[0].sessionId;
    expect((await get(`/ai/cost?${range}&sessionId=${session}`)).body).toEqual(before.calls);
    expect((await get(`/ai/cost?${range}&sessionId=other`)).body).toEqual([]);
    expect((await get("/ai/cost?from=2020-01-01&to=2020-01-31")).body).toEqual([]);
    expect((await get("/ai/cost")).body).toEqual([]);
    for (const wrong of ["from=2026-02-30&to=2026-03-01", "from=2026-12-01"]) {
      expect([wrong, (await get(`/ai/cost?${wrong}`)).status]).toEqual([wrong, 400]);
    }
  });

  it("C5 refuses a range that is not real", async () => {
    for (const wrong of [
      "from=2026-02-30&to=2026-12-31",
      "from=abc&to=2026-12-31",
      "from=2026-12-31&to=2026-12-01",
      "from=2026-12-01",
      "",
    ]) {
      expect([wrong, (await get(`/ai/cost/days?${wrong}`)).status]).toEqual([wrong, 400]);
    }
  });

  it("C7 the cost rows have no generated route", async () => {
    for (const path of ["/harness-cost-rows", `/harness-cost-rows/${encodeURIComponent(before.calls[0].id)}`]) {
      const { status, body } = await get(path);
      expect([path, status, JSON.stringify(body)]).toEqual([path, 404, expect.stringContaining("Cannot GET")]);
    }
    const written = await postJson(`${server.url}/harness-cost-rows`, before.calls[0]);
    expect([written.status, JSON.stringify(written.body)]).toEqual([404, expect.stringContaining("Cannot POST")]);
  });

  it("C8 the budget counts the stored calls of the month after a restart", async () => {
    expect(before.spent).toBeGreaterThan(0);
    const { status, body } = await get("/ai/budget");
    expect([status, body.spent]).toEqual([200, before.spent]);
  });

  describe("with a token and the usage plugin turned off", () => {
    beforeAll(async () => {
      await server.close();
      await start({ HARNESS__AUTH__TOKEN: TOKEN, PLUGINS__DISABLED__0: USAGE_PLUGIN });
    });

    it("C43 refuses a caller without the token", async () => {
      expect((await get(`/ai/cost?${range}`)).status).toBe(401);
      expect((await get(`/ai/cost/days?${range}`)).status).toBe(401);
    });

    it("C9 the days answer with the plugin off", async () => {
      const authorization = { authorization: `Bearer ${TOKEN}` };
      expect(before.usagePlugin).toMatchObject({ enabled: true });
      expect(await usagePlugin(authorization)).toMatchObject({ enabled: false });
      const { status, body } = await get(`/ai/cost/days?${range}`, authorization);
      expect([status, body]).toEqual([200, before.days]);
    });
  });
});
