import "reflect-metadata";
import { createHarnessCli } from "../../../src/backend/cli";
import harnessCliModule from "../../../src/backend/cli/cli-module";
import { describe, it, expect } from "vitest";

// Phase 5.6 delivers no new command surface beyond the Phase 5.5 headless
// `run`. SDK/ACP commands are 5.7/5.8 work and are still downstream, so this
// suite asserts the exact shipped surface and the deliberate absence of any
// speculative SDK/ACP command rather than asserting hypothetical names.
const EXPECTED_TOP_LEVEL_COMMANDS = [
  "serve",
  "web",
  "run",
  "session",
  "model",
  "skills",
  "plugin",
  "config",
  "account",
];

const ABSENT_SDK_ACP_COMMANDS = [
  "sdk",
  "acp",
  "acp-server",
  "acpServer",
  "acp-serve",
  "sdk-server",
  "agent",
];

describe("harness CLI Phase 5 command surface (unit)", () => {
  it("registers exactly the nine documented top-level commands", () => {
    const names = createHarnessCli({ exitOverride: true }).commands.map(
      (command) => command.name()
    );

    expect(new Set(names)).toEqual(new Set(EXPECTED_TOP_LEVEL_COMMANDS));
    expect(names).toHaveLength(EXPECTED_TOP_LEVEL_COMMANDS.length);
  });

  it("exposes the 5.5 headless-backed run and no SDK/ACP command yet", () => {
    const names = createHarnessCli({ exitOverride: true }).commands.map(
      (command) => command.name()
    );

    expect(names).toContain("run");
    for (const hypothetical of ABSENT_SDK_ACP_COMMANDS) {
      expect(names).not.toContain(hypothetical);
    }
  });

  it("the decaf cli-module exposes the same bounded command surface", () => {
    const names = harnessCliModule().commands.map((command) => command.name());

    expect(new Set(names)).toEqual(new Set(EXPECTED_TOP_LEVEL_COMMANDS));
  });
});
