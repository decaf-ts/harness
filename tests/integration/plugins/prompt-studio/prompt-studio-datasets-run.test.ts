import "reflect-metadata";
import { randomUUID } from "node:crypto";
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
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-datasets-run-");

describe("Prompt Studio datasets composition", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSDR${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function studio(): Promise<any> {
    return libService("harness-prompt-studio");
  }

  async function generateDone(promptId: string): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    return waitCompletion(baseUrl, promptId, created.body.id, ["done", "failed"], 15000);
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
      apiKey: "ps-datasets-run-key",
    });
    expect(provider.status, provider.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C31] stores the item version and wrapped text in the completion fragments", async () => {
    const projectId = await project("Data fragments");
    const dataset = await createDataset(baseUrl, projectId, { name: "Fragments" });
    await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      prefix: "<",
      suffix: ">",
    });
    const item = await addDatasetItem(baseUrl, dataset.id, { text: "abc", name: "Named item" });
    const prompt = await promptWithDataBlock(baseUrl, projectId, dataset.id, [item]);
    const done = await generateDone(prompt.id);
    expect(done.status).toBe("done");
    const service = await studio();
    const version = await service.latestVersion(item.id);
    expect(typeof version.usedAt).toBe("number");
    const fragment = done.fragments.find((entry: any) => entry.blockId === prompt.dataBlockId);
    expect(fragment).toMatchObject({
      refId: item.id,
      refName: "Named item",
      versionId: version.id,
      versionNumber: 1,
      text: "<abc>",
    });
    expect(done.sent.find((message: any) => message.role === "user").text).toBe("Hello\n\n<abc>");
  });

  it("[C28] composes the dataset prefix, item text and suffix literally without scanning variables, also with a {{ }} pair", async () => {
    const projectId = await project("Data literal");
    const dataset = await createDataset(baseUrl, projectId, { name: "Braces" });
    await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      prefix: "{{",
      suffix: "}}",
    });
    const item = await addDatasetItem(baseUrl, dataset.id, { text: "{{name}}" });
    const fixture = await createPrompt(baseUrl, projectId, "Braces prompt");
    await patchPromptBody(baseUrl, fixture.id, {
      provider: "mock",
      model: "mock-model",
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "text-block",
              kind: "text",
              muted: false,
              activeId: fixture.variantId,
              variants: [{ id: fixture.variantId }],
            },
            {
              id: "data-block",
              kind: "data",
              datasetId: dataset.id,
              muted: false,
              activeId: item.id,
              variants: [],
            },
          ],
        },
      ],
      texts: { [fixture.variantId]: "Value {{name}}" },
    });
    await patchPromptBody(baseUrl, fixture.id, { variables: { name: "PROMPT_VALUE" } });
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, fixture.id, created.body.id, ["done", "failed"], 15000);
    expect(done.status).toBe("done");
    const fragment = done.fragments.find((entry: any) => entry.blockId === "data-block");
    expect(fragment.text).toBe("{{{{name}}}}");
    expect(done.sent.find((message: any) => message.role === "user").text).toBe(
      "Value PROMPT_VALUE\n\n{{{{name}}}}"
    );
  });

  it("[C30] treats a data block of an empty dataset as empty", async () => {
    const projectId = await project("Data empty");
    const dataset = await createDataset(baseUrl, projectId, { name: "Empty" });
    await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      prefix: "PRE",
      suffix: "SUF",
    });
    const prompt = await promptWithDataBlock(baseUrl, projectId, dataset.id, []);
    const done = await generateDone(prompt.id);
    expect(done.status).toBe("done");
    expect(done.sent.find((message: any) => message.role === "user").text).toBe("Hello");
    expect(done.fragments.some((entry: any) => entry.blockId === prompt.dataBlockId)).toBe(false);
  });

  it("[C29] edits a data item under the versioning rule: unused head overwritten in place, used head creates a new version", async () => {
    const projectId = await project("Data edit");
    const dataset = await createDataset(baseUrl, projectId, { name: "Edit" });
    const item = await addDatasetItem(baseUrl, dataset.id, { text: "first" });
    const prompt = await promptWithDataBlock(baseUrl, projectId, dataset.id, [item]);
    const edited = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: "second",
      baseVersion: 1,
    });
    expect(edited.status, edited.text).toBe(200);
    expect(edited.body.version).toBe(1);
    expect(edited.body.text).toBe("second");
    const done = await generateDone(prompt.id);
    expect(done.fragments.find((entry: any) => entry.blockId === prompt.dataBlockId).text).toBe(
      "second"
    );
    const next = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: "third",
      baseVersion: 1,
    });
    expect(next.status, next.text).toBe(200);
    expect(next.body.version).toBe(2);
    expect(next.body.text).toBe("third");
    const fresh = await generateDone(prompt.id);
    expect(fresh.fragments.find((entry: any) => entry.blockId === prompt.dataBlockId)).toMatchObject({
      versionNumber: 2,
      text: "third",
    });
    expect(done.fragments.find((entry: any) => entry.blockId === prompt.dataBlockId)).toMatchObject({
      versionNumber: 1,
      text: "second",
    });
  });

  it("[C14] deleting the active item of a data block makes the first remaining item active", async () => {
    const projectId = await project("Data active");
    const dataset = await createDataset(baseUrl, projectId, { name: "Active" });
    const firstAdded = await addDatasetItem(baseUrl, dataset.id, { text: "old one" });
    const secondAdded = await addDatasetItem(baseUrl, dataset.id, { text: "new one" });
    // Items are listed top first: the item added last is the first of the list.
    const view = await api(baseUrl, "GET", `/prompt-studio/datasets/${dataset.id}`);
    expect(view.body.items.map((entry: any) => entry.id)).toEqual([secondAdded.id, firstAdded.id]);
    const prompt = await promptWithDataBlock(baseUrl, projectId, dataset.id, [firstAdded], {
      activeId: firstAdded.id,
    });
    const removed = await api(baseUrl, "DELETE", `/prompt-studio/items/${firstAdded.id}`);
    expect(removed.status).toBe(204);
    const promptView = await readPrompt(baseUrl, prompt.id);
    const block = promptView.messages
      .flatMap((message: any) => message.blocks)
      .find((entry: any) => entry.id === prompt.dataBlockId);
    expect(block.activeId).toBe(secondAdded.id);
    const done = await generateDone(prompt.id);
    expect(done.fragments.find((entry: any) => entry.blockId === prompt.dataBlockId)).toMatchObject({
      refId: secondAdded.id,
      text: "new one",
    });
  });
});
