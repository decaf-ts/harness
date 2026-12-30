/**
 * Unit tests for POSIX quoting and nonce framing.
 *
 * These prove the wrapper cannot interpret model-supplied command text as
 * shell syntax: every argument is a single-quoted literal and multi-operator
 * command bodies are decoded only inside the `printf '%b'` argument fed to
 * `eval`, never spliced raw into the wrapper.
 */
import { HarnessError } from "../../../../src/shared/errors";
import {
  buildPosixCommand,
  quotePosixArg,
  quotePosixArgv,
  shellMarkers,
} from "../../../../src/backend/core/tools/shell.service";
import { describe, it, expect } from "vitest";

describe("POSIX quoting and framing", () => {
  it("single-quotes one argument", () => {
    expect(quotePosixArg("a b")).toBe("'a b'");
    expect(quotePosixArg("it's")).toBe("'it'\\''s'");
  });

  it("single-quotes every element of an argv", () => {
    expect(quotePosixArgv(["echo", "a;b", "$(whoami)"])).toBe(
      "'echo' 'a;b' '$(whoami)'"
    );
  });

  it("rejects NUL bytes in an argument", () => {
    expect(() => quotePosixArg("a\0b")).toThrow(HarnessError);
  });

  it("emits unique nonce markers that carry the prefix", () => {
    const first = shellMarkers("T");
    const second = shellMarkers("T");

    for (const marker of Object.values(first)) {
      expect(marker).toContain("T");
    }

    expect(first.start).not.toBe(second.start);
    expect(first.end).not.toBe(second.end);
    expect(first.cwd).not.toBe(second.cwd);
  });

  it("frames a command between the markers and the eval trailer", () => {
    const markers = shellMarkers();
    const built = buildPosixCommand("echo hi", markers);

    expect(built).toContain(markers.start);
    expect(built).toContain(markers.end);
    expect(built).toContain(markers.cwd);
    expect(built).toContain('eval -- "$__harness_cmd"');
  });

  it("keeps metacharacters inside the quoted printf argument", () => {
    const markers = shellMarkers();
    const command = "echo $(whoami); echo `id`";
    const built = buildPosixCommand(command, markers);

    const argument = /printf '%b' '([^']*)'/.exec(built);
    expect(argument).not.toBeNull();
    const quoted = argument![1];

    expect(quoted).toContain("$(whoami)");
    expect(quoted).toContain("`id`");
    expect(quoted).toContain(";");

    const beforeEval = built.slice(
      0,
      built.indexOf('eval -- "$__harness_cmd"')
    );
    const outsideQuotedArgument = beforeEval.replace(argument![0], "");
    expect(outsideQuotedArgument).not.toContain("$(whoami)");
    expect(outsideQuotedArgument).not.toContain("`id`");
  });
});
