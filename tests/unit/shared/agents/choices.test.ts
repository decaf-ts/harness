import { describe, expect, it } from "vitest";
import {
  DEFAULT_AGENTS_SETTINGS,
  effectiveAgentsChoices,
  storedAgentsChoice,
  type AgentsSettingChoice,
} from "../../../../src/shared/agents";

const TEMPLATES = [
  "leadInstructions",
  "workerInstructions",
  "reviewerInstructions",
] as const satisfies readonly AgentsSettingChoice[];

describe("storedAgentsChoice and effectiveAgentsChoices for a template", () => {
  it.each(TEMPLATES)("%s stores nothing for a blank text or its default", (field) => {
    const fallback = DEFAULT_AGENTS_SETTINGS[field];
    expect(storedAgentsChoice(field, "")).toBe("");
    expect(storedAgentsChoice(field, "   \n\t ")).toBe("");
    expect(storedAgentsChoice(field, fallback)).toBe("");
    expect(storedAgentsChoice(field, `  ${fallback}  `)).toBe("");
    expect(storedAgentsChoice(field, `\n${fallback}\n`)).toBe("");
    // Any other text is stored as it came.
    expect(storedAgentsChoice(field, "Custom instructions.")).toBe("Custom instructions.");
    expect(storedAgentsChoice(field, "  Custom instructions.  ")).toBe("  Custom instructions.  ");
  });

  it.each(TEMPLATES)("%s answers its default when absent or blank, and the stored text otherwise", (field) => {
    const fallback = DEFAULT_AGENTS_SETTINGS[field];
    expect(effectiveAgentsChoices({})[field]).toBe(fallback);
    expect(effectiveAgentsChoices({ [field]: "" })[field]).toBe(fallback);
    expect(effectiveAgentsChoices({ [field]: "   " })[field]).toBe(fallback);
    expect(effectiveAgentsChoices({ [field]: "x".repeat(20_001) })[field]).toBe(fallback);
    expect(effectiveAgentsChoices({ [field]: "Custom instructions." })[field]).toBe("Custom instructions.");
    expect(effectiveAgentsChoices({ [field]: fallback })[field]).toBe(fallback);
  });

  it("keeps the other choices as they were", () => {
    expect(storedAgentsChoice("worktrees", false)).toBe(false);
    expect(storedAgentsChoice("protectedBranches", "main")).toBe("main");
    expect(effectiveAgentsChoices({ worktrees: false, talk: "team", protectedBranches: "main" })).toMatchObject({
      worktrees: false,
      talk: "team",
      protectedBranches: "main",
    });
  });
});
