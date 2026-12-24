/**
 * @module harness/tests/integration/server/chat-plugin.test
 * @summary The chat plugin on a booted server: on, empty and locked.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const CHAT = "@decaf-ts/harness-chat";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-chat-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-chat-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
// The kill-switch is on for the whole boot: C6 reads it, and C5 shows that the plugin is active all the same.
process.env.PLUGINS__DISABLED__0 = CHAT;

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

describe("harness server integration: the chat plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const chat = async (): Promise<Record<string, any> | undefined> =>
    (await request<Array<Record<string, any>>>(`${baseUrl}/plugins`)).body.find((plugin) => plugin.name === CHAT);

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "harness-chat-plugin" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  it("C5 the chat plugin is active and registers no table, route or tool", async () => {
    expect(await chat()).toMatchObject({ id: "chat", enabled: true, state: "active", capabilities: ["panels"] });
    const module = await import("../../../plugins/chat/dist/backend/bundle.js");
    const touched: string[] = [];
    // Every registration goes through a member of the context; `effect` only keeps the disposers of the bundle.
    await module.chatBundle.register(
      new Proxy({}, { get: (_target, key) => () => void (key === "effect" || touched.push(String(key))) }) as never
    );
    expect(touched).toEqual([]);
    expect((await request(`${baseUrl}/chat`)).status).toBe(404);
  });

  it("C6 the disabled list does not reach the chat plugin", async () => {
    expect(await chat()).toMatchObject({ enabled: true, locked: true });
  });

  it("C7 disabling and removing the chat plugin answer 409", async () => {
    const refused = await postJson(`${baseUrl}/plugins/${encodeURIComponent(CHAT)}/disable`);
    expect(refused.status).toBe(409);
    // There is no remove route: the removal is the loader's, which the `harness_plugins` tool calls.
    await expect(server.loader.remove(CHAT)).rejects.toMatchObject({ code: 409 });
    expect(await chat()).toMatchObject({ enabled: true });
  });
});
