import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { toHostPluginInventory } from "../../../src/backend/server/host/PluginInventoryService";
import { bootHarnessFromLib } from "./terminal-server-support";
import { postJson, request, serverUrl } from "./server-support";
import { FILES_PLUGIN } from "./files-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-files-open-"));
const outsideRoot = mkdtempSync(join(tmpdir(), "harness-files-open-outside-"));
const notesFile = join(workspaceRoot, "notes.txt");
const outsideFile = join(outsideRoot, "outside.txt");
mkdirSync(join(workspaceRoot, "sub"), { recursive: true });
writeFileSync(notesFile, "notes", "utf8");
writeFileSync(outsideFile, "outside", "utf8");
symlinkSync(outsideFile, join(workspaceRoot, "escape-link.txt"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.FILES__OPEN__DRY_RUN = "1";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness files open path (built plugin lib)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-2659-files-open" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [FILES_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    delete process.env.FILES__OPEN__DRY_RUN;
    await removeDir(workspaceRoot);
    await removeDir(outsideRoot);
  });

  it("activates the files plugin and mounts the dry-run open route", async () => {
    const status = (await server.loader.status()).find(
      (entry) => entry.name === FILES_PLUGIN
    );
    expect(status?.enabled).toBe(true);
    expect(status?.bundles).toEqual(["files"]);

    const opened = await postJson<Record<string, any>>(
      `${baseUrl}/files/open`,
      { path: "notes.txt" }
    );
    expect(opened.status).toBe(201);
    expect(opened.body).toEqual({
      opened: true,
      path: realpathSync(notesFile),
      action: "open",
      dryRun: true,
    });

    const revealed = await postJson<Record<string, any>>(
      `${baseUrl}/files/open`,
      { path: "sub", action: "reveal" }
    );
    expect(revealed.status).toBe(201);
    expect(revealed.body).toMatchObject({
      opened: true,
      path: realpathSync(join(workspaceRoot, "sub")),
      action: "reveal",
      dryRun: true,
    });
  });

  it("rejects escaping, absolute, unknown-action and missing paths", async () => {
    const escape = await postJson(`${baseUrl}/files/open`, {
      path: "../escape.txt",
    });
    expect(escape.status).toBe(403);

    const symlinkEscape = await postJson(`${baseUrl}/files/open`, {
      path: "escape-link.txt",
    });
    expect(symlinkEscape.status).toBe(403);

    const absolute = await postJson(`${baseUrl}/files/open`, {
      path: outsideFile,
    });
    expect(absolute.status).toBe(400);

    const empty = await postJson(`${baseUrl}/files/open`, { path: "" });
    expect(empty.status).toBe(400);

    const invalidAction = await postJson(`${baseUrl}/files/open`, {
      path: "notes.txt",
      action: "delete",
    });
    expect(invalidAction.status).toBe(400);

    const missing = await postJson(`${baseUrl}/files/open`, {
      path: "missing.txt",
    });
    expect(missing.status).toBe(404);
  });

  it("serves a host plugin inventory snapshot that matches the live loader statuses", async () => {
    const statuses = await server.loader.status();
    const expected = toHostPluginInventory(statuses);

    const route = await request<Record<string, any>>(`${baseUrl}/host/plugins`);
    expect(route.status).toBe(200);
    expect(route.body).toEqual(JSON.parse(JSON.stringify(expected)));

    const files = route.body.plugins.find(
      (plugin: any) => plugin.name === FILES_PLUGIN
    );
    expect(files).toMatchObject({
      enabled: true,
      bundles: ["files"],
      trustModel: "process",
    });
    expect(route.body.total).toBe(statuses.length);
    expect(route.body.enabled).toBe(
      statuses.filter((entry) => entry.enabled).length
    );
    expect(route.body.disabled).toBe(
      statuses.filter((entry) => !entry.enabled).length
    );
    expect(route.body.errored).toBe(
      statuses.filter((entry) => entry.error !== undefined).length
    );
  });
});
