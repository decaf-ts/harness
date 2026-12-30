import {
  DEFAULT_EXCLUDED_PATHS,
  addRule,
  changedSearchPreferences,
  defaultRules,
  defaultSearchPreferences,
  enabledPaths,
  isDefaultRules,
  normalizeRulePath,
  readSearchPreferences,
  removeRule,
  setRuleEnabled,
} from "../../../../plugins/files/src/shared/search-rules";
import { describe, test, expect } from "vitest";

const DSH_DEFAULT_PATHS = [
  ".git",
  ".hg",
  ".next",
  ".pnpm-store",
  ".svn",
  ".turbo",
  ".yarn",
  "build",
  "coverage",
  "dist",
  "node_modules",
  ".DS_Store",
  ".Spotlight-V100",
  ".Trashes",
  ".fseventsd",
  "Thumbs.db",
  "desktop.ini",
  "$RECYCLE.BIN",
  "System Volume Information",
];

describe("workspace search exclusion rules", () => {
  test("C13 exclusion rules normalize refuse and restore", () => {
    expect(normalizeRulePath("")).toEqual({ kind: "invalid", reason: "empty" });
    expect(normalizeRulePath("   ")).toEqual({
      kind: "invalid",
      reason: "empty",
    });
    expect(normalizeRulePath("a\0b")).toEqual({
      kind: "invalid",
      reason: "nul",
    });
    expect(normalizeRulePath("/etc")).toEqual({
      kind: "invalid",
      reason: "absolute",
    });
    expect(normalizeRulePath("~/secrets")).toEqual({
      kind: "invalid",
      reason: "absolute",
    });
    expect(normalizeRulePath("C:\\temp")).toEqual({
      kind: "invalid",
      reason: "absolute",
    });
    expect(normalizeRulePath("../x")).toEqual({
      kind: "invalid",
      reason: "parent",
    });
    expect(normalizeRulePath("src/../x")).toEqual({
      kind: "invalid",
      reason: "parent",
    });
    expect(normalizeRulePath("./")).toEqual({
      kind: "invalid",
      reason: "empty",
    });
    for (const glob of ["*.log", "a?b", "[ab]", "{a,b}", "!keep"]) {
      expect(normalizeRulePath(glob)).toEqual({
        kind: "invalid",
        reason: "glob",
      });
    }
    expect(normalizeRulePath("./dist/")).toEqual({
      kind: "ok",
      path: "dist",
    });
    expect(normalizeRulePath("  src//gen/  ")).toEqual({
      kind: "ok",
      path: "src/gen",
    });
    expect(normalizeRulePath("my dir\\file")).toEqual({
      kind: "ok",
      path: "my dir/file",
    });
    const ok = normalizeRulePath("./dist/");
    expect(ok.kind === "ok" && normalizeRulePath(ok.path)).toEqual(ok);

    expect(DSH_DEFAULT_PATHS).toHaveLength(19);
    expect(DEFAULT_EXCLUDED_PATHS).toEqual(DSH_DEFAULT_PATHS);
    const defaults = defaultRules();
    expect(defaults.map((rule) => rule.path)).toEqual(DSH_DEFAULT_PATHS);
    expect(defaults.every((rule) => rule.enabled)).toBe(true);
    expect(isDefaultRules(defaults)).toBe(true);

    const removed = removeRule(defaults, "dist");
    expect(isDefaultRules(removed)).toBe(false);
    const disabled = setRuleEnabled(defaults, ".git", false);
    expect(isDefaultRules(disabled)).toBe(false);
    expect(enabledPaths(disabled)).not.toContain(".git");
    const moved = addRule(defaults, "coverage");
    expect(moved.kind).toBe("ok");
    if (moved.kind === "ok") {
      expect(moved.rules[0]).toEqual({ path: "coverage", enabled: true });
      expect(isDefaultRules(moved.rules)).toBe(false);
    }
    const restored = addRule(removed, "./dist/");
    expect(restored.kind).toBe("ok");
    if (restored.kind === "ok") {
      expect(restored.rules.length).toBe(DSH_DEFAULT_PATHS.length);
      expect(isDefaultRules(restored.rules)).toBe(false);
    }
    expect(addRule(defaults, "../x")).toEqual({
      kind: "invalid",
      reason: "parent",
    });

    const preferences = defaultSearchPreferences();
    expect(preferences.showHidden).toBe(false);
    expect(preferences.respectGitignore).toBe(true);
    expect(changedSearchPreferences(preferences)).toBeUndefined();
    expect(
      changedSearchPreferences({ ...preferences, showHidden: true })
    ).toEqual({ showHidden: true });
    expect(
      readSearchPreferences({ showHidden: true, rules: "broken" })
    ).toEqual({
      rules: defaultRules(),
      showHidden: true,
      respectGitignore: true,
    });
    expect(
      readSearchPreferences({
        rules: [
          { path: "./tmp/", enabled: false },
          { path: "tmp", enabled: true },
          { path: "../x", enabled: true },
          { path: "ok", enabled: "yes" },
        ],
      }).rules
    ).toEqual([{ path: "tmp", enabled: false }]);
    expect(readSearchPreferences("not an object")).toEqual(
      defaultSearchPreferences()
    );
  });
});
