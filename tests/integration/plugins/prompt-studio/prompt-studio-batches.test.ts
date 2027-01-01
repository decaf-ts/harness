import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { updateTopic } from "../../../../src/shared/updates";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  addDatasetItem,
  api,
  bootPromptStudio,
  createDataset,
  createPrompt,
  libService,
  newProject,
  patchPromptBody,
  prepareEnv,
  promptWithDataBlock,
  PROVIDERS_PLUGIN,
  readPrompt,
  startFakeLlm,
  waitCompletion,
  waitFor,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-batches-");

describe("Prompt Studio batches", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSB${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function cost(): Promise<any> {
    return libService("harness-cost");
  }

  async function readCompletions(promptId: string): Promise<any> {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${promptId}/completions?limit=100`
    );
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function waitBatch(promptId: string, batchId: string, timeoutMs = 20000): Promise<any[]> {
    return waitFor(
      async () => {
        const page = await readCompletions(promptId);
        const rows = page.rows.filter((row: any) => row.batchId === batchId);
        const terminal = ["done", "failed", "cancelled", "interrupted"];
        return rows.length && rows.every((row: any) => terminal.includes(row.status))
          ? rows
          : undefined;
      },
      timeoutMs,
      "batch completions"
    );
  }

  /** Prompt whose user message has one text block with the given variant texts. */
  async function variantsPrompt(
    projectId: string,
    texts: string[],
    options: { provider?: string; model?: string; activeIndex?: number; muted?: boolean } = {}
  ): Promise<{ id: string; blockId: string; variantIds: string[] }> {
    const fixture = await createPrompt(baseUrl, projectId, `Batch ${randomUUID().slice(0, 6)}`);
    const variantIds = texts.map((_, index) => (index === 0 ? fixture.variantId : `var-${randomUUID()}`));
    const textMap: Record<string, string> = {};
    texts.forEach((text, index) => (textMap[variantIds[index]] = text));
    await patchPromptBody(baseUrl, fixture.id, {
      provider: options.provider ?? "mock",
      model: options.model ?? "mock-model",
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "variants-block",
              kind: "text",
              muted: options.muted === true,
              activeId: variantIds[options.activeIndex ?? 0],
              variants: variantIds.map((id) => ({ id })),
            },
          ],
        },
      ],
      texts: textMap,
    });
    return { id: fixture.id, blockId: "variants-block", variantIds };
  }

  async function setBudget(onCap: "stop" | "ask"): Promise<void> {
    const costService = await cost();
    costService.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 10_000, outputTokens: 0 },
      pricing: { inputPerMillion: 1000, outputPerMillion: 0, currency: "USD" },
    });
    const view = await api(baseUrl, "GET", "/ai/budget");
    const spent = view.body.spent;
    const limit = Math.max(0.000001, Number((spent / 2).toFixed(6)));
    const saved = await api(baseUrl, "PUT", "/ai/budget", {
      limit,
      daily: null,
      currency: "USD",
      warningThreshold: 0.8,
      hardStopThreshold: 1,
      providerCaps: {},
      agentCaps: {},
      perRun: null,
      perTask: null,
      onCap,
      askAbove: null,
      cheaperAtAlert: false,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function clearBudget(): Promise<void> {
    const saved = await api(baseUrl, "PUT", "/ai/budget", {
      limit: null,
      daily: null,
      currency: "USD",
      warningThreshold: 0.8,
      hardStopThreshold: 1,
      providerCaps: {},
      agentCaps: {},
      perRun: null,
      perTask: null,
      onCap: "stop",
      askAbove: null,
      cheaperAtAlert: false,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const provider = await api(baseUrl, "POST", "/providers", {
      id: "local",
      label: "local",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "alpha" }],
      apiKey: "ps-batches-key",
    });
    expect(provider.status, provider.text).toBe(201);
    const costed = await api(baseUrl, "POST", "/providers", {
      id: "costed",
      label: "costed",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [
        { id: "unknown-model" },
        { id: "catalog-model" },
        { id: "builtin-model" },
        { id: "typed-model" },
      ],
      apiKey: "ps-cost-key",
    });
    expect(costed.status, costed.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C32] creates one queued completion per variant of a text block and per item of a data block with the other blocks at their active choice", async () => {
    const projectId = await project("Batch variants");
    const fixture = await createPrompt(baseUrl, projectId, "Two blocks");
    await patchPromptBody(baseUrl, fixture.id, {
      provider: "mock",
      model: "mock-model",
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "block-a",
              kind: "text",
              muted: false,
              activeId: "a-1",
              variants: [{ id: "a-1" }, { id: "a-2" }],
            },
            {
              id: "block-b",
              kind: "text",
              muted: false,
              activeId: "b-1",
              variants: [{ id: "b-1" }, { id: "b-2" }],
            },
          ],
        },
      ],
      texts: { "a-1": "Alpha one", "a-2": "Alpha two", "b-1": "Beta one", "b-2": "Beta two" },
    });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId: "block-a",
    });
    expect(created.status, created.text).toBe(202);
    expect(typeof created.body.batchId).toBe("string");
    expect(created.body.batchId.length).toBeGreaterThan(0);
    expect(created.body.completions).toHaveLength(2);
    for (const completion of created.body.completions) {
      expect(completion.status).toBe("queued");
      expect(completion.batchId).toBe(created.body.batchId);
    }
    const userTexts = created.body.completions.map(
      (row: any) => row.sent.find((message: any) => message.role === "user").text
    );
    expect(userTexts).toEqual(["Alpha one\n\nBeta one", "Alpha two\n\nBeta one"]);
    const done = await waitBatch(fixture.id, created.body.batchId);
    expect(done.every((row: any) => row.status === "done")).toBe(true);

    const dataset = await createDataset(baseUrl, projectId, { name: "Batch data" });
    await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      prefix: "[",
      suffix: "]",
    });
    const first = await addDatasetItem(baseUrl, dataset.id, { text: "I1" });
    const second = await addDatasetItem(baseUrl, dataset.id, { text: "I2" });
    const prompt = await promptWithDataBlock(baseUrl, projectId, dataset.id, [first, second], {
      activeId: second.id,
      text: "Task",
    });
    const dataBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${prompt.id}/batches`, {
      blockId: prompt.dataBlockId,
    });
    expect(dataBatch.status, dataBatch.text).toBe(202);
    expect(dataBatch.body.completions).toHaveLength(2);
    for (const completion of dataBatch.body.completions) {
      expect(completion.status).toBe("queued");
    }
    const dataTexts = dataBatch.body.completions.map(
      (row: any) => row.sent.find((message: any) => message.role === "user").text
    );
    // Items are queued in item order (top first): the item added last comes first.
    expect(dataTexts).toEqual(["Task\n\n[I2]", "Task\n\n[I1]"]);
  });

  it("[C33] starting a batch does not change the active choice of the block", async () => {
    const projectId = await project("Batch active");
    const fixture = await variantsPrompt(projectId, ["One", "Two", "Three"], { activeIndex: 1 });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId: fixture.blockId,
    });
    expect(created.status, created.text).toBe(202);
    const view = await readPrompt(baseUrl, fixture.id);
    const block = view.messages
      .flatMap((message: any) => message.blocks)
      .find((entry: any) => entry.id === fixture.blockId);
    expect(block.activeId).toBe(fixture.variantIds[1]);
    await waitBatch(fixture.id, created.body.batchId);
    const after = await readPrompt(baseUrl, fixture.id);
    const blockAfter = after.messages
      .flatMap((message: any) => message.blocks)
      .find((entry: any) => entry.id === fixture.blockId);
    expect(blockAfter.activeId).toBe(fixture.variantIds[1]);
  });

  it("[C34] answers 422 and creates nothing when the block has one variant, none or is muted", async () => {
    const projectId = await project("Batch refusal");
    const single = await variantsPrompt(projectId, ["Only one"]);
    const singleBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${single.id}/batches`, {
      blockId: single.blockId,
    });
    expect(singleBatch.status).toBe(422);
    expect((await readCompletions(single.id)).total).toBe(0);

    const muted = await variantsPrompt(projectId, ["One", "Two"], { muted: true });
    const mutedBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${muted.id}/batches`, {
      blockId: muted.blockId,
    });
    expect(mutedBatch.status).toBe(422);
    expect((await readCompletions(muted.id)).total).toBe(0);

    const dataset = await createDataset(baseUrl, projectId, { name: "No items" });
    const emptyData = await promptWithDataBlock(baseUrl, projectId, dataset.id, []);
    const emptyBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${emptyData.id}/batches`, {
      blockId: emptyData.dataBlockId,
    });
    expect(emptyBatch.status).toBe(422);
    expect((await readCompletions(emptyData.id)).total).toBe(0);
  });

  it("[C35] answers 409 with the reason and stores no completion for a paused or archived project, a budget stop or ask, and a gate refusal at the POST", async () => {
    const pausedProject = await project("Batch paused");
    const paused = await variantsPrompt(pausedProject, ["One", "Two"]);
    expect((await api(baseUrl, "POST", `/projects/${pausedProject}/pause`, {})).status).toBeLessThan(300);
    const pausedBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${paused.id}/batches`, {
      blockId: paused.blockId,
    });
    expect(pausedBatch.status).toBe(409);
    expect(pausedBatch.text.toLowerCase()).toContain("paused");
    expect((await readCompletions(paused.id)).total).toBe(0);

    const archivedProject = await project("Batch archived");
    const archived = await variantsPrompt(archivedProject, ["One", "Two"]);
    expect((await api(baseUrl, "POST", `/projects/${archivedProject}/archive`)).status).toBeLessThan(300);
    const archivedBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${archived.id}/batches`, {
      blockId: archived.blockId,
    });
    expect(archivedBatch.status).toBe(409);
    expect(archivedBatch.text.toLowerCase()).toContain("archived");
    expect((await readCompletions(archived.id)).total).toBe(0);

    const budgetStop = await variantsPrompt(await project("Batch budget stop"), ["One", "Two"]);
    await setBudget("stop");
    try {
      const refused = await api(baseUrl, "POST", `/prompt-studio/prompts/${budgetStop.id}/batches`, {
        blockId: budgetStop.blockId,
      });
      expect(refused.status).toBe(409);
      expect(refused.text.length).toBeGreaterThan(0);
      expect((await readCompletions(budgetStop.id)).total).toBe(0);
    } finally {
      await clearBudget();
    }

    const budgetAsk = await variantsPrompt(await project("Batch budget ask"), ["One", "Two"]);
    await setBudget("ask");
    try {
      const refused = await api(baseUrl, "POST", `/prompt-studio/prompts/${budgetAsk.id}/batches`, {
        blockId: budgetAsk.blockId,
      });
      expect(refused.status).toBe(409);
      expect(refused.text.length).toBeGreaterThan(0);
      expect((await readCompletions(budgetAsk.id)).total).toBe(0);
    } finally {
      await clearBudget();
    }

    const gatedProject = await project("Batch gate");
    const gated = await variantsPrompt(gatedProject, ["One", "Two"]);
    const gate = await libService<any>("harness-llm-call-gate");
    const dispose = gate.use(async (call: any) =>
      call.projectId === gatedProject
        ? { reason: "Gate refused this batch at the POST", ask: false }
        : undefined
    );
    try {
      const refused = await api(baseUrl, "POST", `/prompt-studio/prompts/${gated.id}/batches`, {
        blockId: gated.blockId,
      });
      expect(refused.status).toBe(409);
      expect(refused.text).toContain("Gate refused this batch at the POST");
      expect((await readCompletions(gated.id)).total).toBe(0);
    } finally {
      dispose();
    }
  });

  it("[C36] answers 404 for an unknown prompt id or a blockId not in the prompt", async () => {
    const projectId = await project("Batch not found");
    const fixture = await variantsPrompt(projectId, ["One", "Two"]);
    const noPrompt = await api(baseUrl, "POST", `/prompt-studio/prompts/unknown-prompt/batches`, {
      blockId: fixture.blockId,
    });
    expect(noPrompt.status).toBe(404);
    const noBlock = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId: "missing-block",
    });
    expect(noBlock.status).toBe(404);
    expect((await readCompletions(fixture.id)).total).toBe(0);
  });

  it("[C37] runs 4 completions at a time in variant order while more than 4 are queued", async () => {
    const projectId = await project("Batch order");
    const texts = ["Variant 1", "Variant 2", "Variant 3", "Variant 4", "Variant 5", "Variant 6"];
    const fixture = await variantsPrompt(projectId, texts, { provider: "local", model: "alpha" });
    fake.requests.length = 0;
    fake.replies.length = 0;
    fake.resetConcurrency();
    for (let index = 0; index < texts.length; index += 1) {
      fake.replies.push({ text: `answer ${index + 1}`, delayMs: 250 });
    }
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId: fixture.blockId,
    });
    expect(created.status, created.text).toBe(202);
    expect(created.body.completions).toHaveLength(6);
    const done = await waitBatch(fixture.id, created.body.batchId, 30000);
    expect(done.every((row: any) => row.status === "done")).toBe(true);
    const chats = fake.requests.filter((entry) => entry.url.includes("/chat/completions"));
    expect(chats).toHaveLength(6);
    expect(fake.maxActive).toBe(4);
    const order = chats.map((entry) => entry.body.messages[0].content);
    expect(order).toEqual(texts);
  });

  it("[C38] when one completion of a batch fails the rest still runs and ends done", async () => {
    const projectId = await project("Batch failure");
    const texts = ["One", "Two", "Three", "Four", "Five", "Six"];
    const fixture = await variantsPrompt(projectId, texts, {
      provider: "local",
      model: "alpha",
    });
    fake.requests.length = 0;
    fake.replies.length = 0;
    fake.resetConcurrency();
    fake.replies.push(
      { error: "upstream failed this call", delayMs: 120 },
      { text: "fine 2", delayMs: 120 },
      { text: "fine 3", delayMs: 120 },
      { text: "fine 4", delayMs: 120 },
      { text: "fine 5", delayMs: 120 },
      { text: "fine 6", delayMs: 120 }
    );
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId: fixture.blockId,
    });
    expect(created.status, created.text).toBe(202);
    const done = await waitBatch(fixture.id, created.body.batchId, 30000);
    const failed = done.filter((row: any) => row.status === "failed");
    const finished = done.filter((row: any) => row.status === "done");
    expect(failed).toHaveLength(1);
    expect(finished).toHaveLength(5);
    expect(failed[0].error).toContain("upstream failed this call");
    expect(finished.map((row: any) => row.output).sort()).toEqual([
      "fine 2",
      "fine 3",
      "fine 4",
      "fine 5",
      "fine 6",
    ]);
  });

  it("[C39] when the gate refuses a completion of a batch just before it starts it becomes failed with the reason and no model call is made for it", async () => {
    const projectId = await project("Batch gate live");
    const fixture = await variantsPrompt(projectId, ["One", "Two", "Three"], {
      provider: "local",
      model: "alpha",
    });
    fake.requests.length = 0;
    fake.replies.length = 0;
    fake.resetConcurrency();
    for (let index = 0; index < 3; index += 1) {
      fake.replies.push({ text: `ok ${index}`, delayMs: 200 });
    }
    const gate = await libService<any>("harness-llm-call-gate");
    // The POST asks the gate with the prompt id; the completions ask with their own id. The
    // second completion start is refused, every other check passes.
    let starts = 0;
    const dispose = gate.use(async (call: any) => {
      if (call.runId === fixture.id) return undefined;
      starts += 1;
      return starts === 2
        ? { reason: "Gate refused just before start", ask: false }
        : undefined;
    });
    try {
      const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
        blockId: fixture.blockId,
      });
      expect(created.status, created.text).toBe(202);
      const done = await waitBatch(fixture.id, created.body.batchId, 20000);
      const failedRows = done.filter((row: any) => row.status === "failed");
      expect(failedRows).toHaveLength(1);
      expect(failedRows[0].error).toContain("Gate refused just before start");
      expect(done.filter((row: any) => row.status === "done")).toHaveLength(2);
      const chats = fake.requests.filter((entry) => entry.url.includes("/chat/completions"));
      expect(chats).toHaveLength(2);
      const sent = failedRows[0].sent.find((message: any) => message.role === "user").text;
      expect(chats.map((entry) => entry.body.messages[0].content)).not.toContain(sent);
    } finally {
      dispose();
    }
  });

  it("[C40] cancels every queued and running completion of a batch and no completion of another batch", async () => {
    const projectId = await project("Batch cancel");
    const fixture = await variantsPrompt(
      projectId,
      ["One", "Two", "Three", "Four", "Five", "Six"],
      { provider: "local", model: "alpha" }
    );
    const other = await variantsPrompt(projectId, ["Other one", "Other two"], {
      provider: "local",
      model: "alpha",
    });
    fake.replies.length = 0;
    for (let index = 0; index < 8; index += 1) {
      fake.replies.push({ text: `ok ${index}`, delayMs: 350 });
    }
    const batch = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId: fixture.blockId,
    });
    expect(batch.status, batch.text).toBe(202);
    const otherBatch = await api(baseUrl, "POST", `/prompt-studio/prompts/${other.id}/batches`, {
      blockId: other.blockId,
    });
    expect(otherBatch.status, otherBatch.text).toBe(202);
    const cancelled = await api(
      baseUrl,
      "POST",
      `/prompt-studio/batches/${batch.body.batchId}/cancel`
    );
    expect(cancelled.status, cancelled.text).toBe(200);
    expect(cancelled.body.cancelled).toBe(6);
    const again = await api(
      baseUrl,
      "POST",
      `/prompt-studio/batches/${batch.body.batchId}/cancel`
    );
    expect(again.status).toBe(200);
    expect(again.body.cancelled).toBe(0);
    const rows = (await readCompletions(fixture.id)).rows.filter(
      (row: any) => row.batchId === batch.body.batchId
    );
    expect(rows.every((row: any) => row.status === "cancelled")).toBe(true);
    const otherDone = await waitBatch(other.id, otherBatch.body.batchId, 20000);
    expect(otherDone.every((row: any) => row.status === "done")).toBe(true);
    const unknown = await api(baseUrl, "POST", `/prompt-studio/batches/unknown-batch/cancel`);
    expect(unknown.status).toBe(404);
  });

  it("[C41] announces each completion state change on the PromptStudio update source for the prompt", async () => {
    const updates = await libService<any>("harness-update-sources");
    const projectId = await project("Batch updates");
    const fixture = await variantsPrompt(projectId, ["One", "Two"], {
      provider: "local",
      model: "alpha",
    });
    fake.replies.length = 0;
    fake.replies.push({ text: "ok one", delayMs: 250 }, { text: "ok two", delayMs: 250 });
    const topic = updateTopic("PromptStudio", fixture.id);
    const events: Array<{ id: string; statuses: Record<string, string> }> = [];
    const page = `batch-page-${randomUUID()}`;
    const observer = {
      refresh: async (name: string, _event: string, id: string) => {
        if (name !== "PromptStudio" || id !== fixture.id) return;
        const response = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        events.push({
          id,
          statuses: Object.fromEntries(
            response.body.rows.map((row: any) => [row.id, row.status])
          ),
        });
      },
    };
    updates.adapter().observe(observer);
    updates.follow(page, [topic]);
    try {
      await waitFor(async () => (events.length >= 1 ? true : undefined), 5000, "initial read");
      const before = events.length;
      const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
        blockId: fixture.blockId,
      });
      expect(created.status, created.text).toBe(202);
      await waitBatch(fixture.id, created.body.batchId, 20000);
      await waitFor(
        async () => {
          const last = events[events.length - 1];
          const values = last ? Object.values(last.statuses) : [];
          return values.length === 2 && values.every((status) => status === "done")
            ? true
            : undefined;
        },
        5000,
        "live done state"
      );
      expect(events.length).toBeGreaterThan(before);
      const seen = new Set<string>();
      for (const event of events.slice(before)) {
        for (const status of Object.values(event.statuses)) seen.add(status);
      }
      expect(seen.has("done")).toBe(true);
      expect([...seen].some((status) => status === "queued" || status === "running")).toBe(true);
    } finally {
      updates.unfollow?.(page);
    }
  });

  it("[C42] prices every completion of a batch through priceFor: typed over built-in, built-in over catalog, and unknown never zero", async () => {
    const projectId = await project("Batch cost");
    const costService = await cost();
    const usage = { inputTokens: 1000, outputTokens: 500 };
    async function run(
      model: string,
      setup?: () => void,
      cleanup?: () => void
    ): Promise<any[]> {
      const fixture = await variantsPrompt(projectId, ["One", "Two"], {
        provider: "costed",
        model,
      });
      fake.requests.length = 0;
      fake.replies.length = 0;
      fake.replies.push({ text: "a", usage }, { text: "b", usage });
      setup?.();
      try {
        const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
          blockId: fixture.blockId,
        });
        expect(created.status, created.text).toBe(202);
        return await waitBatch(fixture.id, created.body.batchId, 20000);
      } finally {
        cleanup?.();
      }
    }

    const unknown = await run("unknown-model");
    for (const row of unknown) {
      expect(row.status).toBe("done");
      expect(row.priceKnown).toBe(false);
      expect(row.cost).toBeUndefined();
      expect(row.currency).toBeUndefined();
    }

    const catalog = await run(
      "catalog-model",
      () =>
        costService.setModelPrices("catalog", "costed", {
          "catalog-model": { inputPerMillion: 10, outputPerMillion: 20, currency: "USD" },
        }),
      () => costService.setModelPrices("catalog", "costed", {})
    );
    for (const row of catalog) {
      expect(row.priceKnown).toBe(true);
      expect(row.currency).toBe("USD");
      expect(row.cost).toBeCloseTo((1000 / 1e6) * 10 + (500 / 1e6) * 20, 10);
    }

    let registered = false;
    const builtIn = await run(
      "builtin-model",
      () => {
        costService.registerPrice("costed", "builtin-model", {
          inputPerMillion: 1,
          outputPerMillion: 1,
          currency: "USD",
        });
        costService.setModelPrices("catalog", "costed", {
          "builtin-model": { inputPerMillion: 10, outputPerMillion: 20, currency: "USD" },
        });
        registered = true;
      },
      () => costService.setModelPrices("catalog", "costed", {})
    );
    expect(registered).toBe(true);
    for (const row of builtIn) {
      expect(row.priceKnown).toBe(true);
      expect(row.cost).toBeCloseTo((1000 / 1e6) * 1 + (500 / 1e6) * 1, 10);
    }

    const typed = await run(
      "typed-model",
      () => {
        costService.registerPrice("costed", "typed-model", {
          inputPerMillion: 1,
          outputPerMillion: 1,
          currency: "USD",
        });
        costService.setModelPrices("catalog", "costed", {
          "typed-model": { inputPerMillion: 10, outputPerMillion: 20, currency: "USD" },
        });
        costService.setModelPrices("typed", "costed", {
          "typed-model": { inputPerMillion: 100, outputPerMillion: 200, currency: "USD" },
        });
      },
      () => {
        costService.setModelPrices("typed", "costed", {});
        costService.setModelPrices("catalog", "costed", {});
      }
    );
    for (const row of typed) {
      expect(row.priceKnown).toBe(true);
      expect(row.cost).toBeCloseTo((1000 / 1e6) * 100 + (500 / 1e6) * 200, 10);
    }
  });
});
