import "reflect-metadata";
import { describe, expect, it } from "vitest";
import {
  REVIEW_DENIED_TEXT,
  reviewVerdict,
} from "../../../../src/backend/core/task/reviewGuard";

function shell(command: string, extra: Record<string, unknown> = {}) {
  return reviewVerdict("shell", {
    argv: command.split(" "),
    ...extra,
  });
}

describe("reviewVerdict", () => {
  const allowed: string[] = [
    "git diff abc -- src/a.ts",
    "git log -5",
    "rg word src",
  ];

  it.each(allowed)("allows %s", (command) => {
    expect(shell(command)).toBe("allow");
  });

  const denied: Array<[string, Record<string, unknown>?]> = [
    ["git diff --output=x"],
    ["git diff --outp=x"],
    ["git -c core.pager=x diff"],
    ["git diff; rm x"],
    ["git diff > x"],
    ["cat $(x)"],
    ["git push"],
    ["npm test"],
    ["/tmp/git diff"],
    ["git diff", { sandbox_permissions: "workspace-write" }],
  ];

  it.each(denied)("denies %s with the text", (command, extra) => {
    expect(shell(command, extra)).toEqual({ deny: REVIEW_DENIED_TEXT });
  });

  it("allows the reading tools", () => {
    for (const name of [
      "fs_read",
      "fs_list",
      "fs_meta",
      "glob",
      "grep",
      "lsp",
      "skill",
      "todo_read",
      "spill",
    ]) {
      expect(reviewVerdict(name, {}), name).toBe("allow");
    }
  });

  it("denies every tool that writes", () => {
    for (const name of [
      "fs_write",
      "fs_edit",
      "str_replace",
      "apply_patch",
      "bash_persistent",
      "pty",
      "job_create",
      "task_plan",
      "team_tasks",
      "subagent_spawn",
      "exit_plan_mode",
    ]) {
      expect(reviewVerdict(name, {}), name).toEqual({
        deny: REVIEW_DENIED_TEXT,
      });
    }
  });
});
