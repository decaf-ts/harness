import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  PromptStudioCompletion,
  PromptStudioDataset,
  PromptStudioItem,
  PromptStudioVersion,
} from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetHarnessProcessState } from "../../server/server-support";
import { removeDir } from "../../../unit/core/tools/support";
import {
  addDatasetItem,
  api,
  AUTH,
  bootPromptStudio,
  createDataset,
  createPrompt,
  libService,
  newProject,
  patchPromptBody,
  prepareEnv,
  promptWithDataBlock,
  PROVIDERS_PLUGIN,
  readDataset,
  readPrompt,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 240_000, hookTimeout: 180_000 });

const env = prepareEnv("harness-ps-project-file-");

function localDay(date: Date = new Date()): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(
    date.getDate()
  ).padStart(2, "0")}`;
}

function collectFileIds(file: any): Set<string> {
  const ids = new Set<string>();
  const add = (value: unknown): void => {
    if (typeof value === "string" && value.length) ids.add(value);
  };
  const walk = (value: any): void => {
    if (Array.isArray(value)) {
      value.forEach(walk);
      return;
    }
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      if (
        key === "id" ||
        key === "blockId" ||
        key === "refId" ||
        key === "versionId" ||
        key === "datasetId" ||
        key === "activeId" ||
        key === "evaluatorId" ||
        key === "promptId" ||
        key === "batchId"
      ) {
        add(child);
      }
      if (key === "texts" || key === "versions" || key === "variantVersions") {
        if (child && typeof child === "object" && !Array.isArray(child)) {
          for (const name of Object.keys(child)) add(name);
        }
      }
      if (key === "refs" && typeof child === "string") {
        for (const segment of child.split("|")) add(segment);
      }
      walk(child);
    }
  };
  walk(file);
  return ids;
}

interface Download {
  status: number;
  headers: Headers;
  bytes: Buffer;
  text: string;
}

/** Small synthetic Forge export (exportVersion 4) with the schema of the real format report. */
function forgeFixture(): any {
  return {
    info: { createdAt: "2027-01-02T14:38:10.709Z", appVersion: "0.18.0", exportVersion: 4 },
    data: {
      prompts: {
        promptList: [
          {
            id: "forge-prompt-1",
            name: "Forge Probe One",
            model: "gpt-4o",
            options: {
              maxTokens: 256,
              temperature: 1,
              topP: 1,
              frequencyPenalty: 0,
              presencePenalty: 0,
              stopSequences: ["STOP_HERE", "END_MARK"],
            },
            systemBlocks: [
              {
                id: "forge-sys-block",
                type: "text",
                actor: "system",
                optionSet: {
                  id: "forge-sys-options",
                  items: [
                    {
                      id: "forge-sys-variant",
                      version: 1,
                      name: "1",
                      content: '<p>You help <variable id="forge-var-company"></variable>.</p>',
                      tokenCount: 6,
                      executed: false,
                      variables: [],
                    },
                  ],
                  itemCounter: 1,
                },
                activeOptionId: "forge-sys-variant",
                expanded: true,
                active: true,
              },
            ],
            blocks: [
              {
                id: "forge-text-block",
                type: "text",
                actor: "user",
                name: "Greeting",
                optionSet: {
                  id: "forge-text-options",
                  items: [
                    {
                      id: "forge-variant-1",
                      version: 1,
                      name: "1",
                      content: '<p>Hello <variable id="forge-var-customer"></variable>!</p>',
                      tokenCount: 4,
                      executed: false,
                      variables: ["forge-var-customer"],
                    },
                    {
                      id: "forge-variant-2",
                      version: 1,
                      name: "2",
                      content: '<p>Hi <variable id="forge-var-customer"></variable>!</p>',
                      tokenCount: 4,
                      executed: false,
                      variables: ["forge-var-customer"],
                    },
                  ],
                  itemCounter: 2,
                },
                activeOptionId: "forge-variant-2",
                expanded: true,
                active: true,
              },
              {
                id: "forge-disabled-block",
                type: "text",
                actor: "user",
                optionSet: {
                  id: "forge-disabled-options",
                  items: [
                    {
                      id: "forge-disabled-variant",
                      version: 1,
                      name: "1",
                      content: "<p>Internal note: not sent.</p>",
                      tokenCount: 5,
                      executed: false,
                      variables: [],
                    },
                  ],
                  itemCounter: 1,
                },
                activeOptionId: "forge-disabled-variant",
                expanded: true,
                active: false,
              },
              {
                id: "forge-data-block",
                type: "data",
                actor: "user",
                name: "Customers",
                optionSet: {
                  id: "forge-dataset-1",
                  name: "Customers",
                  description: "<p>Snapshot copy</p>",
                  items: [
                    {
                      id: "forge-item-1",
                      version: 1,
                      content: "<p>row-1 | Ada Lovelace</p>",
                      tokenCount: 5,
                      executed: false,
                      active: true,
                      expanded: true,
                    },
                  ],
                },
                activeOptionId: "forge-item-1",
                expanded: true,
                active: true,
              },
            ],
            outputs: [],
            variables: ["forge-var-customer"],
            totalPromptExecutions: 0,
            totalTokensGenerated: 0,
            totalExecutionCost: 0,
          },
          {
            id: "forge-prompt-2",
            name: "Forge Probe Two",
            model: "gpt-4o",
            options: { maxTokens: 256, temperature: 1, topP: 1, frequencyPenalty: 0, presencePenalty: 0 },
            blocks: [
              {
                id: "forge-text-block-2",
                type: "text",
                actor: "user",
                optionSet: {
                  id: "forge-text-options-2",
                  items: [
                    {
                      id: "forge-variant-3",
                      version: 1,
                      name: "1",
                      content: "<p>Second probe prompt.</p>",
                      tokenCount: 4,
                      executed: false,
                      variables: [],
                    },
                  ],
                  itemCounter: 1,
                },
                activeOptionId: "forge-variant-3",
                expanded: true,
                active: true,
              },
            ],
            outputs: [],
            variables: [],
            totalPromptExecutions: 0,
            totalTokensGenerated: 0,
            totalExecutionCost: 0,
          },
        ],
      },
      variables: {
        variableList: [
          {
            id: "forge-var-customer",
            prompt: "forge-prompt-1",
            fragment: "forge-variant-1",
            name: "customer_name",
            value: "Ada Lovelace",
          },
          { id: "forge-var-company", name: "company_name", value: "Acme Robotics" },
        ],
      },
      datasets: {
        datasetList: [
          {
            id: "forge-dataset-1",
            name: "Customers",
            description: "<p>Customer rows from Forge.</p>",
            prefix: "<p>[</p>",
            suffix: "<p>]</p>",
            items: [
              {
                id: "forge-item-1",
                version: 1,
                content: "<p>row-1 | Ada Lovelace</p>",
                tokenCount: 5,
                executed: false,
                active: true,
                expanded: true,
              },
              {
                id: "forge-item-2",
                version: 1,
                name: "Second",
                content: "<p>row-2 &amp; friends</p>",
                tokenCount: 4,
                executed: false,
                active: false,
                expanded: true,
              },
            ],
          },
        ],
      },
      outputs: { outputList: [] },
    },
  };
}

const FORGE_IDS = new Set([
  "forge-prompt-1",
  "forge-prompt-2",
  "forge-dataset-1",
  "forge-item-1",
  "forge-item-2",
  "forge-sys-block",
  "forge-sys-variant",
  "forge-text-block",
  "forge-variant-1",
  "forge-variant-2",
  "forge-disabled-block",
  "forge-disabled-variant",
  "forge-data-block",
  "forge-text-block-2",
  "forge-variant-3",
  "forge-var-customer",
  "forge-var-company",
]);

describe("Prompt Studio project file", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;
  let projectId = "";
  let promptId = "";
  let textVariantId = "";
  let dataBlockId = "";
  let datasetId = "";
  let itemIds: string[] = [];
  let textVersionId = "";
  let itemVersionIds: string[] = [];
  let _evaluatorIds: string[] = [];
  const completionIds: string[] = [];
  let fileWithoutCompletions: any;
  let fileWithCompletions: any;
  let fileIds: Set<string>;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSF${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function download(path: string): Promise<Download> {
    const response = await fetch(`${baseUrl}${path}`, { headers: { ...AUTH } });
    const bytes = Buffer.from(await response.arrayBuffer());
    return { status: response.status, headers: response.headers, bytes, text: bytes.toString("utf8") };
  }

  async function exportProject(id: string, query = ""): Promise<Download> {
    return download(`/prompt-studio/projects/${id}/export${query}`);
  }

  async function importProject(id: string, body: unknown): Promise<any> {
    return api(baseUrl, "POST", `/prompt-studio/projects/${id}/import`, body);
  }

  async function versionsOf(ownerId: string): Promise<any[]> {
    const studio = await libService<any>("harness-prompt-studio");
    const rows = await studio.select<PromptStudioVersion>(PromptStudioVersion);
    return (rows as any[])
      .filter((row) => row.ownerId === ownerId)
      .sort((left, right) => left.number - right.number);
  }

  async function expectEmpty(id: string): Promise<void> {
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${id}/prompts`);
    expect(prompts.status, prompts.text).toBe(200);
    expect(prompts.body).toEqual([]);
    const datasets = await api(baseUrl, "GET", `/prompt-studio/projects/${id}/datasets`);
    expect(datasets.status, datasets.text).toBe(200);
    expect(datasets.body).toEqual([]);
    const variables = await api(baseUrl, "GET", `/prompt-studio/projects/${id}/variables`);
    expect(variables.status, variables.text).toBe(200);
    expect(variables.body).toEqual([]);
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    const provider = await api(baseUrl, "POST", "/providers", {
      id: "leaky-provider",
      label: "Leaky",
      protocol: "openai-completions",
      baseUrl: "http://127.0.0.1:9/v1",
      models: [{ id: "leaky-model" }],
      apiKey: "sk-leaky-secret-key",
    });
    expect(provider.status, provider.text).toBe(201);
    projectId = await newProject(baseUrl, "Project: file/Export", "PSFILE1");
    const variables = await api(baseUrl, "PUT", `/prompt-studio/projects/${projectId}/variables`, {
      variables: [
        { name: "shared", value: "source" },
        { name: "only_source", value: "yes" },
      ],
    });
    expect(variables.status, variables.text).toBe(200);
    const dataset = await createDataset(baseUrl, projectId, { name: "Items", prefix: "[", suffix: "]" });
    datasetId = dataset.id;
    const first = await addDatasetItem(baseUrl, datasetId, { text: "I1" });
    const second = await addDatasetItem(baseUrl, datasetId, { text: "I2" });
    itemIds = [first.id, second.id];
    const fixture = await promptWithDataBlock(baseUrl, projectId, datasetId, [{ id: first.id }, { id: second.id }], {
      name: "Main Prompt",
      text: "Question: {{who}}",
      provider: "mock",
      model: "mock-model",
    });
    promptId = fixture.id;
    textVariantId = fixture.textVariantId;
    dataBlockId = fixture.dataBlockId;
    await patchPromptBody(baseUrl, promptId, { variables: { who: "World" } });
    const textEvaluator = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/evaluators`, {
      name: "Contains ok",
      kind: "text",
      config: { negate: false, mode: "contains", caseSensitive: false, text: "ok" },
    });
    expect(textEvaluator.status, textEvaluator.text).toBe(201);
    const externalEvaluator = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/evaluators`, {
      name: "Remote check",
      kind: "external",
      config: { url: "https://example.com/eval", timeoutSeconds: 5 },
    });
    expect(externalEvaluator.status, externalEvaluator.text).toBe(201);
    _evaluatorIds = [textEvaluator.body.id, externalEvaluator.body.id];
    const variantVersions = await versionsOf(textVariantId);
    textVersionId = variantVersions[variantVersions.length - 1].id;
    itemVersionIds = [];
    for (const itemId of itemIds) {
      const rows = await versionsOf(itemId);
      itemVersionIds.push(rows[rows.length - 1].id);
    }
    const studio = await libService<any>("harness-prompt-studio");
    const base = Date.now() - 10_000;
    const rows = [
      {
        id: `completion-export-${randomUUID()}`,
        output: "ok result",
        rating: "great",
        createdAt: base,
        sent: [
          { role: "system" as const, text: "" },
          { role: "user" as const, text: "Question: World\n\n[I1]" },
        ],
        fragments: [
          {
            role: "user" as const,
            blockId: "text-block",
            blockName: "Block#text",
            refId: textVariantId,
            refName: "Variant 1",
            versionId: textVersionId,
            versionNumber: 1,
            text: "Question: World",
          },
          {
            role: "user" as const,
            blockId: dataBlockId,
            blockName: "Block#data",
            refId: itemIds[0],
            refName: "Item 1",
            versionId: itemVersionIds[0],
            versionNumber: 1,
            text: "I1",
          },
        ],
        variables: [{ name: "who", scope: "prompt" as const, value: "World" }],
        refs: `${textVariantId}|${textVersionId}|${itemIds[0]}|${itemVersionIds[0]}`,
      },
      {
        id: `completion-export-${randomUUID()}`,
        output: "not good",
        rating: "bad",
        createdAt: base + 1000,
        sent: [
          { role: "system" as const, text: "" },
          { role: "user" as const, text: "Question: World" },
        ],
        fragments: [
          {
            role: "user" as const,
            blockId: "text-block",
            blockName: "Block#text",
            refId: textVariantId,
            refName: "Variant 1",
            versionId: textVersionId,
            versionNumber: 1,
            text: "Question: World",
          },
        ],
        variables: [],
        refs: `${textVariantId}|${textVersionId}`,
      },
    ];
    for (const row of rows) {
      completionIds.push(row.id);
      await studio.createCompletion(
        new PromptStudioCompletion({
          id: row.id,
          projectId,
          promptId,
          status: "done",
          provider: "mock",
          model: "mock-model",
          params: { temperature: 0.3 },
          sent: row.sent,
          hash: `hash-${row.id}`,
          fragments: row.fragments,
          variables: row.variables,
          refs: row.refs,
          output: row.output,
          usage: { inputTokens: 10, outputTokens: 5 },
          cost: 0.5,
          currency: "USD",
          priceKnown: true,
          durationMs: 100,
          rating: row.rating as any,
          evaluations: [],
          createdAt: row.createdAt,
          updatedAt: row.createdAt,
        })
      );
    }
    const plain = await exportProject(projectId);
    expect(plain.status, plain.text).toBe(200);
    fileWithoutCompletions = JSON.parse(plain.text);
    const withCompletions = await exportProject(projectId, "?completions=1");
    expect(withCompletions.status, withCompletions.text.slice(0, 500)).toBe(200);
    fileWithCompletions = JSON.parse(withCompletions.text);
    fileIds = collectFileIds(fileWithCompletions);
  });

  afterAll(async () => {
    await test?.close();
    await removeDir(env.root);
  });

  it("[C43] project export answers the project file shape with datasets, items, prompts, blocks, variants, versions, texts and evaluators", async () => {
    const file = fileWithoutCompletions;
    expect(Object.keys(file).sort()).toEqual([
      "datasets",
      "format",
      "prompts",
      "variables",
      "version",
    ]);
    expect(file.format).toBe("prompt-studio");
    expect(file.version).toBe(1);
    expect(file.variables).toEqual({ shared: "source", only_source: "yes" });
    expect(file.datasets).toHaveLength(1);
    const dataset = file.datasets[0];
    expect(dataset.id).toBe(datasetId);
    expect(dataset.name).toBe("Items");
    expect(dataset.prefix).toBe("[");
    expect(dataset.suffix).toBe("]");
    expect(dataset.items).toHaveLength(2);
    expect(dataset.items.map((item: any) => item.id).sort()).toEqual([...itemIds].sort());
    expect(dataset.items.map((item: any) => item.order)).toEqual([-1, 0]);
    const itemsByText: Record<string, any> = Object.fromEntries(
      dataset.items.map((item: any) => [
        item.versions[item.versions.length - 1].body,
        item,
      ])
    );
    expect(itemsByText.I1.id).toBe(itemIds[0]);
    expect(itemsByText.I2.id).toBe(itemIds[1]);
    expect(file.prompts).toHaveLength(1);
    const prompt = file.prompts[0];
    expect(prompt.id).toBe(promptId);
    expect(prompt.name).toBe("Main Prompt");
    expect(prompt.provider).toBe("mock");
    expect(prompt.model).toBe("mock-model");
    const blocks = prompt.messages.flatMap((message: any) => message.blocks);
    expect(blocks.map((block: any) => block.kind)).toEqual(["text", "data"]);
    expect(blocks[0].variants[0].id).toBe(textVariantId);
    expect(blocks[1].id).toBe(dataBlockId);
    expect(blocks[1].activeId).toBe(itemIds[0]);
    expect(prompt.texts[textVariantId]).toBe("Question: {{who}}");
    const sourceView = await readPrompt(baseUrl, promptId);
    expect(prompt.versions[textVariantId]).toBe(sourceView.versions[textVariantId]);
    expect(prompt.variantVersions[textVariantId].length).toBeGreaterThanOrEqual(1);
    expect(prompt.variantVersions[textVariantId].map((row: any) => row.body)).toContain(
      "Question: {{who}}"
    );
    expect(prompt.evaluators).toHaveLength(2);
    const textEvaluator = prompt.evaluators.find((row: any) => row.kind === "text");
    const externalEvaluator = prompt.evaluators.find((row: any) => row.kind === "external");
    expect(textEvaluator.config).toMatchObject({ text: "ok", mode: "contains" });
    expect(externalEvaluator.config).toMatchObject({
      url: "https://example.com/eval",
      timeoutSeconds: 5,
    });
    expect(textEvaluator.versions).toHaveLength(1);
    expect(JSON.parse(textEvaluator.versions[0].body).text).toBe("ok");
  });

  it("[C44] project export writes completions only when completions=1", async () => {
    expect("completions" in fileWithoutCompletions).toBe(false);
    expect(fileWithCompletions.completions).toHaveLength(2);
    const first = fileWithCompletions.completions.find((row: any) => row.output === "ok result");
    expect(first).toBeTruthy();
    expect(first.id).toBe(completionIds[0]);
    expect(first.rating).toBe("great");
    expect(first.sent).toEqual([
      { role: "system", text: "" },
      { role: "user", text: "Question: World\n\n[I1]" },
    ]);
    expect(first.fragments).toHaveLength(2);
    expect(first.fragments[0]).toMatchObject({
      blockId: "text-block",
      refId: textVariantId,
      versionId: textVersionId,
      text: "Question: World",
    });
    expect(first.variables).toEqual([{ name: "who", scope: "prompt", value: "World" }]);
    expect(first.output).toBe("ok result");
    expect(first.rating).toBe("great");
    expect("projectId" in first).toBe(false);
  });

  it("[C45] no project file holds a cost row, an API key, a token or a provider address", async () => {
    const text = JSON.stringify(fileWithCompletions);
    expect(text).not.toContain("http://127.0.0.1:9");
    expect(text).not.toContain("sk-leaky-secret-key");
    expect(text).not.toContain("prompt-studio-integration-token");
    const forbiddenKeys = new Set([
      "apiKey",
      "baseUrl",
      "authorization",
      "token",
      "costRows",
      "costs",
      "headers",
    ]);
    const seen: string[] = [];
    const walk = (value: any): void => {
      if (Array.isArray(value)) {
        value.forEach(walk);
        return;
      }
      if (!value || typeof value !== "object") return;
      for (const [key, child] of Object.entries(value)) {
        if (forbiddenKeys.has(key)) seen.push(key);
        walk(child);
      }
    };
    walk(fileWithCompletions);
    expect(seen).toEqual([]);
  });

  it("[C46] project export answers 413 when the file would pass 20 MB and sends no partial file", async () => {
    const hugeProject = await project("Huge export");
    const studio = await libService<any>("harness-prompt-studio");
    const now = Date.now();
    const datasetIdHuge = `dataset-huge-${randomUUID()}`;
    await studio.repo(PromptStudioDataset).create(
      new PromptStudioDataset({
        id: datasetIdHuge,
        projectId: hugeProject,
        name: "Huge",
        prefix: "",
        suffix: "",
        createdAt: now,
        updatedAt: now,
      })
    );
    const body = "x".repeat(200_000);
    for (let index = 0; index < 110; index += 1) {
      const itemId = `item-huge-${index}-${randomUUID()}`;
      await studio.repo(PromptStudioItem).create(
        new PromptStudioItem({
          id: itemId,
          datasetId: datasetIdHuge,
          order: index,
          createdAt: now,
          updatedAt: now,
        })
      );
      await studio.repo(PromptStudioVersion).create(
        new PromptStudioVersion({
          id: `version-huge-${index}-${randomUUID()}`,
          ownerId: itemId,
          number: 1,
          body,
          createdAt: now,
          updatedAt: now,
        })
      );
    }
    const response = await download(`/prompt-studio/projects/${hugeProject}/export`);
    expect(response.status, response.text.slice(0, 200)).toBe(413);
    expect(response.headers.get("content-disposition")).toBeNull();
    const error = JSON.parse(response.text);
    expect(error.status ?? error.statusCode).toBe(413);
    expect(error.message ?? error.error).toMatch(/20 MB/);
  });

  it("[C47] project export answers 404 for an unknown project id", async () => {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/projects/unknown-${randomUUID()}/export`
    );
    expect(response.status, response.text).toBe(404);
  });

  it("[C48] project export Content-Disposition names the file with the safe project name and date", async () => {
    const response = await download(`/prompt-studio/projects/${projectId}/export`);
    expect(response.status, response.text.slice(0, 200)).toBe(200);
    expect(response.headers.get("content-disposition")).toBe(
      `attachment; filename="Project--file-Export-${localDay()}.json"`
    );
  });

  it("[C49] import answers 201 and writes the file under new ids keeping blocks, variants, versions and texts", async () => {
    const target = await project("Target C49");
    const response = await importProject(target, fileWithoutCompletions);
    expect(response.status, response.text).toBe(201);
    expect(response.body).toEqual({
      prompts: 1,
      datasets: 1,
      items: 2,
      variables: 2,
      evaluators: 2,
      codeEvaluatorsOff: [],
      completions: 0,
      keptVariables: [],
    });
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    expect(prompts.status, prompts.text).toBe(200);
    expect(prompts.body).toHaveLength(1);
    const importedId = prompts.body[0].id;
    expect(fileIds.has(importedId)).toBe(false);
    const imported = await readPrompt(baseUrl, importedId);
    expect(imported.name).toBe("Main Prompt");
    expect(imported.provider).toBe("mock");
    expect(imported.model).toBe("mock-model");
    const blocks = imported.messages.flatMap((message: any) => message.blocks);
    expect(blocks.map((block: any) => block.kind)).toEqual(["text", "data"]);
    const textBlock = blocks[0];
    const dataBlock = blocks[1];
    expect(fileIds.has(textBlock.id)).toBe(false);
    expect(fileIds.has(dataBlock.id)).toBe(false);
    expect(textBlock.id).not.toBe("text-block");
    const newVariantId = textBlock.variants[0].id;
    expect(fileIds.has(newVariantId)).toBe(false);
    expect(newVariantId).not.toBe(textVariantId);
    expect(textBlock.activeId).toBe(newVariantId);
    expect(imported.texts[newVariantId]).toBe("Question: {{who}}");
    const sourceView = await readPrompt(baseUrl, promptId);
    expect(imported.versions[newVariantId]).toBe(sourceView.versions[textVariantId]);
    const oldRows = await versionsOf(textVariantId);
    const newRows = await versionsOf(newVariantId);
    expect(newRows.map((row) => row.body)).toEqual(oldRows.map((row) => row.body));
    expect(newRows.map((row) => row.number)).toEqual(oldRows.map((row) => row.number));
    for (const row of newRows) expect(fileIds.has(row.id)).toBe(false);
    expect(imported.variables).toEqual({ who: "World" });
    const datasets = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/datasets`);
    expect(datasets.status, datasets.text).toBe(200);
    expect(datasets.body).toHaveLength(1);
    expect(datasets.body[0].name).toBe("Items");
    expect(fileIds.has(datasets.body[0].id)).toBe(false);
    const dataset = await readDataset(baseUrl, datasets.body[0].id);
    expect(dataset.items.map((item: any) => item.text).sort()).toEqual(["I1", "I2"]);
    const newItemIds = dataset.items.map((item: any) => item.id);
    const newItemByText: Record<string, string> = Object.fromEntries(
      dataset.items.map((item: any) => [item.text, item.id])
    );
    for (const id of newItemIds) expect(fileIds.has(id)).toBe(false);
    expect(dataBlock.datasetId).toBe(dataset.id);
    expect(dataBlock.activeId).toBe(newItemByText.I1);
    for (const item of dataset.items) {
      const rows = await versionsOf(item.id);
      expect(rows[rows.length - 1].body).toBe(item.text);
      for (const row of rows) expect(fileIds.has(row.id)).toBe(false);
    }
    const variables = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/variables`);
    expect(
      Object.fromEntries(variables.body.map((pair: any) => [pair.name, pair.value]))
    ).toEqual({ shared: "source", only_source: "yes" });
    const evaluators = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${importedId}/evaluators`
    );
    expect(evaluators.status, evaluators.text).toBe(200);
    expect(evaluators.body).toHaveLength(2);
    for (const evaluator of evaluators.body) {
      expect(fileIds.has(evaluator.id)).toBe(false);
      expect(fileIds.has(evaluator.versionId)).toBe(false);
    }
    const importedText = evaluators.body.find((row: any) => row.kind === "text");
    expect(importedText.enabled).toBe(true);
    expect(importedText.config).toMatchObject({ text: "ok", mode: "contains" });
  });

  it("[C50] import keeps a stored variable with another value and lists the kept name", async () => {
    const target = await project("Target C50");
    const stored = await api(baseUrl, "PUT", `/prompt-studio/projects/${target}/variables`, {
      variables: [
        { name: "shared", value: "stored" },
        { name: "keep_same", value: "same" },
      ],
    });
    expect(stored.status, stored.text).toBe(200);
    const file = JSON.parse(JSON.stringify(fileWithoutCompletions));
    file.variables = { shared: "source", keep_same: "same", only_source: "yes" };
    const response = await importProject(target, file);
    expect(response.status, response.text).toBe(201);
    expect(response.body.keptVariables).toEqual(["shared"]);
    expect(response.body.variables).toBe(1);
    const variables = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/variables`);
    expect(
      Object.fromEntries(variables.body.map((pair: any) => [pair.name, pair.value]))
    ).toEqual({ shared: "stored", keep_same: "same", only_source: "yes" });
  });

  it("[C51] import answers 422 and writes nothing for a bad format, version or invalid record", async () => {
    const target = await project("Target C51");
    const invalidDataset = JSON.parse(JSON.stringify(fileWithoutCompletions));
    invalidDataset.datasets.push({ ...invalidDataset.datasets[0], id: "dataset-invalid", name: "   " });
    const invalidPrompt = JSON.parse(JSON.stringify(fileWithoutCompletions));
    invalidPrompt.prompts.push({ ...invalidPrompt.prompts[0], id: "prompt-invalid", name: "" });
    const invalidCompletion = JSON.parse(JSON.stringify(fileWithCompletions));
    invalidCompletion.completions[1].status = "weird";
    const validPromptAfterDataset = JSON.parse(JSON.stringify(fileWithCompletions));
    validPromptAfterDataset.datasets = [{ ...validPromptAfterDataset.datasets[0], name: "" }];
    const cases: unknown[] = [
      { ...fileWithoutCompletions, format: "other" },
      { ...fileWithoutCompletions, version: 2 },
      invalidDataset,
      invalidPrompt,
      invalidCompletion,
      validPromptAfterDataset,
    ];
    for (const body of cases) {
      const response = await importProject(target, body);
      expect(response.status, response.text).toBe(422);
      await expectEmpty(target);
    }
  });

  it("[C52] import answers 413 and writes nothing for a file over 20 MB", async () => {
    const target = await project("Target C52");
    const body = {
      format: "prompt-studio",
      version: 1,
      variables: { big: "x".repeat(21_000_000) },
      datasets: [],
      prompts: [],
    };
    const response = await importProject(target, body);
    expect(response.status, response.text.slice(0, 300)).toBe(413);
    await expectEmpty(target);
  });

  it("[C53] import answers 400 and writes nothing for a body that is not a JSON object", async () => {
    const target = await project("Target C53");
    const missing = await api(baseUrl, "POST", `/prompt-studio/projects/${target}/import`);
    expect(missing.status, missing.text).toBe(400);
    const array = await api(baseUrl, "POST", `/prompt-studio/projects/${target}/import`, [1, 2]);
    expect(array.status, array.text).toBe(400);
    const malformed = await fetch(`${baseUrl}/prompt-studio/projects/${target}/import`, {
      method: "POST",
      headers: { ...AUTH, "content-type": "application/json" },
      body: "{not json",
    });
    expect(malformed.status).toBe(400);
    await expectEmpty(target);
  });

  it("[C54] import answers 404 for an unknown project id", async () => {
    const response = await importProject(`unknown-${randomUUID()}`, fileWithoutCompletions);
    expect(response.status, response.text).toBe(404);
  });

  it("[C55] imported prompt naming an unconfigured provider and model keeps them", async () => {
    const ghostProject = await project("Ghost project");
    const ghost = await createPrompt(baseUrl, ghostProject, "Ghost Prompt");
    await patchPromptBody(baseUrl, ghost.id, {
      provider: "ghost-provider",
      model: "ghost-model",
    });
    const exported = await exportProject(ghostProject);
    expect(exported.status, exported.text.slice(0, 300)).toBe(200);
    const file = JSON.parse(exported.text);
    expect(file.prompts[0].provider).toBe("ghost-provider");
    expect(file.prompts[0].model).toBe("ghost-model");
    const target = await project("Target C55");
    const response = await importProject(target, file);
    expect(response.status, response.text).toBe(201);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    expect(prompts.body).toHaveLength(1);
    const imported = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${prompts.body[0].id}`
    );
    expect(imported.status, imported.text).toBe(200);
    expect(imported.body.provider).toBe("ghost-provider");
    expect(imported.body.model).toBe("ghost-model");
  });

  it("[C56] imported completions keep frozen fields and CostService holds no row with their id", async () => {
    const target = await project("Target C56");
    const response = await importProject(target, fileWithCompletions);
    expect(response.status, response.text.slice(0, 500)).toBe(201);
    expect(response.body.completions).toBe(2);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    expect(prompts.body).toHaveLength(1);
    const importedPromptId = prompts.body[0].id;
    const importedPrompt = await readPrompt(baseUrl, importedPromptId);
    const newVariantId = importedPrompt.messages
      .flatMap((message: any) => message.blocks)
      .find((block: any) => block.kind === "text").variants[0].id;
    const datasets = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/datasets`);
    const importedDataset = await readDataset(baseUrl, datasets.body[0].id);
    const newItemId = importedDataset.items.find((item: any) => item.text === "I1").id;
    const newTextVersionId = (await versionsOf(newVariantId)).slice(-1)[0].id;
    const newItemVersionId = (await versionsOf(newItemId)).slice(-1)[0].id;
    const list = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${importedPromptId}/completions?limit=100`
    );
    expect(list.status, list.text).toBe(200);
    expect(list.body.rows).toHaveLength(2);
    const importedIds = list.body.rows.map((row: any) => row.id);
    for (const id of importedIds) expect(fileIds.has(id)).toBe(false);
    const ok = list.body.rows.find((row: any) => row.output === "ok result");
    expect(ok).toBeTruthy();
    expect(ok.rating).toBe("great");
    expect(ok.status).toBe("done");
    expect(ok.params).toEqual({ temperature: 0.3 });
    expect(ok.sent).toEqual([
      { role: "system", text: "" },
      { role: "user", text: "Question: World\n\n[I1]" },
    ]);
    expect(ok.variables).toEqual([{ name: "who", scope: "prompt", value: "World" }]);
    expect(ok.refs).toBe(`${newVariantId}|${newTextVersionId}|${newItemId}|${newItemVersionId}`);
    const textFragment = ok.fragments.find((fragment: any) => fragment.refId === newVariantId);
    const itemFragment = ok.fragments.find((fragment: any) => fragment.refId === newItemId);
    expect(textFragment).toBeTruthy();
    expect(itemFragment).toBeTruthy();
    expect(textFragment.blockId).not.toBe("text-block");
    expect(itemFragment.blockId).not.toBe(dataBlockId);
    expect(textFragment.versionId).toBe(newTextVersionId);
    expect(itemFragment.versionId).toBe(newItemVersionId);
    const bad = list.body.rows.find((row: any) => row.output === "not good");
    expect(bad.rating).toBe("bad");
    expect(bad.refs).toBe(`${newVariantId}|${newTextVersionId}`);
    const byVersion = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${importedPromptId}/completions?limit=100&ref=${newTextVersionId}`
    );
    expect(byVersion.status, byVersion.text).toBe(200);
    expect(byVersion.body.rows.map((row: any) => row.id).sort()).toEqual([...importedIds].sort());
    const byOldVersion = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${importedPromptId}/completions?limit=100&ref=${textVersionId}`
    );
    expect(byOldVersion.status, byOldVersion.text).toBe(200);
    expect(byOldVersion.body.rows).toHaveLength(0);
    const costService = await libService<any>("harness-cost");
    const costRows = (costService.rows?.() ?? []).map((row: any) => row.id);
    for (const id of importedIds) expect(costRows).not.toContain(id);
  });

  it("[C57] imported external evaluator is stored off with its URL kept", async () => {
    const target = await project("Target C57");
    const response = await importProject(target, fileWithoutCompletions);
    expect(response.status, response.text).toBe(201);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    const evaluators = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${prompts.body[0].id}/evaluators`
    );
    expect(evaluators.status, evaluators.text).toBe(200);
    const external = evaluators.body.find((row: any) => row.kind === "external");
    expect(external).toBeTruthy();
    expect(external.enabled).toBe(false);
    expect(external.config).toMatchObject({
      url: "https://example.com/eval",
      timeoutSeconds: 5,
    });
    const text = evaluators.body.find((row: any) => row.kind === "text");
    expect(text.enabled).toBe(true);
  });

  it("[C58] two concurrent imports both answer 201 and share no imported id", async () => {
    const target = await project("Target C58");
    const [first, second] = await Promise.all([
      importProject(target, fileWithCompletions),
      importProject(target, fileWithCompletions),
    ]);
    expect(first.status, first.text.slice(0, 400)).toBe(201);
    expect(second.status, second.text.slice(0, 400)).toBe(201);
    for (const result of [first.body, second.body]) {
      expect(result).toMatchObject({
        prompts: 1,
        datasets: 1,
        items: 2,
        evaluators: 2,
        completions: 2,
      });
    }
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    expect(prompts.body).toHaveLength(2);
    const datasets = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/datasets`);
    expect(datasets.body).toHaveLength(2);
    const allIds: string[] = [];
    const add = (id: string): void => {
      expect(fileIds.has(id), `shared with file id ${id}`).toBe(false);
      allIds.push(id);
    };
    for (const prompt of prompts.body) {
      add(prompt.id);
      const view = await readPrompt(baseUrl, prompt.id);
      for (const message of view.messages) {
        for (const block of message.blocks) {
          add(block.id);
          for (const variant of block.variants) {
            add(variant.id);
            for (const row of await versionsOf(variant.id)) add(row.id);
          }
        }
      }
      const evaluators = await api(
        baseUrl,
        "GET",
        `/prompt-studio/prompts/${prompt.id}/evaluators`
      );
      expect(evaluators.body).toHaveLength(2);
      for (const evaluator of evaluators.body) {
        add(evaluator.id);
        add(evaluator.versionId);
      }
      const completions = await api(
        baseUrl,
        "GET",
        `/prompt-studio/prompts/${prompt.id}/completions?limit=100`
      );
      expect(completions.body.rows).toHaveLength(2);
      for (const row of completions.body.rows) add(row.id);
    }
    for (const dataset of datasets.body) {
      add(dataset.id);
      const view = await readDataset(baseUrl, dataset.id);
      expect(view.items).toHaveLength(2);
      for (const item of view.items) {
        add(item.id);
        for (const row of await versionsOf(item.id)) add(row.id);
      }
    }
    expect(new Set(allIds).size).toBe(allIds.length);
  });

  it("[C59] Import Forge Project adds its prompts, datasets and variables under the rules of criteria 17 to 20", async () => {
    const target = await project("Target C59");
    const stored = await api(baseUrl, "PUT", `/prompt-studio/projects/${target}/variables`, {
      variables: [{ name: "company_name", value: "Stored Co" }],
    });
    expect(stored.status, stored.text).toBe(200);
    const response = await importProject(target, forgeFixture());
    expect(response.status, response.text.slice(0, 500)).toBe(201);
    expect(response.body).toMatchObject({
      prompts: 2,
      datasets: 1,
      items: 2,
      variables: 0,
      evaluators: 0,
      completions: 0,
      keptVariables: ["company_name"],
    });
    expect(response.body.notices).toEqual(
      expect.arrayContaining([
        { code: "datasetDescription", name: "Customers" },
        { code: "inactiveDatasetItem", name: "Second" },
      ])
    );

    // The kept project variable stays with its stored value; the local one becomes a prompt variable.
    const variables = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/variables`);
    expect(variables.status, variables.text).toBe(200);
    expect(Object.fromEntries(variables.body.map((pair: any) => [pair.name, pair.value]))).toEqual({
      company_name: "Stored Co",
    });

    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    expect(prompts.status, prompts.text).toBe(200);
    expect(prompts.body.map((row: any) => row.name).sort()).toEqual([
      "Forge Probe One",
      "Forge Probe Two",
    ]);
    const firstSummary = prompts.body.find((row: any) => row.name === "Forge Probe One");
    expect(FORGE_IDS.has(firstSummary.id)).toBe(false);
    const view = await readPrompt(baseUrl, firstSummary.id);
    expect(view.model).toBe("gpt-4o");
    expect(view.params).toEqual({
      maxTokens: 256,
      temperature: 1,
      topP: 1,
      frequencyPenalty: 0,
      presencePenalty: 0,
      stop: ["STOP_HERE", "END_MARK"],
    });
    expect(view.variables).toEqual({ customer_name: "Ada Lovelace" });
    expect(view.messages.map((message: any) => message.role)).toEqual(["system", "user"]);
    const systemBlock = view.messages[0].blocks[0];
    expect(systemBlock.kind).toBe("text");
    expect(view.texts[systemBlock.variants[0].id]).toBe("You help {{company_name}}.");
    expect(FORGE_IDS.has(systemBlock.id)).toBe(false);
    expect(FORGE_IDS.has(systemBlock.variants[0].id)).toBe(false);

    const userBlocks = view.messages[1].blocks;
    expect(userBlocks.map((block: any) => block.kind)).toEqual(["text", "text", "data"]);
    const textBlock = userBlocks[0];
    expect(textBlock.name).toBe("Greeting");
    expect(textBlock.muted).toBe(false);
    expect(textBlock.variants.map((variant: any) => variant.name)).toEqual(["1", "2"]);
    expect(textBlock.activeId).toBe(textBlock.variants[1].id);
    expect(view.texts[textBlock.variants[0].id]).toBe("Hello {{customer_name}}!");
    expect(view.texts[textBlock.variants[1].id]).toBe("Hi {{customer_name}}!");
    for (const variant of textBlock.variants) expect(FORGE_IDS.has(variant.id)).toBe(false);
    expect(userBlocks[1].muted).toBe(true);
    expect(view.texts[userBlocks[1].variants[0].id]).toBe("Internal note: not sent.");

    const datasets = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/datasets`);
    expect(datasets.status, datasets.text).toBe(200);
    expect(datasets.body).toHaveLength(1);
    expect(FORGE_IDS.has(datasets.body[0].id)).toBe(false);
    const dataset = await readDataset(baseUrl, datasets.body[0].id);
    expect(dataset).toMatchObject({ name: "Customers", prefix: "[", suffix: "]" });
    expect(dataset.items.map((item: any) => item.text)).toEqual([
      "row-1 | Ada Lovelace",
      "row-2 & friends",
    ]);
    for (const item of dataset.items) expect(FORGE_IDS.has(item.id)).toBe(false);
    const dataBlock = userBlocks[2];
    expect(dataBlock.datasetId).toBe(dataset.id);
    expect(dataBlock.activeId).toBe(dataset.items[0].id);

    const secondSummary = prompts.body.find((row: any) => row.name === "Forge Probe Two");
    const second = await readPrompt(baseUrl, secondSummary.id);
    expect(FORGE_IDS.has(secondSummary.id)).toBe(false);
    expect(second.texts[second.messages[1].blocks[0].variants[0].id]).toBe("Second probe prompt.");
  });

  it("[finding 3] Forge datasets sharing an item id import with references to their own dataset's item", async () => {
    const target = await project("Target Forge duplicate items");
    const body = forgeFixture();
    body.data.datasets.datasetList = [
      {
        id: "forge-dataset-a",
        name: "Dataset A",
        items: [{ id: "dup", version: 1, content: "<p>A row</p>", active: true }],
      },
      {
        id: "forge-dataset-b",
        name: "Dataset B",
        items: [{ id: "dup", version: 1, content: "<p>B row</p>", active: true }],
      },
    ];
    body.data.prompts.promptList[0].systemBlocks = [];
    body.data.prompts.promptList[0].blocks = [
      {
        id: "forge-block-a",
        type: "data",
        actor: "user",
        name: "A",
        optionSet: { id: "forge-dataset-a", name: "Dataset A", items: [] },
        activeOptionId: "dup",
        active: true,
      },
      {
        id: "forge-block-b",
        type: "data",
        actor: "user",
        name: "B",
        optionSet: { id: "forge-dataset-b", name: "Dataset B", items: [] },
        activeOptionId: "dup",
        active: true,
      },
    ];
    const response = await importProject(target, body);
    expect(response.status, response.text.slice(0, 500)).toBe(201);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    const first = prompts.body.find((row: any) => row.name === "Forge Probe One");
    const view = await readPrompt(baseUrl, first.id);
    const blocks = view.messages[1].blocks;
    const datasets = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/datasets`);
    const datasetA = datasets.body.find((row: any) => row.name === "Dataset A");
    const datasetB = datasets.body.find((row: any) => row.name === "Dataset B");
    const viewA = await readDataset(baseUrl, datasetA.id);
    const viewB = await readDataset(baseUrl, datasetB.id);
    expect(viewA.items[0].id).not.toBe(viewB.items[0].id);
    expect(viewA.items[0].text).toBe("A row");
    expect(viewB.items[0].text).toBe("B row");
    expect(blocks[0]).toMatchObject({ datasetId: datasetA.id, activeId: viewA.items[0].id });
    expect(blocks[1]).toMatchObject({ datasetId: datasetB.id, activeId: viewB.items[0].id });
  });

  it("[C59] an invalid Forge export answers 422, writes nothing, and one over 20 MB answers 413", async () => {
    const target = await project("Target C59 invalid");
    const cases: Array<[string, (value: any) => void]> = [
      ["wrong export version", (value) => (value.info.exportVersion = 3)],
      ["missing prompt list", (value) => delete value.data.prompts.promptList],
      ["empty text block", (value) => (value.data.prompts.promptList[0].blocks[0].optionSet.items = [])],
      ["local variable without fragment", (value) => delete value.data.variables.variableList[0].fragment],
      ["unknown block type", (value) => (value.data.prompts.promptList[0].blocks[1].type = "image")],
    ];
    for (const [label, mutate] of cases) {
      const body = forgeFixture();
      mutate(body);
      const response = await importProject(target, body);
      expect(response.status, `${label}: ${response.text}`).toBe(422);
      await expectEmpty(target);
    }
    const big = {
      info: { exportVersion: 4, appVersion: "0.18.0", createdAt: "2027-01-02T14:38:10.709Z" },
      data: {
        prompts: { promptList: [] },
        variables: {
          variableList: [{ id: "v1", name: "big", value: "x".repeat(21_000_000) }],
        },
        datasets: { datasetList: [] },
        outputs: { outputList: [] },
      },
    };
    const tooLarge = await importProject(target, big);
    expect(tooLarge.status, tooLarge.text.slice(0, 300)).toBe(413);
    await expectEmpty(target);
  });

  it("[fix 3] a failed import write rolls back every row it wrote", async () => {
    const target = await project("Target fix3");
    const studio = await libService<any>("harness-prompt-studio");
    const originalRepo = studio.repo.bind(studio);
    const versionsBefore = (await studio.select(PromptStudioVersion)).length;
    studio.repo = (model: any) => {
      if (model === PromptStudioCompletion || model?.name === "PromptStudioCompletion") {
        return {
          create: async () => {
            throw new Error("simulated write failure");
          },
        };
      }
      return originalRepo(model);
    };
    try {
      const response = await importProject(target, fileWithCompletions);
      expect(response.status, response.text).toBe(500);
    } finally {
      studio.repo = originalRepo;
    }
    await expectEmpty(target);
    expect((await studio.select(PromptStudioVersion)).length).toBe(versionsBefore);
    const retry = await importProject(target, fileWithCompletions);
    expect(retry.status, retry.text.slice(0, 300)).toBe(201);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    expect(prompts.body).toHaveLength(1);
  });

  it("[fix 4] duplicating a prompt with the longest name keeps the name within 200 characters and round-trips", async () => {
    const source = await project("Target fix4");
    const created = await api(baseUrl, "POST", `/prompt-studio/projects/${source}/prompts`, {
      name: "n".repeat(200),
    });
    expect(created.status, created.text).toBe(201);
    const duplicate = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${created.body.id}/duplicate`
    );
    expect(duplicate.status, duplicate.text).toBe(201);
    expect(duplicate.body.name.length).toBeLessThanOrEqual(200);
    const exported = await exportProject(source);
    expect(exported.status, exported.text.slice(0, 300)).toBe(200);
    const target = await project("Target fix4 import");
    const imported = await importProject(target, JSON.parse(exported.text));
    expect(imported.status, imported.text).toBe(201);
    expect(imported.body.prompts).toBe(2);
  });

  it("[fix 5] import rejects dates out of range, negative tokens or cost and priced rows without cost", async () => {
    const target = await project("Target fix5");
    const mutations: Array<[string, (file: any) => void]> = [
      ["out-of-range date", (file) => (file.completions[0].createdAt = 1e300)],
      ["negative input tokens", (file) => (file.completions[0].usage.inputTokens = -5000)],
      ["negative cost", (file) => (file.completions[0].cost = -100)],
      ["priced without cost", (file) => delete file.completions[0].cost],
      ["priced without currency", (file) => delete file.completions[0].currency],
    ];
    for (const [label, mutate] of mutations) {
      const file = JSON.parse(JSON.stringify(fileWithCompletions));
      mutate(file);
      const response = await importProject(target, file);
      expect(response.status, `${label}: ${response.text}`).toBe(422);
      await expectEmpty(target);
    }
    const dashboard = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/dashboard`);
    expect(dashboard.status, dashboard.text.slice(0, 200)).toBe(200);
  });

  it("[fix 9] exported external evaluator URLs drop credentials and sensitive query parameters", async () => {
    const source = await project("Target fix9");
    const fixture = await createPrompt(baseUrl, source, "Secret eval");
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      {
        name: "Remote check",
        kind: "external",
        config: {
          url: "https://example.com/eval?token=secret-value&mode=fast#frag",
          timeoutSeconds: 5,
        },
      }
    );
    expect(created.status, created.text).toBe(201);
    const exported = await exportProject(source);
    expect(exported.status, exported.text.slice(0, 300)).toBe(200);
    const file = JSON.parse(exported.text);
    const external = file.prompts[0].evaluators.find((row: any) => row.kind === "external");
    expect(external.config.url).toBe("https://example.com/eval?mode=fast");
    expect(exported.text).not.toContain("secret-value");
    expect(exported.text).not.toContain("frag");
    const target = await project("Target fix9 import");
    const imported = await importProject(target, file);
    expect(imported.status, imported.text).toBe(201);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    const evaluators = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${prompts.body[0].id}/evaluators`
    );
    const importedExternal = evaluators.body.find((row: any) => row.kind === "external");
    expect(importedExternal.enabled).toBe(false);
    expect(importedExternal.config.url).toBe("https://example.com/eval?mode=fast");
  });

  it("[fix 10] queued and running completions import as interrupted and can be deleted", async () => {
    const target = await project("Target fix10");
    const file = JSON.parse(JSON.stringify(fileWithCompletions));
    file.completions[0].status = "queued";
    file.completions[1].status = "running";
    const response = await importProject(target, file);
    expect(response.status, response.text).toBe(201);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${target}/prompts`);
    const list = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${prompts.body[0].id}/completions?limit=100`
    );
    expect(list.status, list.text).toBe(200);
    expect(list.body.rows.map((row: any) => row.status)).toEqual([
      "interrupted",
      "interrupted",
    ]);
    const cleared = await api(
      baseUrl,
      "DELETE",
      `/prompt-studio/prompts/${prompts.body[0].id}/completions`
    );
    expect(cleared.status, cleared.text).toBe(200);
    expect(cleared.body).toEqual({ deleted: 2 });
  });

  it("[fix 12] import rejects unknown dataset or item ids and deep nesting", async () => {
    const target = await project("Target fix12");
    const other = await project("Other project fix12");
    const otherDataset = await createDataset(baseUrl, other, { name: "Other" });
    const otherItem = await addDatasetItem(baseUrl, otherDataset.id, { text: "secret other" });
    const blockOf = (file: any): any =>
      file.prompts[0].messages
        .flatMap((message: any) => message.blocks)
        .find((block: any) => block.kind === "data");
    const mutations: Array<[string, (file: any) => void]> = [
      ["unknown dataset", (file) => (blockOf(file).datasetId = "dataset-unknown")],
      ["unknown item", (file) => (blockOf(file).activeId = "item-unknown")],
      [
        "dataset and item of another project",
        (file) => {
          blockOf(file).datasetId = otherDataset.id;
          blockOf(file).activeId = otherItem.id;
        },
      ],
    ];
    for (const [label, mutate] of mutations) {
      const file = JSON.parse(JSON.stringify(fileWithoutCompletions));
      mutate(file);
      const response = await importProject(target, file);
      expect(response.status, `${label}: ${response.text}`).toBe(422);
      await expectEmpty(target);
    }
    const nested = "[".repeat(4400) + "]".repeat(4400);
    const raw = `{"format":"prompt-studio","version":1,"variables":{},"datasets":[],"prompts":[{"id":"p","name":"n","params":{"x":${nested}},"variables":{},"messages":[],"texts":{},"versions":{},"evaluators":[]}]}`;
    const deep = await fetch(`${baseUrl}/prompt-studio/projects/${target}/import`, {
      method: "POST",
      headers: { ...AUTH, "content-type": "application/json" },
      body: raw,
    });
    expect(deep.status).toBe(422);
    await expectEmpty(target);
  });

  it("[fix 13] a data block naming a deleted item exports the shown item and imports", async () => {
    const dataBlock = (value: any): any =>
      value.prompts[0].messages
        .flatMap((message: any) => message.blocks)
        .find((block: any) => block.kind === "data");
    const source = await project("Stale source fix13");
    const file = JSON.parse(JSON.stringify(fileWithoutCompletions));
    expect((await importProject(source, file)).status).toBe(201);
    const before = JSON.parse((await exportProject(source)).text);
    const dataset = before.datasets.find((row: any) => row.id === dataBlock(before).datasetId);
    for (const item of dataset.items) {
      await fetch(`${baseUrl}/prompt-studio/items/${item.id}`, { method: "DELETE", headers: AUTH });
    }
    const added = await addDatasetItem(baseUrl, dataset.id, { text: "after the delete" });

    const exported = JSON.parse((await exportProject(source)).text);
    expect(dataBlock(exported).activeId).toBe(added.id);
    const target = await project("Stale target fix13");
    expect((await importProject(target, exported)).status).toBe(201);
  });

  it("[fix 12] PATCH of a data block refuses a dataset or item of another project", async () => {
    const other = await project("Other project patch");
    const otherDataset = await createDataset(baseUrl, other, { name: "Other" });
    const otherItem = await addDatasetItem(baseUrl, otherDataset.id, { text: "secret other" });
    const own = await project("Own project patch");
    const ownDataset = await createDataset(baseUrl, own, { name: "Own" });
    const ownItem = await addDatasetItem(baseUrl, ownDataset.id, { text: "own" });
    const prompt = await createPrompt(baseUrl, own, "Guarded");
    const current = await readPrompt(baseUrl, prompt.id);
    const messages = (datasetId: string, activeId: string) => [
      { role: "system", blocks: [] },
      {
        role: "user",
        blocks: [
          {
            id: "text-block",
            kind: "text",
            muted: false,
            activeId: prompt.variantId,
            variants: [{ id: prompt.variantId }],
          },
          { id: "data-block", kind: "data", datasetId, muted: false, activeId, variants: [] },
        ],
      },
    ];
    const foreignDataset = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${prompt.id}`, {
      revision: current.revision,
      messages: messages(otherDataset.id, otherItem.id),
    });
    expect(foreignDataset.status, foreignDataset.text).toBe(400);
    const foreignItem = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${prompt.id}`, {
      revision: current.revision,
      messages: messages(ownDataset.id, otherItem.id),
    });
    expect(foreignItem.status, foreignItem.text).toBe(400);
    const untouched = await readPrompt(baseUrl, prompt.id);
    expect(untouched.messages.flatMap((message: any) => message.blocks)).toHaveLength(1);
    const accepted = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${prompt.id}`, {
      revision: current.revision,
      messages: messages(ownDataset.id, ownItem.id),
    });
    expect(accepted.status, accepted.text).toBe(200);
    const stored = await readPrompt(baseUrl, prompt.id);
    const dataBlock = stored.messages
      .flatMap((message: any) => message.blocks)
      .find((block: any) => block.kind === "data");
    expect(dataBlock.datasetId).toBe(ownDataset.id);
    expect(dataBlock.activeId).toBe(ownItem.id);
  });
});
