import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { SettingsService } from "../../../src/backend/server/services/SettingsService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  putJson,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-settings-branding-ws-")
);
const harnessHome = mkdtempSync(
  join(tmpdir(), "harness-settings-branding-home-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("general settings row", () => {
  let server: HarnessServer;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "workspace-settings-branding" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  test("the groups of the core and workspaces plugins are never taken from a patch", async () => {
    const updated = await putJson<Record<string, any>>(`${baseUrl}/settings`, {
      values: { preferences: { fontSize: 18 }, branding: { heroHeadline: "x", logoVersion: 9 }, workspace: { workFolder: "x" } },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.values).not.toHaveProperty("preferences");
    expect(updated.body.values).not.toHaveProperty("branding");
    expect(updated.body.values).not.toHaveProperty("workspace");
  });

  test("two concurrent updates of different keys keep both", async () => {
    const settings = Service.get("harness-settings") as SettingsService;
    await Promise.all([
      settings.update({ guard: "ask" }),
      settings.update({ profile: "concurrent" }),
    ]);
    const read = await settings.get();
    expect(read.values?.guard).toBe("ask");
    expect(read.values?.profile).toBe("concurrent");
  });
});
