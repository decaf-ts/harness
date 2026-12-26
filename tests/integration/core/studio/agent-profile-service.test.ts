import "reflect-metadata";
import {
  AgentProfileConflictError,
  AgentProfileNotFoundError,
  AgentProfileValidationError,
  AgentProfileVersionNotFoundError,
  StudioError,
} from "../../../../src/backend/core/studio/errors";
import {
  bootStudioWorkflowUnit,
  stubCost,
  stubLlm,
  type StudioWorkflowUnit,
} from "../workflow/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("AgentProfileService contract over a RAM adapter", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("agent-profile");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  function createRequest(overrides: Record<string, any> = {}) {
    return {
      name: "Reviewer",
      description: "Reviews changes",
      persona: "You are a careful reviewer.",
      provider: "deepseek",
      model: "deepseek-chat",
      cheapProvider: "deepseek",
      cheapModel: "deepseek-chat",
      fallbackProvider: "deepseek",
      fallbackModel: "deepseek-chat",
      tools: ["read", "grep", "read"],
      memory: "remember",
      handoff: "hand off",
      settings: { temperature: 0.2 },
      ...overrides,
    };
  }

  it("creates, lists, gets, updates, and deletes an agent profile", async () => {
    const created = await unit.agents.create(createRequest());
    expect(created.id).toBeTruthy();
    expect(created.revision).toBe(0);
    expect(created.tools).toEqual(["read", "grep"]);

    const second = await unit.agents.create(createRequest({ name: "Builder" }));
    expect((await unit.agents.list()).map((a) => a.id)).toEqual([
      created.id,
      second.id,
    ]);

    const fetched = await unit.agents.get(created.id);
    expect(fetched.persona).toBe("You are a careful reviewer.");

    const updated = await unit.agents.update(created.id, {
      name: "Reviewer v2",
      tools: ["read"],
      settings: { temperature: 0.1 },
    });
    expect(updated.name).toBe("Reviewer v2");
    expect(updated.tools).toEqual(["read"]);
    expect(updated.settings).toEqual({ temperature: 0.1 });
    expect(updated.revision).toBe(0);

    await unit.agents.remove(created.id);
    await expect(unit.agents.get(created.id)).rejects.toBeInstanceOf(
      AgentProfileNotFoundError
    );
  });

  it("publishes an immutable version snapshot with a content hash", async () => {
    const created = await unit.agents.create(createRequest());

    const v1 = await unit.agents.publish(created.id);
    expect(v1.revision).toBe(1);
    expect(v1.agentProfileId).toBe(created.id);
    expect(v1.contentHash).toMatch(/^[a-f0-9]{64}$/);
    expect(v1.snapshot).toMatchObject({
      name: "Reviewer",
      persona: "You are a careful reviewer.",
      model: "deepseek-chat",
      tools: ["read", "grep"],
    });

    const afterPublish = await unit.agents.get(created.id);
    expect(afterPublish.revision).toBe(1);
    expect(afterPublish.publishedRevision).toBe(1);
    expect(afterPublish.publishedAt).toBeGreaterThan(0);

    // Editing after publish must not mutate the published snapshot.
    await unit.agents.update(created.id, { persona: "Changed persona" });
    const stored = await unit.agents.getVersion(created.id, 1);
    expect(stored.snapshot.persona).toBe("You are a careful reviewer.");

    // Republishing changed content yields a different hash at the next revision.
    const v2 = await unit.agents.publish(created.id);
    expect(v2.revision).toBe(2);
    expect(v2.contentHash).not.toBe(v1.contentHash);

    // Republishing unchanged content is refused with 409 and creates no version.
    const unchanged = await unit.agents
      .publish(created.id)
      .catch((error) => error);
    expect(unchanged).toBeInstanceOf(AgentProfileConflictError);
    expect((unchanged as AgentProfileConflictError).code).toBe(409);

    const versions = await unit.agents.versionsOf(created.id);
    expect(versions.map((version) => version.revision)).toEqual([2, 1]);

    await expect(
      unit.agents.getVersion(created.id, 9)
    ).rejects.toBeInstanceOf(AgentProfileVersionNotFoundError);
  });

  it("refuses to publish a profile missing required fields", async () => {
    // The create guard now defaults/requires a model, so keep a valid model and
    // exercise the remaining publish-time requirement (a non-blank persona).
    const created = await unit.agents.create(createRequest({ persona: "   " }));
    await expect(unit.agents.publish(created.id)).rejects.toBeInstanceOf(
      AgentProfileValidationError
    );
  });

  it("resolves and loads the agent selection used by workflow blocks", async () => {
    const created = await unit.agents.create(createRequest());

    // The cache is populated by get/list.
    await unit.agents.get(created.id);
    expect(unit.agents.resolveAgent(created.id)).toMatchObject({
      id: created.id,
      persona: "You are a careful reviewer.",
      provider: "deepseek",
      model: "deepseek-chat",
      cheapModel: "deepseek-chat",
      fallbackModel: "deepseek-chat",
    });
    expect(unit.agents.resolveAgent("missing")).toBeUndefined();

    const loaded = await unit.agents.loadAgentSelection(created.id);
    expect(loaded).toMatchObject({ id: created.id, model: "deepseek-chat" });
    expect(await unit.agents.loadAgentSelection("missing")).toBeUndefined();
  });

  it("runs the test bench through a stub LLM and records its cost", async () => {
    const created = await unit.agents.create(createRequest());
    const llm = stubLlm("bench reply");
    const cost = stubCost();

    const result = await unit.agents.testBench(
      created.id,
      { input: "hello bench" },
      { llm: llm as any, cost: cost as any }
    );

    expect(result).toMatchObject({
      agentProfileId: created.id,
      provider: "deepseek",
      model: "deepseek-chat",
      output: "bench reply",
      inputTokens: 100,
      outputTokens: 50,
    });
    expect(result.totalCost).toBeCloseTo(0.25);
    expect(llm.stream).toHaveBeenCalledTimes(1);
    expect(cost.record).toHaveBeenCalledTimes(1);
    expect(cost.record.mock.calls[0][0]).toMatchObject({
      agentId: created.id,
      blockId: `test-bench:${created.id}`,
    });
  });

  it("rejects an empty test-bench input and a missing profile", async () => {
    const created = await unit.agents.create(createRequest());
    const emptyInputError = await unit.agents
      .testBench(created.id, { input: "" }, { llm: stubLlm() as any })
      .catch((error) => error);
    expect(emptyInputError).toBeInstanceOf(StudioError);
    expect((emptyInputError as StudioError).message).toContain(
      "input must be a non-empty string"
    );
    expect((emptyInputError as StudioError).code).toBe(400);
    await expect(
      unit.agents.testBench("missing", { input: "x" }, { llm: stubLlm() as any })
    ).rejects.toBeInstanceOf(AgentProfileNotFoundError);
  });
});
