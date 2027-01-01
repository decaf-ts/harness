import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Adapter, Repository, Service } from "@decaf-ts/core";
import { buildModelController } from "@decaf-ts/for-nest";
import { PATH_METADATA } from "@nestjs/common/constants";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  PromptStudioCompletion,
  PromptStudioDataset,
  PromptStudioEvaluator,
  PromptStudioItem,
  PromptStudioProject,
  PromptStudioPrompt,
  PromptStudioVersion,
} from "../../src/shared/models/index.js";
import { PromptStudioController } from "../../src/backend/prompt-studio.controller.js";
import { PromptStudioService } from "../../src/backend/services/PromptStudioService.js";
import "../../src/backend/index.js";
import { HarnessFilesystemAdapter } from "../../../../src/backend/core/persistence/HarnessFilesystemAdapter.js";

const MODELS = [
  PromptStudioProject,
  PromptStudioPrompt,
  PromptStudioDataset,
  PromptStudioItem,
  PromptStudioVersion,
  PromptStudioCompletion,
  PromptStudioEvaluator,
];

let root = "";
let alias = "";
let adapter: HarnessFilesystemAdapter;

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "prompt-studio-models-"));
  alias = `ps-models-${randomUUID()}`;
  adapter = new HarnessFilesystemAdapter(
    { user: "harness", rootDir: join(root, "data"), watch: false },
    alias
  );
  await adapter.initialize();
  Adapter.setCurrent(alias);
});

afterAll(async () => {
  await adapter?.shutdown().catch(() => undefined);
  Adapter.unregister(alias);
  await rm(root, { recursive: true, force: true });
});

const now = 1_700_000_000_000;

function fullRows() {
  return {
    project: new PromptStudioProject({
      id: "project-default",
      variables: { tone: "formal" },
      createdAt: now,
      updatedAt: now + 1,
    }),
    dataset: new PromptStudioDataset({
      id: "dataset-1",
      projectId: "project-default",
      name: "Cases",
      prefix: "Q: ",
      suffix: "\nA:",
      createdAt: now,
      updatedAt: now + 1,
    }),
    item: new PromptStudioItem({
      id: "item-1",
      datasetId: "dataset-1",
      name: "First",
      order: 3,
      createdAt: now,
      updatedAt: now + 1,
    }),
    evaluator: new PromptStudioEvaluator({
      id: "evaluator-1",
      promptId: "prompt-1",
      name: "Length",
      description: "Checks length",
      kind: "length",
      enabled: true,
      order: 2,
      createdAt: now,
      updatedAt: now + 1,
    }),
    prompt: new PromptStudioPrompt({
      id: "prompt-1",
      projectId: "project-default",
      name: "Greeting",
      notes: "never sent",
      revision: 4,
      provider: "mock",
      model: "mock-model",
      params: {
        maxTokens: 200,
        temperature: 0.4,
        topP: 0.9,
        frequencyPenalty: 0.1,
        presencePenalty: -0.1,
        seed: 7,
        reasoningEffort: "low",
        webSearch: { contextSize: "high" },
        jsonMode: true,
        stop: ["END", "STOP"],
      },
      variables: { name: "Ada" },
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "block-1",
              name: "Main",
              kind: "text",
              datasetId: "dataset-1",
              muted: false,
              activeId: "variant-1",
              variants: [{ id: "variant-1", name: "A" }],
            },
          ],
        },
      ],
      createdAt: now,
      updatedAt: now + 1,
    }),
    version: new PromptStudioVersion({
      id: "version-1",
      ownerId: "variant-1",
      number: 2,
      body: "Hello {{name}}",
      usedAt: now + 2,
      createdAt: now,
      updatedAt: now + 1,
    }),
    completion: new PromptStudioCompletion({
      id: "completion-1",
      projectId: "project-default",
      promptId: "prompt-1",
      batchId: "batch-1",
      status: "done",
      provider: "mock",
      model: "mock-model",
      answeredModel: "mock-model",
      params: { temperature: 0.4, stop: ["END"] },
      sent: [
        { role: "system", text: "" },
        { role: "user", text: "Hello Ada" },
      ],
      hash: "a".repeat(64),
      fragments: [
        {
          role: "user",
          blockId: "block-1",
          blockName: "Main",
          refId: "variant-1",
          refName: "A",
          versionId: "version-1",
          versionNumber: 2,
          text: "Hello Ada",
        },
      ],
      variables: [{ name: "name", scope: "prompt", value: "Ada" }],
      refs: "version-1|variant-1",
      output: "Hi!",
      error: "previous error",
      usage: {
        inputTokens: 12,
        outputTokens: 3,
        totalTokens: 15,
        cacheReadTokens: 1,
        cacheWriteTokens: 2,
        reasoningTokens: 0,
        serviceTier: "default",
      },
      cost: 0.0042,
      currency: "USD",
      priceKnown: true,
      startedAt: now + 3,
      durationMs: 45,
      rating: "great",
      archivedAt: now + 9,
      evaluations: [
        {
          evaluatorId: "evaluator-1",
          versionId: "evaluator-version-1",
          status: "passed",
          reason: "ok",
        },
      ],
      createdAt: now,
      updatedAt: now + 4,
    }),
  };
}

