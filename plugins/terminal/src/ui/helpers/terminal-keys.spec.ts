import { describe, expect, it, vi } from "vitest";
import { terminalKeyAction } from "./terminal-keys";
import { openTerminalLink, terminalLinks } from "./terminal-links";

const key = (name: string, mods: string = "") => ({
  key: name,
  ctrlKey: mods.includes("c"),
  metaKey: mods.includes("m"),
  shiftKey: mods.includes("s"),
  altKey: mods.includes("a"),
});

describe("leaving the terminal", () => {
  it("Shift+Escape leaves; Escape, Tab and Shift+Tab stay with the program", () => {
    const key = (name: string, shiftKey: boolean) =>
      terminalKeyAction({ key: name, shiftKey, ctrlKey: false, metaKey: false, altKey: false }, false, false);
    expect(key("Escape", true)).toBe("leave");
    expect([key("Escape", false), key("Tab", false), key("Tab", true)]).toEqual(["send", "send", "send"]);
  });
});

describe("terminal keys and links", () => {
  it("C11 keys and links follow their rules", () => {
    for (const [name, mods, selection, windows, action] of [
      ["Tab", "", false, false, "send"],
      ["C", "cs", true, false, "copy"],
      ["C", "cs", false, false, "swallow"],
      ["Insert", "c", true, false, "copy"],
      ["c", "m", true, false, "copy"],
      ["c", "c", true, false, "send"],
      ["c", "c", false, true, "send"],
      ["c", "c", true, true, "copy"],
      ["V", "cs", false, false, "paste"],
      ["Insert", "s", false, false, "paste"],
      ["v", "m", false, false, "paste"],
      ["v", "c", false, false, "send"],
      ["+", "c", false, false, "zoom-in"],
      ["-", "m", false, false, "zoom-out"],
    ] as const) {
      expect([name, mods, terminalKeyAction(key(name, mods), selection, windows)]).toEqual([
        name,
        mods,
        action,
      ]);
    }

    expect(terminalLinks("(see http://a.io/x) http://w.org/A_(b)", 3).map((l) => l.text)).toEqual([
      "http://a.io/x",
      "http://w.org/A_(b)",
    ]);
    expect(terminalLinks("go http://a.io", 3)[0].range).toEqual({
      start: { x: 4, y: 3 },
      end: { x: 14, y: 3 },
    });
    expect(terminalLinks("file:///etc/passwd", 1)).toEqual([]);

    const open = vi.fn();
    const click = { ctrlKey: true, metaKey: false };
    expect(openTerminalLink({ ctrlKey: false, metaKey: false }, "http://a.io", open)).toBe(false);
    expect(openTerminalLink(click, "file:///x", open)).toBe(false);
    expect(openTerminalLink(click, "http://a.io", open)).toBe(true);
    expect(open).toHaveBeenCalledExactlyOnceWith("http://a.io/", "_blank", "noopener,noreferrer");
  });
});
