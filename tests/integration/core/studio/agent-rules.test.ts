import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import { AgentRulesService } from "../../../../src/backend/core/agent/AgentRulesService";
import { AgentProfile, AgentProfileVersion } from "../../../../src/backend/core/studio/models";
import { ModelService } from "@decaf-ts/core";
import type { LlmRequest } from "../../../../src/backend/core/llm/LlmService";
import {
  AGENT_ASK_USER_RULE_ID,
  AGENT_ASK_USER_RULE_TEXT,
  type AgentRuleSnapshot,
} from "../../../../src/shared/agents";
import {
  bootStudioWorkflowUnit,
  stubCost,
  type StudioWorkflowUnit,
} from "../workflow/support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

void AgentRulesService;

const RULES: AgentRuleSnapshot[] = [
  { id: AGENT_ASK_USER_RULE_ID, name: "Ask", text: AGENT_ASK_USER_RULE_TEXT, on: true, global: true, builtin: true },
  { id: "global", name: "Global", text: "Always answer in English.", on: true, global: true },
  { id: "mine", name: "Mine", text: "Mention the changed files.", on: true, global: false },
];

describe("agent rules in the profile, versions, test bench and workflow", () => {
  let unit: StudioWorkflowUnit;
  let seen: LlmRequest[];

  const llm = () => ({
    provider: "deepseek",
    modelName: "deepseek-chat",
    stream: vi.fn(async (request: LlmRequest, onChunk: any) => {
      seen.push(request);
      onChunk({ type: "text-delta", text: "ok" });
      return {
        message: { id: "m", role: "assistant", content: "ok" },
        usage: { inputTokens: 1, outputTokens: 1, totalTokens: 2 },
        finishReason: "stop",
        logprobs: [],
      };
    }),
  });

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("agent-rules");
    seen = [];
    Service.get<AgentRulesService>("harness-agent-rules").configure(RULES);
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("keeps the choice in create, update, publish, restore and versions, and reads an old row or version as defaults", async () => {
    const created = await unit.agents.create({
      name: "Reviewer",
      persona: "You review.",
      rules: { declined: ["global"], selected: ["mine", "deleted-id"] },
    });
    expect(created.rules).toEqual({ declined: ["global"], selected: ["mine", "deleted-id"] });
    const v1 = await unit.agents.publish(created.id);
    expect(v1.snapshot.rules).toEqual({ declined: ["global"], selected: ["mine", "deleted-id"] });
    expect(v1.snapshot.rules).not.toHaveProperty("text");

    await unit.agents.update(created.id, { rules: { declined: [], selected: ["mine"] } });
    const v2 = await unit.agents.publish(created.id);
    expect(v2.snapshot.rules).toEqual({ declined: [], selected: ["mine"] });
    // The difference between the versions sees the choice.
    expect(v1.snapshot.rules).not.toEqual(v2.snapshot.rules);

    const restored = await unit.agents.restore(created.id, 1);
    expect(restored.rules).toEqual({ declined: ["global"], selected: ["mine", "deleted-id"] });
    const runtime = await unit.agents.runtimeOf(created.id, 1);
    expect(runtime.rules).toEqual({ declined: ["global"], selected: ["mine", "deleted-id"] });
    // The text in force is the live one, never the one of the time of the version.
    Service.get<AgentRulesService>("harness-agent-rules").configure(
      RULES.map((rule) => (rule.id === "mine" ? { ...rule, text: "Mention the files that changed." } : rule))
    );
    const later = await unit.agents.runtimeOf(created.id, 1);
    expect(later.rules).toEqual({ declined: ["global"], selected: ["mine", "deleted-id"] });

    // An older row with no rules field reads the defaults.
    const profiles = ModelService.forModel<AgentProfile, ModelService<AgentProfile>>(AgentProfile);
    const now = Date.now();
    await profiles.create(new AgentProfile({ id: "old-row", name: "Old", persona: "Old.", model: "", tools: [], revision: 0, createdAt: now, updatedAt: now }));
    const oldView = await unit.agents.getStored("old-row");
    expect(oldView.rules).toEqual({ declined: [], selected: [] });
    // An older version snapshot with no rules field reads the defaults.
    const versions = ModelService.forModel<AgentProfileVersion, ModelService<AgentProfileVersion>>(AgentProfileVersion);
    await versions.create(
      new AgentProfileVersion({
        id: "old-row:v1",
        agentProfileId: "old-row",
        revision: 1,
        contentHash: "hash",
        snapshot: { name: "Old", persona: "Old.", model: "", tools: [] } as never,
        createdAt: now,
      })
    );
    expect((await unit.agents.getVersion("old-row", 1)).snapshot.rules).toEqual({ declined: [], selected: [] });
    expect((await unit.agents.runtimeOf("old-row", 1)).rules).toEqual({ declined: [], selected: [] });
  });

  it("keeps only what differs from the default when a rule id repeats in both lists", async () => {
    const created = await unit.agents.create({
      name: "Reviewer",
      persona: "You review.",
      rules: { declined: ["mine"], selected: ["mine", "other"] },
    });
    expect(created.rules).toEqual({ declined: [], selected: ["other"] });
    const updated = await unit.agents.update(created.id, {
      rules: { declined: ["x"], selected: ["x"] },
    });
    expect(updated.rules).toEqual({ declined: [], selected: [] });
  });

  it("refuses a malformed rule choice", async () => {
    const created = await unit.agents.create({ name: "Reviewer", persona: "You review." });
    for (const rules of ["x", [], { declined: "a" }, { selected: [1] }, { unknown: [] }]) {
      await expect(
        unit.agents.update(created.id, { rules: rules as never })
      ).rejects.toMatchObject({ code: 400 });
    }
    await expect(
      unit.agents.create({ name: "Other", persona: "You review.", rules: { selected: "x" } as never })
    ).rejects.toMatchObject({ code: 400 });
  });

  it("adds the draft's rules to the test bench prompt through the core owner", async () => {
    const created = await unit.agents.create({
      name: "Reviewer",
      persona: "You review.",
      rules: { declined: ["global"], selected: ["mine"] },
    });
    await unit.agents.testBench(created.id, { input: "hello" }, { llm: llm() as never, cost: stubCost() as never });
    const system = seen[0]?.system ?? "";
    expect(system).toContain("You review.");
    expect(system).toContain("Mention the changed files.");
    expect(system).not.toContain("Always answer in English.");
    // No tool is offered in the test bench, so the question rule stays out.
    expect(system).not.toContain(AGENT_ASK_USER_RULE_TEXT);
  });

  it("adds the agent's rules to the prompt of a workflow agent node", async () => {
    const created = await unit.agents.create({
      name: "Reviewer",
      persona: "You review.",
      rules: { declined: [], selected: ["mine"] },
    });
    const selection = await (unit.workflows as any).agentsOf({
      document: { nodes: [{ id: "n1", kind: "agent", agentId: created.id }] },
      state: { results: {} },
    });
    const system: string = selection[created.id].systemPrompt;
    expect(system).toContain("Always answer in English.");
    expect(system).toContain("Mention the changed files.");
    expect(system).not.toContain(AGENT_ASK_USER_RULE_TEXT);
  });
});
