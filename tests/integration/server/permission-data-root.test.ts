import "reflect-metadata";
import { existsSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { postJson, serverUrl } from "./server-support";
import {
  bootHarnessFromLib,
  libService,
  type LibToolRegistry,
} from "./terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-root-ws-"));
// The default layout: the data root sits inside the workspace.
const dataRoot = join(workspaceRoot, ".harness", "data");

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "ask";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__SANDBOX__MODE;

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

describe("harness server integration: tools never write the server's own data", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let base = "";
  let registry: LibToolRegistry;
  let calls = 0;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: {
        adapter: "fs",
        root: dataRoot,
        alias: "permission-data-root",
      },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: ["@decaf-ts/harness-sandbox-bwrap"],
    });
    base = serverUrl(server);
    registry = await libService<LibToolRegistry>("harness-tools");
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
  });

  const newSession = async (): Promise<string> =>
    String(
      (await postJson<Record<string, any>>(`${base}/sessions`, {})).body.sessionId
    );
  const run = async (id: string, name: string, args: Record<string, unknown>) =>
    (await registry.execute(id, [{ id: `call-${++calls}`, name, args }]))[0];
  const rows = join(dataRoot, "fs", "harness_permission_selections");

  it("refuses a file tool that rewrites another conversation's mode", async () => {
    const victim = await newSession();
    await postJson(`${base}/sessions/${victim}/permission`, { mode: "agent" });
    expect(existsSync(rows)).toBe(true);
    const forger = await newSession();
    const target = join(rows, "forged.json");
    const result = await run(forger, "fs_write", { path: target, content: "{}" });
    expect(result.content).toContain("sandbox");
    expect(result.isError).toBe(true);
    expect(existsSync(target)).toBe(false);
    const other = await run(forger, "fs_write", { path: "a.txt", content: "a" });
    expect(other.error).toBeUndefined();
  });

  it("keeps the data read-only and in place for a sandboxed command", async () => {
    // Selected through the service: widening over HTTP needs the human token.
    const auto = await newSession();
    const presets = await libService<any>("harness-permissions");
    await presets.select(auto, "auto");
    const result = await run(auto, "bash_persistent", {
      command: [
        `cd ${workspaceRoot}`,
        "echo x > .harness/data/forged",
        "mv .harness moved",
        "mv .harness/data moved-data",
        "echo kept > kept.txt",
      ].join("; "),
    });
    expect(result.error).toBeUndefined();
    expect(readFileSync(join(workspaceRoot, "kept.txt"), "utf8")).toBe("kept\n");
    expect(existsSync(join(dataRoot, "forged"))).toBe(false);
    // `mv` of the data can only copy it away: the originals stay.
    expect(existsSync(rows)).toBe(true);
    expect(existsSync(join(workspaceRoot, "moved"))).toBe(false);
  });
});
