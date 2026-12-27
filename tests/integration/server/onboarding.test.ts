import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "onboarding-integration-token";
const VOICE = "@decaf-ts/harness-voice";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-onboarding-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: onboarding", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "onboarding-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "plugins")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("C27 plugins that are off say how they are shown", async () => {
    // With a credential configured and none sent, the route answers 401.
    const anonymous = await request(`${baseUrl}/plugins`);
    expect(anonymous.status).toBe(401);
    const answer = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(answer.status).toBe(200);
    const voice = answer.body.find((plugin) => plugin.name === VOICE);
    expect(voice).toBeDefined();
    expect(voice?.enabled).toBe(false);
    expect(voice?.onboarding).toEqual({
      order: 40,
      optional: true,
      title: { en: "Voice", pt: "Voz" },
      description: {
        en: "Dictate in the chat. May download a voice model",
        pt: "Ditar no chat. Pode baixar um modelo de voz",
      },
    });
  });
});
