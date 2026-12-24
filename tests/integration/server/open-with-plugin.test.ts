import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request, serverUrl } from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { MemoryFs, desktopEntry } from "../../unit/plugins/open-with/support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "open-with-integration-token";
const OPEN_WITH_PLUGIN = "@decaf-ts/harness-open-with";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-open-with-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-open-with-home-"));
const HOME = "/home/openwith";
const ENV = {
  XDG_DATA_HOME: `${HOME}/.local/share`,
  XDG_CONFIG_HOME: `${HOME}/.config`,
  XDG_DATA_DIRS: "/usr/share",
};

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function fixtureFs(): MemoryFs {
  const fs = new MemoryFs();
  const dir = "/usr/share/applications";
  fs.addFile(
    `${dir}/files.desktop`,
    desktopEntry({ name: "Files", categories: "FileManager;", exec: "nautilus %U" })
  );
  fs.addFile(
    `${dir}/code.desktop`,
    desktopEntry({
      name: "Acme Editor",
      categories: "Development;IDE;",
      exec: "acme-editor %f",
      icon: "acme-editor",
    })
  );
  fs.addFile("/usr/share/pixmaps/acme-editor.png", new Uint8Array([1, 2, 3, 4]));
  fs.addDir(workspaceRoot);
  return fs;
}

