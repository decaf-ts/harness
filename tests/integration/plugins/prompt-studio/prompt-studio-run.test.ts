import "reflect-metadata";
import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import { resetHarnessProcessState } from "../../server/server-support";
import {
  api,
  bootPromptStudio,
  configurePrompt,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  PROVIDERS_PLUGIN,
  startFakeLlm,
  waitCompletion,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-run-");

describe("Prompt Studio runs", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSR${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function addProvider(
    id: string,
    models: Array<Record<string, unknown>>,
    apiKey = `ps-key-${id}`
  ): Promise<void> {
    const created = await api(baseUrl, "POST", "/providers", {
      id,
      label: id,
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models,
      apiKey,
    });
    expect(created.status, created.text).toBe(201);
  }

  async function generateFor(
    promptId: string,
    expected: string[] = ["done", "failed", "cancelled", "interrupted"]
  ): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    return waitCompletion(baseUrl, promptId, created.body.id, expected, 15000);
  }

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    await addProvider("local", [{ id: "alpha" }]);
    await addProvider("secret", [{ id: "gamma" }], "sk-integration-secret-key-123");
    await addProvider("priced", [
      { id: "beta", inputPerMillion: 2, outputPerMillion: 4, currency: "USD" },
    ]);
    await addProvider("unpriced", [{ id: "delta" }]);
    await addProvider("thinking", [{ id: "think", reasoningEfforts: ["low", "high"] }]);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C51] calls the chosen provider and model only, sends to its address and never shuts down the shared client", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run provider");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Provider check", {}, "local", "alpha");
    const llm = await libService<any>("harness-llm");
    const clientFor = vi.spyOn(Object.getPrototypeOf(llm), "clientFor");
    const shared = llm.client;
    const shutdown = vi.spyOn(Object.getPrototypeOf(shared), "shutdown");
    const stream = vi.spyOn(Object.getPrototypeOf(shared), "stream");
    const chats = (): any[] =>
      fake.requests.filter((entry) => entry.url.includes("/chat/completions"));
    fake.replies.push({ text: "from local" });
    try {
      const before = chats().length;
      const done = await generateFor(fixture.id, ["done"]);
      expect(done.status).toBe("done");
      expect(done.model).toBe("alpha");
      expect(clientFor).toHaveBeenCalledWith("local", "alpha");
      expect(chats()).toHaveLength(before + 1);
      const last = chats()[chats().length - 1];
      expect(last.url).toContain("/v1/chat/completions");
      expect(last.auth).toBe("Bearer ps-key-local");
      expect(last.body.model).toBe("alpha");
      expect(shutdown).not.toHaveBeenCalled();

      const sharedFixture = await createPrompt(baseUrl, projectId);
      await configurePrompt(baseUrl, sharedFixture, "Shared client", {}, "mock", "mock-model");
      const sharedDone = await generateFor(sharedFixture.id, ["done"]);
      expect(sharedDone.status).toBe("done");
      expect(shutdown).not.toHaveBeenCalled();

      const requestsBefore = chats().length;
      const streamCallsBefore = stream.mock.calls.length;
      const ghost = await createPrompt(baseUrl, projectId);
      await configurePrompt(baseUrl, ghost, "Unknown provider", {}, "ghost-provider", "ghost-model");
      const failed = await generateFor(ghost.id, ["failed"]);
      expect(failed.status).toBe("failed");
      expect(clientFor).toHaveBeenCalledWith("ghost-provider", "ghost-model");
      expect(chats().length).toBe(requestsBefore);
      expect(stream.mock.calls.length).toBe(streamCallsBefore);
      expect(shutdown).not.toHaveBeenCalled();
    } finally {
      clientFor.mockRestore();
      shutdown.mockRestore();
      stream.mockRestore();
    }
  });

  it("[C52] sends only the prompt system text and one user message, with no tools, harness prompt or notes", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run request");
    const fixture = await createPrompt(baseUrl, projectId);
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const messages = current.body.messages;
    const user = messages.find((message: any) => message.role === "user");
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.body.revision,
      provider: "local",
      model: "alpha",
      notes: "SECRET-NOTES-NOT-SENT",
      messages: [
        {
          role: "system",
          blocks: [
            {
              id: "sys-block",
              name: "System",
              kind: "text",
              muted: false,
              activeId: "sys-variant",
              variants: [{ id: "sys-variant", name: "main" }],
            },
          ],
        },
        user,
      ],
      texts: {
        "sys-variant": "You are a prompt studio tester",
        [fixture.variantId]: "The user asks one thing",
      },
    });
    expect(patched.status, patched.text).toBe(200);
    fake.replies.push({ text: "ok" });
    const done = await generateFor(fixture.id, ["done"]);
    expect(done.status).toBe("done");
    const request = fake.requests[fake.requests.length - 1].body;
    expect(request.model).toBe("alpha");
    expect(request.messages).toHaveLength(2);
    expect(request.messages[0]).toMatchObject({
      role: "system",
      content: "You are a prompt studio tester",
    });
    expect(request.messages[1]).toMatchObject({
      role: "user",
      content: "The user asks one thing",
    });
    expect(request.tools).toBeUndefined();
    const raw = JSON.stringify(request);
    expect(raw).not.toContain("SECRET-NOTES-NOT-SENT");
    expect(raw).not.toContain("harness:workspace");
    expect(raw.toLowerCase()).not.toContain("project instructions");
    expect(raw.toLowerCase()).not.toContain("tools:");
  });

  it("[C53] stores output, usage, duration, answering model and cost on done", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run done");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Answer me", {}, "priced", "beta");
    fake.replies.push({
      text: "The final answer",
      model: "beta-served-2026",
      usage: { inputTokens: 120, outputTokens: 30 },
    });
    const done = await generateFor(fixture.id, ["done"]);
    expect(done.status).toBe("done");
    expect(done.output).toBe("The final answer");
    expect(done.answeredModel).toBe("beta-served-2026");
    expect(done.usage).toMatchObject({ inputTokens: 120, outputTokens: 30 });
    expect(typeof done.durationMs).toBe("number");
    expect(done.durationMs).toBeGreaterThanOrEqual(0);
    expect(typeof done.startedAt).toBe("number");
    expect(done.priceKnown).toBe(true);
    expect(done.currency).toBe("USD");
    expect(done.cost).toBeCloseTo(120 / 1e6 * 2 + 30 / 1e6 * 4, 10);
  });

  it("[C54] stores the provider error on failed without the API key", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run failed");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Fail me", {}, "secret", "gamma");
    fake.replies.push({
      error: "Upstream refused the request for key sk-integration-secret-key-123",
    });
    const failed = await generateFor(fixture.id, ["failed"]);
    expect(failed.status).toBe("failed");
    expect(typeof failed.error).toBe("string");
    expect(failed.error.length).toBeGreaterThan(0);
    expect(failed.error).not.toContain("sk-integration-secret-key-123");
  });

  it("[C56] records cost once with the completion identity, stores it and reports it with no session or agent", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run cost");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Cost me", {}, "priced", "beta");
    const costService = await libService<any>("harness-cost");
    const originalRecord = costService.record.bind(costService);
    const recordedInputs: any[] = [];
    const recordSpy = vi
      .spyOn(costService, "record")
      .mockImplementation((input: any) => {
        recordedInputs.push(input);
        return originalRecord(input);
      });
    try {
      fake.replies.push({
        text: "costed",
        usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
      });
      const created = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(created.status).toBe(202);
      const done = await waitCompletion(baseUrl, fixture.id, created.body.id, ["done"], 15000);
      expect(done.status).toBe("done");
      expect(recordSpy).toHaveBeenCalledTimes(1);
      expect(recordedInputs).toHaveLength(1);
      expect(recordedInputs[0].id).toBe(done.id);
      expect(recordedInputs[0].projectId).toBe(projectId);
      expect(done.priceKnown).toBe(true);
      expect(done.cost).toBeCloseTo(4, 8);
      expect(done.currency).toBe("USD");
      const row = (await costService.rows()).find((entry: any) => entry.id === done.id);
      expect(row).toBeTruthy();
      expect(row.projectId).toBe(projectId);
      expect(row.sessionId).toBeUndefined();
      expect(row.agentId).toBeUndefined();
      const report = await api(baseUrl, "GET", "/ai/cost");
      expect(report.status).toBe(200);
      expect(report.body.some((entry: any) => entry.id === done.id)).toBe(true);
      const budget = await api(baseUrl, "GET", "/ai/budget");
      expect(budget.status).toBe(200);
      expect(budget.body.spent).toBeGreaterThanOrEqual(4);
    } finally {
      recordSpy.mockRestore();
    }

    const unpricedFixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, unpricedFixture, "No price", {}, "unpriced", "delta");
    fake.replies.push({ text: "unknown price", usage: { inputTokens: 50, outputTokens: 5 } });
    const unpriced = await generateFor(unpricedFixture.id, ["done"]);
    expect(unpriced.status).toBe("done");
    expect(unpriced.priceKnown).toBe(false);
    expect(unpriced.cost).toBeUndefined();
    expect(unpriced.currency).toBeUndefined();
  });

  it("[params] freezes only the parameters the chosen model takes and sends", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run params");

    const mockFixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(
      baseUrl,
      mockFixture,
      "Reasoning kept on switch",
      { params: { temperature: 0.3, reasoningEffort: "high" } },
      "thinking",
      "think"
    );
    const switchedToMock = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/prompts/${mockFixture.id}`,
      {
        revision: (await api(baseUrl, "GET", `/prompt-studio/prompts/${mockFixture.id}`)).body
          .revision,
        provider: "mock",
        model: "mock-model",
      }
    );
    expect(switchedToMock.status, switchedToMock.text).toBe(200);
    expect(switchedToMock.body.params).toEqual({
      temperature: 0.3,
      reasoningEffort: "high",
    });
    fake.replies.push({ text: "ok" });
    const mockQueued = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${mockFixture.id}/completions`
    );
    expect(mockQueued.status, mockQueued.text).toBe(202);
    expect(mockQueued.body.params).toEqual({ temperature: 0.3 });
    await waitCompletion(baseUrl, mockFixture.id, mockQueued.body.id, ["done", "failed"], 15000);

    const providerId = `anth-${randomUUID().slice(0, 6)}`;
    const registered = await api(baseUrl, "POST", "/providers", {
      id: providerId,
      label: providerId,
      protocol: "anthropic-messages",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "anth-model" }],
      apiKey: `ps-key-${providerId}`,
    });
    expect(registered.status, registered.text).toBe(201);
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(
      baseUrl,
      fixture,
      "Seed kept",
      { params: { temperature: 0.4, seed: 7 } },
      "local",
      "alpha"
    );
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const switched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.body.revision,
      provider: providerId,
      model: "anth-model",
    });
    expect(switched.status, switched.text).toBe(200);
    expect(switched.body.params).toEqual({ temperature: 0.4, seed: 7 });
    fake.replies.push({ text: "ok" });
    const queued = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    expect(queued.status, queued.text).toBe(202);
    expect(queued.body.params).toEqual({ temperature: 0.4 });
    await api(baseUrl, "POST", `/prompt-studio/completions/${queued.body.id}/cancel`);
  });

  it("[cost] stores unknown cost, never zero, when a priced answer reports no usage", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run no usage");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "No usage", {}, "priced", "beta");
    fake.replies.push({ text: "answered without usage", noUsage: true });
    const done = await generateFor(fixture.id, ["done"]);
    expect(done.status).toBe("done");
    expect(done.output).toBe("answered without usage");
    expect(done.priceKnown).toBe(false);
    expect(done.cost).toBeUndefined();
    expect(done.currency).toBeUndefined();
    expect(done.usage).toBeUndefined();
    const costService = await libService<any>("harness-cost");
    expect(costService.rows().some((row: any) => row.id === done.id)).toBe(false);
  });

  it("[temperature] keeps a stored value above the anthropic maximum as not sent", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run temperature");
    const providerId = `anth-temp-${randomUUID().slice(0, 6)}`;
    const registered = await api(baseUrl, "POST", "/providers", {
      id: providerId,
      label: providerId,
      protocol: "anthropic-messages",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "anth-claude" }],
      apiKey: `ps-key-${providerId}`,
    });
    expect(registered.status, registered.text).toBe(201);
    const fixture = await createPrompt(baseUrl, projectId);
    const stored = await configurePrompt(
      baseUrl,
      fixture,
      "Warm text",
      { params: { temperature: 1.5 } },
      "local",
      "alpha"
    );
    expect(stored.params.temperature).toBe(1.5);
    const switched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: stored.revision,
      provider: providerId,
      model: "anth-claude",
    });
    expect(switched.status, switched.text).toBe(200);
    expect(switched.body.params).toEqual({ temperature: 1.5 });
    const newHigher = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: switched.body.revision,
      params: { temperature: 1.8 },
    });
    expect(newHigher.status, newHigher.text).toBe(422);
    expect(newHigher.text).toContain("temperature");
    const patchedOther = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: switched.body.revision,
      params: { temperature: 1.5, maxTokens: 120 },
    });
    expect(patchedOther.status, patchedOther.text).toBe(200);
    expect(patchedOther.body.params).toEqual({ temperature: 1.5, maxTokens: 120 });
    fake.replies.push({ text: "slow", delayMs: 2000 });
    const queued = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(queued.status, queued.text).toBe(202);
    expect(queued.body.params).toEqual({ maxTokens: 120 });
    const cancelled = await api(
      baseUrl,
      "POST",
      `/prompt-studio/completions/${queued.body.id}/cancel`
    );
    expect(cancelled.status, cancelled.text).toBe(200);
  });

  it("[C57] freezes sent, hash, fragments, variables and params against later prompt and item edits", async () => {
    fake.replies.length = 0;
    const projectId = await project("Run frozen");
    const service = await libService<any>("harness-prompt-studio");
    await service.setProjectVariables(projectId, { project: "Proj" });
    const dataset = await service.createDataset(projectId, {
      name: "Frozen data",
      prefix: "",
      suffix: "",
    });
    const item = await service.createItem(dataset.id, { name: "Item one", order: 0 });
    await service.saveOwnerVersion(projectId, item.id, "Item text v1");
    const fixture = await createPrompt(baseUrl, projectId);
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const user = current.body.messages.find((message: any) => message.role === "user");
    const messages = [
      current.body.messages.find((message: any) => message.role === "system"),
      {
        ...user,
        blocks: [
          ...user.blocks,
          {
            id: "data-block",
            name: "Data",
            kind: "data",
            datasetId: dataset.id,
            muted: false,
            activeId: item.id,
            variants: [],
          },
        ],
      },
    ];
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.body.revision,
      provider: "priced",
      model: "beta",
      params: { temperature: 0.25, maxTokens: 50 },
      messages,
      texts: { [fixture.variantId]: "Hello {{name}} from {{project}}" },
    });
    expect(patched.status, patched.text).toBe(200);
    await service.setPromptVariables(fixture.id, { name: "Ada" });
    fake.replies.push({ text: "frozen answer" });
    const done = await generateFor(fixture.id, ["done"]);
    expect(done.status).toBe("done");
    expect(done.sent).toEqual([
      { role: "system", text: "" },
      { role: "user", text: "Hello Ada from Proj\n\nItem text v1" },
    ]);
    expect(done.hash).toBe(
      createHash("sha256").update(JSON.stringify(done.sent)).digest("hex")
    );
    expect(done.fragments).toHaveLength(2);
    expect(done.fragments[0]).toMatchObject({
      role: "user",
      blockId: user.blocks[0].id,
      refId: fixture.variantId,
      versionNumber: 1,
      text: "Hello Ada from Proj",
    });
    expect(done.fragments[1]).toMatchObject({
      role: "user",
      blockId: "data-block",
      refId: item.id,
      versionNumber: 1,
      text: "Item text v1",
    });
    expect(done.variables).toEqual([
      { name: "name", scope: "prompt", value: "Ada" },
      { name: "project", scope: "project", value: "Proj" },
    ]);
    expect(done.params).toEqual({ temperature: 0.25, maxTokens: 50 });
    const frozen = {
      sent: done.sent,
      hash: done.hash,
      fragments: done.fragments,
      variables: done.variables,
      params: done.params,
    };

    const latest = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const edited = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: latest.body.revision,
      params: { temperature: 0.9 },
      texts: { [fixture.variantId]: "Changed {{name}} from {{project}}" },
    });
    expect(edited.status, edited.text).toBe(200);
    await service.setPromptVariables(fixture.id, { name: "Grace" });
    await service.setProjectVariables(projectId, { project: "Other" });
    const itemSaved = await service.saveOwnerVersion(projectId, item.id, "Item text v2");
    expect(itemSaved.number).toBe(2);
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions?limit=100`);
    const stored = read.body.rows.find((row: any) => row.id === done.id);
    expect(stored.sent).toEqual(frozen.sent);
    expect(stored.hash).toBe(frozen.hash);
    expect(stored.fragments).toEqual(frozen.fragments);
    expect(stored.variables).toEqual(frozen.variables);
    expect(stored.params).toEqual(frozen.params);
  });
});

describe("Prompt Studio runs with cost collection off", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let offRoot = "";
  const ORIGINAL_COST = process.env.HARNESS__AI__COST;

  beforeAll(async () => {
    resetHarnessProcessState();
    const prepared = prepareEnv("harness-ps-run-off-");
    offRoot = prepared.root;
    process.env.HARNESS__AI__COST = "false";
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "priced-off",
      label: "priced-off",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [
        { id: "beta-off", inputPerMillion: 2, outputPerMillion: 4, currency: "USD" },
      ],
      apiKey: "ps-key-off",
    });
    expect(created.status, created.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    if (ORIGINAL_COST === undefined) delete process.env.HARNESS__AI__COST;
    else process.env.HARNESS__AI__COST = ORIGINAL_COST;
    resetHarnessProcessState();
    await removeDir(offRoot);
  });

  it("[C56] stores the completion cost from priceFor with cost collection off and records no cost row", async () => {
    const projectId = await newProject(
      baseUrl,
      "Run cost off",
      `PSOFF${randomUUID().slice(0, 6).toUpperCase()}`
    );
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Cost off", {}, "priced-off", "beta-off");
    fake.replies.push({
      text: "costed with collection off",
      usage: { inputTokens: 1_000_000, outputTokens: 500_000 },
    });
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, fixture.id, created.body.id, ["done"], 15000);
    expect(done.status).toBe("done");
    expect(done.priceKnown).toBe(true);
    expect(done.cost).toBeCloseTo(4, 8);
    expect(done.currency).toBe("USD");
    const costService = await libService<any>("harness-cost");
    expect(costService.collecting).toBe(false);
    expect(costService.rows().some((row: any) => row.id === done.id)).toBe(false);
  });

  it("[cost] prices a completion with cost collection off through CostService, cached tokens included", async () => {
    const projectId = await newProject(
      baseUrl,
      "Run cost off cache",
      `PSOFFC${randomUUID().slice(0, 6).toUpperCase()}`
    );
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Cost off cached", {}, "mock", "mock-model");
    const costService = await libService<any>("harness-cost");
    costService.registerPrice("mock", "mock-model", {
      inputPerMillion: 2,
      outputPerMillion: 4,
      cacheReadPerMillion: 1,
      currency: "USD",
    });
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: "cached answer",
      usage: { inputTokens: 1_000_000, outputTokens: 0, cacheReadTokens: 1_000_000 },
    });
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, fixture.id, created.body.id, ["done"], 15000);
    expect(done.status).toBe("done");
    expect(done.priceKnown).toBe(true);
    expect(done.cost).toBeCloseTo(3, 8);
    expect(done.currency).toBe("USD");
    expect(costService.collecting).toBe(false);
    expect(costService.rows().some((row: any) => row.id === done.id)).toBe(false);
  });
});
