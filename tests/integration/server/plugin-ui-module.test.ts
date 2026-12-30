/**
 * @module harness/tests/integration/server/plugin-ui-module.test
 * @summary Regression coverage for SAA-3566 (D-P6-F): `GET /plugins/:id/ui/index.js`
 * must serve the installed+enabled plugin's declared `package.json`
 * `exports["./ui"]` module instead of always answering `export {}`. The client
 * resolves the catalog's `component` name from that module, so without this the
 * six first-party `@panel` settings models fell back to the per-contribution
 * "could not be loaded" error.
 *
 * Booting from `lib/esm` mirrors production: the real loader state, the real
 * controller, and the same built plugin packages the client imports.
 */

import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, request, serverUrl } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { PLUGIN_FIXTURES_ROOT } from "./plugins-v2-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/** A first-party plugin that declares `exports["./ui"]` in its manifest. */
const UI_PLUGIN = "@decaf-ts/harness-files";
/** Manifest id for the same plugin, addressed by the server catalog. */
const UI_PLUGIN_ID = "files";
/** Discovered fixture plugin whose manifest declares no `./ui` export. */
const NO_UI_PLUGIN = "harness-http-lifecycle-fixture";
const EMPTY_MODULE = "export {};";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-ui-module-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-ui-module-home-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: plugin ./ui module route (SAA-3566)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3566-plugin-ui-module" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules"), PLUGIN_FIXTURES_ROOT],
      enabledPlugins: [UI_PLUGIN, NO_UI_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
  });

  function uiModule(id: string) {
    return request(
      `${baseUrl}/plugins/${encodeURIComponent(id)}/ui/index.js`
    );
  }

  it("serves the declared ./ui module for an enabled plugin, by manifest id and package name", async () => {
    const byId = await uiModule(UI_PLUGIN_ID);
    expect(byId.status).toBe(200);
    expect(byId.text).toContain("FilesSettings");
    expect(byId.text.trim()).not.toBe(EMPTY_MODULE);

    const byName = await uiModule(UI_PLUGIN);
    expect(byName.status).toBe(200);
    expect(byName.text).toContain("FilesSettings");
  });

  it("keeps the 200 empty-module contract for a plugin with no ./ui export", async () => {
    const response = await uiModule(NO_UI_PLUGIN);
    expect(response.status).toBe(200);
    expect(response.text.trim()).toBe(EMPTY_MODULE);
  });

  it("keeps the empty-module contract while a plugin is disabled and restores the module on re-enable", async () => {
    const disabled = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(UI_PLUGIN)}/disable`
    );
    expect(disabled.status).toBe(201);
    expect(disabled.body?.enabled).toBe(false);

    const whileDisabled = await uiModule(UI_PLUGIN_ID);
    expect(whileDisabled.status).toBe(200);
    expect(whileDisabled.text.trim()).toBe(EMPTY_MODULE);

    const reEnabled = await postJson<Record<string, any>>(
      `${baseUrl}/plugins/${encodeURIComponent(UI_PLUGIN)}/enable`
    );
    expect(reEnabled.status).toBe(201);
    expect(reEnabled.body?.enabled).toBe(true);

    const restored = await uiModule(UI_PLUGIN_ID);
    expect(restored.status).toBe(200);
    expect(restored.text).toContain("FilesSettings");
  });
});
