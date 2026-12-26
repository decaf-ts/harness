import "reflect-metadata";
import { Context } from "@decaf-ts/core";
import { Logging } from "@decaf-ts/logging";
import {
  mkdirSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { postJson, request, serverUrl } from "./server-support";
import { FILES_PLUGIN } from "./files-server-support";
import { MemoryFs, desktopEntry } from "../../unit/plugins/open-in-app/support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const TOKEN = "files-workspace-open-token";
const OPEN_IN_APP_PLUGIN = "@decaf-ts/harness-open-in-app";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ws-open-"));
const outsideRoot = mkdtempSync(join(tmpdir(), "harness-ws-open-outside-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ws-open-home-"));
const HOME = "/home/openwith";
const ENV = {
  XDG_DATA_HOME: `${HOME}/.local/share`,
  XDG_CONFIG_HOME: `${HOME}/.config`,
  XDG_DATA_DIRS: "/usr/share",
};

mkdirSync(join(workspaceRoot, "src"), { recursive: true });
writeFileSync(join(workspaceRoot, "src", "a.ts"), "export {}", "utf8");
writeFileSync(join(outsideRoot, "secret.txt"), "secret", "utf8");
symlinkSync(
  join(outsideRoot, "secret.txt"),
  join(workspaceRoot, "escape-link.ts")
);

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.FILES__OPEN__DRY_RUN = "1";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: per-file open routes", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  let workspaceId = "";
  let openInApp: any;
  let filesOpen: any;
  const launches: Array<{
    command: string;
    args: readonly string[];
    cwd: string;
  }> = [];
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const jsonBearer = { "content-type": "application/json", ...bearer };
  const context = new Context().accumulate({ logger: Logging.get() });

  function discoveryFs(): MemoryFs {
    const fs = new MemoryFs();
    fs.addFile(
      "/usr/share/applications/code.desktop",
      desktopEntry({
        name: "Acme Editor",
        categories: "Development;IDE;",
        exec: "acme-editor %f",
      })
    );
    return fs;
  }

  function configureOpenInApp(
    launch: (command: string, args: readonly string[], cwd: string) => Promise<void>
  ): void {
    openInApp.configure({
      platform: "linux",
      env: ENV,
      homeDir: HOME,
      fs: discoveryFs(),
      resolveExecutable: async () => null,
      launch,
    });
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "files-workspace-open" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN, OPEN_IN_APP_PLUGIN],
    });
    baseUrl = serverUrl(server);
    openInApp = await libService<any>("harness-open-in-app");
    filesOpen = await libService<any>("harness-files-open");
    configureOpenInApp(async (command, args, cwd) => {
      launches.push({ command, args, cwd });
    });
    const created = await request<Record<string, any>>(`${baseUrl}/workspaces`, {
      method: "POST",
      headers: jsonBearer,
      body: JSON.stringify({ path: workspaceRoot, title: "Open workspace" }),
    });
    expect(created.status).toBe(201);
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
    expect(typeof workspaceId).toBe("string");
  });

  afterAll(async () => {
    openInApp?.reset();
    filesOpen?.reset();
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(outsideRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.FILES__OPEN__DRY_RUN;
  });

  test("C23 per-file open routes confine the path and refuse non-loopback peers", async () => {
    const open = await postJson<Record<string, any>>(
      `${baseUrl}/files/open`,
      { workspaceId, path: "src/a.ts", action: "reveal" },
      bearer
    );
    expect(open.status).toBe(201);
    expect(open.body).toEqual({
      opened: true,
      path: "src/a.ts",
      action: "reveal",
      dryRun: true,
    });

    launches.length = 0;
    const launched = await postJson<Record<string, any>>(
      `${baseUrl}/open-in-app/launch-path`,
      { workspaceId, appId: "code.desktop", path: "src/a.ts" },
      bearer
    );
    expect(launched.status).toBe(201);
    expect(launched.body).toEqual({
      opened: true,
      appId: "code.desktop",
      appName: "Acme Editor",
    });
    const canonicalRoot = realpathSync(workspaceRoot);
    expect(launches).toEqual([
      {
        command: "acme-editor",
        args: [realpathSync(join(workspaceRoot, "src", "a.ts"))],
        cwd: canonicalRoot,
      },
    ]);
    expect(JSON.stringify(launched.body)).not.toContain(workspaceRoot);

    const invalidPaths = [
      "../etc/passwd",
      "/x",
      "~/x",
      "C:\\x",
      "a\0b",
      "a".repeat(4097),
    ];
    for (const path of invalidPaths) {
      const openRejected = await postJson(
        `${baseUrl}/files/open`,
        { workspaceId, path },
        bearer
      );
      expect(openRejected.status).toBe(400);
      const launchRejected = await postJson(
        `${baseUrl}/open-in-app/launch-path`,
        { workspaceId, appId: "code.desktop", path },
        bearer
      );
      expect(launchRejected.status).toBe(400);
    }
    expect(
      (
        await postJson(
          `${baseUrl}/files/open`,
          { workspaceId, path: "src/a.ts", command: "rm" },
          bearer
        )
      ).status
    ).toBe(400);
    expect(
      (
        await postJson(
          `${baseUrl}/open-in-app/launch-path`,
          { workspaceId, appId: "code.desktop", path: "src/a.ts", command: "rm" },
          bearer
        )
      ).status
    ).toBe(400);

    launches.length = 0;
    const rejectedEscape = await parseAndCheck(
      baseUrl,
      workspaceId,
      bearer
    );
    expect(rejectedEscape.map((entry) => entry.status)).toEqual([403, 403]);

    for (const [url, body] of [
      [`${baseUrl}/files/open`, { workspaceId, path: "missing.ts" }],
      [
        `${baseUrl}/open-in-app/launch-path`,
        { workspaceId, appId: "code.desktop", path: "missing.ts" },
      ],
      [`${baseUrl}/files/open`, { workspaceId: "missing-ws", path: "src/a.ts" }],
      [
        `${baseUrl}/open-in-app/launch-path`,
        { workspaceId: "missing-ws", appId: "code.desktop", path: "src/a.ts" },
      ],
    ] as Array<[string, Record<string, unknown>]>) {
      const missing = await postJson(url, body, bearer);
      expect(missing.status).toBe(404);
    }

    const openUnauthorized = await postJson(`${baseUrl}/files/open`, {
      workspaceId,
      path: "src/a.ts",
    });
    expect(openUnauthorized.status).toBe(401);
    const launchUnauthorized = await postJson(
      `${baseUrl}/open-in-app/launch-path`,
      { workspaceId, appId: "code.desktop", path: "src/a.ts" }
    );
    expect(launchUnauthorized.status).toBe(401);

    await expect(
      openInApp.launchPath(
        { workspaceId: "missing-ws", appId: "code.desktop", path: "src/a.ts" },
        "10.0.0.5",
        context
      )
    ).rejects.toMatchObject({ code: 403 });
    await expect(
      filesOpen.open(
        { workspaceId: "missing-ws", path: "src/a.ts" },
        "10.0.0.5",
        context
      )
    ).rejects.toMatchObject({ code: 403 });

    configureOpenInApp(async () => {
      throw new Error("spawn acme-editor ENOENT");
    });
    const launchFailed = await postJson<Record<string, any>>(
      `${baseUrl}/open-in-app/launch-path`,
      { workspaceId, appId: "code.desktop", path: "src/a.ts" },
      bearer
    );
    expect(launchFailed.status).toBe(502);

    filesOpen.configure({
      dryRun: false,
      platform: "linux",
      launch: async () => {
        throw new Error("spawn open ENOENT");
      },
    });
    const openFailed = await postJson<Record<string, any>>(
      `${baseUrl}/files/open`,
      { workspaceId, path: "src/a.ts" },
      bearer
    );
    expect(openFailed.status).toBe(502);
    filesOpen.reset();
    configureOpenInApp(async (command, args, cwd) => {
      launches.push({ command, args, cwd });
    });
  });

  test("C34 existing file routes and open-in-app launch keep their contracts", async () => {
    const list = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/files/list?path=.`,
      { headers: bearer }
    );
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.entries)).toBe(true);

    const read = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/files/read?path=src%2Fa.ts`,
      { headers: bearer }
    );
    expect(read.status).toBe(200);
    expect(read.body.text).toContain("export {}");

    const meta = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/files/meta?path=src%2Fa.ts`,
      { headers: bearer }
    );
    expect(meta.status).toBe(200);
    expect(meta.body.type).toBe("file");

    const raw = await request<Record<string, any>>(
      `${baseUrl}/workspaces/${workspaceId}/files/raw?path=src%2Fa.ts`,
      { headers: bearer }
    );
    expect(raw.status).toBe(415);

    const search = await request<Record<string, any>>(`${baseUrl}/files/search`, {
      headers: bearer,
    });
    expect(search.status).toBe(200);
    expect(Array.isArray(search.body.files)).toBe(true);
    expect(typeof search.body.truncated).toBe("boolean");

    const opened = await postJson<Record<string, any>>(
      `${baseUrl}/files/open`,
      { path: "src/a.ts" },
      bearer
    );
    expect(opened.status).toBe(201);
    expect(opened.body).toEqual({
      opened: true,
      path: realpathSync(join(workspaceRoot, "src", "a.ts")),
      action: "open",
      dryRun: true,
    });

    const legacyLaunch = await postJson(
      `${baseUrl}/open-in-app/launch`,
      { workspaceId, appId: "code.desktop", path: "src/a.ts" },
      bearer
    );
    expect(legacyLaunch.status).toBe(400);
  });
});

async function parseAndCheck(
  baseUrl: string,
  workspaceId: string,
  bearer: Record<string, string>
): Promise<Array<{ status: number; text: string }>> {
  const results: Array<{ status: number; text: string }> = [];
  results.push(
    await postJson(
      `${baseUrl}/files/open`,
      { workspaceId, path: "escape-link.ts" },
      bearer
    )
  );
  results.push(
    await postJson(
      `${baseUrl}/open-in-app/launch-path`,
      { workspaceId, appId: "code.desktop", path: "escape-link.ts" },
      bearer
    )
  );
  for (const result of results) {
    expect(result.text).not.toContain(outsideRoot);
  }
  return results;
}
