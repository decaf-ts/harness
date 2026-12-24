import { describe, expect } from "vitest";
import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BwrapSandboxProvider } from "../../src/backend/BwrapSandboxProvider";
import { bwrapBuildProfileArgs } from "../../src/shared/contracts";
import { SandboxBwrapUnavailableError } from "../../src/shared/errors";

describe("sandbox-bwrap hardened build profile", () => {
  it("binds a minimal root, unsets network by default, and mounts only the workspace writable", () => {
    const args = bwrapBuildProfileArgs({
      mode: "workspace-write",
      workspaceRoot: "/build/workspace",
      profile: "build",
    });
    expect(args).toContain("--unshare-net");
    expect(args).toContain("--ro-bind");
    expect(args.join(" ")).not.toContain("--ro-bind / /");
    expect(args).toEqual(
      expect.arrayContaining([
        "--ro-bind",
        "/usr",
        "/usr",
        "--ro-bind",
        "/lib",
        "/lib",
        "--bind",
        "/build/workspace",
        "/build/workspace",
        "--tmpfs",
        "/tmp",
      ])
    );
    expect(args.join(" ")).not.toContain("/home");
    expect(args.join(" ")).not.toContain("--ro-bind /etc /etc");
  });

  it("only drops --unshare-net when network is explicitly host", () => {
    const restricted = bwrapBuildProfileArgs({
      mode: "workspace-write",
      workspaceRoot: "/build/workspace",
      profile: "build",
    });
    const host = bwrapBuildProfileArgs({
      mode: "workspace-write",
      workspaceRoot: "/build/workspace",
      profile: "build",
      network: "host",
    });
    expect(restricted).toContain("--unshare-net");
    expect(host).not.toContain("--unshare-net");
  });

  it("fails closed for a build profile on a non-Linux host", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "sandbox-bwrap-build-"));
    try {
      const provider = new BwrapSandboxProvider({
        platform: "darwin",
        probe: () => true,
      });
      await expect(
        provider.confine(["npm", "run", "build", "--silent"], {
          mode: "workspace-write",
          workspaceRoot: workspace,
          profile: "build",
        })
      ).rejects.toBeInstanceOf(SandboxBwrapUnavailableError);
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });

  it("probes the build profile and returns its confirmed argv when available", async () => {
    const workspace = mkdtempSync(join(tmpdir(), "sandbox-bwrap-build-"));
    const profiles: string[][] = [];
    try {
      const provider = new BwrapSandboxProvider({
        platform: "linux",
        probe: (_program, profile) => {
          profiles.push([...profile]);
          return true;
        },
      });
      const confined = await provider.confine(
        ["npm", "run", "build", "--silent"],
        {
          mode: "workspace-write",
          workspaceRoot: workspace,
          profile: "build",
          network: "none",
        }
      );
      expect(confined.enforcement).toBe("full");
      expect(confined.argv[0]).toBe("bwrap");
      expect(confined.argv).toContain("--unshare-net");
      const separator = confined.argv.indexOf("--");
      expect(confined.argv.slice(separator + 1)).toEqual([
        "npm",
        "run",
        "build",
        "--silent",
      ]);
      expect(profiles[0]).toContain("--unshare-net");
    } finally {
      rmSync(workspace, { recursive: true, force: true });
    }
  });
});
