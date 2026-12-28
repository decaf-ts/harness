import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { harnessHomeConfigDir } from "../../../src/backend/core/home/harnessHome";
import type { SandboxPolicyService } from "../../../src/backend/core/tools/SandboxPolicy";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { isSandboxData } from "../../../src/backend/core/tools/sandboxWrite";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness, postJson, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-protected-home-")));
const home = join(root, "home");
const workspace = join(root, "workspace");

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("the home of the harness is data of the server", () => {
  let server: HarnessServer | undefined;

  beforeAll(async () => {
    for (const folder of [home, workspace]) mkdirSync(folder);
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__HOME = home;
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    server = await bootHarness({
      persistence: { adapter: "fs", root: join(root, "data"), alias: "protected-home" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
  });

  afterAll(async () => {
    await server?.close();
    delete process.env.HARNESS__SANDBOX__MODE;
    await removeDir(root);
  });

  it("refuses the data root and the home, and keeps a workspace inside the home", async () => {
    const sandbox = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    const data = (workspaceRoot: string, path: string) =>
      isSandboxData(sandbox.resolve({ workspaceRoot }), path);
    expect(await data(workspace, join(root, "data", "x"))).toBe(true);
    expect(await data(workspace, join(home, "harness.patch.json"))).toBe(true);
    expect(await data(workspace, join(home, "plugins", "x"))).toBe(true);
    const policy = sandbox.resolve({ workspaceRoot: workspace });
    expect(policy.persistenceRoot).toBe(join(root, "data"));
    expect(policy.protectedRoots).toEqual([
      join(root, "data"),
      home,
      harnessHomeConfigDir(),
    ]);
    const own = join(home, "worktrees", "one");
    expect(await data(own, join(own, "file"))).toBe(false);
    expect(await data(own, join(home, "harness.patch.json"))).toBe(true);
  });

  it("does not offer a file of the home behind a link", async () => {
    symlinkSync(join(home, "harness.patch.json"), join(workspace, "link"));
    const { sessionId } = (
      await postJson<{ sessionId: string }>(`${serverUrl(server!)}/sessions`, {})
    ).body;
    const tools = Service.get<ToolRegistry>("harness-tools");
    tools.configure({ workspaceRoot: workspace });
    const [result] = await tools.execute(sessionId, [
      { id: "c1", name: "fs_write", args: { path: "link", content: "{}" } },
    ]);
    expect(result.isError).toBe(true);
    expect(result.error?.code).toBe("SANDBOX_ESCALATION_REFUSED");
    expect(existsSync(join(home, "harness.patch.json"))).toBe(false);
  });
});
