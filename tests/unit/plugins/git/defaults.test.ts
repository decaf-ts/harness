import "reflect-metadata";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { resolveEnabledPlugins } from "../../../../src/backend/core/config";
import { validatePluginConfig } from "../../../../src/backend/plugins/config";
import {
  DEFAULT_GIT_SETTINGS,
  isValidWorktreesPath,
  normalizeGitSettings,
} from "../../../../plugins/git/src/shared/settings";
import { GitSettings } from "../../../../plugins/git/src/shared/models/GitSettings";
import {
  sanitizeWorktreeName,
  validateBranchName,
} from "../../../../plugins/git/src/shared/branch-name";
import {
  isGitHash,
  isGitRevision,
  isRelativePath,
} from "../../../../plugins/git/src/shared/contracts";
import { describe, it, expect } from "vitest";

function manifest(): Record<string, any> {
  return JSON.parse(
    readFileSync(join(process.cwd(), "plugins/git/package.json"), "utf8")
  ).decaf.plugin;
}

describe("C1 the git plugin is on by default with its own defaults", () => {
  it("C1 resolves the git plugin into the default allowlist", () => {
    expect(resolveEnabledPlugins([], [])).toContain("@decaf-ts/harness-git");
  });

  it("C1 declares the manifest id and the six defaults of door 7", () => {
    const plugin = manifest();
    expect(plugin.id).toBe("git");
    expect(plugin.localUserOnly).toBeUndefined();
    // The id, the switch, the redaction and the view options are of the row, not of the configuration.
    const {
      id,
      enabled,
      redactDiff,
      diffSideBySide,
      diffWrap,
      diffHideWhitespace,
      fileListOpen,
      fileListPosition,
      fileTree,
      ...config
    } = DEFAULT_GIT_SETTINGS;
    expect({ id, enabled, redactDiff }).toEqual({ id: "git", enabled: true, redactDiff: true });
    expect({
      diffSideBySide,
      diffWrap,
      diffHideWhitespace,
      fileListOpen,
      fileListPosition,
      fileTree,
    }).toEqual({
      diffSideBySide: false,
      diffWrap: true,
      diffHideWhitespace: false,
      fileListOpen: false,
      fileListPosition: "left",
      fileTree: false,
    });
    expect(plugin.config.defaults).toEqual(config);
    expect(Object.keys(plugin.config.schema.properties)).toEqual(Object.keys(config));
    expect(normalizeGitSettings(DEFAULT_GIT_SETTINGS)).toEqual(config);
    expect(new GitSettings({ agentTool: true })).toMatchObject({ ...DEFAULT_GIT_SETTINGS, agentTool: true });
    expect(config).toEqual({
      autoIsolate: false,
      autoBaseline: "current",
      worktreesPath: ".harness/worktrees",
      agentTool: false,
      commitAiEnabled: true,
      commitModel: "default",
    });
  });

  it("reads a missing or blank commit model as the default", () => {
    for (const commitModel of [undefined, "", "  "]) {
      expect(normalizeGitSettings({ commitModel }).commitModel).toBe("default");
    }
    expect(normalizeGitSettings({ commitModel: " p/m " }).commitModel).toBe("p/m");
    // A configuration saved before still passes the schema.
    const plugin = manifest();
    expect(validatePluginConfig(plugin.config.schema, { ...plugin.config.defaults, commitModel: "" })).toEqual([]);
  });

  it("C1 refuses blank and escaping worktrees paths", () => {
    const plugin = manifest();
    const schema = plugin.config.schema;
    const base = { ...plugin.config.defaults };
    expect(validatePluginConfig(schema, base)).toEqual([]);
    for (const worktreesPath of ["", "   ", "../x", "a/../x", "..\\x"]) {
      expect(isValidWorktreesPath(worktreesPath)).toBe(false);
      expect(
        validatePluginConfig(schema, { ...base, worktreesPath }).length
      ).toBeGreaterThan(0);
    }
    for (const worktreesPath of [".harness/worktrees", "wt-custom/deep", "/tmp/x", "C:\\worktrees"]) {
      expect(isValidWorktreesPath(worktreesPath)).toBe(true);
      expect(validatePluginConfig(schema, { ...base, worktreesPath })).toEqual([]);
    }
    expect(normalizeGitSettings({ worktreesPath: "../x" }).worktreesPath).toBe(
      ".harness/worktrees"
    );
  });
});

describe("git shared name and input rules", () => {
  it("sanitizes worktree names and validates branch names", () => {
    expect(sanitizeWorktreeName("Fix Login!")).toBe("fix-login");
    expect(sanitizeWorktreeName("!!!")).toBeNull();
    expect(validateBranchName("feature/x-1")).toBeNull();
    for (const invalid of ["", "@", "-lead", "a..b", "a b", "bad.lock", "a//b"]) {
      expect(validateBranchName(invalid)).not.toBeNull();
    }
  });

  it("validates relative paths, hashes and revisions", () => {
    expect(isRelativePath("src/a.ts")).toBe(true);
    for (const invalid of ["", "/etc/passwd", "../x", "a/../b", "a\0b", "a".repeat(4097), "C:\\x"]) {
      expect(isRelativePath(invalid)).toBe(false);
    }
    expect(isGitHash("abcdef1")).toBe(true);
    expect(isGitHash("--output=x")).toBe(false);
    expect(isGitHash("abc")).toBe(false);
    expect(isGitRevision("HEAD")).toBe(true);
    expect(isGitRevision(":0")).toBe(true);
    expect(isGitRevision("abcdef1^")).toBe(true);
    for (const invalid of ["HEAD~1", "main:x", "--output=x", ":1"]) {
      expect(isGitRevision(invalid)).toBe(false);
    }
  });
});
