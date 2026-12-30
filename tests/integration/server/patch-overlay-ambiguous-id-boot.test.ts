import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function writePlugin(root: string, directory: string, name: string, id: string): void {
  const folder = join(root, directory);
  mkdirSync(folder, { recursive: true });
  writeFileSync(
    join(folder, "package.json"),
    JSON.stringify({
      name,
      version: "1.0.0",
      private: true,
      type: "module",
      decaf: { plugin: { apiVersion: 2, id, bundles: ["./bundle.mjs"] } },
    })
  );
  writeFileSync(
    join(folder, "bundle.mjs"),
    `export const bundles = [{ name: "${name}-bundle", register() {} }];\n`
  );
}

describe("a patch overlay config key that is a shared manifest id does not stop boot", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-patch-ambiguous-")));
  const pluginsRoot = join(root, "plugins");
  const workspace = join(root, "workspace");
  const patchPath = join(root, "harness.patch.json");
  const previous = {
    provider: process.env.HARNESS__LLM__PROVIDER,
    toolsRoot: process.env.HARNESS__TOOLS__WORKSPACE_ROOT,
  };

  beforeAll(() => {
    mkdirSync(workspace, { recursive: true });
    writePlugin(pluginsRoot, "shared-a", "shared-a", "shared-id");
    writePlugin(pluginsRoot, "shared-b", "shared-b", "shared-id");
    writeFileSync(
      patchPath,
      JSON.stringify({ plugins: { config: { "shared-id": { threshold: 1 } } } })
    );
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
  });

  afterAll(async () => {
    if (previous.provider === undefined) delete process.env.HARNESS__LLM__PROVIDER;
    else process.env.HARNESS__LLM__PROVIDER = previous.provider;
    if (previous.toolsRoot === undefined) delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    else process.env.HARNESS__TOOLS__WORKSPACE_ROOT = previous.toolsRoot;
    await removeDir(root);
  });

  it("boots and skips the ambiguous key", async () => {
    const server = await bootHarness({
      workspaceRoot: workspace,
      persistence: { adapter: "fs", root: join(root, "data"), alias: "patch-ambiguous-id" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath,
      pluginRoots: [pluginsRoot],
      enabledPlugins: [],
    });
    try {
      expect(server).toBeDefined();
    } finally {
      await server.close();
    }
  });
});
