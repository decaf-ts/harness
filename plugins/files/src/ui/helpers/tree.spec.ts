import { describe, expect, it } from "vitest";
import type { WorkspaceFilesListEntry } from "../../shared/workspace-files";
import {
  canMentionPath,
  classifyFilesError,
  fileIconName,
  filterHiddenEntries,
  highlightParts,
  isExpandableEntry,
  isOpenableEntry,
  levelState,
  matchRanges,
  orderEntries,
  treeIndent,
  visibleEntries,
} from "./tree";

const entry = (
  name: string,
  type: WorkspaceFilesListEntry["type"] = "file",
  path = name
): WorkspaceFilesListEntry => ({ name, path, type });

describe("files tree helpers", () => {
  it("C2 levels sort by name with folders first", () => {
    const ordered = orderEntries([
      entry("file10", "file"),
      entry("file2", "file"),
      entry("B", "file"),
      entry("a", "directory"),
    ]);
    expect(ordered.map((item) => item.name)).toEqual([
      "a",
      "B",
      "file10",
      "file2",
    ]);

    const folders = orderEntries([
      entry("Zeta", "directory"),
      entry("alpha", "directory"),
    ]);
    expect(folders.map((item) => item.name)).toEqual(["alpha", "Zeta"]);
  });

  it("C3 rows draw folder and file-type icons", () => {
    expect(fileIconName(entry("src", "directory"), false)).toBe("folder");
    expect(fileIconName(entry("src", "directory"), true)).toBe("folder-open");
    expect(fileIconName(entry("app.ts"))).toBe("file-code");
    expect(fileIconName(entry("README.md"))).toBe("file-text");
    expect(fileIconName(entry("logo.png"))).toBe("photo");
    expect(fileIconName(entry("package.json"))).toBe("json");
    expect(fileIconName(entry("Makefile"))).toBe("file");
  });

  it("C4 hidden entries are off by default and the eye shows them", () => {
    const entries = [
      entry(".git", "directory"),
      entry(".env"),
      entry("src", "directory"),
    ];
    expect(filterHiddenEntries(entries, false).map((item) => item.name)).toEqual([
      "src",
    ]);
    expect(visibleEntries(entries, true).map((item) => item.name)).toEqual([
      ".git",
      "src",
      ".env",
    ]);
  });

  it("C5 each directory shows its loading empty hidden-only or failed state", () => {
    expect(levelState(undefined, false)).toBe("loading");
    expect(
      levelState({ status: "loading", entries: [], truncated: false }, false)
    ).toBe("loading");
    expect(
      levelState({ status: "ready", entries: [], truncated: false }, false)
    ).toBe("empty");
    expect(
      levelState(
        { status: "ready", entries: [entry(".env")], truncated: false },
        false
      )
    ).toBe("hidden-only");
    expect(
      levelState(
        { status: "ready", entries: [entry(".env")], truncated: false },
        true
      )
    ).toBe("ready");
    expect(
      levelState(
        {
          status: "error",
          entries: [entry("src", "directory")],
          truncated: false,
          error: { kind: "not-found", message: "missing" },
        },
        false
      )
    ).toBe("error");

    expect(classifyFilesError({ code: "FS_NOT_FOUND", message: "x" }).kind).toBe(
      "not-found"
    );
    expect(
      classifyFilesError({ fsCode: "FS_PATH_ESCAPE", message: "x" }).kind
    ).toBe("outside");
    expect(
      classifyFilesError({ code: "FS_NOT_DIRECTORY", message: "x" }).kind
    ).toBe("not-directory");
    expect(classifyFilesError({ message: "disk broke" })).toMatchObject({
      kind: "other",
      message: "disk broke",
    });
  });

  it("C7 symlink and other entries neither expand nor open", () => {
    expect(isExpandableEntry(entry("link", "symlink"))).toBe(false);
    expect(isOpenableEntry(entry("link", "symlink"))).toBe(false);
    expect(isExpandableEntry(entry("socket", "other"))).toBe(false);
    expect(isOpenableEntry(entry("socket", "other"))).toBe(false);
    expect(isExpandableEntry(entry("src", "directory"))).toBe(true);
    expect(isOpenableEntry(entry("app.ts"))).toBe(true);
  });

  it("matches name ranges case-insensitively and splits highlights", () => {
    expect(matchRanges("README.md", "read")).toEqual([{ start: 0, end: 4 }]);
    expect(matchRanges("a-app-APP", "app")).toEqual([
      { start: 2, end: 5 },
      { start: 6, end: 9 },
    ]);
    expect(matchRanges("README.md", "  ")).toEqual([]);
    expect(highlightParts("README.md", "me")).toEqual([
      { text: "READ", match: false },
      { text: "ME", match: true },
      { text: ".md", match: false },
    ]);
  });

  it("C86 tree indent uses full steps first then compresses under a cap", () => {
    expect([0, 1, 2, 3, 4, 5, 6, 7, 8, 14, 40].map(treeIndent)).toEqual([
      6, 28, 50, 56, 62, 68, 74, 78, 78, 78, 78,
    ]);
    for (let level = 1; level <= 6; level += 1) {
      expect(treeIndent(level + 1)).toBeGreaterThan(treeIndent(level));
    }
    for (let level = 7; level <= 40; level += 1) {
      expect(treeIndent(level)).toBe(78);
    }
    expect(treeIndent(-3)).toBe(6);
    expect(treeIndent(2.9)).toBe(50);
  });

  it("mentions reject whitespace and @", () => {
    expect(canMentionPath("src/a.ts")).toBe(true);
    expect(canMentionPath("my file.ts")).toBe(false);
    expect(canMentionPath("a@b.ts")).toBe(false);
  });
});
