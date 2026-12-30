import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libService,
  MEMORY_PLUGIN,
} from "./memory-server-support";
import { request, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-memory-skills-inactive-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.MEMORY__SKILLS__EVOLUTION;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: memory skills inactive with the plugin off", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4356-memory-skills-inactive" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  it("disables the memory plugin and exposes no memory skill routes or provider", async () => {
    const status = (await server.loader.status()).find(
      (entry) => entry.name === MEMORY_PLUGIN
    );
    expect(status?.enabled).toBe(false);

    const catalog = await request<Array<Record<string, any>>>(
      `${baseUrl}/memory/skills`
    );
    expect(catalog.status).toBe(404);

    const aliases = await request<Record<string, any>>(
      `${baseUrl}/memory/skills/aliases`
    );
    expect(aliases.status).toBe(404);

    const snapshot = await request<Record<string, any>>(
      `${baseUrl}/memory/skills/anything`
    );
    expect(snapshot.status).toBe(404);

    const skills = await libService<{
      catalog(): Promise<Array<Record<string, any>>>;
      providers: Map<string, unknown>;
    }>("harness-skills");
    const entries = await skills.catalog();
    const memoryPaths = entries.filter((entry) =>
      String(entry.path ?? "").startsWith("memory://")
    );
    expect(memoryPaths).toEqual([]);
    expect(skills.providers.has("harness-memory-skills")).toBe(false);

    let lifecycleError: unknown;
    try {
      await libService("harness-memory-skill-lifecycle");
    } catch (error: unknown) {
      lifecycleError = error;
    }
    expect(lifecycleError).toBeDefined();
  });
});
