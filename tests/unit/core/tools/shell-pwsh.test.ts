/**
 * Unit tests for the PowerShell side of the shell seam: literal quoting,
 * wrapper framing, executable resolution and wrapper selection.
 */
import {
  buildPwshCommand,
  buildShellCommand,
  quoteForPwsh,
  quotePwshArg,
  resolvePwshPath,
} from "../../../../src/backend/core/tools/shell.service";
import { describe, it, expect } from "vitest";

describe("PowerShell quoting and framing", () => {
  it("escapes backticks, double quotes, and dollars", () => {
    expect(quoteForPwsh('a"b$c`d')).toBe('a`"b`$c``d');
  });

  it("drops carriage returns and encodes newlines", () => {
    expect(quoteForPwsh("a\nb\r")).toBe("a`nb");
  });

  it("single-quotes PowerShell literals by doubling apostrophes", () => {
    expect(quotePwshArg("it's")).toBe("'it''s'");
  });

  it("frames the command with the exit status and location markers", () => {
    const markers = { start: "S", end: "E:", cwd: "C:" };
    const built = buildPwshCommand("Get-Location", markers);

    expect(built).toContain("Invoke-Expression");
    expect(built).toContain(markers.start);
    expect(built).toContain(markers.end);
    expect(built).toContain(markers.cwd);
    expect(built).toContain("(Get-Location).Path");
  });

  it("resolves the well-known PowerShell 7 install path on win32", () => {
    const target = "C:\\Program Files\\PowerShell\\7\\pwsh.exe";

    expect(
      resolvePwshPath(
        undefined,
        { ProgramFiles: "C:\\Program Files", PATH: "" },
        "win32",
        (candidate) => candidate === target
      )
    ).toBe(target);
  });

  it("falls back to pwsh on the PATH elsewhere", () => {
    expect(resolvePwshPath(undefined, {}, "linux")).toBe("pwsh");
  });

  it("selects the PowerShell wrapper for a pwsh descriptor", () => {
    const built = buildShellCommand(
      {
        kind: "pwsh",
        executable: "pwsh",
        label: "pwsh",
        powershell: true,
        interactiveArgv: ["pwsh", "-NoLogo", "-NoProfile", "-NonInteractive"],
      },
      "echo hi",
      { start: "S", end: "E:", cwd: "C:" }
    );

    expect(built).toContain("Invoke-Expression");
    expect(built).not.toContain("printf '%b'");
  });
});
