import "reflect-metadata";
import {
  budgetReachedText,
  budgetText,
} from "../../../../src/backend/core/task/budget";
import { describe, expect, it } from "vitest";

describe("budget texts (unit)", () => {
  it("names the cap and its numbers", () => {
    expect(
      budgetText({
        cap: "task",
        name: "Login",
        spent: 1.2,
        limit: 1,
        unit: "money",
        currency: "USD",
        priceUnknown: false,
        ask: false,
      })
    ).toBe('task "Login" reached 1.2 of 1 USD');
    expect(
      budgetText({
        cap: "company",
        spent: 120000,
        limit: 100000,
        unit: "tokens",
        priceUnknown: false,
        ask: false,
      })
    ).toBe("company reached 120000 of 100000 tokens");
    expect(
      budgetText({
        cap: "project",
        name: "proj-1",
        spent: 0.30000000000000004,
        limit: 0.3,
        unit: "money",
        currency: "USD",
        priceUnknown: false,
        ask: false,
      })
    ).toBe('project "proj-1" reached 0.3 of 0.3 USD');
    expect(
      budgetText({
        cap: "provider",
        name: "mock",
        spent: 5,
        limit: 5,
        unit: "money",
        priceUnknown: false,
        ask: false,
      })
    ).toBe('provider "mock" reached 5 of 5 USD');
  });

  it("the refused text says how to go on", () => {
    expect(
      budgetReachedText({
        cap: "task",
        name: "Login",
        spent: 1.2,
        limit: 1,
        unit: "money",
        currency: "USD",
        priceUnknown: false,
        ask: false,
      })
    ).toBe(
      'Budget reached: task "Login" reached 1.2 of 1 USD. Raise it in the settings, or in the card of the task, and send again.'
    );
  });
});
