import "reflect-metadata";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { SkillRegistryService } from "../../../src/backend/core/skills/SkillRegistryService";
import { HarnessInspectTool } from "../../../src/backend/plugins/tools/harness-inspect.tool";
import { removeDir, tempDir } from "../core/tools/support";
import {
  cleanupWp2Harness,
  createWp2Harness,
  makeContextFactory,
  type Wp2Harness,
} from "./wp2-support";
import { writeFixturePlugin } from "./wp2-support";
import { describe, it, expect, beforeEach, afterEach } from "vitest";

const REDACTED = "***redacted***";
const PLUGIN = "d8-redaction-plugin";

const SURFACE_TOKEN = "d8-surface-token-abc";
const SURFACE_API_KEY = "d8-surface-api-key-xyz";
const SURFACE_PASSWORD = "d8-surface-password";
const SURFACE_SAFE = "surface-safe-value";

const CONTRIBUTION_TOKEN = "d8-contribution-token-abc";
const CONTRIBUTION_SECRET = "d8-contribution-secret";
const CONTRIBUTION_API_KEY = "d8-contribution-key-xyz";
const CONTRIBUTION_PASSWORD = "d8-contribution-password";
const CONTRIBUTION_SAFE = "contribution-safe-value";

describe("harness_inspect key-aware redaction in full detail (D8)", () => {
  let base: string;
  let harness: Wp2Harness;
  let tool: HarnessInspectTool;
  const disposers: Array<() => void> = [];

  beforeEach(async () => {
    base = await tempDir("harness-d8-inspect-");
    const pluginsRoot = join(base, "plugins");
    const installRoot = join(base, "install");
    await mkdir(pluginsRoot, { recursive: true });
    await mkdir(installRoot, { recursive: true });
    harness = createWp2Harness();
    await writeFixturePlugin(pluginsRoot, PLUGIN, {
      capabilities: ["tools"],
      bundleSource: `export const bundles = [{
  name: "d8-bundle",
  register() {},
}];\n`,
    });
    harness.loader.initialize(
      {
        roots: [pluginsRoot],
        installRoot,
        enabled: [],
        contributions: harness.contributions,
      },
      makeContextFactory(harness),
      harness.registry
    );
    await harness.loader.status();
    await harness.loader.activate(PLUGIN);
    tool = new HarnessInspectTool({
      registry: harness.registry,
      bus: harness.bus,
      tools: harness.tools,
      skills: new SkillRegistryService(),
      prompts: harness.prompts,
      plugins: harness.loader,
      contributions: harness.contributions,
    });

    disposers.push(
      harness.contributions.registerSurface(
        {
          surface: "widget",
          id: "d8-surface",
          pluginId: PLUGIN,
          label: "D8 surface",
          data: {
            token: SURFACE_TOKEN,
            nested: {
              apiKey: SURFACE_API_KEY,
              password: SURFACE_PASSWORD,
              safe: SURFACE_SAFE,
            },
            safe: "surface-top-safe",
          },
        },
        { pluginId: PLUGIN }
      )
    );
    disposers.push(
      harness.contributions.register(
        {
          kind: "widget",
          id: "d8-contribution",
          pluginId: PLUGIN,
          label: "D8 contribution",
          data: {
            token: CONTRIBUTION_TOKEN,
            secret: CONTRIBUTION_SECRET,
            nested: {
              apiKey: CONTRIBUTION_API_KEY,
              password: CONTRIBUTION_PASSWORD,
              keep: CONTRIBUTION_SAFE,
            },
            keep: "contribution-top-safe",
          },
        } as any,
        { pluginId: PLUGIN }
      )
    );
  });

  afterEach(async () => {
    for (const dispose of disposers.splice(0)) {
      try {
        dispose();
      } catch {
        // best effort cleanup
      }
    }
    await cleanupWp2Harness(harness);
    await removeDir(base);
  });

  async function inspect(args: Record<string, any>): Promise<Record<string, any>> {
    const output = await tool.execute(args, {
      sessionId: "d8-inspect-session",
      workspaceRoot: base,
      workingDirectory: base,
    });
    return output.meta as Record<string, any>;
  }

  it("redacts plugin surface data keys in full plugin inspection without mutating the registry copy", async () => {
    const result = await inspect({
      provider: "plugins",
      id: PLUGIN,
      detail: "full",
    });
    const plugin = result.items[0];
    expect(plugin).toBeDefined();
    const surface = plugin.surfaces.find(
      (entry: any) => entry.id === "d8-surface"
    );
    expect(surface).toBeDefined();
    expect(surface.data).toEqual({
      token: REDACTED,
      nested: {
        apiKey: REDACTED,
        password: REDACTED,
        safe: SURFACE_SAFE,
      },
      safe: "surface-top-safe",
    });
    const serialized = JSON.stringify(result);
    for (const raw of [
      SURFACE_TOKEN,
      SURFACE_API_KEY,
      SURFACE_PASSWORD,
    ]) {
      expect(serialized).not.toContain(raw);
    }
    expect(serialized).toContain(SURFACE_SAFE);

    const stored = harness.contributions
      .surfaces(PLUGIN)
      .find((entry) => entry.id === "d8-surface");
    expect(stored?.data?.token).toBe(SURFACE_TOKEN);
    expect(
      (stored?.data?.nested as Record<string, unknown>).apiKey
    ).toBe(SURFACE_API_KEY);
  });

  it("redacts API contribution data keys in full detail, including benign-looking values under sensitive keys", async () => {
    const result = await inspect({ provider: "api", detail: "full" });
    const contribution = result.contributions.find(
      (entry: any) => entry.id === "d8-contribution"
    );
    expect(contribution).toBeDefined();
    expect(contribution.data).toEqual({
      token: REDACTED,
      secret: REDACTED,
      nested: {
        apiKey: REDACTED,
        password: REDACTED,
        keep: CONTRIBUTION_SAFE,
      },
      keep: "contribution-top-safe",
    });
    const serialized = JSON.stringify(result);
    for (const raw of [
      CONTRIBUTION_TOKEN,
      CONTRIBUTION_SECRET,
      CONTRIBUTION_API_KEY,
      CONTRIBUTION_PASSWORD,
    ]) {
      expect(serialized).not.toContain(raw);
    }
    expect(serialized).toContain(CONTRIBUTION_SAFE);
  });
});
