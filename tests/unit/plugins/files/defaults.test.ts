import "reflect-metadata";
import {
  DEFAULT_IGNORE_DIRS,
  DEFAULT_IGNORE_FILES,
  MAX_REGEX_PATTERN_LENGTH,
  compileIgnoreRules,
  defaultAtFileSettings,
  effectiveIgnoreFiles,
  ignoreFilesSettingsKey,
  ignoreRuleKey,
  normalizeIgnoreFiles,
  normalizeIgnoreRule,
  normalizeWorkspaceIgnoreFiles,
  resolvedGlobalIgnoreFiles,
  workspaceIgnoreFilesFor,
  workspacePathKey,
} from "../../../../plugins/files/src/defaults";
import { FilesValidationError } from "../../../../plugins/files/src/errors";
import type {
  AtFileSettings,
  FileIgnoreRuleInput,
} from "../../../../plugins/files/src/contracts";
import { describe, it, expect } from "vitest";

function settings(
  overrides: Partial<AtFileSettings> = {}
): AtFileSettings {
  return {
    enabled: true,
    ignoreFiles: [],
    ignoreFilesConfigured: false,
    workspaceIgnoreFiles: [],
    ignorePastedMentions: true,
    ...overrides,
  };
}

describe("files plugin defaults", () => {
  it("normalizes legacy strings to case-insensitive exact rules", () => {
    expect(normalizeIgnoreRule("  Thumbs.db  ")).toEqual({
      kind: "exact",
      pattern: "Thumbs.db",
      caseSensitive: false,
    });
    expect(normalizeIgnoreRule("   ")).toBeUndefined();
  });

  it("keeps rule-shaped inputs and validates their pattern", () => {
    expect(
      normalizeIgnoreRule({ kind: "exact", pattern: "A.txt", caseSensitive: true })
    ).toEqual({ kind: "exact", pattern: "A.txt", caseSensitive: true });
    expect(
      normalizeIgnoreRule({ kind: "regex", pattern: "^test-", caseSensitive: false })
    ).toEqual({ kind: "regex", pattern: "^test-", caseSensitive: false });
  });

  it("deduplicates legacy strings case-insensitively and preserves first-seen order", () => {
    const normalized = normalizeIgnoreFiles([
      "  A.TXT  ",
      "b.txt",
      "a.txt",
      "B.TXT",
      " ",
    ]);

    expect(normalized).toEqual(["A.TXT", "b.txt"]);
  });

  it("does not collapse exact rules with different cases when caseSensitive is set", () => {
    const normalized = normalizeIgnoreFiles([
      { kind: "exact", pattern: "A.txt", caseSensitive: true },
      { kind: "exact", pattern: "a.txt", caseSensitive: false },
    ]);

    expect(normalized).toHaveLength(2);
    expect(ignoreRuleKey(normalized[0] as FileIgnoreRuleInput)).not.toBe(
      ignoreRuleKey(normalized[1] as FileIgnoreRuleInput)
    );
  });

  it("rejects regex rules longer than the length cap", () => {
    const pattern = "a".repeat(MAX_REGEX_PATTERN_LENGTH + 1);

    expect(() =>
      normalizeIgnoreRule({ kind: "regex", pattern, caseSensitive: false })
    ).toThrow(FilesValidationError);
  });

  it("rejects nested-quantifier regex rules", () => {
    for (const pattern of ["(a+)+", "(ab*)+", "((?:ab)+){2}", "(a+){2,}"]) {
      expect(() =>
        normalizeIgnoreRule({ kind: "regex", pattern, caseSensitive: false })
      ).toThrow(FilesValidationError);
    }
  });

  it("accepts safe alternation and grouped regex rules", () => {
    for (const pattern of ["(ab)+", "(?:a|b)+", "^(test|spec)-.*\\.ts$"]) {
      expect(() =>
        normalizeIgnoreRule({ kind: "regex", pattern, caseSensitive: false })
      ).not.toThrow();
    }
  });

  it("rejects syntactically invalid regex rules", () => {
    expect(() =>
      normalizeIgnoreRule({ kind: "regex", pattern: "(", caseSensitive: false })
    ).toThrow(FilesValidationError);
    expect(() =>
      normalizeIgnoreRule({ kind: "regex", pattern: "[a-", caseSensitive: true })
    ).toThrow(FilesValidationError);
  });

  it("compiles validated rules and rejects invalid inputs at compile time", () => {
    expect(
      compileIgnoreRules([
        "Thumbs.db",
        { kind: "regex", pattern: "^test-", caseSensitive: true },
      ])
    ).toEqual([
      { kind: "exact", pattern: "Thumbs.db", caseSensitive: false },
      { kind: "regex", pattern: "^test-", caseSensitive: true },
    ]);

    expect(() =>
      compileIgnoreRules([
        { kind: "regex", pattern: "(a+)+", caseSensitive: false },
      ])
    ).toThrow(FilesValidationError);
  });

  it("exposes the built-in ignored directories and files", () => {
    expect(DEFAULT_IGNORE_DIRS).toEqual(
      expect.arrayContaining(["node_modules", ".git", "dist", ".angular"])
    );
    expect(DEFAULT_IGNORE_FILES).toEqual([
      "desktop.ini",
      "Thumbs.db",
      ".DS_Store",
    ]);
  });

  it("creates default settings with mentions on and no configured global filters", () => {
    expect(defaultAtFileSettings()).toEqual({
      enabled: true,
      ignoreFiles: [...DEFAULT_IGNORE_FILES],
      ignoreFilesConfigured: false,
      workspaceIgnoreFiles: [],
      ignorePastedMentions: true,
      excludedPatterns: [".DS_Store", "Thumbs.db"],
      compactFolders: false,
      gitGutter: true,
      pinnedApps: [],
      openInPlace: false,
      splitView: true,
      askUnsaved: false,
    });
  });

  it("falls back to the built-in global filters only when none are configured", () => {
    expect(resolvedGlobalIgnoreFiles(settings())).toEqual(DEFAULT_IGNORE_FILES);
    expect(
      resolvedGlobalIgnoreFiles(
        settings({ ignoreFiles: [], ignoreFilesConfigured: true })
      )
    ).toEqual([]);
    expect(
      resolvedGlobalIgnoreFiles(settings({ ignoreFiles: ["custom.ini"] }))
    ).toEqual(["custom.ini"]);
  });

  it("keys workspace paths by slash normalization and platform case", () => {
    expect(workspacePathKey("/foo/bar/")).toBe("/foo/bar");
    expect(workspacePathKey("/")).toBe("/");
    expect(workspacePathKey("C:\\Work\\App\\")).toBe("c:/work/app");
    expect(workspacePathKey("c:/")).toBe("c:/");
    expect(workspacePathKey("//Server/Share/")).toBe("//server/share");
    expect(workspacePathKey("/Case/Sensitive/")).toBe("/Case/Sensitive");
  });

  it("merges workspace filter entries under the same normalized workspace key", () => {
    const normalized = normalizeWorkspaceIgnoreFiles([
      { workspace: "C:\\Work\\App", ignoreFiles: ["a.txt", "b.txt"] },
      { workspace: "c:/work/app/", ignoreFiles: ["B.TXT", "c.txt"] },
      { workspace: "/other", ignoreFiles: ["d.txt"] },
    ]);

    expect(normalized).toEqual([
      { workspace: "C:\\Work\\App", ignoreFiles: ["a.txt", "b.txt", "c.txt"] },
      { workspace: "/other", ignoreFiles: ["d.txt"] },
    ]);
  });

  it("resolves the workspace-specific filters by normalized key", () => {
    const entries = [
      { workspace: "/work/app", ignoreFiles: ["a.txt"] },
      { workspace: "/work/other", ignoreFiles: ["b.txt"] },
    ];

    expect(workspaceIgnoreFilesFor(entries, "/work/app/")).toEqual(["a.txt"]);
    expect(workspaceIgnoreFilesFor(entries, "/work/missing")).toEqual([]);
  });

  it("combines global and workspace filters for the effective rule set", () => {
    const effective = effectiveIgnoreFiles(
      settings({
        ignoreFiles: ["global.log"],
        ignoreFilesConfigured: true,
        workspaceIgnoreFiles: [
          { workspace: "/work/app", ignoreFiles: ["app.log", "GLOBAL.LOG"] },
        ],
      }),
      "/work/app"
    );

    expect(effective).toEqual(["global.log", "app.log"]);
  });

  it("produces a stable settings key independent of order and duplicate casing", () => {
    const left = settings({
      ignoreFiles: ["B.txt", "a.txt"],
      workspaceIgnoreFiles: [
        { workspace: "/work/b", ignoreFiles: ["x.txt"] },
        { workspace: "/work/a", ignoreFiles: ["y.txt"] },
      ],
    });
    const right = settings({
      ignoreFiles: ["A.TXT", "b.txt", "a.txt"],
      workspaceIgnoreFiles: [
        { workspace: "/work/a/", ignoreFiles: ["Y.TXT"] },
        { workspace: "/work/b", ignoreFiles: ["x.txt"] },
      ],
    });

    expect(ignoreFilesSettingsKey(left)).toBe(ignoreFilesSettingsKey(right));
  });
});
