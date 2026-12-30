/** The failures of the Files ignore-rule fields. */
import "reflect-metadata";
import { FilesError } from "../../../../plugins/files/src/shared/errors";
import {
  ExcludedPatternsTextValidator,
  IgnoreRulesTextValidator,
  WorkspaceIgnoreRulesTextValidator,
  parseIgnoreRulesText,
  parsePatternsText,
  parseWorkspaceIgnoreRulesText,
} from "../../../../plugins/files/src/shared/ignore-rules";
import { describe, it, expect } from "vitest";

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