describe("Prompt Studio stored models", () => {
  it("[C9] bundles the services, controller and seven closed tables", async () => {
    expect(Service.get("harness-prompt-studio")).toBeInstanceOf(PromptStudioService);
    expect(Service.get("harness-prompt-studio-runs")).toBeTruthy();
    expect(Reflect.getMetadata(PATH_METADATA, PromptStudioController)).toBe(
      "prompt-studio"
    );
    for (const model of MODELS) {
      expect(buildModelController(model as any, { flavour: "any" } as any)).toBeUndefined();
    }
  });

  it("[C9] round-trips every stored field of the seven tables through the fs adapter", async () => {
    const rows = fullRows();
    for (const row of Object.values(rows)) {
      await Repository.forModel(row.constructor as any, alias).create(row);
    }
    await adapter.shutdown();
    Adapter.unregister(alias);
    (Repository as unknown as { _cache?: Record<string, unknown> })._cache = {};
    adapter = new HarnessFilesystemAdapter(
      { user: "harness", rootDir: join(root, "data"), watch: false },
      alias
    );
    await adapter.initialize();
    Adapter.setCurrent(alias);
    {
      const read = async (model: any, id: string): Promise<any> =>
        Repository.forModel(model, alias).read(id);
      expect({ ...(await read(PromptStudioProject, "project-default")) }).toMatchObject({
        id: "project-default",
        variables: { tone: "formal" },
        createdAt: now,
        updatedAt: now + 1,
      });
      expect({ ...(await read(PromptStudioDataset, "dataset-1")) }).toMatchObject({
        id: "dataset-1",
        projectId: "project-default",
        name: "Cases",
        prefix: "Q: ",
        suffix: "\nA:",
        createdAt: now,
        updatedAt: now + 1,
      });
      expect({ ...(await read(PromptStudioItem, "item-1")) }).toMatchObject({
        id: "item-1",
        datasetId: "dataset-1",
        name: "First",
        order: 3,
        createdAt: now,
        updatedAt: now + 1,
      });
      expect({ ...(await read(PromptStudioEvaluator, "evaluator-1")) }).toMatchObject({
        id: "evaluator-1",
        promptId: "prompt-1",
        name: "Length",
        description: "Checks length",
        kind: "length",
        enabled: true,
        order: 2,
        createdAt: now,
        updatedAt: now + 1,
      });
      const prompt: any = await read(PromptStudioPrompt, "prompt-1");
      expect({ ...prompt }).toMatchObject({
        id: "prompt-1",
        projectId: "project-default",
        name: "Greeting",
        notes: "never sent",
        revision: 4,
        provider: "mock",
        model: "mock-model",
        params: rows.prompt.params,
        variables: { name: "Ada" },
        messages: rows.prompt.messages,
        createdAt: now,
        updatedAt: now + 1,
      });
      expect({ ...(await read(PromptStudioVersion, "version-1")) }).toMatchObject({
        id: "version-1",
        ownerId: "variant-1",
        number: 2,
        body: "Hello {{name}}",
        usedAt: now + 2,
        createdAt: now,
        updatedAt: now + 1,
      });
      const completion: any = await read(PromptStudioCompletion, "completion-1");
      expect({ ...completion }).toMatchObject({
        id: "completion-1",
        projectId: "project-default",
        promptId: "prompt-1",
        batchId: "batch-1",
        status: "done",
        provider: "mock",
        model: "mock-model",
        answeredModel: "mock-model",
        params: { temperature: 0.4, stop: ["END"] },
        sent: [
          { role: "system", text: "" },
          { role: "user", text: "Hello Ada" },
        ],
        hash: "a".repeat(64),
        fragments: rows.completion.fragments,
        variables: [{ name: "name", scope: "prompt", value: "Ada" }],
        refs: "version-1|variant-1",
        output: "Hi!",
        error: "previous error",
        usage: rows.completion.usage,
        cost: 0.0042,
        currency: "USD",
        priceKnown: true,
        startedAt: now + 3,
        durationMs: 45,
        rating: "great",
        archivedAt: now + 9,
        evaluations: rows.completion.evaluations,
        createdAt: now,
        updatedAt: now + 4,
      });
    }
  });

  it("[C10] refuses to create a prompt, dataset or completion without projectId and stores no row", async () => {
    const datasetRepo = Repository.forModel(PromptStudioDataset as any, alias);
    const promptRepo = Repository.forModel(PromptStudioPrompt as any, alias);
    const completionRepo = Repository.forModel(PromptStudioCompletion as any, alias);
    const before = {
      datasets: (await datasetRepo.select().execute()).length,
      prompts: (await promptRepo.select().execute()).length,
      completions: (await completionRepo.select().execute()).length,
    };
    await expect(
      datasetRepo.create(
        new PromptStudioDataset({ id: "dataset-noproj", name: "x", prefix: "", suffix: "", createdAt: now, updatedAt: now } as any)
      )
    ).rejects.toThrow();
    await expect(
      promptRepo.create(
        new PromptStudioPrompt({ id: "prompt-noproj", name: "x", revision: 1, params: {}, variables: {}, messages: [], createdAt: now, updatedAt: now } as any)
      )
    ).rejects.toThrow();
    await expect(
      completionRepo.create(
        new PromptStudioCompletion({ id: "completion-noproj", promptId: "prompt-1", status: "queued", provider: "mock", model: "m", params: {}, sent: [], hash: "h", fragments: [], variables: [], refs: "", priceKnown: false, evaluations: [], createdAt: now, updatedAt: now } as any)
      )
    ).rejects.toThrow();
    expect((await datasetRepo.select().execute()).length).toBe(before.datasets);
    expect((await promptRepo.select().execute()).length).toBe(before.prompts);
    expect((await completionRepo.select().execute()).length).toBe(before.completions);
  });

  it("[C11] keeps a used version immutable and updates an unused head in place", async () => {
    const service = new PromptStudioService();
    const owner = `variant-${randomUUID()}`;
    const first = await service.saveVersion(owner, "one");
    expect(first.number).toBe(1);
    expect(first.usedAt).toBeUndefined();
    const updated = await service.saveVersion(owner, "two");
    expect(updated.id).toBe(first.id);
    expect(updated.number).toBe(1);
    expect(updated.body).toBe("two");
    let rows = (await Repository.forModel(PromptStudioVersion as any, alias).select().execute())
      .filter((row: any) => row.ownerId === owner);
    expect(rows).toHaveLength(1);
    await service.markVersionsUsed([first.id]);
    const next = await service.saveVersion(owner, "three");
    expect(next.id).not.toBe(first.id);
    expect(next.number).toBe(2);
    expect(next.body).toBe("three");
    rows = (await Repository.forModel(PromptStudioVersion as any, alias).select().execute())
      .filter((row: any) => row.ownerId === owner)
      .sort((a: any, b: any) => a.number - b.number);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ id: first.id, number: 1, body: "two" });
    expect(rows[0].usedAt).toBeDefined();
    expect(rows[1]).toMatchObject({ id: next.id, number: 2, body: "three" });
    await service.markVersionsUsed([next.id]);
    const repeated = await service.saveVersion(owner, "three");
    expect(repeated.id).toBe(next.id);
    expect(repeated.number).toBe(2);
    expect(repeated.body).toBe("three");
    rows = (await Repository.forModel(PromptStudioVersion as any, alias).select().execute())
      .filter((row: any) => row.ownerId === owner)
      .sort((a: any, b: any) => a.number - b.number);
    expect(rows).toHaveLength(2);
    expect(rows[1]).toMatchObject({ id: next.id, number: 2, body: "three" });
    expect(rows[1].usedAt).toBeDefined();
  });
});
