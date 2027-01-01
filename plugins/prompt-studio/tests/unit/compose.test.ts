import { describe, expect, it } from "vitest";
import { validateParams } from "../../src/shared/params.js";
import { buildRunRequest, sendableParams } from "../../src/backend/services/compose.js";

const signal = new AbortController().signal;

describe("Prompt Studio sendable parameters", () => {
  it("leaves a temperature above the protocol maximum out instead of sending another value", () => {
    expect(sendableParams({ temperature: 1.5 }, undefined, undefined, 1)).toEqual({});
    expect(sendableParams({ temperature: 1 }, undefined, undefined, 1)).toEqual({
      temperature: 1,
    });
    expect(sendableParams({ temperature: 1.5 }, undefined, undefined, 2)).toEqual({
      temperature: 1.5,
    });
    const request = buildRunRequest(
      "claude",
      [{ role: "user", text: "hello" }],
      { temperature: 1.5, maxTokens: 20 },
      ["responseFormat", "webSearch"],
      signal,
      1
    );
    expect(request["temperature"]).toBeUndefined();
    expect(request["maxTokens"]).toBe(20);
  });
});

describe("Prompt Studio parameter validation", () => {
  it("refuses a new temperature above the protocol maximum and keeps a stored one unchanged", () => {
    expect(() => validateParams({ temperature: 1.5 }, { maxTemperature: 1 })).toThrow(
      /temperature/
    );
    expect(
      validateParams({ temperature: 1.5 }, { maxTemperature: 1, stored: { temperature: 1.5 } })
    ).toEqual({ temperature: 1.5 });
    expect(() =>
      validateParams(
        { temperature: 1.8 },
        { maxTemperature: 1, stored: { temperature: 1.5 } }
      )
    ).toThrow(/temperature/);
  });

  it("refuses a new reasoning effort the model does not offer and keeps a stored one unchanged", () => {
    expect(() =>
      validateParams({ reasoningEffort: "banana" }, { efforts: ["low", "high"] })
    ).toThrow(/reasoningEffort/);
    expect(() => validateParams({ reasoningEffort: "high" }, { efforts: [] })).toThrow(
      /reasoningEffort/
    );
    expect(
      validateParams(
        { reasoningEffort: "high" },
        { efforts: [], stored: { reasoningEffort: "high" } }
      )
    ).toEqual({ reasoningEffort: "high" });
    expect(() =>
      validateParams(
        { reasoningEffort: "low" },
        { efforts: [], stored: { reasoningEffort: "high" } }
      )
    ).toThrow(/reasoningEffort/);
  });
});
