import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir } from "../../unit/core/tools/support";
import { BROWSER_PLUGIN, bootBrowser, browserHome, CHROME, libService, pretendHost } from "./browser-plugin-support";
import { postJson, putJson, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const home = browserHome();
const externals = join(home, "externals");

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

/** Every route of the plugin: method and path. */
const ROUTES: [string, string][] = [
  ["GET", "/browser/sessions/v1/tabs"],
  ["POST", "/browser/view/v1/back"],
  ["GET", "/browser/settings"],
  ["PUT", "/browser/settings"],
  ["GET", "/browser/chrome/status"],
  ["GET", "/browser/chrome/install"],
  ["POST", "/browser/chrome/install"],
  ["DELETE", "/browser/chrome/install"],
];

async function statuses(baseUrl: string): Promise<number[]> {
  const found: number[] = [];
  for (const [method, path] of ROUTES) {
    const body = method === "GET" ? {} : { headers: { "content-type": "application/json" }, body: "{}" };
    found.push((await request(`${baseUrl}${path}`, { method, ...body })).status);
  }
  return found;
}

afterAll(() => removeDir(home));

describe("harness server integration: browser plugin absent", () => {
  let server: HarnessServer;
  beforeAll(async () => {
    server = await bootBrowser({ alias: "browser-absent", enabled: false });
  });
  afterAll(() => server?.close());

  it("[C2] answers 404 on every browser route when the plugin is not enabled", async () => {
    expect(await statuses(serverUrl(server))).toEqual(ROUTES.map(() => 404));
  });
});

describe("harness server integration: browser plugin enabled", () => {
  let server: HarnessServer;
  let baseUrl = "";
  beforeAll(async () => {
    process.env.PLUGINS__ENABLED__0 = BROWSER_PLUGIN;
    server = await bootBrowser({ alias: "browser-boot" });
    baseUrl = serverUrl(server);
    await pretendHost(externals);
  });
  afterAll(async () => {
    delete process.env.PLUGINS__ENABLED__0;
    await server?.close();
  });

  it("[C1] boots from the allowlist with the browser bundle and no error, and is listed", async () => {
    const status = (await server.loader.status()).find((entry) => entry.name === BROWSER_PLUGIN);
    expect(status).toMatchObject({ enabled: true, bundles: ["browser"] });
    expect(status?.error).toBeUndefined();
    const listed = await request<{ name: string; enabled: boolean }[]>(`${baseUrl}/plugins`);
    expect(listed.status).toBe(200);
    expect(listed.body.find((entry) => entry.name === BROWSER_PLUGIN)?.enabled).toBe(true);
  });

  it("[C47] tells the browser plugin the port the server bound", async () => {
    const views = await libService<any>("harness-browser-views");
    expect(views.registry.options.harnessPort()).toBe(Number(new URL(baseUrl).port));
  });

  it("[C3] serves the settings, their defaults and the display of the host", async () => {
    const settings = await libService("harness-browser-settings");
    const { status, body } = await request(`${baseUrl}/browser/settings`);
    expect(status).toBe(200);
    expect(body.settings).toEqual(body.defaults);
    expect(body.defaults).toMatchObject({ enabled: true, headless: true, approvalMode: "mutating" });
    expect(typeof body.outputDirRoot).toBe("string");
    expect(body.outputDirRoot.length).toBeGreaterThan(0);
    const display = async (platform: string, env: Record<string, string>) => {
      Object.assign(settings, { platform, env });
      return (await request(`${baseUrl}/browser/settings`)).body.display;
    };
    expect(await display("linux", {})).toBe(false);
    expect(await display("linux", { DISPLAY: ":0" })).toBe(true);
    expect(await display("darwin", {})).toBe(true);
  });

  it("[C5] refuses an invalid field with 422 and saves nothing", async () => {
    const invalid: [string, unknown][] = [
      ["chromePath", "bin/chrome"],
      ["outputDir", "/outside"],
      ["approvalMode", "sometimes"],
      ["viewportWidth", 0],
    ];
    for (const [field, value] of invalid) {
      const { status, body } = await putJson<{ field: string }>(`${baseUrl}/browser/settings`, {
        settings: { headless: false, [field]: value },
      });
      expect([status, body.field]).toEqual([422, field]);
    }
    const { body } = await request(`${baseUrl}/browser/settings`);
    expect(body.settings).toEqual(body.defaults);
    const inside = join(home, "browser", "shots");
    expect((await putJson(`${baseUrl}/browser/settings`, { settings: { outputDir: inside } })).status).toBe(200);
  });

  it("[C4] generates no route for the settings model", async () => {
    const { status, body } = await request<{ error: string }>(`${baseUrl}/harness-browser-settings/browser`);
    expect([status, JSON.stringify(body)]).toEqual([404, expect.stringContaining("Cannot GET")]);
  });

  it("generates no route for the stored tabs, and lists those of a session", async () => {
    const generated = await request<{ error: string }>(`${baseUrl}/harness-browser-tabs/x`);
    expect([generated.status, JSON.stringify(generated.body)]).toEqual([404, expect.stringContaining("Cannot GET")]);
    const listed = await request(`${baseUrl}/browser/sessions/unknown/tabs`);
    expect([listed.status, listed.body]).toEqual([200, { tabs: [] }]);
  });

  it("[C48] explains the no-chrome state with platform, candidates and install options", async () => {
    await pretendHost(externals);
    const { status, body } = await request(`${baseUrl}/browser/chrome/status`);
    expect(status).toBe(200);
    expect(body).toMatchObject({
      state: "no-chrome",
      chrome: { source: "none" },
      activeSessions: 0,
      platform: "linux",
      arch: "x64",
    });
    expect(body.chrome).not.toHaveProperty("path");
    const outcomes = Object.fromEntries(
      body.searched.map((entry: Record<string, string>) => [entry.candidate, `${entry.source}:${entry.outcome}`])
    );
    expect(outcomes).toMatchObject({
      BROWSER__EXECUTABLE_PATH: "exec-path:unset",
      [externals]: "externals:missing",
      chromePath: "configured:unset",
      CHROME_PATH: "env:unset",
      "/usr/bin/google-chrome": "system:missing",
      "/snap/bin/chromium": "system:missing",
      "/opt/microsoft/msedge/msedge": "system:missing",
      "/home/u/.cache/ms-playwright": "playwright-cache:missing",
    });
    const sources = body.searched.map((entry: { source: string }) => entry.source);
    expect([...new Set(sources)]).toEqual(["exec-path", "externals", "configured", "env", "system", "playwright-cache"]);
    expect(body.install.commands).toContain("node node_modules/playwright-core/cli.js install chromium");
    expect(body.install.commands).toContain("sudo apt-get install -y chromium");
    expect(body.install.note).toContain("BROWSER__EXECUTABLE_PATH");
    expect(body.install.download).toMatchObject({ browser: "Chrome for Testing", version: "158.0.8127.18" });
    expect(body.install.download.url).toMatch(/^https:\/\/cdn\.playwright\.dev\//);
    expect(JSON.stringify(body)).not.toMatch(/token|secret|password/i);
  });

  it("[C7] reports the browser found, or that the plugin is turned off", async () => {
    await pretendHost(externals, [CHROME]);
    const found = await request(`${baseUrl}/browser/chrome/status`);
    expect(found.status).toBe(200);
    expect(found.body).toEqual({
      state: "ready",
      chrome: { source: "system", path: CHROME, version: "158.0.8127.18" },
      activeSessions: 0,
    });
    await putJson(`${baseUrl}/browser/settings`, { settings: { enabled: false } });
    const off = await request(`${baseUrl}/browser/chrome/status`);
    expect(off.body).toMatchObject({ state: "disabled", activeSessions: 0 });
    await putJson(`${baseUrl}/browser/settings`, { settings: { enabled: true } });
  });

  it("[C2] once disabled, answers 404 on every browser route but the settings, which still save", async () => {
    const toggle = (action: string) => postJson(`${baseUrl}/plugins/${encodeURIComponent(BROWSER_PLUGIN)}/${action}`, {});
    await toggle("disable");
    const settings = ([, path]: [string, string]) => path === "/browser/settings";
    expect((await statuses(baseUrl)).filter((_, index) => !settings(ROUTES[index]))).toEqual(
      ROUTES.filter((route) => !settings(route)).map(() => 404)
    );
    const saved = await putJson(`${baseUrl}/browser/settings`, { settings: { enabled: false, viewportWidth: 1600 } });
    expect([saved.status, saved.body.settings]).toEqual([200, expect.objectContaining({ viewportWidth: 1600 })]);
    expect((await request(`${baseUrl}/browser/settings`)).body.settings).toMatchObject({ enabled: false, viewportWidth: 1600 });
    await toggle("enable");
    // Off, save, on: the plugin is back with its tools, whatever was saved.
    expect((await request(`${baseUrl}/browser/settings`)).body.settings).toMatchObject({ enabled: true, viewportWidth: 1600 });
    const tools = await libService("harness-tools");
    expect(tools.list().map((tool: { name: string }) => tool.name)).toContain("browser_goto");
  });
});
