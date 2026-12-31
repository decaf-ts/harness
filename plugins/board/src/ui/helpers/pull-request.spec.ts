/**
 * @module harness-board/ui/helpers/pull-request.spec
 * @summary The table of tones of a pull request and the safe addresses of its links.
 */
import { describe, expect, it } from "vitest";
import type { TaskPullRequestBrief } from "@decaf-ts/harness-core/ui/common";
import { pullRequestTone, safeCheckLink, safePullRequestLink } from "./pull-request";

const rows: Array<[string, TaskPullRequestBrief | undefined, string, string]> = [
  ["merged", { state: "merged", checks: "fail", conflict: true, decision: "changes" }, "success", "harness.board.pr.merged"],
  ["closed", { state: "closed", checks: "fail", conflict: true, decision: "changes" }, "error", "harness.board.pr.closed"],
  ["conflict", { state: "open", checks: "fail", conflict: true, decision: "changes" }, "error", "harness.board.pr.conflict"],
  ["checks fail", { state: "open", checks: "fail", conflict: false, decision: "changes" }, "error", "harness.board.pr.failed"],
  ["checks pending", { state: "open", checks: "pending", conflict: false, decision: "approved" }, "warning", "harness.board.pr.pending"],
  ["decision changes", { state: "open", checks: "pass", conflict: false, decision: "changes" }, "warning", "harness.board.pr.changes"],
  ["decision approved", { state: "open", checks: "pass", conflict: false, decision: "approved" }, "success", "harness.board.pr.approved"],
  ["any other", { checks: "none", conflict: false }, "primary", "harness.board.pr.open"],
  ["no reading", undefined, "primary", "harness.board.pr.open"],
];

describe("the tone of a pull request", () => {
  for (const [name, brief, color, key] of rows) {
    it(`gives ${name} with its colour and text`, () => {
      expect(pullRequestTone(42, brief)).toEqual({ color, key, params: { n: 42 } });
    });
  }
});

describe("the addresses of a pull request", () => {
  it("links an https address on the host of the pull request only", () => {
    expect(safePullRequestLink("https://github.com/o/r/pull/42", "github.com")).toBe(
      "https://github.com/o/r/pull/42"
    );
    expect(safePullRequestLink("https://evil.example/o/r/pull/42", "github.com")).toBeUndefined();
    expect(safePullRequestLink("http://github.com/o/r/pull/42", "github.com")).toBeUndefined();
    expect(safePullRequestLink("javascript:alert(1)", "github.com")).toBeUndefined();
    expect(safePullRequestLink("not a url", "github.com")).toBeUndefined();
  });

  it("links any https address of a failed check", () => {
    expect(safeCheckLink("https://github.com/o/r/actions/runs/1/job/7")).toBe(
      "https://github.com/o/r/actions/runs/1/job/7"
    );
    expect(safeCheckLink("http://github.com/o/r/actions/runs/1/job/7")).toBeUndefined();
    expect(safeCheckLink(undefined)).toBeUndefined();
  });
});
