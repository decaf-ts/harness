import "reflect-metadata";
import {
  executeWorkflow,
  type WorkflowCostSink,
} from "../../../../src/backend/core/workflow/executor";
import type {
  WorkflowBlock,
  WorkflowDocument,
} from "../../../../src/backend/core/workflow/types";
import { WorkflowValidationError } from "../../../../src/backend/core/workflow/errors";
import { describe, it, expect, afterEach, vi, type Mock } from "vitest";

function block(
  id: string,
  kind: WorkflowBlock["kind"],
  extra: Partial<WorkflowBlock> = {}
): WorkflowBlock {
  return { id, kind, ...extra };
}

/**
 * trigger -> llm -> human(["approve","cancel"]) -> command -> notify.
 * The gate deliberately lists a non-affirmative option ("cancel") so a
 * deny-list implementation would treat it as approval and run downstream.
 */
function gateDocument(): WorkflowDocument {
  return {
    nodes: [
      block("trigger", "trigger"),
      block("llm", "llm", {
        prompt: "Summarise {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      }),
      block("human", "human", { options: ["approve", "cancel"] }),
      block("command", "command", { command: "echo", message: "ran {{last}}" }),
      block("notify", "notify", { message: "done: {{last}}" }),
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "human" },
      { from: "human", to: "command" },
      { from: "command", to: "notify" },
    ],
    entry: "trigger",
  };
}

function stubLlm(text = "llm-output"): {
  provider: string;
  modelName: string;
  stream: Mock;
} {
  return {
    provider: "deepseek",
    modelName: "deepseek-chat",
    stream: vi.fn(async (_request: unknown, onChunk: any) => {
      onChunk({ type: "text-delta", text });
      return {
        message: { id: "m", role: "assistant", content: text },
        usage: { inputTokens: 100, outputTokens: 50, totalTokens: 150 },
        finishReason: "stop",
        logprobs: [],
      };
    }),
  };
}

function stubCost(): WorkflowCostSink & { record: Mock } {
  return {
    record: vi.fn((input: any) => ({
      totalCost: 0.25,
      inputCost: 0.1,
      outputCost: 0.15,
      currency: "USD",
      inputTokens: input.usage?.inputTokens ?? 0,
      outputTokens: input.usage?.outputTokens ?? 0,
      priceKnown: true,
    })),
  } as WorkflowCostSink & { record: Mock };
}

describe("executeWorkflow human gate is fail-closed (M-1)", () => {
  it("blocks a listed-but-not-affirmative, unlisted, or unknown decision", async () => {
    const llm = stubLlm();
    const cost = stubCost();

    const paused = await executeWorkflow(gateDocument(), {
      input: "hello",
      llm,
      cost,
    });
    expect(paused.status).toBe("awaiting_human");
    expect(paused.pendingNodeId).toBe("human");
    expect(paused.pendingOptions).toEqual(["approve", "cancel"]);
    expect(cost.record).toHaveBeenCalledTimes(1);
    const baselineCost = paused.totalCost;
    expect(baselineCost).toBeCloseTo(0.25);
    cost.record.mockClear();

    // "cancel" is listed in node.options but is not an approval;
    // "banana"/"hold" are not listed at all; "yes" is affirmative but is not a
    // configured option. Every one of them must fail closed.
    for (const decision of ["cancel", "banana", "hold", "yes"]) {
      const resumed = await executeWorkflow(gateDocument(), {
        input: "hello",
        llm,
        cost,
        prior: paused.state,
        approvals: { human: decision },
      });

      expect(resumed.status).toBe("blocked");
      expect(resumed.error).toContain("was not approved");
      expect(resumed.state.results.human.status).toBe("blocked");
      expect(resumed.state.results.human.output).toBe(decision);
      expect(resumed.state.results.command).toBeUndefined();
      expect(resumed.state.results.notify).toBeUndefined();
      expect(cost.record).not.toHaveBeenCalled();
      expect(resumed.totalCost).toBeCloseTo(baselineCost);
    }
  });

  it("still succeeds on an affirmative listed decision and runs downstream once", async () => {
    const llm = stubLlm();
    const cost = stubCost();

    const paused = await executeWorkflow(gateDocument(), {
      input: "hello",
      llm,
      cost,
    });
    cost.record.mockClear();

    const resumed = await executeWorkflow(gateDocument(), {
      input: "hello",
      llm,
      cost,
      prior: paused.state,
      approvals: { human: "approve" },
    });

    expect(resumed.status).toBe("succeeded");
    expect(resumed.error).toBeUndefined();
    expect(resumed.state.results.human.status).toBe("succeeded");
    expect(resumed.state.results.command.status).toBe("succeeded");
    expect(resumed.state.results.notify.status).toBe("succeeded");
    expect(resumed.state.results.command.output).toBe("ran approve");
    expect(resumed.state.results.notify.output).toBe("done: ran approve");
    expect(cost.record).not.toHaveBeenCalled();
    expect(resumed.totalCost).toBeCloseTo(0.25);
  });
});

describe("executeWorkflow prototype guard (L-1)", () => {
  function pollutedDocument(): WorkflowDocument {
    return {
      nodes: [
        block("trigger", "trigger", {
          config: {
            ["__proto__"]: { polluted: true },
            constructor: { name: "Evil" },
            prototype: { hacked: true },
            safe: "ok",
          },
        }),
        block("notify", "notify", {
          message:
            "[{{constructor.name}}][{{__proto__.constructor.name}}][{{safe}}]",
        }),
      ],
      edges: [{ from: "trigger", to: "notify" }],
      entry: "trigger",
    };
  }

  it("does not promote forbidden config keys into variables or the prototype chain", async () => {
    const result = await executeWorkflow(pollutedDocument(), { input: "x" });

    expect(result.status).toBe("succeeded");
    const variables = result.state.variables;
    expect(Object.prototype.hasOwnProperty.call(variables, "__proto__")).toBe(
      false
    );
    expect(Object.prototype.hasOwnProperty.call(variables, "constructor")).toBe(
      false
    );
    expect(Object.prototype.hasOwnProperty.call(variables, "prototype")).toBe(
      false
    );
    expect(variables.safe).toBe("ok");

    // Nothing leaked onto the shared Object prototype.
    expect(({} as any).polluted).toBeUndefined();
    expect(({} as any).hacked).toBeUndefined();
  });

  it("interpolates forbidden prototype paths to an empty string", async () => {
    const result = await executeWorkflow(pollutedDocument(), { input: "x" });

    expect(result.status).toBe("succeeded");
    expect(result.state.results.notify.output).toBe("[][][ok]");
    expect(result.output).toBe("[][][ok]");
  });

  it("interpolates forbidden paths supplied through run variables to empty", async () => {
    const document: WorkflowDocument = {
      nodes: [
        block("trigger", "trigger"),
        block("notify", "notify", {
          message: "[{{constructor.name}}][{{__proto__.constructor.name}}]",
        }),
      ],
      edges: [{ from: "trigger", to: "notify" }],
      entry: "trigger",
    };

    const result = await executeWorkflow(document, {
      variables: {
        constructor: { name: "Evil" },
        ["__proto__"]: { constructor: { name: "Polluted" } },
      },
    });

    expect(result.status).toBe("succeeded");
    expect(result.state.results.notify.output).toBe("[][]");
  });
});

// F-1 (SAA-3329): a node id that collides with an Object.prototype member used
// to be treated as an already-processed block, so a declared human gate (or an
// llm call) was silently skipped while the run still reported success. The fix
// rejects those ids in validation and builds the executor's id-keyed maps with
// a null prototype. Both layers are exercised here.
describe("executeWorkflow reserved node ids (F-1)", () => {
  function gateDocument(humanId: string): WorkflowDocument {
    return {
      nodes: [
        block("trigger", "trigger"),
        block(humanId, "human", { options: ["approve", "reject"] }),
        block("notify", "notify", { message: "approved: {{last}}" }),
      ],
      edges: [
        { from: "trigger", to: humanId },
        { from: humanId, to: "notify" },
      ],
      entry: "trigger",
    };
  }

  function llmDocument(llmId: string): WorkflowDocument {
    return {
      nodes: [
        block("trigger", "trigger"),
        block(llmId, "llm", {
          prompt: "Say hi",
          provider: "deepseek",
          model: "deepseek-chat",
        }),
        block("notify", "notify", { message: "done: {{last}}" }),
      ],
      edges: [
        { from: "trigger", to: llmId },
        { from: llmId, to: "notify" },
      ],
      entry: "trigger",
    };
  }

  it("executes a declared human gate and its downstream notify after approval", async () => {
    const document = gateDocument("gate");

    const paused = await executeWorkflow(document, { input: "x" });
    expect(paused.status).toBe("awaiting_human");
    expect(paused.pendingNodeId).toBe("gate");

    const resumed = await executeWorkflow(document, {
      prior: paused.state,
      approvals: { gate: "approve" },
    });

    expect(resumed.status).toBe("succeeded");
    expect(resumed.state.results.gate).toBeDefined();
    expect(resumed.state.results.gate.status).toBe("succeeded");
    expect(resumed.state.results.notify.status).toBe("succeeded");
    expect(resumed.state.results.notify.output).toBe("approved: approve");
  });

  it.each(["constructor", "__proto__", "toString", "hasOwnProperty"])(
    "rejects a human gate id %s instead of silently skipping the gate",
    async (humanId) => {
      const emit = vi.fn();
      await expect(
        executeWorkflow(gateDocument(humanId), {
          input: "x",
          approvals: { [humanId]: "approve" },
          emit,
        })
      ).rejects.toBeInstanceOf(WorkflowValidationError);
      // The safe outcome is a validation rejection: the run must never start
      // and report success with the declared gate absent.
      expect(emit).not.toHaveBeenCalled();
    }
  );

  it("rejects an llm block id constructor instead of silently dropping its call and cost", async () => {
    const llm = stubLlm();
    const cost = stubCost();

    await expect(
      executeWorkflow(llmDocument("constructor"), { input: "x", llm, cost })
    ).rejects.toBeInstanceOf(WorkflowValidationError);

    expect(llm.stream).not.toHaveBeenCalled();
    expect(cost.record).not.toHaveBeenCalled();
  });

  it("records exactly one LLM call and one cost row for a declared llm block", async () => {
    const llm = stubLlm("hello");
    const cost = stubCost();

    const result = await executeWorkflow(llmDocument("llm"), {
      input: "x",
      llm,
      cost,
    });

    expect(result.status).toBe("succeeded");
    expect(llm.stream).toHaveBeenCalledTimes(1);
    expect(cost.record).toHaveBeenCalledTimes(1);
    expect(result.costByBlock.llm.calls).toBe(1);
    expect(result.totalCost).toBeCloseTo(0.25);
    expect(result.state.results.notify.output).toBe("done: hello");
  });

  it("builds results, costByBlock, and approvals as null-prototype maps", async () => {
    const document = gateDocument("gate");
    const paused = await executeWorkflow(document, { input: "x" });

    expect(Object.getPrototypeOf(paused.state.results)).toBeNull();
    expect(paused.state.results.constructor).toBeUndefined();
    expect(paused.state.results.toString).toBeUndefined();
    expect(paused.state.results.hasOwnProperty).toBeUndefined();
    expect(Object.getPrototypeOf(paused.costByBlock)).toBeNull();
    expect(paused.costByBlock.constructor).toBeUndefined();

    const resumed = await executeWorkflow(document, {
      prior: paused.state,
      approvals: { gate: "approve" },
    });

    expect(Object.getPrototypeOf(resumed.state.results)).toBeNull();
    expect(Object.getPrototypeOf(resumed.costByBlock)).toBeNull();
    expect(resumed.costByBlock.constructor).toBeUndefined();
    expect(resumed.costByBlock.toString).toBeUndefined();
  });

  // The literal ids below cannot reach the executor any more because
  // `validateWorkflowDocument` rejects them first (covered above). To exercise
  // the executor's independent null-prototype hardening for the *same* skip
  // vector, install a substrate name that validation's reserved-id snapshot did
  // not capture and prove a block keyed by it still executes. With a plain
  // `{}` results map this lookup resolves to the inherited object and the block
  // is silently skipped; with `Object.create(null)` it does not.
  const INHERITED_ID = "__inherited_skip_vector__";

  function installInheritedResult(): void {
    Object.defineProperty(Object.prototype, INHERITED_ID, {
      value: { nodeId: INHERITED_ID, kind: "human", status: "succeeded" },
      configurable: true,
      writable: true,
      enumerable: false,
    });
  }

  function removeInheritedResult(): void {
    delete (Object.prototype as any)[INHERITED_ID];
  }

  afterEach(removeInheritedResult);

  it("executes a human gate whose id is only inherited from Object.prototype", async () => {
    installInheritedResult();
    try {
      expect(({} as any)[INHERITED_ID]).toBeDefined();
      const document = gateDocument(INHERITED_ID);

      const paused = await executeWorkflow(document, { input: "x" });
      expect(paused.status).toBe("awaiting_human");
      expect(paused.pendingNodeId).toBe(INHERITED_ID);

      const resumed = await executeWorkflow(document, {
        prior: paused.state,
        approvals: { [INHERITED_ID]: "approve" },
      });
      expect(resumed.status).toBe("succeeded");
      expect(resumed.state.results[INHERITED_ID]).toBeDefined();
      expect(resumed.state.results[INHERITED_ID].status).toBe("succeeded");
      expect(resumed.state.results.notify.status).toBe("succeeded");
    } finally {
      removeInheritedResult();
    }
  });

  it("records exactly one cost row for an llm id only inherited from Object.prototype", async () => {
    installInheritedResult();
    try {
      const llm = stubLlm("inherited");
      const cost = stubCost();

      const result = await executeWorkflow(llmDocument(INHERITED_ID), {
        input: "x",
        llm,
        cost,
      });

      expect(result.status).toBe("succeeded");
      expect(llm.stream).toHaveBeenCalledTimes(1);
      expect(cost.record).toHaveBeenCalledTimes(1);
      expect(result.costByBlock[INHERITED_ID].calls).toBe(1);
      expect(result.state.results[INHERITED_ID].status).toBe("succeeded");
      expect(result.state.results.notify.output).toBe("done: inherited");
    } finally {
      removeInheritedResult();
    }
  });
});
