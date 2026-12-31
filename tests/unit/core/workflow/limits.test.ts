import "reflect-metadata";
import {
  DEFAULT_RETRIES,
  DEFAULT_RETRY_SECONDS,
  WORKFLOW_LIMIT_RANGES,
  limitProblems,
  limitsOf,
  parseLimitNumber,
} from "../../../../src/backend/core/workflow/limits";
import { validateWorkflowDocument } from "../../../../src/backend/core/workflow/validation";
import type { WorkflowBlock } from "../../../../src/backend/core/workflow/types";
import { describe, expect, it } from "vitest";

function block(
  kind: WorkflowBlock["kind"],
  config: Record<string, unknown> = {}
): WorkflowBlock {
  return { id: "b", kind, config };
}

function fields(entry: WorkflowBlock): string[] {
  return limitProblems(entry).map((problem) => problem.field);
}

describe("workflow limits", () => {
  it("reads numbers written as text", () => {
    expect(parseLimitNumber("2,000")).toBe(2000);
    expect(parseLimitNumber("$0.05")).toBe(0.05);
    expect(parseLimitNumber("0.05")).toBe(0.05);
    expect(parseLimitNumber(5)).toBe(5);
    expect(parseLimitNumber("two")).toBeUndefined();
    expect(parseLimitNumber("")).toBeUndefined();
    expect(limitsOf(block("llm", { maxOutputTokens: "2,000", cap: "$0.05" }))).toMatchObject({
      maxOutputTokens: 2000,
      capUsd: 0.05,
    });
  });

  it("applies the defaults when a limit is absent", () => {
    const limits = limitsOf(block("llm"));
    expect(limits.retries).toBe(DEFAULT_RETRIES);
    expect(limits.retrySeconds).toBe(DEFAULT_RETRY_SECONDS);
    expect(limits.minutes).toBeUndefined();
    expect(limits.maxOutputTokens).toBeUndefined();
    expect(limits.capUsd).toBeUndefined();
    expect(limits.exit).toBeUndefined();
  });

  it("accepts every limit at both ends of its range", () => {
    const { timeoutMinutes, retries, retrySeconds, maxOutputTokens, capUsd, exit } =
      WORKFLOW_LIMIT_RANGES;
    for (const value of [timeoutMinutes.min, timeoutMinutes.max]) {
      expect(fields(block("llm", { timeoutMinutes: value }))).not.toContain("timeoutMinutes");
      expect(fields(block("command", { timeoutMinutes: value }))).not.toContain("timeoutMinutes");
    }
    for (const value of [retries.min, retries.max]) {
      expect(fields(block("agent", { retries: value }))).not.toContain("retries");
      expect(fields(block("command", { retries: value }))).not.toContain("retries");
    }
    for (const value of [retrySeconds.min, retrySeconds.max]) {
      expect(fields(block("llm", { retrySeconds: value }))).not.toContain("retrySeconds");
    }
    for (const value of [maxOutputTokens.min, maxOutputTokens.max]) {
      expect(fields(block("agent", { maxOutputTokens: value }))).not.toContain("maxOutputTokens");
    }
    for (const value of [capUsd.min, capUsd.max]) {
      expect(fields(block("llm", { cap: value }))).not.toContain("cap");
    }
    const shortest = "x".repeat(exit.min);
    const longest = "x".repeat(exit.max);
    expect(fields(block("command", { exit: shortest }))).not.toContain("exit");
    expect(fields(block("agent", { exit: longest }))).not.toContain("exit");
  });

  it("rejects every limit outside its range", () => {
    const { timeoutMinutes, retries, retrySeconds, maxOutputTokens, capUsd, exit } =
      WORKFLOW_LIMIT_RANGES;
    expect(fields(block("llm", { timeoutMinutes: timeoutMinutes.min - 1 }))).toEqual([
      "timeoutMinutes",
    ]);
    expect(fields(block("command", { timeoutMinutes: timeoutMinutes.max + 1 }))).toEqual([
      "timeoutMinutes",
    ]);
    expect(fields(block("llm", { retries: retries.min - 1 }))).toEqual(["retries"]);
    expect(fields(block("agent", { retries: retries.max + 1 }))).toEqual(["retries"]);
    expect(fields(block("command", { retrySeconds: retrySeconds.min - 1 }))).toEqual([
      "retrySeconds",
    ]);
    expect(fields(block("llm", { retrySeconds: retrySeconds.max + 1 }))).toEqual([
      "retrySeconds",
    ]);
    expect(fields(block("llm", { maxOutputTokens: maxOutputTokens.min - 1 }))).toEqual([
      "maxOutputTokens",
    ]);
    expect(fields(block("agent", { maxOutputTokens: maxOutputTokens.max + 1 }))).toEqual([
      "maxOutputTokens",
    ]);
    expect(fields(block("llm", { cap: capUsd.min - 0.00001 }))).toEqual(["cap"]);
    expect(fields(block("agent", { cap: capUsd.max + 1 }))).toEqual(["cap"]);
    expect(fields(block("command", { exit: "" }))).toEqual([]);
    expect(fields(block("command", { exit: "x".repeat(exit.max + 1) }))).toEqual(["exit"]);
    expect(fields(block("llm", { retries: "many" }))).toEqual(["retries"]);
  });

  it("only applies the limits of a kind", () => {
    expect(fields(block("command", { maxOutputTokens: 0, cap: -1 }))).toEqual([]);
    expect(fields(block("branch", { retries: 99, timeoutMinutes: 0 }))).toEqual([]);
    expect(fields(block("notify", { exit: 5 }))).toEqual([]);
    expect(fields(block("agent", { maxOutputTokens: 0, cap: 0 }))).toEqual([
      "maxOutputTokens",
      "cap",
    ]);
  });

  it("reports limits.capUsd on the document and limits.<field> on the block", () => {
    const result = validateWorkflowDocument({
      nodes: [
        { id: "trigger", kind: "trigger" },
        { id: "llm", kind: "llm", prompt: "x", config: { retries: 9 } },
        { id: "notify", kind: "notify", message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "llm" },
        { from: "llm", to: "notify" },
      ],
      entry: "trigger",
      capUsd: 0,
    });
    expect(result.valid).toBe(false);
    const issue = result.issues.find((entry) => entry.code === "limits.retries");
    expect(issue?.nodeId).toBe("llm");
    expect(result.issues.map((entry) => entry.code)).toContain("limits.capUsd");
  });
});
