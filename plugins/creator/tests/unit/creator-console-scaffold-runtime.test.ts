/**
 * @module harness-creator/tests/unit/creator-console-scaffold-runtime.test
 * @summary What the console scaffolds: a v2 package in the current structure, server side only, with its compiled
 * entry. That it loads and answers in the server: `tests/integration/server/creator-scaffold.test.ts`.
 */

import { afterEach, beforeEach, describe, expect } from "vitest";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { scaffold } from "../../src/backend/console/scaffold.js";
import type { CreatorPlan } from "../../src/backend/console/types.js";

const PLUGIN_NAME = "@decaf-ts/harness-runtime-feature";

function runtimePlan(): CreatorPlan {
  return {
    version: 1,
    action: "install",
    pluginName: PLUGIN_NAME,
    sourceKind: "scaffold",
    summary: "Scaffold a runtime feature plugin",
    steps: [],
    risks: [],
    secretReferences: [],
    createdAt: Date.now(),
    planHash: "test-plan-hash",
  };
}

describe("creator runtime scaffold", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await fs.mkdtemp(join(tmpdir(), "creator-runtime-scaffold-"));
  });

  afterEach(async () => {
    await fs.rm(directory, { recursive: true, force: true });
  });

  it("writes a plan without parts from its prompt, compiled and without a screen", async () => {
    await scaffold(directory, runtimePlan(), "add a runtime feature plugin with a panel and a tool", {});

    const manifest = JSON.parse(await fs.readFile(join(directory, "package.json"), "utf8"));
    expect(manifest.name).toBe(PLUGIN_NAME);
    expect(manifest.decaf.plugin).toMatchObject({
      apiVersion: 2,
      id: "decaf-ts-harness-runtime-feature",
      entry: "./dist/index.js",
      capabilities: ["panels", "models", "controllers", "tools"],
    });
    const controller = await fs.readFile(join(directory, "dist/backend/ping.controller.js"), "utf8");
    expect(controller).toContain('Controller("decaf-ts-harness-runtime-feature")');
    await expect(fs.stat(join(directory, "dist/index.js"))).resolves.toBeDefined();
    await expect(fs.stat(join(directory, "src/ui"))).rejects.toMatchObject({ code: "ENOENT" });
  });
});
