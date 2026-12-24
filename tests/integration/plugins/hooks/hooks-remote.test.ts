import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { networkInterfaces, tmpdir } from "node:os";
import { join } from "node:path";
import { postJson, request } from "../../server/server-support";
import { bootHarnessFromLib } from "../../server/terminal-server-support";
import { HOOKS_PLUGIN } from "./hooks-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const WEBHOOK_PLUGIN = "@decaf-ts/harness-webhook";

vi.setConfig({ testTimeout: 120000, hookTimeout: 120000 });

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-hooks-remote-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-hooks-remote-home-"));
const TOKEN = "hooks-route-remote-token";

const ENV_KEYS = [
  "HARNESS__HOME",
  "HARNESS__LLM__PROVIDER",
  "HARNESS__GUARD",
  "HARNESS__TOOLS__WORKSPACE_ROOT",
  "HARNESS__SANDBOX__MODE",
  "HARNESS__AUTH__TOKEN",
  "HOME",
] as const;
const ORIGINAL_ENV = Object.fromEntries(
  ENV_KEYS.map((key) => [key, process.env[key]])
);
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HOME = harnessHome;

describe("hooks routes remote caller integration", () => {
  let server: any;
  let remoteBase = "";
  let loopbackBase = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `hooks-remote-${Date.now()}` },
      port: 0,
      host: "0.0.0.0",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [HOOKS_PLUGIN, WEBHOOK_PLUGIN],
    });
    const port = server.app.getHttpServer().address().port;
    const addresses = Object.values(networkInterfaces())
      .flat()
      .filter(
        (entry): entry is NonNullable<typeof entry> =>
          !!entry && entry.family === "IPv4" && !entry.internal
      );
    const remoteAddress = addresses[0]?.address;
    expect(typeof remoteAddress).toBe("string");
    remoteBase = `http://${remoteAddress}:${port}`;
    loopbackBase = `http://127.0.0.1:${port}`;
  });

  afterAll(async () => {
    await server?.close();
    for (const key of ENV_KEYS) {
      const original = ORIGINAL_ENV[key];
      if (original === undefined) delete process.env[key];
      else process.env[key] = original;
    }
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  it("C26 hook routes refuse remote callers", async () => {
    const bearer = { authorization: `Bearer ${TOKEN}` };
    const jsonBearer = { "content-type": "application/json", ...bearer };

    const remoteSources = await request(`${remoteBase}/hooks/sources`, {
      headers: bearer,
    });
    expect(remoteSources.status).toBe(403);
    expect(remoteSources.text).toContain("local machine");

    const remoteTrust = await postJson(
      `${remoteBase}/hooks/trust`,
      { workspace: workspaceRoot, sourceId: "x", sha256: "0".repeat(64) },
      bearer
    );
    expect(remoteTrust.status).toBe(403);

    const remoteUntrust = await request(`${remoteBase}/hooks/trust`, {
      method: "DELETE",
      headers: jsonBearer,
      body: JSON.stringify({ workspace: workspaceRoot, sourceId: "x" }),
    });
    expect(remoteUntrust.status).toBe(403);

    for (const target of [
      encodeURIComponent(HOOKS_PLUGIN),
      "hooks",
      "%20hooks",
    ]) {
      const response = await postJson(
        `${remoteBase}/plugins/${target}/config`,
        { enabled: false },
        bearer
      );
      expect(response.status).toBe(403);
      expect(response.text).toContain("local machine");
    }

    const remoteWebhookConfig = await postJson(
      `${remoteBase}/plugins/${encodeURIComponent(WEBHOOK_PLUGIN)}/config`,
      { enabled: true },
      bearer
    );
    expect(remoteWebhookConfig.status).toBe(403);
    expect(remoteWebhookConfig.text).toContain("local machine");

    const remoteWebhookSettings = await request(
      `${remoteBase}/webhooks/settings`,
      { headers: bearer }
    );
    expect(remoteWebhookSettings.status).toBe(403);
    expect(remoteWebhookSettings.text).toContain("local machine");

    for (const path of ["/hooks/settings", "/webhooks/settings"]) {
      const save = await postJson(`${remoteBase}${path}`, { enabled: true }, bearer);
      expect(save.status).toBe(403);
      expect(save.text).toContain("local machine");
    }

    const localSources = await request(`${loopbackBase}/hooks/sources`, {
      headers: bearer,
    });
    expect(localSources.status).toBe(200);

    const localWebhookSettings = await request(
      `${loopbackBase}/webhooks/settings`,
      { headers: bearer }
    );
    expect(localWebhookSettings.status).toBe(200);
  });
});
