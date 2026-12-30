import "reflect-metadata";
import {
  parseCommand,
  resolveCommand,
} from "../../../../src/shared/commands/parse-command";
import {
  BUILTIN_COMMAND_DEFINITION_IDS,
  builtinCommandTokens,
} from "../../../../src/shared/commands/builtin";
import type { CommandDescriptor } from "../../../../src/shared/commands/types";
import { describe, it, expect } from "vitest";

function descriptor(
  name: string,
  definitionId?: string
): CommandDescriptor {
  return {
    id: definitionId ? `id:${name}` : name,
    name,
    ...(definitionId ? { definitionId } : {}),
    enabled: true,
    available: true,
  };
}

describe("shared command parsing", () => {
  it("C1 parseCommand keeps the separator and lowercases the name", () => {
    expect(parseCommand("/goal ship it")).toEqual({
      name: "goal",
      rawInput: " ship it",
    });
    expect(parseCommand("/goal")).toEqual({ name: "goal", rawInput: "" });
    expect(parseCommand("/goal   x")).toEqual({
      name: "goal",
      rawInput: "   x",
    });
    expect(parseCommand("/GOAL x")).toEqual({
      name: "goal",
      rawInput: " x",
    });
  });

  it("C2 parseCommand rejects non-command lines", () => {
    for (const line of ["hello", "/", "/9x", "/a/b", " /goal", ""]) {
      expect(parseCommand(line)).toBeUndefined();
    }
  });

  it("C9 aliases resolve by definitionId and exact names win", () => {
    const compact = descriptor(
      "compact",
      BUILTIN_COMMAND_DEFINITION_IDS.compact
    );
    const catalog = [compact];
    for (const locale of ["en", "pt"] as const) {
      const token = builtinCommandTokens[locale].compact;
      expect(resolveCommand(token, catalog)).toBe(compact);
    }
    expect(builtinCommandTokens.pt.compact).toBe("compactar");
    expect(resolveCommand("compactar", catalog)).toBe(compact);

    const shadow = descriptor("compactar");
    expect(resolveCommand("compactar", [compact, shadow])).toBe(shadow);
    expect(resolveCommand("missing", catalog)).toBeUndefined();
  });
});
