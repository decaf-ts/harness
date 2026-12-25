import "reflect-metadata";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { request, serverUrl } from "./server-support";
import {
  archive,
  archiveHost,
  integrityOf,
} from "../../unit/plugins/files/extras-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

const TOKEN = "genui-engines-first-use-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-genui-first-use-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-genui-first-use-home-"));
const legacyAssets = mkdtempSync(join(tmpdir(), "harness-genui-first-use-legacy-"));
const absentAssets = mkdtempSync(join(tmpdir(), "harness-genui-first-use-absent-"));
const good = archive({
  "package/dist/a.js": "export default 1;",
  "package/dist/a.css": "body { color: red; }",
});

interface Engine {
  id: "maplibre" | "three";
  version: string;
  bytes: number;
  host: string;
  licence: string;
  packages: Array<{
    name: string;
    version: string;
    url: string;
    integrity: string;
    files: Array<{ name: string; path: string }>;
  }>;
}

describe("harness server integration: GenUI engines on first drawing use", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let host: Awaited<ReturnType<typeof archiveHost>>;
  let baseUrl = "";
  let downloads = 0;
  let slowDownloads = 0;
  const bearer = { authorization: `Bearer ${TOKEN}` };
  const engine = (id: Engine["id"], route: string): Engine => ({
    id,
    version: "1",
    bytes: good.length,
    host: "127.0.0.1",
    licence: "MIT",
    packages: [
      {
        name: "pkg",
        version: "1.0.0",
        url: `${host.url}${route}`,
        integrity: integrityOf(good),
        files: [
          { name: "a.js", path: "dist/a.js" },
          { name: "a.css", path: "dist/a.css" },
        ],
      },
    ],
  });

  beforeAll(async () => {
    process.env.HARNESS__AUTH__TOKEN = TOKEN;
    process.env.HARNESS__HOME = harnessHome;
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__GUARD = "auto";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
    host = await archiveHost({
      "/good": (response) => {
        downloads += 1;
        response.end(good);
      },
      "/slow": (response) => {
        slowDownloads += 1;
        setTimeout(() => response.end(good), 80);
      },
      "/missing": (response) => response.writeHead(404).end(),
    });
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "genui-engines-first-use" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-genui"],
    });
    baseUrl = serverUrl(server);
    const engines = await libService<any>("harness-genui-engines");
    engines.configure({
      directory: join(harnessHome, "externals", "genui"),
      engines: [engine("maplibre", "/good"), engine("three", "/slow")],
    });
    mkdirSync(legacyAssets, { recursive: true });
    writeFileSync(join(legacyAssets, "a.js"), "export default 9;");
  });

  afterAll(async () => {
    await server?.close();
    await host.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    await removeDir(legacyAssets);
    await removeDir(absentAssets);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  beforeEach(() => {
    downloads = 0;
    slowDownloads = 0;
  });

  const ensure = (id: string, headers: Record<string, string> = bearer) =>
    request<Record<string, any>>(`${baseUrl}/genui/assets/${id}/ensure`, {
      method: "POST",
      headers,
    });

  test("boot downloads nothing; ensuring one engine uses the drawing route access rule and downloads it once", async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect([downloads, slowDownloads]).toEqual([0, 0]);
    const states = await request<{ engines: Array<{ id: string; state: string }> }>(
      `${baseUrl}/genui/engines`,
      { headers: bearer }
    );
    expect(states.body.engines.map((entry) => `${entry.id}:${entry.state}`)).toEqual([
      "maplibre:absent",
      "three:absent",
    ]);

    expect((await ensure("maplibre", {})).status).toBe(401);
    expect((await request(`${baseUrl}/genui/assets/a.js`, { headers: {} })).status).toBe(401);

    const assets = await libService<any>("harness-genui-assets");
    assets.configure(legacyAssets);
    const legacy = await request(`${baseUrl}/genui/assets/a.js`, { headers: bearer });
    expect([legacy.status, legacy.text, downloads]).toEqual([200, "export default 9;", 0]);
    assets.configure(absentAssets);

    const ready = await ensure("maplibre");
    expect([ready.status, ready.body.state]).toEqual([201, "ready"]);
    expect(downloads).toBe(1);
    const asset = await request(`${baseUrl}/genui/assets/a.js`, { headers: bearer });
    expect([asset.status, asset.text]).toEqual([200, "export default 1;"]);
    expect((await ensure("maplibre")).body.state).toBe("ready");
    expect(downloads).toBe(1);

    const [first, second] = await Promise.all([ensure("three"), ensure("three")]);
    expect([first.status, first.body.state, second.status, second.body.state]).toEqual([
      201,
      "ready",
      201,
      "ready",
    ]);
    expect(slowDownloads).toBe(1);
    expect(downloads).toBe(1);
    expect((await ensure("nope")).status).toBe(404);
  });
});
