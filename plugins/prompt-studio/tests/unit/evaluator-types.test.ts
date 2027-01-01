import { describe, expect, it } from "vitest";
import {
  evaluateBoolean,
  evaluateCost,
  evaluateFormat,
  evaluateJson,
  evaluateLength,
  evaluateNumber,
  evaluateText,
  evaluateTime,
} from "../../src/backend/services/evaluator-types.js";

describe("Prompt Studio evaluator types", () => {
  it("[C20] a time check without duration and a cost check with unknown price answer error, never failed", () => {
    const time = evaluateTime(
      { max: { op: "<", value: 2 }, unit: "s" },
      undefined
    );
    expect(time.status).toBe("error");
    expect(time.reason).toMatch(/duration/);
    const cost = evaluateCost(
      { max: { op: "<=", value: 0.01 }, currency: "USD" },
      { priceKnown: false }
    );
    expect(cost.status).toBe("error");
    expect(cost.reason).toMatch(/price/);
  });

  it("[C23] a text check applies mode, case and negate to the whole output", () => {
    const negated = evaluateText(
      { negate: true, mode: "contains", caseSensitive: true, text: "—" },
      "hello — world"
    );
    expect(negated.status).toBe("failed");
    const exact = evaluateText(
      { negate: false, mode: "equals", caseSensitive: true, text: "SPAM" },
      "spam"
    );
    expect(exact.status).toBe("failed");
    expect(
      evaluateText(
        { negate: false, mode: "contains", caseSensitive: true, text: "world" },
        "hello world"
      ).status
    ).toBe("passed");
    expect(
      evaluateText(
        { negate: false, mode: "equals", caseSensitive: true, text: "SPAM" },
        "SPAM"
      ).status
    ).toBe("passed");
    expect(
      evaluateText(
        { negate: false, mode: "startsWith", caseSensitive: false, text: "HELLO" },
        "hello world"
      ).status
    ).toBe("passed");
    expect(
      evaluateText(
        { negate: false, mode: "endsWith", caseSensitive: true, text: "world" },
        "hello world"
      ).status
    ).toBe("passed");
    expect(
      evaluateText(
        { negate: true, mode: "contains", caseSensitive: true, text: "—" },
        "plain output"
      ).status
    ).toBe("passed");
  });

  it("[C24] a length check compares each bound in its own unit", () => {
    const mixed = evaluateLength(
      {
        min: { op: ">", value: 5, unit: "chars" },
        max: { op: "<", value: 7, unit: "words" },
      },
      "hello world"
    );
    expect(mixed.status).toBe("passed");
    expect(
      evaluateLength({ exact: { value: 2, unit: "words" } }, "hello world").status
    ).toBe("passed");
    expect(
      evaluateLength({ exact: { value: 3, unit: "tokens" } }, "hello world").status
    ).toBe("passed");
    expect(
      evaluateLength(
        { min: { op: ">", value: 11, unit: "chars" } },
        "hello world"
      ).status
    ).toBe("failed");
    expect(
      evaluateLength(
        { max: { op: "<=", value: 11, unit: "chars" } },
        "hello world"
      ).status
    ).toBe("passed");
  });

  it("[C25] a number check requires one number with a dot decimal mark, then applies its bounds", () => {
    expect(
      evaluateNumber(
        {
          min: { op: ">=", value: 3.14 },
          max: { op: "<", value: 99 },
        },
        "3.2"
      ).status
    ).toBe("passed");
    const about = evaluateNumber({ min: { op: ">", value: 1 } }, "about 4");
    expect(about.status).toBe("failed");
    expect(about.reason).toContain("not a number");
    const comma = evaluateNumber({ min: { op: ">", value: 1 } }, "3,2");
    expect(comma.status).toBe("failed");
    expect(comma.reason).toContain("not a number");
    expect(evaluateNumber({ value: 3.2 }, " 3.2 ").status).toBe("passed");
  });

  it("[C28] a boolean check accepts true or false ignoring case and compares the expected value", () => {
    expect(evaluateBoolean({}, "True").status).toBe("passed");
    expect(evaluateBoolean({}, "true.").status).toBe("failed");
    expect(evaluateBoolean({ expected: true }, "false").status).toBe("failed");
    expect(evaluateBoolean({ expected: true }, "TRUE").status).toBe("passed");
  });

  it("[C29] a JSON check passes only when the whole trimmed output parses with the chosen root type", () => {
    const object = '{"a":1}';
    expect(evaluateJson({ rootType: "object" }, object).status).toBe("passed");
    expect(evaluateJson({ rootType: "any" }, object).status).toBe("passed");
    expect(
      evaluateJson({ rootType: "object" }, "```json\n{\"a\":1}\n```").status
    ).toBe("failed");
    expect(evaluateJson({ rootType: "array" }, object).status).toBe("failed");
    expect(evaluateJson({ rootType: "array" }, "[1,2]").status).toBe("passed");
  });

  it("[C30] a format check passes only when the whole trimmed output is valid in the chosen format", () => {
    expect(evaluateFormat({ format: "yaml" }, "name: Ada\nitems:\n  - 1\n").status).toBe(
      "passed"
    );
    expect(evaluateFormat({ format: "yaml" }, "name: [1, 2").status).toBe("failed");
    expect(evaluateFormat({ format: "xml" }, "<root><child>ok</child></root>").status).toBe(
      "passed"
    );
    expect(evaluateFormat({ format: "xml" }, "<root><child></root>").status).toBe(
      "failed"
    );
    expect(evaluateFormat({ format: "email" }, "ada@example.com").status).toBe(
      "passed"
    );
    expect(evaluateFormat({ format: "email" }, "not an email").status).toBe(
      "failed"
    );
    expect(
      evaluateFormat({ format: "url" }, "https://example.com/path").status
    ).toBe("passed");
    expect(evaluateFormat({ format: "url" }, "ftp://example.com").status).toBe(
      "failed"
    );
    expect(
      evaluateFormat(
        { format: "uuid" },
        "123e4567-e89b-12d3-a456-426614174000"
      ).status
    ).toBe("passed");
    expect(evaluateFormat({ format: "uuid" }, "not-a-uuid").status).toBe(
      "failed"
    );
    expect(evaluateFormat({ format: "date" }, "2026-02-28").status).toBe(
      "passed"
    );
    expect(evaluateFormat({ format: "date" }, "2026-02-30").status).toBe(
      "failed"
    );
  });

  it("[C31] a time check compares the stored duration in ms or s", () => {
    expect(
      evaluateTime({ max: { op: "<", value: 2 }, unit: "s" }, 1200).status
    ).toBe("passed");
    expect(
      evaluateTime({ max: { op: "<", value: 2000 }, unit: "ms" }, 1200).status
    ).toBe("passed");
    expect(
      evaluateTime({ max: { op: "<", value: 2 }, unit: "s" }, 2500).status
    ).toBe("failed");
    expect(
      evaluateTime({ max: { op: "<", value: 2 }, unit: "s" }, undefined).status
    ).toBe("error");
  });

  it("[C32] a cost check compares the stored cost in the evaluator's currency, never converting", () => {
    expect(
      evaluateCost(
        { max: { op: "<=", value: 0.01 }, currency: "USD" },
        { priceKnown: true, cost: 0.004, currency: "USD" }
      ).status
    ).toBe("passed");
    const other = evaluateCost(
      { max: { op: "<=", value: 0.01 }, currency: "USD" },
      { priceKnown: true, cost: 0.004, currency: "EUR" }
    );
    expect(other.status).toBe("error");
    expect(other.reason).toMatch(/EUR/);
    expect(
      evaluateCost(
        { max: { op: "<=", value: 0.01 }, currency: "USD" },
        { priceKnown: false }
      ).status
    ).toBe("error");
    expect(
      evaluateCost(
        { max: { op: "<=", value: 0.01 }, currency: "USD" },
        { priceKnown: true, cost: 0.02, currency: "USD" }
      ).status
    ).toBe("failed");
  });
});
