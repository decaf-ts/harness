import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { request } from "./server-support";
import {
  bearer,
  bootGitServer,
} from "./git-server-support";
import { afterAll, describe, expect, test, vi } from "vitest";

const TOKEN = "git-settings-token";
const rootDir = mkdtempSync(join(tmpdir(), "harness-git-plugin-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-git-plugin-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = rootDir;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

// A file of its own: a server booted second in one process loses the routes that outlive a disable
// (BUG-23-12-2026-13).
describe("harness server integration: git settings of a plugin turned off", () => {
  test("the settings save after the plugin is turned off, and the catalogue says when it is on", async () => {
    const booted = await bootGitServer("git-plugin-settings-off");
    try {
      const url = `${booted.baseUrl}/git/settings`;
      const save = (body: Record<string, unknown>) =>
        request<Record<string, any>>(url, {
          method: "PUT",
          headers: { ...bearer(TOKEN), "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      const listed = async () => {
        const response = await request<Record<string, any>>(`${booted.baseUrl}/plugins/ui-contributions`, {
          headers: bearer(TOKEN),
        });
        return response.body.settings.find((section: { id: string }) => section.id === "git.settings");
      };
      expect(await listed()).toMatchObject({ pluginId: "git", title: "Git", order: 10, enabled: true });
      expect((await save({ autoIsolate: false })).status).toBe(200);
      await booted.server.loader.disable("@decaf-ts/harness-git");
      expect(await listed()).toMatchObject({ enabled: false });
      expect((await save({ autoIsolate: true })).status).toBe(200);
      const read = await request<Record<string, any>>(url, { headers: bearer(TOKEN) });
      expect(read.body).toMatchObject({ autoIsolate: true });
      await booted.server.loader.enable("@decaf-ts/harness-git");
      expect((await request<Record<string, any>>(url, { headers: bearer(TOKEN) })).body).toMatchObject({ autoIsolate: true });
    } finally {
      await booted.server.close();
    }
  });
});

afterAll(async () => {
  await removeDir(rootDir);
  await removeDir(harnessHome);
  delete process.env.HARNESS__AUTH__TOKEN;
  delete process.env.HARNESS__HOME;
  delete process.env.HARNESS__LLM__PROVIDER;
  delete process.env.HARNESS__GUARD;
  delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
});
