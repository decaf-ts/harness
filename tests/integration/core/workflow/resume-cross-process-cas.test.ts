import "reflect-metadata";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { WorkflowRunError } from "../../../../src/backend/core/workflow/errors";
import type { WorkflowService } from "../../../../src/backend/core/workflow/WorkflowService";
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
 * resume is unambiguously attributable to the downstream block.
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

function splitSettled<T>(settled: PromiseSettledResult<T>[]) {
  const fulfilled = settled.filter(
    (entry): entry is PromiseFulfilledResult<T> =>
      entry.status === "fulfilled"
  );
  const rejected = settled.filter(
    (entry): entry is PromiseRejectedResult => entry.status === "rejected"
  );
  return { fulfilled, rejected };
}

// In-process single-flight. The adapter-level compare-and-swap branch (a stale
// expected version rejected inside `updateIfVersion`) is exercised
// deterministically in `resume-cas-atomic.test.ts`, and truly across two OS
// processes on the fs adapter in the same file.
describe("WorkflowService cross-process resume CAS (F-3)", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-resume-cas");
  });

  afterEach(async () => {
    await unit.dispose();
  });

  it("lets exactly one of two service instances resume and charges once", async () => {
    const created = await unit.workflows.create({
      name: "Cross-process resume CAS",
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
    expect(cost.record).not.toHaveBeenCalled();

    // A second, independent service object over the same shared adapter the
    // fixture booted. `new WorkflowService()` would resolve the decorator's
    // singleton, so `Injectables.construct` builds a detached instance whose
    // repositories resolve the same current adapter and runs table.
    const second = Injectables.construct<WorkflowService>("harness-workflows");
    expect(second).not.toBe(unit.workflows);

    const settled = await Promise.allSettled([
      unit.workflows.resume(paused.id, { decision: "approve" }, { llm, cost }),
      second.resume(paused.id, { decision: "approve" }, { llm, cost }),
    ]);

    const { fulfilled, rejected } = splitSettled(settled);
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(WorkflowRunError);
    expect((rejected[0].reason as WorkflowRunError).code).toBe(409);

    // Exactly one downstream LLM call across both instances, so one cost row.
    expect(cost.record).toHaveBeenCalledTimes(1);
    expect(cost.record.mock.calls[0][0].blockId).toBe("work");

    const stored = await unit.workflows.getRun(paused.id);
    expect(stored.status).toBe("succeeded");
    expect(Object.keys(stored.costByBlock)).toEqual(["work"]);
    expect(stored.costByBlock.work.calls).toBe(1);
    expect(stored.costByBlock.work.totalCost).toBeCloseTo(0.25);
    expect(stored.totalCost).toBeCloseTo(0.25);
  });

  it("rejects a stale second resume after the winner completes with 409", async () => {
    const created = await unit.workflows.create({
      name: "Stale resume claim",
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

    const won = await unit.workflows.resume(
      paused.id,
      { decision: "approve" },
      { llm, cost }
    );
    expect(won.status).toBe("succeeded");
    expect(cost.record).toHaveBeenCalledTimes(1);

    // The run is no longer awaiting a human, so the status/pendingNode guard
    // rejects the second claim before it can execute again.
    const second = Injectables.construct<WorkflowService>("harness-workflows");
    const staleError = await second
      .resume(paused.id, { decision: "approve" }, { llm, cost })
      .then(
        () => undefined,
        (error) => error
      );
    expect(staleError).toBeInstanceOf(WorkflowRunError);
    expect((staleError as WorkflowRunError).code).toBe(409);

    expect(cost.record).toHaveBeenCalledTimes(1);
    const stored = await unit.workflows.getRun(paused.id);
    expect(stored.status).toBe("succeeded");
    expect(Object.keys(stored.costByBlock)).toEqual(["work"]);
    expect(stored.costByBlock.work.calls).toBe(1);
    expect(stored.totalCost).toBeCloseTo(0.25);
  });
});
