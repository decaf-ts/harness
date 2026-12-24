/**
 * Unit tests for the per-owner cwd/environment state retained by ShellService
 * and for the startup script that restores it after a respawn.
 */
import { HarnessError } from "../../../../src/shared/errors";
import {
  ShellService,
  type ShellDescriptor,
  type ShellStateView,
} from "../../../../src/backend/core/tools/shell.service";
import { describe, it, expect } from "vitest";

const POSIX_DESCRIPTOR: ShellDescriptor = {
  kind: "bash",
  executable: "bash",
  label: "bash",
  powershell: false,
  interactiveArgv: ["bash", "--noprofile", "--norc"],
};

const PWSH_DESCRIPTOR: ShellDescriptor = {
  kind: "pwsh",
  executable: "pwsh",
  label: "pwsh",
  powershell: true,
  interactiveArgv: ["pwsh", "-NoLogo", "-NoProfile", "-NonInteractive"],
};

describe("ShellService per-owner state", () => {
  it("retains cwd and env per owner and isolates owners", () => {
    const service = new ShellService();
    service.setCwd("a", "/tmp/a");
    service.mergeEnv("a", { FOO: "bar" });

    expect(service.state("a")).toEqual({ cwd: "/tmp/a", env: { FOO: "bar" } });
    expect(service.state("b")).toEqual({ env: {} });

    service.reset("a");
    expect(service.state("a")).toEqual({ env: {} });
  });

  it("clears every owner on dispose", async () => {
    const service = new ShellService();
    service.setCwd("a", "/tmp/a");
    service.mergeEnv("a", { FOO: "bar" });

    await service.dispose();

    expect(service.state("a")).toEqual({ env: {} });
  });

  it("layers retained env over the caller base and deletes undefined keys", () => {
    const service = new ShellService();
    service.setCwd("a", "/tmp/a");
    service.mergeEnv("a", { FOO: "bar" });

    expect(service.environmentFor("a", { PATH: "/bin" })).toEqual({
      PATH: "/bin",
      FOO: "bar",
    });

    service.mergeEnv("a", { FOO: undefined });
    expect(service.state("a").env).not.toHaveProperty("FOO");
  });

  it("returns a copy that cannot mutate the retained state", () => {
    const service = new ShellService();
    service.setCwd("a", "/tmp/a");
    service.mergeEnv("a", { FOO: "bar" });

    const view = service.state("a") as {
      cwd?: string;
      env: Record<string, string>;
    };
    view.cwd = "/tmp/elsewhere";
    view.env.FOO = "mutated";

    expect(service.state("a")).toEqual({ cwd: "/tmp/a", env: { FOO: "bar" } });
  });

  it("builds a POSIX startup script for cwd and exported env", () => {
    const service = new ShellService();
    const state: ShellStateView = { cwd: "/tmp/a", env: { FOO: "bar" } };

    const script = service.startupScript(POSIX_DESCRIPTOR, state);

    expect(script).toContain("cd '/tmp/a'");
    expect(script).toContain("export FOO='bar'");
  });

  it("builds a PowerShell startup script for cwd and env", () => {
    const service = new ShellService();
    const state: ShellStateView = { cwd: "/tmp/a", env: { FOO: "bar" } };

    const script = service.startupScript(PWSH_DESCRIPTOR, state);

    expect(script).toContain("Set-Location -LiteralPath '/tmp/a'");
    expect(script).toContain("$env:FOO = 'bar'");
  });

  it("rejects an invalid environment identifier", () => {
    const service = new ShellService();
    const state: ShellStateView = { cwd: "/tmp/a", env: { "BAD-KEY": "x" } };

    expect(() => service.startupScript(POSIX_DESCRIPTOR, state)).toThrow(
      HarnessError
    );
  });
});
