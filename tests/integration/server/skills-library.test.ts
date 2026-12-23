import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, postJson, putJson, request, serverUrl } from "./server-support";

const homeRoot = mkdtempSync(join(tmpdir(), "harness-skill-library-home-"));
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-skill-library-ws-"));

process.env.HOME = homeRoot;
process.env.HARNESS__HOME = homeRoot;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__CORS__ORIGINS;

jest.setTimeout(90000);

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
});
