import "reflect-metadata";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BwrapSandboxProvider } from "../../../../plugins/sandbox-bwrap/src/backend/BwrapSandboxProvider";
import type { SandboxBwrapPolicy } from "../../../../plugins/sandbox-bwrap/src/shared/contracts";
import { SandboxPolicyService } from "../../../../src/backend/core/tools/SandboxPolicy";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

const usable =
  spawnSync("bwrap", ["--ro-bind", "/", "/", "--unshare-pid", "--", "true"]).status === 0;

/** Real Bubblewrap: what a confined `sh` writes into the protected folders. */
describe.skipIf(!usable)("integration: protected folders inside a workspace under bwrap", () => {
  let ws: string;
  const provider = new BwrapSandboxProvider();

  beforeEach(() => {
    ws = realpathSync(mkdtempSync(join(tmpdir(), "harness-bwrap-mounts-")));
  });
  afterEach(() => rmSync(ws, { recursive: true, force: true }));

  const folders = (...names: string[]) =>
    names.map((name) => {
      mkdirSync(join(ws, name), { recursive: true });
      return join(ws, name);
    });
  const sh = (argv: ReadonlyArray<string>) => spawnSync(argv[0], argv.slice(1), { encoding: "utf8" });
  /** The folders, of the ones given, a confined command wrote. */
  async function written(policy: Partial<SandboxBwrapPolicy>, targets: string[]) {
    const { argv } = await provider.confine(
      ["sh", "-c", 'for f in "$@"; do echo x > "$f/probe"; done; true', "sh", ...targets],
      { mode: "workspace-write", workspaceRoot: ws, ...policy }
    );
    const run = sh(argv);
    expect([run.status, run.stderr.includes("bwrap:")]).toEqual([0, false]);
    return targets.filter((target) => existsSync(join(target, "probe")));
  }

  it.each([
    ["siblings", [".harness/data", ".harness/home"]],
    ["siblings, the other order", [".harness/home", ".harness/data"]],
    ["one inside the other", [".harness", ".harness/a/data"]],
    ["one inside the other, the other order", [".harness/a/data", ".harness"]],
    ["at different depths", ["a/b/c/data", "a/home"]],
  ])("writes none of two protected folders: %s", async (_, names) => {
    const protectedRoots = folders(...names);
    const [free] = folders("free");
    expect(await written({ protectedRoots }, [...protectedRoots, free])).toEqual([free]);
  });

  it("writes a root nested in a protected folder, and not the protected folder inside it", async () => {
    const [home, own, data, other] = folders(".h", ".h/own", ".h/own/x/data", ".h/other");
    for (const protectedRoots of [[home, data], [data, home]]) {
      rmSync(join(own, "probe"), { force: true });
      expect(
        await written({ protectedRoots, additionalWritableRoots: [own] }, [home, own, data, other])
      ).toEqual([own]);
    }
  });

  it("keeps the folders above a protected one in place", async () => {
    const protectedRoots = folders(".harness/data", ".harness/home");
    const { argv } = await provider.confine(["mv", join(ws, ".harness"), join(ws, "moved")], {
      mode: "workspace-write",
      workspaceRoot: ws,
      protectedRoots,
    });
    expect(sh(argv).status).not.toBe(0);
    expect(existsSync(join(ws, ".harness", "data"))).toBe(true);
  });

  it("writes the folder of its session, and no other, when the home is inside the workspace", async () => {
    const sandbox = new SandboxPolicyService();
    const [home, data, other] = folders(".harness", ".harness/data", ".harness/sessions/s-2");
    sandbox.configure({
      defaultMode: "workspace-write",
      workspaceRoot: ws,
      protectedRoots: [home],
      persistenceRoot: data,
    });
    const dispose = sandbox.registerProvider(provider);
    try {
      const own = join(home, "sessions", "s-1");
      const run = async () => {
        const { argv } = await sandbox.confine(
          ["sh", "-c", 'for f in "$@"; do echo x > "$f/probe"; done; true', "sh", own, home, data, other],
          { sessionId: "s-1", workspaceRoot: ws },
          { record: false }
        );
        return sh(argv);
      };
      // Not made yet: the command still runs, and writes nothing there.
      expect((await run()).status).toBe(0);
      expect(existsSync(own)).toBe(false);
      mkdirSync(own);
      expect((await run()).status).toBe(0);
      expect([own, home, data, other].map((folder) => existsSync(join(folder, "probe")))).toEqual([
        true, false, false, false,
      ]);
    } finally {
      dispose();
    }
  });
});
