/**
 * @module harness-agents/ui/helpers/spec
 * @summary The rule choice helpers: toggling keeps only what differs from the default across Global flag changes and sizes count the active texts.
 */
import {
  AGENT_ASK_USER_RULE_ID,
  isAgentRuleActive,
  resolveAgentRules,
  type AgentRuleSnapshot,
} from "@decaf-ts/harness/shared";
import { describe, expect, it } from "vitest";
import { chosenRulesSize, toggleAgentRule } from "./rules";

const rule = (overrides: Partial<AgentRuleSnapshot> = {}): AgentRuleSnapshot => ({
  id: "r1",
  name: "Rule",
  text: "Rule text.",
  on: true,
  global: false,
  ...overrides,
});

describe("toggleAgentRule", () => {
  it("keeps a tick across Global flag changes without leaving the id in both lists", () => {
    // Global rule R: unticked stores the refusal.
    let choice = toggleAgentRule(undefined, rule({ global: true }), false);
    expect(choice).toEqual({ declined: ["r1"], selected: [] });
    // R becomes not Global: the refusal no longer applies and selecting stores the choice only there.
    choice = toggleAgentRule(choice, rule({ global: false }), true);
    expect(choice).toEqual({ declined: [], selected: ["r1"] });
    // R becomes Global again: the tick still holds and the id is not refused.
    const globalAgain = rule({ global: true });
    expect(isAgentRuleActive(globalAgain, choice)).toBe(true);
    expect(resolveAgentRules([globalAgain], choice)).toEqual(["Rule text."]);
    // Ticking it again while Global leaves nothing stored, never a Global id in selected.
    expect(toggleAgentRule(choice, globalAgain, true)).toEqual({ declined: [], selected: [] });
  });

  it("drops a stale Global id from selected when a Global rule is ticked again", () => {
    const choice = { declined: ["r1"], selected: ["r1", "n2"] };
    expect(toggleAgentRule(choice, rule({ global: true }), true)).toEqual({
      declined: [],
      selected: ["n2"],
    });
  });

  it("counts an id present in both lists as neither (the default)", () => {
    const both = { declined: ["r1"], selected: ["r1"] };
    expect(resolveAgentRules([rule({ global: true })], both)).toEqual(["Rule text."]);
    expect(resolveAgentRules([rule({ global: false })], both)).toEqual([]);
  });

  it("sizes the rules active for the agent", () => {
    const rules = [
      rule({ id: "g", text: "Global text.", global: true }),
      rule({ id: "n", text: "Named text.", global: false }),
      rule({ id: AGENT_ASK_USER_RULE_ID, text: "Ask text.", global: true }),
    ];
    expect(
      chosenRulesSize(rules, { declined: ["g", AGENT_ASK_USER_RULE_ID], selected: ["n"] }).chars
    ).toBe("Named text.".length);
  });
});
