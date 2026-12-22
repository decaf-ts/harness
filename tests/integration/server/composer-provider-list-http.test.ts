import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/server/bootstrap";
import { bootHarness, postJson, request, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";

const harnessHome = mkdtempSync(join(tmpdir(), "harness-provider-list-home-"));

jest.setTimeout(90000);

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

  it("lists none out of the box, and a message says so", async () => {
    expect(await listed()).toEqual([]);
    const session = await postJson<{ sessionId: string }>(`${baseUrl}/sessions`, {});
    const answer = await postJson<{ message?: string }>(
      `${baseUrl}/sessions/${session.body.sessionId}/messages`,
      { content: "hello" }
    );
    expect(answer.status).toBe(400);
    expect(JSON.stringify(answer.body)).toContain("No AI provider is configured");
  });

  it("lists DeepSeek alone once it has a key", async () => {
    process.env.DEEPSEEK_API_KEY = "a-key";
    expect(await listed()).toEqual(["deepseek"]);
    delete process.env.DEEPSEEK_API_KEY;
  });
});
