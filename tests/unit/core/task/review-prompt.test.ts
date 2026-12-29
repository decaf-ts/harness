import "reflect-metadata";
import { describe, expect, it } from "vitest";
import { reviewPrompt } from "../../../../src/backend/core/task/review";

function task(acceptance: string[] = ["the tests pass"]) {
  return {
    id: "task-1",
    title: "Fix the login",
    description: "The login fails on an empty password.",
    acceptance,
  } as any;
}

function patchOf(bytes: number, line = "a"): string {
  return line.repeat(bytes);
}

describe("reviewPrompt", () => {
  it("a small change goes whole", () => {
    const patch = "diff --git a/src/a.ts b/src/a.ts\n+const x = 1;";
    const text = reviewPrompt({
      task: task(),
      report: "Did it.\nSTATUS: DONE",
      checks: [{ name: "types", result: "pass", seconds: 2, tail: "ok" }],
      change: { patch, stat: "1 file", files: ["src/a.ts"], empty: false, bytes: patch.length },
      since: "abc123",
      round: 1,
    });
    expect(text).toContain("```diff");
    expect(text).toContain(patch);
    expect(text).toContain("the tests pass");
    expect(text).toContain("VERDICT: APPROVE");
  });

  it("one byte more than 64 KiB goes as a list", () => {
    const patch = patchOf(64 * 1024 + 1);
    const text = reviewPrompt({
      task: task(),
      report: "Did it.",
      checks: [],
      change: {
        patch,
        stat: "1 file changed",
        files: ["src/a.ts"],
        empty: false,
        bytes: 64 * 1024 + 1,
      },
      since: "abc123",
      round: 1,
    });
    expect(text).not.toContain("```diff");
    expect(text).not.toContain(patch);
    expect(text).toContain(
      "The change is too large to include. Read it with: git diff abc123 -- <file>"
    );
    expect(text).toContain("1 file changed");
    expect(text).toContain("- src/a.ts");
  });

  it("exactly 64 KiB goes whole", () => {
    const patch = patchOf(64 * 1024);
    const text = reviewPrompt({
      task: task(),
      report: "Did it.",
      checks: [],
      change: {
        patch,
        stat: "1 file changed",
        files: ["src/a.ts"],
        empty: false,
        bytes: 64 * 1024,
      },
      since: "abc123",
      round: 1,
    });
    expect(text).toContain("```diff");
    expect(text).toContain(patch);
    expect(text).not.toContain("The change is too large to include.");
  });

  it("a fence inside the patch does not end the block", () => {
    const patch = "diff\n```ts\nconst x = 1;\n```\n";
    const text = reviewPrompt({
      task: task(),
      report: "Did it.",
      checks: [],
      change: { patch, stat: "", files: [], empty: false, bytes: patch.length },
      since: "abc",
      round: 1,
    });
    expect(text).toContain("````diff\n" + patch + "\n````");
  });

  it("the criteria of the team come after the ones of the task", () => {
    const text = reviewPrompt({
      task: task(),
      teamCriteria: "No file of the vendor folder changes.",
      report: "Did it.",
      checks: [],
      change: { patch: "+a", stat: "", files: ["a"], empty: false, bytes: 2 },
      since: "abc",
      round: 1,
    });
    const own = text.indexOf("the tests pass");
    const teamHeading = text.indexOf("Criteria of the team, for every task:");
    const team = text.indexOf("No file of the vendor folder changes.");
    expect(own).toBeGreaterThanOrEqual(0);
    expect(teamHeading).toBeGreaterThan(own);
    expect(team).toBeGreaterThan(teamHeading);
  });

  it("no heading with none", () => {
    const text = reviewPrompt({
      task: task(),
      report: "Did it.",
      checks: [],
      change: { patch: "+a", stat: "", files: ["a"], empty: false, bytes: 2 },
      since: "abc",
      round: 1,
    });
    expect(text).not.toContain("Criteria of the team");
  });

  it("cuts a long report to its last 20,000 characters", () => {
    const report = `${"x".repeat(25_000)}THE_END`;
    const text = reviewPrompt({
      task: task(),
      report,
      checks: [],
      change: { patch: "+a", stat: "", files: ["a"], empty: false, bytes: 2 },
      since: "abc",
      round: 1,
    });
    expect(text).toContain("The report was cut: this is its end.");
    expect(text).toContain("THE_END");
    expect(text).not.toContain("x".repeat(25_000));
  });
});
