import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, postJson, request, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const harnessHome = mkdtempSync(join(tmpdir(), "harness-provider-list-home-"));

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("providers are listed only when configured", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    for (const key of Object.keys(process.env)) {
      if (/^(HARNESS__LLM__|LLM__)|_API_KEY$/.test(key)) delete process.env[key];
    }
    process.env.HARNESS__HOME = harnessHome;
    server = await bootHarness({
      persistence: { adapter: "ram", alias: `providers-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(harnessHome);
  });

  const listed = async () =>
    (await request<Array<{ id: string }>>(`${baseUrl}/ai/providers`)).body.map(
      (provider) => provider.id
    );

  it("[C1] lists none out of the box, and a message says so", async () => {
    expect(await listed()).toEqual([]);
    const session = await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, {});
    const answer = await postJson<{ message?: string }>(
      `${baseUrl}/sessions/${session.body.sessionId}/messages`,
      { content: "hello" }
    );
    expect(answer.status).toBe(400);
    expect(JSON.stringify(answer.body)).toContain("No AI provider is configured");
  });

  it.each([
    ["C4-custom", "custom"],
    ["C4-deepseek", "deepseek"],
    ["C4-other", "acme-router"],
  ])("[%s] lists %s once it has an address and a model", async (_tag, provider) => {
    process.env.HARNESS__LLM__PROVIDER = provider;
    process.env.HARNESS__LLM__BASE_URL = "http://127.0.0.1:1/v1";
    process.env.HARNESS__LLM__MODEL = "alpha";
    const body = (await request<Array<Record<string, unknown>>>(`${baseUrl}/ai/providers`)).body;
    expect(body).toMatchObject([{ id: provider, models: ["alpha"] }]);
    expect(body).toHaveLength(1);
  });

  it("[C4-no-base-url] lists none with a provider, a model and a key alone", async () => {
    process.env.HARNESS__LLM__API_KEY = "a-key";
    delete process.env.HARNESS__LLM__BASE_URL;
    for (const provider of ["custom", "deepseek", "acme-router"]) {
      process.env.HARNESS__LLM__PROVIDER = provider;
      expect(await listed()).toEqual([]);
    }
  });
});
