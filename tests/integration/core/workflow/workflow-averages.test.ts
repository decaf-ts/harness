import "reflect-metadata";
import type { WorkflowDocument } from "../../../../src/backend/core/workflow/types";
import {
  bootStudioWorkflowUnit,
  stubLlm,
  type StudioWorkflowUnit,
} from "./support";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

interface RunCost {
  totalCost?: number;
  currency?: string;
  priceKnown?: boolean;
  inputTokens?: number;
  outputTokens?: number;
}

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

function costStub(options: RunCost) {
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
    cost: RunCost = {},
    llm = stubLlm()
  ): Promise<string> {
    const run = await unit.workflows.run(
      workflowId,
      { input: "go" },
      { llm, cost: costStub(cost) }
    );
    expect(run.status).toBe("succeeded");
    return run.id;
  }

  it("averages cost and tokens over three runs and reads the newest price", async () => {
    const id = await create();
    const runIds: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      runIds.push(
        await runOnce(id, {
          totalCost: 0.25,
          inputTokens: 100,
          outputTokens: 50,
        })
      );
    }
    vi.spyOn(unit.cost, "all").mockResolvedValue([
      {
        id: "cost-old",
        runId: runIds[0],
        blockId: "llm",
        createdAt: 10,
        priceSnapshot: { inputPerMillion: 0.27, currency: "USD" },
      },
      {
        id: "cost-new",
        runId: runIds[1],
        blockId: "llm",
        createdAt: 20,
        priceSnapshot: { inputPerMillion: 0.5, currency: "USD" },
      },
    ] as never);

    const averages = await unit.workflows.averages(id);

    expect(averages.llm).toMatchObject({
      runs: 3,
      tokens: 150,
    });
    expect(averages.llm.cost?.amount).toBeCloseTo(0.25);
    expect(averages.llm.cost?.currency).toBe("USD");
    expect(averages.llm.price).toEqual({ inputPerMillion: 0.5, currency: "USD" });
    expect(averages.yes).toMatchObject({ runs: 3, tokens: 150 });
    expect(averages.no).toBeUndefined();
  });

  it("has no price when the newest cost row has no priceSnapshot", async () => {
    const id = await create();
    const runIds: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      runIds.push(await runOnce(id));
    }
    vi.spyOn(unit.cost, "all").mockResolvedValue([
      {
        id: "cost-old",
        runId: runIds[0],
        blockId: "llm",
        createdAt: 10,
        priceSnapshot: { inputPerMillion: 0.27, currency: "USD" },
      },
      {
        id: "cost-new",
        runId: runIds[1],
        blockId: "llm",
        createdAt: 20,
      },
    ] as never);

    const averages = await unit.workflows.averages(id);

    expect(averages.llm).toMatchObject({ runs: 3, tokens: 150 });
    expect(averages.llm.cost?.amount).toBeCloseTo(0.25);
    expect(averages.llm.price).toBeUndefined();
  });

  const averageRows: Array<{
    runs: RunCost[];
    outcome: "empty" | "no-cost" | "skipped";
  }> = [
    { runs: [{}, {}], outcome: "empty" },
    {
      runs: [{ priceKnown: false }, { priceKnown: false }, { priceKnown: false }],
      outcome: "no-cost",
    },
    {
      runs: [{ currency: "USD" }, { currency: "EUR" }, { currency: "USD" }],
      outcome: "no-cost",
    },
    { runs: [{}, {}, {}], outcome: "skipped" },
  ];

  it.each(averageRows)(
    "the average of a block needs three runs and known prices",
    async ({ runs, outcome }) => {
      const id = await create();
      for (const cost of runs) {
        await runOnce(id, cost);
      }

      const averages = await unit.workflows.averages(id);

      if (outcome === "empty") {
        expect(averages).toEqual({});
        return;
      }
      expect(averages.llm).toMatchObject({ runs: 3, tokens: 150 });
      if (outcome === "no-cost") {
        expect(averages.llm.cost).toBeUndefined();
        return;
      }
      expect(averages.llm?.runs).toBe(3);
      expect(averages.yes?.runs).toBe(3);
      expect(averages.no).toBeUndefined();
    }
  );

  it("averages only the last twenty succeeded runs", async () => {
    let clock = 1_700_000_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => {
      clock += 1;
      return clock;
    });
    const id = await create();
    for (let index = 0; index < 3; index += 1) {
      await runOnce(id, {}, stubLlm("no-output"));
    }
    for (let index = 0; index < 20; index += 1) {
      await runOnce(id);
    }

    const averages = await unit.workflows.averages(id);

    expect(averages.llm?.runs).toBe(20);
    expect(averages.yes?.runs).toBe(20);
    expect(averages.no).toBeUndefined();
  });
});
