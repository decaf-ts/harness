import "reflect-metadata";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import {
  bootStudioWorkflowUnit,
  stubLlm,
  type StudioWorkflowUnit,
} from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

function branchDocument(): WorkflowDocument {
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
      { id: "branch", kind: "branch", condition: 'last == "llm-output"' },
      {
        id: "yes",
        kind: "llm",
        prompt: "Yes {{last}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      {
        id: "no",
        kind: "llm",
        prompt: "No {{last}}",
        provider: "deepseek",
        model: "deepseek-chat",
      },
      { id: "yesDone", kind: "notify", message: "{{last}}" },
      { id: "noDone", kind: "notify", message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "llm" },
      { from: "llm", to: "branch" },
      { from: "branch", to: "yes", branch: "true" },
      { from: "branch", to: "no", branch: "false" },
      { from: "yes", to: "yesDone" },
      { from: "no", to: "noDone" },
    ],
    entry: "trigger",
  };
}

function costStub(options: {
  totalCost?: number;
  currency?: string;
  priceKnown?: boolean;
  inputTokens?: number;
  outputTokens?: number;
}) {
  const currency = options.currency ?? "USD";
  const priceKnown = options.priceKnown ?? true;
  return {
    record: vi.fn(() => ({
      totalCost: options.totalCost ?? 0.25,
      inputCost: 0.1,
      outputCost: 0.15,
      currency,
      inputTokens: options.inputTokens ?? 100,
      outputTokens: options.outputTokens ?? 50,
      priceKnown,
    })),
  };
}

describe("Workflow block averages", () => {
  let unit: StudioWorkflowUnit;

  beforeEach(async () => {
    unit = await bootStudioWorkflowUnit("workflow-averages");
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await unit.dispose();
  });

  async function create(): Promise<string> {
    const created = await unit.workflows.create({
      name: "Averaged workflow",
      document: branchDocument(),
    });
    return created.id;
  }

  async function runOnce(
    workflowId: string,
    cost: {
      totalCost?: number;
      currency?: string;
      priceKnown?: boolean;
      inputTokens?: number;
      outputTokens?: number;
    } = {}
  ): Promise<void> {
    const run = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm: stubLlm(), cost: costStub(cost) }
    );
    expect(run.status).toBe("succeeded");
  }

  it("averages cost and tokens over three runs and reads the newest price", async () => {
    const id = await create();
    for (let index = 0; index < 3; index += 1) {
      await runOnce(id, {
        totalCost: 0.25,
        inputTokens: 100,
        outputTokens: 50,
      });
    }
    const allSpy = vi.spyOn(unit.cost, "all").mockResolvedValue([
      {
        id: "cost-old",
        runId: "other-run",
        blockId: "llm",
        createdAt: 10,
        priceSnapshot: { inputPerMillion: 0.27, currency: "USD" },
      },
      {
        id: "cost-new",
        runId: "other-run",
        blockId: "llm",
        createdAt: 20,
        priceSnapshot: { inputPerMillion: 0.5, currency: "USD" },
      },
    ] as never);

    const averages = await unit.workflows.averages(id);
    allSpy.mockRestore();

    expect(averages.llm).toMatchObject({
      runs: 3,
      tokens: 150,
    });
    expect(averages.llm.cost?.amount).toBeCloseTo(0.25);
    expect(averages.llm.cost?.currency).toBe("USD");
    expect(averages.yes).toMatchObject({ runs: 3, tokens: 150 });
    expect(averages.no).toBeUndefined();
  });

  it.each([
    ["two runs", 2, {}, undefined],
    ["a price not known", 3, { priceKnown: false }, undefined],
  ])("%s has no cost", async (_label, count, cost, expectedCost) => {
    const id = await create();
    for (let index = 0; index < (count as number); index += 1) {
      await runOnce(id, cost as Record<string, unknown>);
    }

    const averages = await unit.workflows.averages(id);

    if ((count as number) < 3) {
      expect(averages).toEqual({});
    } else {
      expect(averages.llm).toMatchObject({ runs: 3, tokens: 150 });
      expect(averages.llm.cost).toBe(expectedCost);
    }
  });

  it("omits the cost when two currencies are mixed", async () => {
    const id = await create();
    await runOnce(id, { currency: "USD" });
    await runOnce(id, { currency: "EUR" });
    await runOnce(id, { currency: "USD" });

    const averages = await unit.workflows.averages(id);

    expect(averages.llm).toMatchObject({ runs: 3, tokens: 150 });
    expect(averages.llm.cost).toBeUndefined();
  });

  it("does not count a block that was skipped", async () => {
    const id = await create();
    for (let index = 0; index < 3; index += 1) {
      await runOnce(id, {});
    }

    const averages = await unit.workflows.averages(id);

    expect(averages.llm?.runs).toBe(3);
    expect(averages.yes?.runs).toBe(3);
    expect(averages.no).toBeUndefined();
  });

  it("ignores blocks with fewer than three of the last twenty runs", async () => {
    const id = await create();
    await runOnce(id, {});
    await runOnce(id, {});

    await expect(unit.workflows.averages(id)).resolves.toEqual({});
  });
});
