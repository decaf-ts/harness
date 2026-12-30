import "reflect-metadata";
import { Command } from "commander";
import { createHarnessCli } from "../../../src/backend/cli";
import harnessCliModule from "../../../src/backend/cli/cli-module";
import { describe, it, expect } from "vitest";

const EXPECTED_COMMANDS = [
  "serve",
  "web",
  "run",
  "session",
  "model",
  "skills",
  "plugin",
  "config",
];

describe("harness CLI command registration", () => {
  it("createHarnessCli registers every top-level surface command", () => {
    const cli = createHarnessCli({ exitOverride: true });
    const names = cli.commands.map((command) => command.name());

    for (const name of EXPECTED_COMMANDS) {
      expect(names).toContain(name);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it("the decaf cli-module default export returns a Command named harness", () => {
    const program = harnessCliModule();

    expect(program).toBeInstanceOf(Command);
    expect(program.name()).toBe("harness");

    const names = program.commands.map((command) => command.name());
    for (const name of EXPECTED_COMMANDS) {
      expect(names).toContain(name);
    }
  });

  it("exposes the nested list/show/resume/get subcommands", () => {
    const cli = createHarnessCli({ exitOverride: true });
    const expectedNested: Record<string, string[]> = {
      session: ["list", "show", "resume"],
      model: ["list"],
      skills: ["list"],
      plugin: ["list"],
      config: ["show", "get"],
    };

    for (const [parent, children] of Object.entries(expectedNested)) {
      const command = cli.commands.find((entry) => entry.name() === parent);
      expect(command).toBeDefined();
      const childNames = command!.commands.map((entry) => entry.name());
      for (const child of children) {
        expect(childNames).toContain(child);
      }
    }
  });
});
