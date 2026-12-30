/**
 * @module harness/tests/unit/shared/agent-calls.test
 * @summary The shared rule that finds `@agent:<call name>` calls in text.
 */
import { describe, expect, it } from "vitest";
import { scanAgentCalls } from "../../../src/shared/agents";

describe("agent call mentions", () => {
  it("finds a call in parentheses, quotes, bold and before an apostrophe", () => {
    const text = `Ask (@agent:reviewer), "@agent:reviewer", **@agent:reviewer** and @agent:reviewer's notes`;
    expect(scanAgentCalls(text).map((call) => [call.callName, call.raw, call.start, call.end])).toEqual([
      ["reviewer", "@agent:reviewer", 5, 20],
      ["reviewer", "@agent:reviewer", 24, 39],
      ["reviewer", "@agent:reviewer", 44, 59],
      ["reviewer", "@agent:reviewer", 66, 81],
    ]);
  });

  it("reads the call name and leaves a pasted marker plain", () => {
    const text = "Ask @agent:review-two and @\u2060agent:reviewer and email@agent:reviewer";
    expect(scanAgentCalls(text).map((call) => [call.callName, call.raw])).toEqual([
      ["review-two", "@agent:review-two"],
      ["reviewer", "@agent:reviewer"],
    ]);
  });
});
