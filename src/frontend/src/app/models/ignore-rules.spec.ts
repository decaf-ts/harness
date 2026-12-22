/**
 * @module app/models/ignore-rules.spec
 * @description The failures of the Files ignore-rule fields.
 */
import { FilesError } from "@decaf-ts/harness-files/shared";
import { describe, expect, it } from "vitest";
import {
  ExcludedPatternsTextValidator,
  IgnoreRulesTextValidator,
  WorkspaceIgnoreRulesTextValidator,
  parseIgnoreRulesText,
  parsePatternsText,
  parseWorkspaceIgnoreRulesText,
} from "./ignore-rules";

describe("ignore rules", () => {
  it("fail with files errors and keep the message of the field", () => {
    for (const run of [
      () => parseIgnoreRulesText("/a"),
      () => parseIgnoreRulesText("/a/g"),
      () => parseWorkspaceIgnoreRulesText("no rules"),
      () => parsePatternsText("*".repeat(300)),
      () => parsePatternsText(Array.from({ length: 1000 }, (_, index) => `p${index}`).join(",")),
    ]) {
      expect(run).toThrow(FilesError);
    }
    expect(new IgnoreRulesTextValidator().hasErrors("/a")).toBe('Invalid regular expression rule "/a"');
    expect(new WorkspaceIgnoreRulesTextValidator().hasErrors("no rules")).toBe(
      'Workspace ignore rules must use "workspace: rules": "no rules"'
    );
    expect(new ExcludedPatternsTextValidator().hasErrors("a".repeat(300))).toContain('Pattern "aaa');
    expect(new ExcludedPatternsTextValidator().hasErrors("a".repeat(300))).not.toMatch(/^\[/);
  });
});
