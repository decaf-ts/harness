/**
 * Verification tests for SAA-2799 — SAA-2695 Phase 6.10 (UI-10), composer
 * interactions.
 *
 * Scope (exit assertion 1): the pure command-palette core in
 * `composer-commands.ts` — blank/prefix/substring ranking, name and alias
 * matching, slash-command parsing, alias resolution, grouping order, and the
 * palette keyboard shortcut. No Angular, no DOM.
 */
import {
  COMPOSER_COMMAND_DEFAULT_GROUP,
  COMPOSER_COMMANDS,
  composerCommandMatchesName,
  filterComposerCommands,
  groupComposerCommands,
  isComposerCommandPaletteShortcut,
  normalizeComposerCommandQuery,
  parseComposerCommand,
  resolveComposerCommand,
  type ComposerCommand,
} from "../../../../src/client/app/pages/chat/composer/composer-commands";

describe("composer command filtering", () => {
  it("returns every command for a blank query", () => {
    expect(filterComposerCommands(COMPOSER_COMMANDS, "")).toHaveLength(
      COMPOSER_COMMANDS.length
    );
    expect(filterComposerCommands(COMPOSER_COMMANDS, "   ")).toHaveLength(
      COMPOSER_COMMANDS.length
    );
    expect(filterComposerCommands(COMPOSER_COMMANDS, "/")).toHaveLength(
      COMPOSER_COMMANDS.length
    );
  });

  it("strips one leading slash, trims, and lowercases the query", () => {
    expect(normalizeComposerCommandQuery("/MoDeL")).toBe("model");
    expect(normalizeComposerCommandQuery("model")).toBe("model");
    expect(normalizeComposerCommandQuery("  /MoDeL  ")).toBe("/model");
    expect(normalizeComposerCommandQuery("//model")).toBe("/model");
  });

  it("ranks name/alias prefix matches above substring-only matches", () => {
    const catalog: readonly ComposerCommand[] = [
      { name: "xalpha", group: "g" },
      { name: "alpha", group: "g" },
    ];
    expect(filterComposerCommands(catalog, "al").map((c) => c.name)).toEqual([
      "alpha",
      "xalpha",
    ]);
  });

  it("matches command names case-insensitively", () => {
    const names = filterComposerCommands(COMPOSER_COMMANDS, "/MOD").map(
      (command) => command.name
    );
    expect(names).toContain("model");
  });

  it("matches aliases by prefix", () => {
    const names = filterComposerCommands(COMPOSER_COMMANDS, "/rese").map(
      (command) => command.name
    );
    expect(names).toContain("clear");
    expect(
      filterComposerCommands(COMPOSER_COMMANDS, "/upl").map((c) => c.name)
    ).toContain("attach");
    expect(
      filterComposerCommands(COMPOSER_COMMANDS, "/summ").map((c) => c.name)
    ).toContain("compact");
  });

  it("keeps catalog order for equal-ranked matches", () => {
    const catalog: readonly ComposerCommand[] = [
      { name: "seed", group: "g" },
      { name: "sessions", group: "g" },
      { name: "settings", group: "g" },
    ];
    expect(
      filterComposerCommands(catalog, "s").map((command) => command.name)
    ).toEqual(["seed", "sessions", "settings"]);
  });

  it("returns an empty list when nothing matches", () => {
    expect(filterComposerCommands(COMPOSER_COMMANDS, "/zzzzz")).toEqual([]);
  });
});

describe("composer command name matching", () => {
  it("matches an exact name or alias, ignoring case", () => {
    const clear = COMPOSER_COMMANDS.find((command) => command.name === "clear")!;
    expect(composerCommandMatchesName(clear, "clear")).toBe(true);
    expect(composerCommandMatchesName(clear, "CLEAR")).toBe(true);
    expect(composerCommandMatchesName(clear, "reset")).toBe(true);
    expect(composerCommandMatchesName(clear, "cle")).toBe(false);
    expect(composerCommandMatchesName(clear, "resetx")).toBe(false);
  });
});

describe("parseComposerCommand", () => {
  it("parses a command with arguments", () => {
    expect(parseComposerCommand("/model gpt-4")).toEqual({
      name: "model",
      args: "gpt-4",
    });
  });

  it("parses a bare command", () => {
    expect(parseComposerCommand("/clear")).toEqual({ name: "clear", args: "" });
  });

  it("trims the draft and the arguments", () => {
    expect(parseComposerCommand("   /compact   keep  the tail  ")).toEqual({
      name: "compact",
      args: "keep  the tail",
    });
  });

  it("rejects non-command text", () => {
    expect(parseComposerCommand("hello")).toBeNull();
    expect(parseComposerCommand("hello /model")).toBeNull();
  });

  it("rejects a lone slash and a double slash", () => {
    expect(parseComposerCommand("/")).toBeNull();
    expect(parseComposerCommand("   /   ")).toBeNull();
    expect(parseComposerCommand("//model")).toBeNull();
  });
});

describe("resolveComposerCommand", () => {
  it("resolves a command by name", () => {
    expect(resolveComposerCommand("/model gpt-4")?.name).toBe("model");
  });

  it("resolves a command through an alias", () => {
    expect(resolveComposerCommand("/reset")?.name).toBe("clear");
    expect(resolveComposerCommand("/upload")?.name).toBe("attach");
  });

  it("returns null for an unknown command or non-command input", () => {
    expect(resolveComposerCommand("/nope")).toBeNull();
    expect(resolveComposerCommand("nope")).toBeNull();
  });

  it("accepts a caller-supplied catalog", () => {
    const catalog: readonly ComposerCommand[] = [{ name: "deploy" }];
    expect(resolveComposerCommand("/deploy", catalog)?.name).toBe("deploy");
    expect(resolveComposerCommand("/model", catalog)).toBeNull();
  });
});

describe("groupComposerCommands", () => {
  it("groups in first-seen order and preserves command order within a group", () => {
    const groups = groupComposerCommands(COMPOSER_COMMANDS);
    expect(groups.map((group) => group.group)).toEqual([
      "general",
      "composer",
      "session",
      "security",
    ]);
    expect(groups[0].commands.map((command) => command.name)).toEqual([
      "help",
      "settings",
      "skills",
    ]);
    expect(groups[1].commands.map((command) => command.name)).toEqual([
      "clear",
      "attach",
      "stop",
    ]);
  });

  it("puts commands without a group into the default group", () => {
    const groups = groupComposerCommands([
      { name: "orphan" },
      { name: "named", group: "named" },
    ]);
    expect(groups[0]).toEqual({
      group: COMPOSER_COMMAND_DEFAULT_GROUP,
      commands: [{ name: "orphan" }],
    });
    expect(groups[1].group).toBe("named");
  });
});

describe("isComposerCommandPaletteShortcut", () => {
  it("accepts Ctrl+K and Meta+K", () => {
    expect(isComposerCommandPaletteShortcut({ key: "k", ctrlKey: true })).toBe(
      true
    );
    expect(isComposerCommandPaletteShortcut({ key: "K", metaKey: true })).toBe(
      true
    );
    expect(
      isComposerCommandPaletteShortcut({ key: "k", ctrlKey: true, metaKey: true })
    ).toBe(true);
  });

  it("rejects K on its own and with modifiers that disqualify it", () => {
    expect(isComposerCommandPaletteShortcut({ key: "k" })).toBe(false);
    expect(
      isComposerCommandPaletteShortcut({ key: "k", ctrlKey: true, altKey: true })
    ).toBe(false);
    expect(
      isComposerCommandPaletteShortcut({ key: "j", ctrlKey: true })
    ).toBe(false);
  });
});
