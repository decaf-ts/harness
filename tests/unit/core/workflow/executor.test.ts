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
import { describe, it, expect, vi, type Mock } from "vitest";

const block = (
  id: string,
  kind: WorkflowBlock["kind"],
  extra: Partial<WorkflowBlock> = {}
): WorkflowBlock => ({ id, kind, ...extra });

function mixedDocument(): WorkflowDocument {
  return {
    nodes: [
      block("trigger", "trigger"),
      block("llm", "llm", {
        prompt: "Summarise {{input}}",
        provider: "deepseek",
        model: "deepseek-chat",
      }),
      block("human", "human", { options: ["approve", "reject"] }),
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

function branchDocument(): WorkflowDocument {
  return {
    nodes: [
      block("trigger", "trigger"),
      block("branch", "branch", { condition: "route == 'yes'" }),
      block("yes-command", "command", { message: "YES" }),
      block("yes-notify", "notify", { message: "took yes" }),
      block("no-command", "command", { message: "NO" }),
      block("no-notify", "notify", { message: "took no" }),
    ],
    edges: [
      { from: "trigger", to: "branch" },
      { from: "branch", to: "yes-command", branch: "true" },
      { from: "yes-command", to: "yes-notify" },
      { from: "branch", to: "no-command", branch: "false" },
      { from: "no-command", to: "no-notify" },
    ],
    entry: "trigger",
  };
}

interface CostInput {
  projectId?: string;
  runId?: string;
  agentId?: string;
  blockId?: string;
  provider: string;
  model: string;
  usage: Record<string, number>;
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
    record: vi.fn((input: CostInput) => ({
      totalCost: 0.25,
      inputCost: 0.1,
      outputCost: 0.15,
      currency: "USD",
      inputTokens: input.usage.inputTokens ?? 0,
      outputTokens: input.usage.outputTokens ?? 0,
      priceKnown: true,
    })),
  } as WorkflowCostSink & { record: Mock };
}

describe("executeWorkflow (unit)", () => {
  it("throws a validation error for an invalid document", async () => {
    await expect(
      executeWorkflow({ nodes: [], edges: [] })
    ).rejects.toBeInstanceOf(WorkflowValidationError);
  });

  it("pauses at the human gate without running downstream blocks", async () => {
    const llm = stubLlm();
    const cost = stubCost();

    const result = await executeWorkflow(mixedDocument(), {
      input: "hello",
      llm,
      cost,
    });

    expect(result.status).toBe("awaiting_human");
    expect(result.pendingNodeId).toBe("human");
    expect(result.pendingOptions).toEqual(["approve", "reject"]);
    expect(result.state.results.trigger.status).toBe("succeeded");
    expect(result.state.results.llm.status).toBe("succeeded");
    expect(result.state.results.human.status).toBe("awaiting_human");
    expect(result.state.results.command).toBeUndefined();
    expect(result.state.results.notify).toBeUndefined();
    expect(llm.stream).toHaveBeenCalledTimes(1);
    expect(cost.record).toHaveBeenCalledTimes(1);
    expect(cost.record.mock.calls[0][0]).toMatchObject({
      blockId: "llm",
      provider: "deepseek",
      model: "deepseek-chat",
    });
    expect(result.totalCost).toBeCloseTo(0.25);
    expect(result.costByBlock.llm.calls).toBe(1);
    expect(result.totalTokens).toBe(150);
  });

  it("resumes with approve to success and does not double-charge the llm block", async () => {
    const llm = stubLlm();
    const cost = stubCost();

    const paused = await executeWorkflow(mixedDocument(), {
      input: "hello",
      llm,
      cost,
    });
    cost.record.mockClear();

    const resumed = await executeWorkflow(mixedDocument(), {
      input: "hello",
      llm,
      cost,
      prior: paused.state,
      approvals: { human: "approve" },
    });

    expect(resumed.status).toBe("succeeded");
    expect(resumed.state.results.human.status).toBe("succeeded");
    expect(resumed.state.results.command.status).toBe("succeeded");
    expect(resumed.state.results.notify.status).toBe("succeeded");
    expect(resumed.state.results.command.output).toBe("ran llm-output");
    expect(resumed.state.results.notify.output).toBe("done: ran llm-output");
    expect(llm.stream).toHaveBeenCalledTimes(1);
    expect(cost.record).not.toHaveBeenCalled();
    expect(resumed.totalCost).toBeCloseTo(0.25);
    expect(Object.keys(resumed.costByBlock)).toEqual(["llm"]);
  });

  it("resumes with reject to a blocked terminal state", async () => {
    const llm = stubLlm();
    const cost = stubCost();

    const paused = await executeWorkflow(mixedDocument(), { llm, cost });
    const resumed = await executeWorkflow(mixedDocument(), {
      llm,
      cost,
      prior: paused.state,
      approvals: { human: "reject" },
    });

    expect(resumed.status).toBe("blocked");
    expect(resumed.error).toContain("was not approved");
    expect(resumed.state.results.human.status).toBe("blocked");
    expect(resumed.state.results.command).toBeUndefined();
    expect(resumed.state.results.notify).toBeUndefined();
    expect(resumed.totalCost).toBeCloseTo(0.25);
  });

  it("routes the true branch and skips the untaken false path", async () => {
    const result = await executeWorkflow(branchDocument(), {
      variables: { route: "yes" },
    });

    expect(result.status).toBe("succeeded");
    expect(result.state.results.branch.branch).toBe("true");
    expect(result.state.results["yes-command"].status).toBe("succeeded");
    expect(result.state.results["yes-notify"].status).toBe("succeeded");
    expect(result.state.results["no-command"].status).toBe("skipped");
    expect(result.state.results["no-notify"].status).toBe("skipped");
    expect(result.state.takenEdges).toEqual(
      expect.arrayContaining(["trigger->branch", "branch->yes-command:true"])
    );
    expect(result.state.takenEdges).not.toEqual(
      expect.arrayContaining(["branch->no-command:false"])
    );
  });

  it("routes the false branch and skips the untaken true path", async () => {
    const result = await executeWorkflow(branchDocument(), {
      variables: { route: "no" },
    });

    expect(result.status).toBe("succeeded");
    expect(result.state.results.branch.branch).toBe("false");
    expect(result.state.results["no-command"].status).toBe("succeeded");
    expect(result.state.results["no-notify"].status).toBe("succeeded");
    expect(result.state.results["yes-command"].status).toBe("skipped");
    expect(result.state.results["yes-notify"].status).toBe("skipped");
    expect(result.state.takenEdges).not.toEqual(
      expect.arrayContaining(["branch->yes-command:true"])
    );
  });

  it("uses a registered command handler and interpolates variables", async () => {
    const commands = new Map<
      string,
      (context: { input: string; variables: Record<string, any> }) => string
    >([
      ["deploy", ({ variables }) => `deployed ${variables.target}`],
    ]);
    const document: WorkflowDocument = {
      nodes: [
        block("trigger", "trigger"),
        block("deploy", "command", { command: "deploy" }),
        block("notify", "notify", { message: "{{last}}" }),
      ],
      edges: [
        { from: "trigger", to: "deploy" },
        { from: "deploy", to: "notify" },
      ],
      entry: "trigger",
    };

    const result = await executeWorkflow(document, {
      input: "go",
      variables: { target: "prod" },
      commands,
    });

    expect(result.status).toBe("succeeded");
    expect(result.state.results.deploy.output).toBe("deployed prod");
    expect(result.output).toBe("deployed prod");
  });

  it("fails an llm block with no llm service and no canned response", async () => {
    const document: WorkflowDocument = {
      nodes: [
        block("trigger", "trigger"),
        block("llm", "llm", { prompt: "hi" }),
        block("notify", "notify"),
      ],
      edges: [
        { from: "trigger", to: "llm" },
        { from: "llm", to: "notify" },
      ],
      entry: "trigger",
    };

    const result = await executeWorkflow(document, {});

    expect(result.status).toBe("failed");
    expect(result.error).toContain("needs an LLM or a canned response");
    expect(result.state.results.llm.status).toBe("failed");
    expect(result.state.results.notify).toBeUndefined();
  });

  it("uses a canned response when no llm service is supplied", async () => {
    const document: WorkflowDocument = {
      nodes: [
        block("trigger", "trigger"),
        block("llm", "llm", { response: "canned {{input}}" }),
        block("notify", "notify", { message: "{{last}}" }),
      ],
      edges: [
        { from: "trigger", to: "llm" },
        { from: "llm", to: "notify" },
      ],
      entry: "trigger",
    };

    const result = await executeWorkflow(document, { input: "x" });

    expect(result.status).toBe("succeeded");
    expect(result.state.results.llm.output).toBe("canned x");
    expect(result.totalCost).toBe(0);
  });
});
