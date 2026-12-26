/**
 * @module harness/tests/integration/server/side-panel-plugin.test
 * @summary The side panel plugin on a booted server: on and locked, its settings routes, and the row kept across a restart.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { LOCKED_PLUGINS } from "../../../src/backend/core/config";
import { postJson, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const SIDE_PANEL = "@decaf-ts/harness-side-panel";
const TOKEN = "side-panel-integration-token";
const DEFAULTS = { id: "side-panel", closedTabs: 8, openInNewConversation: false, closeWithLastTab: true };
const root = mkdtempSync(join(tmpdir(), "harness-side-panel-data-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-side-panel-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-side-panel-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
// The kill-switch is on for the whole boot: C16 reads it, and shows that the plugin is active all the same.
process.env.PLUGINS__DISABLED__0 = SIDE_PANEL;

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

describe("harness server integration: the side panel plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };

  const boot = async () =>
    bootHarnessFromLib({
      persistence: { adapter: "fs", alias: "harness-side-panel-plugin", root } as never,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
    });
  const readSettings = () => request<Record<string, unknown>>(`${baseUrl}/side-panel/settings`, { headers: bearer });
  const writeSettings = (body: unknown) =>
    request<Record<string, unknown>>(`${baseUrl}/side-panel/settings`, {
      method: "PUT",
      headers: jsonBearer,
      body: JSON.stringify(body),
    });
  const plugin = async (): Promise<Record<string, any> | undefined> =>
    (await request<Array<Record<string, any>>>(`${baseUrl}/plugins`, { headers: bearer })).body.find(
      (entry) => entry.name === SIDE_PANEL
    );

  beforeAll(async () => {
    server = await boot();
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(root);
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
    delete process.env.PLUGINS__DISABLED__0;
  });

  it("is on and locked", async () => {
    expect(LOCKED_PLUGINS).toContain(SIDE_PANEL);
    expect(await plugin()).toMatchObject({ id: "side-panel", enabled: true, state: "active", locked: true });
  });

  it("refuses to be turned off or removed", async () => {
    const refused = await postJson(`${baseUrl}/plugins/${encodeURIComponent(SIDE_PANEL)}/disable`, {}, bearer);
    expect(refused.status).toBe(409);
    await expect(server.loader.remove(SIDE_PANEL)).rejects.toMatchObject({ code: 409 });
    expect(await plugin()).toMatchObject({ enabled: true });
  });

  it("answers 200, 400 and 401 on its settings", async () => {
    expect((await request(`${baseUrl}/side-panel/settings`)).status).toBe(401);
    expect((await request(`${baseUrl}/side-panel/settings`, { headers: { authorization: "Bearer wrong" } })).status).toBe(
      401
    );
    expect(
      (
        await request(`${baseUrl}/side-panel/settings`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ closedTabs: 3 }),
        })
      ).status
    ).toBe(401);

    const started = await readSettings();
    expect(started.status).toBe(200);
    expect(started.body).toEqual(DEFAULTS);

    for (const body of [
      { closedTabs: -1 },
      { closedTabs: 51 },
      { closedTabs: 1.5 },
      { closedTabs: "3" },
      { closedTabs: null },
      { openInNewConversation: "yes" },
      { unknown: true },
      { id: "other", closedTabs: 3 },
      null,
      [],
    ]) {
      const refused = await writeSettings(body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
    }
    expect((await readSettings()).body).toEqual(DEFAULTS);

    const saved = await writeSettings({ closedTabs: 3, openInNewConversation: true, closeWithLastTab: false });
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ id: "side-panel", closedTabs: 3, openInNewConversation: true, closeWithLastTab: false });
  });

  it("keeps the settings after a restart", async () => {
    await server.close();
    resetHarnessProcessState();
    server = await boot();
    baseUrl = serverUrl(server);
    const kept = await readSettings();
    expect(kept.status).toBe(200);
    expect(kept.body).toEqual({ id: "side-panel", closedTabs: 3, openInNewConversation: true, closeWithLastTab: false });
  });
});
