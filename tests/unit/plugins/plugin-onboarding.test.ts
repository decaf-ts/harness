import "reflect-metadata";
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { PluginLoaderService } from "../../../src/backend/plugins/PluginLoaderService";
import type { BundleContext, InstalledPlugin } from "../../../src/backend/plugins/types";
import { removeDir } from "../core/tools/support";
import { createPluginRoot, writeBundlePlugin } from "./fixture-support";

const factory = (plugin: InstalledPlugin): BundleContext =>
  ({
    plugin,
    tools: { register: () => () => undefined },
    prompts: {
      section: () => () => undefined,
      addContext: () => () => undefined,
      variable: () => () => undefined,
    },
    skills: { registerProvider: () => () => undefined },
  }) as unknown as BundleContext;

describe("PluginLoaderService onboarding block", () => {
  let base: string;

  beforeEach(async () => {
    base = await createPluginRoot(".loader-onboarding-");
  });

  afterEach(async () => {
    await removeDir(base);
  });

  it("C22 ignores an invalid onboarding block", async () => {
    const cases: Array<[string, unknown]> = [
      ["no-title-en", { order: 10, title: { pt: "Sem título" } }],
      ["long-text", { order: 10, title: { en: "T".repeat(200), pt: "T" } }],
      ["list", ["not", "an", "object"]],
      ["empty", {}],
    ];
    const root = `${base}/plugins`;
    const names: string[] = [];
    for (const [name, onboarding] of cases) {
      names.push(await writeBundlePlugin(root, `invalid-${name}`, {
        plugin: { bundles: ["./bundle.mjs"], onboarding },
      }));
    }
    const loader = new PluginLoaderService();
    const warn = vi.fn();
    const logger: Record<string, unknown> = {
      debug: vi.fn(),
      info: vi.fn(),
      warn,
      error: vi.fn(),
    };
    logger["for"] = () => logger;
    const context = { log: logger, ctx: {} };
    vi.spyOn(loader as any, "logCtx").mockReturnValue({ ...context, for: () => context } as never);
    loader.initialize(
      { roots: [root], installRoot: root, enabled: names.map((directory) => directory.split("/").pop()!) },
      factory
    );
    await loader.activateAll();
    const statuses = await loader.status();
    for (const name of names.map((directory) => directory.split("/").pop()!)) {
      const status = statuses.find((entry) => entry.name === name);
      expect(status, name).toBeDefined();
      expect(status?.enabled, `${name} still loads`).toBe(true);
      expect(status?.onboarding, `${name} block is absent`).toBeUndefined();
      const warnings = warn.mock.calls.filter(([message]) => String(message).includes(`"${name}"`));
      expect(warnings, `${name} warns once`).toHaveLength(1);
    }
  });
});
