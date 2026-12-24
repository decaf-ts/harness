import "reflect-metadata";
import { WorkflowRunError } from "../../../../src/backend/core/workflow/errors";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import {
  bootStudioWorkflowUnit,
  stubCost,
  stubLlm,
  type StudioWorkflowUnit,
} from "./support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/**
 * trigger -> human(["approve","reject"]) -> llm -> notify.
 * The only LLM/agent block sits *after* the gate, so any cost row recorded on
 * resume is unambiguously attributable to a downstream block.
 */
function gatedLlmDocument(): WorkflowDocument {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" },
      { id: "human", kind: "human", options: ["approve", "reject"] },
      {
        id: "work",
        kind: "llm",
        prompt: "Do the work for {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      { id: "notify", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "human" },
      { from: "human", to: "work" },
      { from: "work", to: "notify" },
    ],
    entry: "trigger",
  };
}

describe("WorkflowService concurrent resume is single-flight (M-2)", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-concurrent-resume");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("lets exactly one concurrent resume run downstream blocks and charges once", async () => {
    const created = await unit.workflows.create({
      name: "Concurrent resume",
      document: gatedLlmDocument(),
    });
    const llm = stubLlm("downstream output");
    const cost = stubCost();

    const paused = await unit.workflows.run(
      created.id,
      { input: "go" },
      { llm, cost }
    );
    expect(paused.status).toBe("awaiting_human");
    expect(paused.pendingNodeId).toBe("human");
    expect(paused.costByBlock.work).toBeUndefined();
    expect(cost.record).not.toHaveBeenCalled();

    const settled = await Promise.allSettled([
      unit.workflows.resume(
        paused.id,
        { decision: "approve" },
        { llm, cost }
      ),
      unit.workflows.resume(
        paused.id,
        { decision: "approve" },
        { llm, cost }
      ),
    ]);

    const fulfilled = settled.filter(
      (entry): entry is PromiseFulfilledResult<any> =>
        entry.status === "fulfilled"
    );
    const rejected = settled.filter(
      (entry): entry is PromiseRejectedResult => entry.status === "rejected"
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(WorkflowRunError);
    expect((rejected[0].reason as WorkflowRunError).code).toBe(409);

    // Exactly one downstream LLM call, so exactly one cost row.
    expect(cost.record).toHaveBeenCalledTimes(1);
    expect(cost.record.mock.calls[0][0].blockId).toBe("work");

    const stored = await unit.workflows.getRun(paused.id);
    expect(stored.status).toBe("succeeded");
    expect(Object.keys(stored.costByBlock)).toEqual(["work"]);
    expect(stored.costByBlock.work.calls).toBe(1);
    expect(stored.costByBlock.work.totalCost).toBeCloseTo(0.25);
    expect(stored.totalCost).toBeCloseTo(0.25);
  });
});
