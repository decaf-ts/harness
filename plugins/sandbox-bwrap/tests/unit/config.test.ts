/**
 * @module harness-sandbox-bwrap/tests/unit/config.test
 * @summary Unit coverage for the configured Bubblewrap program: the probe and
 * the confined argv use `SANDBOX_BWRAP__PROGRAM`, falling back to `bwrap` when
 * it is empty or absent.
 */
import { afterEach, describe, expect, it } from "vitest";
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BwrapSandboxProvider } from "../../src/backend/BwrapSandboxProvider";

describe("sandbox-bwrap configured program", () => {
  const previous = process.env.SANDBOX_BWRAP__PROGRAM;
  const workspaces: string[] = [];

  const workspace = (): string => {
    const path = mkdtempSync(join(tmpdir(), "sandbox-bwrap-program-"));
    workspaces.push(path);
    return path;
  };

  afterEach(() => {
    if (previous === undefined) delete process.env.SANDBOX_BWRAP__PROGRAM;
    else process.env.SANDBOX_BWRAP__PROGRAM = previous;
    for (const path of workspaces.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it("the program comes from the configuration", async () => {
    const program = "/opt/test/bwrap-configured";
    process.env.SANDBOX_BWRAP__PROGRAM = program;
    const root = workspace();
    const probed: string[] = [];
    const provider = new BwrapSandboxProvider({
      platform: "linux",
      probe: (candidate) => {
        probed.push(candidate);
        return true;
      },
    });

    const readOnly = await provider.confine(["true"], {
      mode: "read-only",
      workspaceRoot: root,
    });
    const write = await provider.confine(["true"], {
      mode: "workspace-write",
      workspaceRoot: root,
    });
    const build = await provider.confine(["npm", "test"], {
      mode: "workspace-write",
      workspaceRoot: root,
      profile: "build",
    });

    expect(readOnly.argv[0]).toBe(program);
    expect(write.argv[0]).toBe(program);
    expect(build.argv[0]).toBe(program);
    expect(probed.length).toBeGreaterThan(0);
    expect(probed.every((candidate) => candidate === program)).toBe(true);

    process.env.SANDBOX_BWRAP__PROGRAM = "";
    const empty = new BwrapSandboxProvider({
      platform: "linux",
      probe: () => true,
    });
    const emptyConfined = await empty.confine(["true"], {
      mode: "read-only",
      workspaceRoot: root,
    });
    expect(emptyConfined.argv[0]).toBe("bwrap");

    delete process.env.SANDBOX_BWRAP__PROGRAM;
    const absent = new BwrapSandboxProvider({
      platform: "linux",
      probe: () => true,
    });
    const absentConfined = await absent.confine(["true"], {
      mode: "read-only",
      workspaceRoot: root,
    });
    expect(absentConfined.argv[0]).toBe("bwrap");
  });
});