describe("harness server integration: open-with plugin", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  let openWith: any;
  const launches: Array<{ command: string; args: readonly string[]; cwd: string }> = [];
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "open-with-plugin-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
    openWith = await libService<any>("harness-open-with");
    openWith.configure({
      platform: "linux",
      env: ENV,
      homeDir: HOME,
      fs: fixtureFs(),
      resolveExecutable: async () => null,
      launch: async (command: string, args: readonly string[], cwd: string) => {
        launches.push({ command, args, cwd });
      },
    });
    const created = await request<Record<string, any>>(
      `${baseUrl}/workspaces`,
      {
        method: "POST",
        headers: jsonBearer,
        body: JSON.stringify({ path: workspaceRoot, title: "Open with workspace" }),
      }
    );
    expect(created.status).toBe(201);
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
    expect(typeof workspaceId).toBe("string");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  test("C1 the open-with plugin is enabled by default and disabling it makes the open-with routes answer 404", async () => {
    const status = (await server.loader.status()).find(
      (entry) => entry.name === OPEN_WITH_PLUGIN
    );
    expect(status?.enabled).toBe(true);
    expect(status?.bundles).toEqual(["open-with"]);
    expect(status?.error).toBeUndefined();

    const plugins = await request<Array<Record<string, any>>>(
      `${baseUrl}/plugins`,
      { headers: bearer }
    );
    expect(plugins.status).toBe(200);
    expect(
      plugins.body.find((entry) => entry.name === OPEN_WITH_PLUGIN)?.enabled
    ).toBe(true);

    const apps = await request<Record<string, any>>(`${baseUrl}/open-with/apps`, {
      headers: bearer,
    });
    expect(apps.status).toBe(200);
    expect(Array.isArray(apps.body.apps)).toBe(true);

    await server.loader.disable(OPEN_WITH_PLUGIN);
    const disabledApps = await request(`${baseUrl}/open-with/apps`, {
      headers: bearer,
    });
    expect(disabledApps.status).toBe(404);
    const disabledIcon = await request(
      `${baseUrl}/open-with/apps/code.desktop/icon`,
      { headers: bearer }
    );
    expect(disabledIcon.status).toBe(404);
    const disabledLaunch = await request(`${baseUrl}/open-with/launch`, {
      method: "POST",
      headers: jsonBearer,
      body: JSON.stringify({ workspaceId, appId: "code.desktop" }),
    });
    expect(disabledLaunch.status).toBe(404);

    await server.loader.enable(OPEN_WITH_PLUGIN);
    const restored = await request<Record<string, any>>(
      `${baseUrl}/open-with/apps`,
      { headers: bearer }
    );
    expect(restored.status).toBe(200);
    expect(restored.body.apps.map((app: any) => app.name)).toEqual([
      "Files",
      "Acme Editor",
    ]);
  });

  test("C7 disabling unmounts the open-with routes and re-enabling restores them", async () => {
    for (let round = 0; round < 2; round += 1) {
      await server.loader.disable(OPEN_WITH_PLUGIN);
      expect(
        (
          await request(`${baseUrl}/open-with/apps`, { headers: bearer })
        ).status
      ).toBe(404);
      await server.loader.enable(OPEN_WITH_PLUGIN);
      const restored = await request<Record<string, any>>(
        `${baseUrl}/open-with/apps`,
        { headers: bearer }
      );
      expect(restored.status).toBe(200);
      expect(restored.body.apps.length).toBe(2);
    }
  });

  test("C10 the REST guard requires the bearer token on every open-with route", async () => {
    const before = launches.length;
    for (const url of [
      `${baseUrl}/open-with/apps`,
      `${baseUrl}/open-with/apps/code.desktop/icon`,
    ]) {
      expect((await request(url)).status).toBe(401);
      expect(
        (await request(url, { headers: { authorization: "Bearer wrong" } })).status
      ).toBe(401);
    }
    const launchWithoutToken = await request(`${baseUrl}/open-with/launch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ workspaceId, appId: "code.desktop" }),
    });
    expect(launchWithoutToken.status).toBe(401);
    expect(launches.length).toBe(before);

    const withToken = await request(`${baseUrl}/open-with/apps`, {
      headers: bearer,
    });
    expect(withToken.status).toBe(200);
    const icon = await fetch(`${baseUrl}/open-with/apps/code.desktop/icon`, {
      headers: bearer,
    });
    expect(icon.status).toBe(200);
    expect(icon.headers.get("content-type")).toBe("image/png");
    expect(Array.from(new Uint8Array(await icon.arrayBuffer()))).toEqual([1, 2, 3, 4]);
  });

  test("C8 a loopback launch resolves the workspace and launches the discovered app once", async () => {
    launches.length = 0;
    const response = await request<Record<string, any>>(
      `${baseUrl}/open-with/launch`,
      {
        method: "POST",
        headers: jsonBearer,
        body: JSON.stringify({ workspaceId, appId: "code.desktop" }),
      }
    );
    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      opened: true,
      appId: "code.desktop",
      appName: "Acme Editor",
    });
    expect(launches).toEqual([
      { command: "acme-editor", args: [workspaceRoot], cwd: workspaceRoot },
    ]);
  });

  test("C9 invalid launch bodies and unknown workspaces are rejected without launching", async () => {
    launches.length = 0;
    for (const body of [
      { workspaceId, appId: "code.desktop", path: "/etc" },
      { workspaceId, appId: "code.desktop", command: "rm" },
      { workspaceId },
      { workspaceId: "", appId: "code.desktop" },
      {},
    ]) {
      const rejected = await request(`${baseUrl}/open-with/launch`, {
        method: "POST",
        headers: jsonBearer,
        body: JSON.stringify(body),
      });
      expect(rejected.status).toBe(400);
    }
    const unknownWorkspace = await request<Record<string, any>>(
      `${baseUrl}/open-with/launch`,
      {
        method: "POST",
        headers: jsonBearer,
        body: JSON.stringify({ workspaceId: "missing-ws", appId: "code.desktop" }),
      }
    );
    expect(unknownWorkspace.status).toBe(404);
    const undiscovered = await request<Record<string, any>>(
      `${baseUrl}/open-with/launch`,
      {
        method: "POST",
        headers: jsonBearer,
        body: JSON.stringify({ workspaceId, appId: "gone.desktop" }),
      }
    );
    expect(undiscovered.status).toBe(400);
    expect(JSON.stringify(undiscovered.body)).toContain("gone.desktop");
    expect(launches).toEqual([]);
  });

  test("C12 a launcher failure answers 502 naming the discovered app and the reason", async () => {
    openWith.configure({
      launch: async () => {
        throw new Error("spawn acme-editor ENOENT");
      },
    });
    try {
      const failed = await request<Record<string, any>>(
        `${baseUrl}/open-with/launch`,
        {
          method: "POST",
          headers: jsonBearer,
          body: JSON.stringify({ workspaceId, appId: "code.desktop" }),
        }
      );
      expect(failed.status).toBe(502);
      const serialized = JSON.stringify(failed.body);
      expect(serialized).toContain("Acme Editor");
      expect(serialized).toContain("spawn acme-editor ENOENT");
      expect(serialized).not.toContain('"opened":true');
    } finally {
      openWith.configure({
        launch: async (command: string, args: readonly string[], cwd: string) => {
          launches.push({ command, args, cwd });
        },
      });
    }
  });
});
