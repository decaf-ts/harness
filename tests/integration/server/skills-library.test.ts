import "reflect-metadata";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, postJson, putJson, request, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-skill-library-home-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-skill-library-ws-"));

process.env.HOME = homeRoot;
process.env.HARNESS__HOME = join(homeRoot, ".decaf-harness");
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__CORS__ORIGINS;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function writeSkill(root: string, name: string, body = `${name} BODY`): string {
  const directory = join(root, name);
  mkdirSync(directory, { recursive: true });
  writeFileSync(
    join(directory, "SKILL.md"),
    `---\nname: ${name}\ndescription: Does ${name}.\n---\n\n${body}\n`
  );
  return directory;
}

describe("harness server integration: skill library", () => {
  let server: HarnessServer;
  let url = "";

  beforeAll(async () => {
    writeSkill(join(homeRoot, ".decaf-harness", "skills"), "local-one");
    writeSkill(join(homeRoot, ".claude", "skills"), "from-claude");
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "skill-library" } as any,
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
      disabledPlugins: ["@decaf-ts/harness-genui"],
    });
    url = serverUrl(server);
  });

  afterAll(async () => {
    await server.close();
    // Let a debounced discovery started by the watcher finish before the
    // folders go away; its late warning would otherwise land after this file.
    await new Promise((resolve) => setTimeout(resolve, 250));
    rmSync(homeRoot, { recursive: true, force: true });
    rmSync(workspaceRoot, { recursive: true, force: true });
  });

  it("lists, scans, imports and switches a skill off without removing it", async () => {
    const before = await request<any[]>(`${url}/skills/library`);
    expect(before.body.map((row) => [row.name, row.enabled])).toEqual([["local-one", true]]);

    const scan = await request<any[]>(`${url}/skills/library/candidates`);
    const candidate = scan.body[0].candidates[0];
    expect(candidate).toMatchObject({ name: "from-claude", importable: true });

    const imported = await postJson<any>(`${url}/skills/library/import`, {
      mode: "copy",
      selections: [{ path: candidate.path, harnessId: "claude-code" }],
    });
    expect(imported.body.results[0].status).toBe("imported");
    expect(imported.body.rows.map((row: any) => row.name)).toEqual(["from-claude", "local-one"]);

    await putJson(`${url}/settings`, {
      values: { skills: { excludedSkills: ["from-claude", "elsewhere"] } },
    });
    const off = await request<any[]>(`${url}/skills/library`);
    expect(off.body.map((row) => [row.name, row.enabled, row.content.includes("BODY")])).toEqual([
      ["elsewhere", false, false],
      ["from-claude", false, true],
      ["local-one", true, true],
    ]);

    // The source of the copy is kept by the persistence, not by a file in the folder.
    expect(existsSync(join(homeRoot, ".decaf-harness", "skills", ".imports.json"))).toBe(false);
    writeSkill(join(homeRoot, ".claude", "skills"), "from-claude", "CHANGED");
    const refreshed = await postJson<any[]>(`${url}/skills/library/refresh`, {});
    expect(refreshed.body).toHaveLength(3);
    expect(refreshed.body.find((row) => row.name === "from-claude").content).toContain("CHANGED");

    const again = await postJson<any>(`${url}/skills/library/import`, {
      selections: [{ path: candidate.path, harnessId: "claude-code" }],
    });
    expect(again.body.rows.map((row: any) => [row.name, row.enabled])).toEqual([
      ["elsewhere", false],
      ["from-claude", true],
      ["local-one", true],
    ]);
    const consolidated = await postJson<any[]>(`${url}/skills/library/consolidate`, {});
    expect(consolidated.body).toHaveLength(3);
  });

  it("refuses a bad request and a source outside the agent folders", async () => {
    const bad = await postJson(`${url}/skills/library/import`, { mode: "move", selections: [] });
    expect(bad.status).toBe(400);

    const outside = await postJson<any>(`${url}/skills/library/import`, {
      selections: [{ path: homeRoot }],
    });
    expect(outside.body.results[0].reason).toBe("pathOutsideAllowed");
  });

  it("deletes only an entry of the global folder, never through a path, and of a link only the link", async () => {
    const library = join(homeRoot, ".decaf-harness", "skills");
    const remove = (dir: string) =>
      request<any>(`${url}/skills/library/${encodeURIComponent(dir)}`, { method: "DELETE" });
    // Listed (a symlink import of another agent) and unlisted (a link anywhere else).
    const agent = writeSkill(join(homeRoot, ".claude", "skills"), "linked-out");
    const outside = writeSkill(join(homeRoot, "elsewhere-skills"), "stray");
    symlinkSync(agent, join(library, "linked-out"), "dir");
    symlinkSync(outside, join(library, "stray"), "dir");
    writeSkill(join(workspaceRoot, ".harness", "skills"), "workspace-only");

    for (const dir of [".imports", "a/..", "../skills", "local-one/SKILL.md"]) {
      expect([dir, (await remove(dir)).status]).toEqual([dir, 400]);
    }
    // A skill of another root, or one nobody holds, is not an entry of the folder.
    // `stray` points outside every folder a skill is read from, so it is not listed.
    for (const dir of ["workspace-only", "nobody", "stray"]) {
      expect([dir, (await remove(dir)).status]).toEqual([dir, 404]);
    }
    expect(existsSync(join(outside, "SKILL.md"))).toBe(true);
    expect(existsSync(join(agent, "SKILL.md"))).toBe(true);
    expect(existsSync(join(workspaceRoot, ".harness", "skills", "workspace-only"))).toBe(true);

    await putJson(`${url}/settings`, { values: { skills: { excludedSkills: ["local-one"] } } });
    const listed = await request<any[]>(`${url}/skills/library`);
    expect(listed.body.find((row) => row.name === "linked-out").linked).toBe(true);
    const after = await remove("local-one");
    expect(after.status).toBe(200);
    // No ghost row of a switched-off name that no source holds any more.
    expect(after.body.map((row: any) => row.name)).toEqual(["from-claude", "linked-out"]);
    expect(existsSync(join(library, "local-one"))).toBe(false);
    expect(existsSync(library)).toBe(true);

    expect((await remove("linked-out")).status).toBe(200);
    expect(existsSync(join(library, "linked-out"))).toBe(false);
    expect(existsSync(join(agent, "SKILL.md"))).toBe(true);
  });
});
