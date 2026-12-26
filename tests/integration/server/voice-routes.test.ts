import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "voice-routes-token";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-voice-routes-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: voice routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "voice-routes" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-voice"],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("C18 the old recording routes are gone", async () => {
    for (const route of ["start", "stop", "cancel"]) {
      const answer = await request(`${baseUrl}/voice/${route}`, { method: "POST", headers: bearer });
      expect([route, answer.status]).toEqual([route, 404]);
    }
    const status = await request<Record<string, unknown>>(`${baseUrl}/voice/status`, { headers: bearer });
    expect(status.status).toBe(200);
    // `fallback` is there only while the browser takes the place of the chosen engine.
    expect(Object.keys(status.body).filter((key) => key !== "fallback").sort()).toEqual(
      ["backend", "enabled", "engines", "limits", "resolved", "shortcut", "shortcutMode"]
    );
    expect((await request(`${baseUrl}/voice/status`)).status).toBe(401);
  });

  it("reads and saves the settings while the plugin is off, and keeps them for when it is on", async () => {
    const url = `${baseUrl}/voice/settings`;
    const saved = await request(`${baseUrl}/voice/settings`, {
      method: "PUT",
      headers: { ...bearer, "content-type": "application/json" },
      body: JSON.stringify({ shortcut: "F9" }),
    });
    expect(saved.status).toBe(200);

    await server.loader.disable("@decaf-ts/harness-voice");
    const read = await request<Record<string, unknown>>(url, { headers: bearer });
    expect(read.status).toBe(200);
    expect(read.body.shortcut).toBe("F9");
    const updated = await request<Record<string, unknown>>(url, {
      method: "PUT",
      headers: { ...bearer, "content-type": "application/json" },
      body: JSON.stringify({ shortcut: "F10", language: "pt" }),
    });
    expect(updated.status).toBe(200);
    expect(updated.body).toMatchObject({ shortcut: "F10", language: "pt" });
    expect((await request(url)).status).toBe(401);

    // The recording routes stop with the plugin.
    expect((await request(`${baseUrl}/voice/status`, { headers: bearer })).status).toBe(404);
    expect((await request(`${baseUrl}/voice/transcriptions`, { method: "POST", headers: bearer })).status).toBe(404);
    expect((await request(`${baseUrl}/voice/health`, { headers: bearer })).status).toBe(404);

    await server.loader.enable("@decaf-ts/harness-voice");
    const back = await request<Record<string, unknown>>(url, { headers: bearer });
    expect(back.status).toBe(200);
    expect(back.body).toMatchObject({ shortcut: "F10", language: "pt" });
    expect((await request(`${baseUrl}/voice/status`, { headers: bearer })).status).toBe(200);
  });
});
