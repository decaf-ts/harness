import "reflect-metadata";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import type { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import {
  bootStudioWorkflowUnit,
  stubCost,
  stubLlm,
  type StudioWorkflowUnit,
} from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function costDocument(): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      {
        id: "llm",
        kind: "llm",
        prompt: "Summarise {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      {
        id: "agent",
        kind: "agent",
        agentId: "agent-1",
        prompt: "Act on {{last}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      { id: "human", kind: "human", options: ["approve", "reject"] },
      { id: "notify", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "agent" },
      { from: "agent", to: "human" },
      { from: "human", to: "notify" },
    ],
    entry: "trigger",
  };
}

describe("Workflow per-block cost attribution", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-cost");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("records exactly one cost row per llm/agent call with its blockId", async () => {
    const created = await unit.workflows.create({
      name: "Costed workflow",
      document: costDocument(),
    });
    const llm = stubLlm();
    const cost = stubCost();

    const paused = await unit.workflows.run(
      created.id,
      { input: "cost me" },
      {
        llm,
        cost,
        resolveAgent: () => ({
          id: "agent-1",
          persona: "You are careful.",
          provider: "deepseek",
          model: "deepseek-chat",
        }),
      }
    );

    expect(paused.status).toBe("awaiting_human");
    expect(llm.stream).toHaveBeenCalledTimes(2);
    expect(cost.record).toHaveBeenCalledTimes(2);
    expect(cost.record.mock.calls.map((call: any[]) => call[0].blockId)).toEqual(
      ["llm", "agent"]
    );
    expect(
      cost.record.mock.calls.find((call: any[]) => call[0].blockId === "agent")
    ?.[0]
    ).toMatchObject({ agentId: "agent-1" });

    expect(paused.costByBlock.llm).toMatchObject({ calls: 1, totalCost: 0.25 });
    expect(paused.costByBlock.agent).toMatchObject({ calls: 1, totalCost: 0.25 });
    expect(paused.totalCost).toBeCloseTo(0.5);
    expect(paused.totalTokens).toBe(300);

    const byBlock = Object.values(paused.costByBlock).reduce(
      (sum, entry) => sum + entry.totalCost,
      0
    );
    expect(byBlock).toBeCloseTo(paused.totalCost);
  });

  it("does not re-charge already-run blocks on resume", async () => {
    const created = await unit.workflows.create({
      name: "Costed resume",
      document: costDocument(),
    });
    const llm = stubLlm();
    const cost = stubCost();

    const paused = await unit.workflows.run(
      created.id,
      {},
      {
        llm,
        cost,
        resolveAgent: () => ({ id: "agent-1", persona: "careful" }),
      }
    );
    cost.record.mockClear();

    const resumed = await unit.workflows.resume(paused.id, {
      decision: "approve",
    });

    expect(resumed.status).toBe("succeeded");
    expect(cost.record).not.toHaveBeenCalled();
    expect(resumed.totalCost).toBeCloseTo(0.5);
    expect(resumed.costByBlock.llm.calls).toBe(1);
    expect(resumed.costByBlock.agent.calls).toBe(1);
  });

  it("persists blockId on a real CostService row", () => {
    const bus = new EventBus();
    bus.clear();
    const sessions = {
      append: vi.fn(async () => undefined),
    } as unknown as SessionLogService;
    const service = new CostService();
    service.initialize({
      bus,
      sessions,
      providers: [
        {
          id: "deepseek",
          models: [
            {
              model: "deepseek-chat",
              pricing: {
                inputPerMillion: 0.27,
                outputPerMillion: 1.1,
                currency: "USD",
              },
            },
          ],
        },
      ],
    });

    try {
      const row = service.record({
        provider: "deepseek",
        model: "deepseek-chat",
        usage: { inputTokens: 1000, outputTokens: 1000 },
        runId: "run-1",
        blockId: "llm",
      });
      expect(row.blockId).toBe("llm");
      expect(row.priceKnown).toBe(true);
      expect(row.totalCost).toBeGreaterThan(0);
      expect(service.rows()[0].blockId).toBe("llm");
    } finally {
      service.dispose();
      bus.clear();
    }
  });
});
