import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import type { SandboxPolicyService } from "../../../src/backend/core/tools/SandboxPolicy";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { bootHarness } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const root = realpathSync(mkdtempSync(join(tmpdir(), "harness-home-boot-")));
const workspace = join(root, "workspace");
const home = join(workspace, ".harness-home");

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("the harness home is created before the sandbox protects it", () => {
  let server: HarnessServer | undefined;

  beforeAll(async () => {
    mkdirSync(workspace);
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.env.HARNESS__HOME = home;
    process.env.HARNESS__SANDBOX__MODE = "workspace-write";
    process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
    server = await bootHarness({
      workspaceRoot: workspace,
      persistence: { adapter: "fs", root: join(root, "data"), alias: "home-boot" },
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
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    await removeDir(root);
  });

  it("creates a missing home inside the workspace at boot and keeps it protected", async () => {
    expect(existsSync(home)).toBe(true);
    const sandbox = Service.get<SandboxPolicyService>("harness-sandbox-policy");
    const policy = sandbox.resolve({ workspaceRoot: workspace });
    expect(policy.protectedRoots).toContain(home);
  });
});
