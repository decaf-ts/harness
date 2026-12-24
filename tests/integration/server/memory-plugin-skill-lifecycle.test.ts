import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootHarnessFromLib,
  libMemory,
  libService,
  MEMORY_PLUGIN,
  primeMemoryPackage,
} from "./memory-server-support";
import { postJson, request, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(
  join(tmpdir(), "harness-memory-skills-lifecycle-")
);

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.MEMORY__SKILLS__EVOLUTION;
delete process.env.MEMORY__SKILLS__CUSTOM_ROOT;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

const BODY = "# Integration skill\n\nintegration body line";
const MERGE_A = "# Merge a\n\nmerge a body line";
const MERGE_B = "# Merge b\n\nmerge b body line";

const MEMORY_SKILL_PROVIDER = "harness-memory-skills";

interface SkillProviderLike {
  discover(): Promise<Array<Record<string, any>>>;
  load(name: string): Promise<Record<string, any> | undefined>;
}

function providersOf(
  registry: unknown
): Map<string, { provider: SkillProviderLike }> {
  return (
    registry as { providers: Map<string, { provider: SkillProviderLike }> }
  ).providers;
}

describe("harness server integration: memory skill lifecycle routes and provider", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";

  beforeAll(async () => {
    await primeMemoryPackage();
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-4356-memory-skills" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [MEMORY_PLUGIN],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  it("mounts /memory/skills, registers the provider, and drives rename and merge", async () => {
    const memory = await libMemory();
    const skills = await libService<Record<string, any>>("harness-skills");

    const providers = providersOf(skills);
    expect(providers.has(MEMORY_SKILL_PROVIDER)).toBe(true);
    const provider = providers.get(MEMORY_SKILL_PROVIDER)!.provider;

    await memory.saveSkill("integration-skill", BODY, "project");

    const catalog = await request<Array<Record<string, any>>>(
      `${baseUrl}/memory/skills`
    );
    expect(catalog.status).toBe(200);
    expect(catalog.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "integration-skill",
          layer: "project",
          revision: 1,
        }),
      ])
    );

    const live = await provider.discover();
    expect(
      live.find((entry) => entry.name === "integration-skill")?.path
    ).toBe("memory://project/integration-skill");
    await expect(provider.load("integration-skill")).resolves.toMatchObject({
      content: BODY,
    });

    const snapshot = await request<Record<string, any>>(
      `${baseUrl}/memory/skills/integration-skill`
    );
    expect(snapshot.status).toBe(200);
    expect(snapshot.body).toMatchObject({
      name: "integration-skill",
      layer: "project",
      content: BODY,
    });

    const renamePreview = await postJson<Record<string, any>>(
      `${baseUrl}/memory/skills/rename/preview`,
      { from: "integration-skill", to: "renamed-skill" }
    );
    expect(renamePreview.status).toBeGreaterThanOrEqual(200);
    expect(renamePreview.status).toBeLessThan(300);
    expect(renamePreview.body.requiresConfirmation).toBe(true);
    expect(typeof renamePreview.body.token).toBe("string");

    const renamed = await postJson<Record<string, any>>(
      `${baseUrl}/memory/skills/rename`,
      {
        from: "integration-skill",
        to: "renamed-skill",
        token: renamePreview.body.token,
      }
    );
    expect(renamed.status).toBeGreaterThanOrEqual(200);
    expect(renamed.status).toBeLessThan(300);
    expect(renamed.body.name).toBe("renamed-skill");

    const aliases = await request<Record<string, string>>(
      `${baseUrl}/memory/skills/aliases`
    );
    expect(aliases.status).toBe(200);
    expect(aliases.body).toEqual({ "integration-skill": "renamed-skill" });

    const viaAlias = await request<Record<string, any>>(
      `${baseUrl}/memory/skills/integration-skill`
    );
    expect(viaAlias.status).toBe(200);
    expect(viaAlias.body.name).toBe("renamed-skill");

    await memory.saveSkill("merge-a", MERGE_A, "project");
    await memory.saveSkill("merge-b", MERGE_B, "project");

    const mergePreview = await postJson<Record<string, any>>(
      `${baseUrl}/memory/skills/merge/preview`,
      { target: "renamed-skill", sources: ["merge-a", "merge-b"] }
    );
    expect(mergePreview.status).toBeGreaterThanOrEqual(200);
    expect(mergePreview.status).toBeLessThan(300);
    expect(mergePreview.body.sources).toEqual(["merge-a", "merge-b"]);

    const merged = await postJson<Record<string, any>>(
      `${baseUrl}/memory/skills/merge`,
      {
        target: "renamed-skill",
        sources: ["merge-a", "merge-b"],
        token: mergePreview.body.token,
      }
    );
    expect(merged.status).toBeGreaterThanOrEqual(200);
    expect(merged.status).toBeLessThan(300);
    expect(merged.body.record.content).toContain("merge a body line");
    expect(merged.body.record.content).toContain("merge b body line");

    const afterMerge = await request<Array<Record<string, any>>>(
      `${baseUrl}/memory/skills`
    );
    const names = afterMerge.body.map((entry) => entry.name);
    expect(names).toContain("renamed-skill");
    expect(names).not.toContain("merge-a");
    expect(names).not.toContain("merge-b");
  });

  it("rejects an unknown skill and an invalid preview confirmation", async () => {
    const memory = await libMemory();
    await memory.saveSkill("confirm-skill", BODY, "project");

    const missing = await request<Record<string, any>>(
      `${baseUrl}/memory/skills/does-not-exist`
    );
    expect(missing.status).toBe(404);

    await postJson(`${baseUrl}/memory/skills/rename/preview`, {
      from: "confirm-skill",
      to: "confirm-renamed",
    });
    const badConfirmation = await postJson<Record<string, any>>(
      `${baseUrl}/memory/skills/rename`,
      { from: "confirm-skill", to: "confirm-renamed", token: "stale" }
    );
    expect(badConfirmation.status).toBe(409);
  });

  it("suppresses the generated CRUD routes for the memory skill ledger models while the plugin is enabled (Security F1)", async () => {
    const status = (await server.loader.status()).find(
      (entry) => entry.name === MEMORY_PLUGIN
    );
    expect(status?.enabled).toBe(true);

    const catalog = await request<Array<Record<string, any>>>(
      `${baseUrl}/memory/skills`
    );
    expect(catalog.status).toBe(200);

    const versions = await request<Record<string, any>>(
      `${baseUrl}/harness-memory-skill-versions`
    );
    expect(versions.status).toBe(404);

    const aliases = await request<Record<string, any>>(
      `${baseUrl}/harness-memory-skill-aliases`
    );
    expect(aliases.status).toBe(404);
  });
});
