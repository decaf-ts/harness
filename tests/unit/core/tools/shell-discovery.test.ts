/**
 * Unit tests for the shell discovery seam.
 *
 * Discovery is a pure function of the injected platform, environment and
 * existence probe, so every platform's resolution order is exercised on the
 * Linux test runner without spawning anything.
 */
import { discoverShell } from "../../../../src/backend/core/tools/shell.discovery";
import { describe, it, expect } from "vitest";

describe("discoverShell", () => {
  it("resolves the POSIX default bash from PATH", () => {
    const descriptor = discoverShell({
      platform: "linux",
      env: { PATH: "/usr/bin" },
      exists: (candidate) => candidate === "/usr/bin/bash",
    });

    expect(descriptor.kind).toBe("bash");
    expect(descriptor.executable).toBe("/usr/bin/bash");
    expect(descriptor.powershell).toBe(false);
    expect(descriptor.interactiveArgv[0]).toBe("/usr/bin/bash");
    expect(descriptor.interactiveArgv).toContain("--noprofile");
    expect(descriptor.interactiveArgv).toContain("--norc");
  });

  it("honors an explicit PowerShell override", () => {
    const descriptor = discoverShell({
      configured: "/opt/ps/pwsh",
      platform: "linux",
      exists: () => true,
    });

    expect(descriptor.kind).toBe("pwsh");
    expect(descriptor.powershell).toBe(true);
    expect(descriptor.interactiveArgv[0]).toBe("/opt/ps/pwsh");
  });

  it("falls back to /bin/sh when no POSIX candidate exists", () => {
    const descriptor = discoverShell({
      platform: "linux",
      env: { PATH: "/usr/bin" },
      exists: () => false,
    });

    expect(descriptor.kind).toBe("sh");
    expect(descriptor.executable).toBe("/bin/sh");
  });

  it("honors $SHELL when it names an existing bash", () => {
    const descriptor = discoverShell({
      platform: "linux",
      env: { PATH: "", SHELL: "/bin/bash" },
      exists: (candidate) => candidate === "/bin/bash",
    });

    expect(descriptor.kind).toBe("bash");
    expect(descriptor.executable).toBe("/bin/bash");
  });

  it("resolves PowerShell from the well-known install path on win32", () => {
    const descriptor = discoverShell({
      platform: "win32",
      env: { ProgramFiles: "C:\\Program Files", PATH: "" },
      exists: (candidate) =>
        candidate === "C:\\Program Files\\PowerShell\\7\\pwsh.exe",
    });

    expect(descriptor.kind).toBe("pwsh");
    expect(descriptor.powershell).toBe(true);
    expect(descriptor.interactiveArgv).toContain("-NoLogo");
  });
});
