import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { ModelService } from "@decaf-ts/core";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { PromptStudioVersion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  PROVIDERS_PLUGIN,
  startFakeLlm,
  waitCompletion,
  waitFor,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-datasets-api-");

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

const ROUTES: Array<[string, string, unknown?]> = [
  ["POST", "/prompt-studio/projects/default/datasets", {}],
  ["GET", "/prompt-studio/datasets/x"],
  ["PATCH", "/prompt-studio/datasets/x", { name: "A" }],
  ["DELETE", "/prompt-studio/datasets/x"],
  ["DELETE", "/prompt-studio/datasets/x/items"],
  ["POST", "/prompt-studio/datasets/x/items", {}],
  ["PATCH", "/prompt-studio/items/x", { name: "A" }],
  ["DELETE", "/prompt-studio/items/x"],
  ["POST", "/prompt-studio/prompts/x/batches", { blockId: "b" }],
  ["POST", "/prompt-studio/batches/x/cancel"],
];

describe("Prompt Studio datasets API", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSD${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function studio(): Promise<any> {
    return libService("harness-prompt-studio");
  }

  async function openLimit(): Promise<() => void> {
    const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, LIMITED);
    test.server.app.getHttpServer().prependListener("request", inject);
    return () => test.server.app.getHttpServer().removeListener("request", inject);
  }

  async function createDataset(projectId: string, body: unknown = {}): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/datasets`, body);
    expect(created.status, created.text).toBe(201);
    return created.body;
  }

  async function addItem(datasetId: string, body: unknown = {}): Promise<any> {
    const created = await api(baseUrl, "POST", `/prompt-studio/datasets/${datasetId}/items`, body);
    expect(created.status, created.text).toBe(201);
    return created.body;
  }

  async function getDataset(id: string): Promise<any> {
    const response = await api(baseUrl, "GET", `/prompt-studio/datasets/${id}`);
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function readPrompt(id: string): Promise<any> {
    const response = await api(baseUrl, "GET", `/prompt-studio/prompts/${id}`);
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function patchPrompt(id: string, body: Record<string, unknown>): Promise<any> {
    const current = await readPrompt(id);
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${id}`, {
      revision: current.revision,
      ...body,
    });
    expect(patched.status, patched.text).toBe(200);
    return patched.body;
  }

  /** Prompt whose user message has a text block then a data block over the dataset. */
  async function promptWithDataBlock(
    projectId: string,
    datasetId: string,
    items: any[],
    provider = "mock",
    model = "mock-model"
  ): Promise<{ id: string; dataBlockId: string; textVariantId: string }> {
    const fixture = await createPrompt(baseUrl, projectId, `Prompt ${randomUUID().slice(0, 6)}`);
    await patchPrompt(fixture.id, {
      provider,
      model,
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
              datasetId,
              muted: false,
              activeId: items[0]?.id ?? "item-missing",
              variants: [],
            },
          ],
        },
      ],
      texts: { [fixture.variantId]: "Hello" },
    });
    return { id: fixture.id, dataBlockId: "data-block", textVariantId: fixture.variantId };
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
      apiKey: "ps-dataset-key",
    });
    expect(provider.status, provider.text).toBe(201);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C15] every route of spec 3 answers 401 with no session", async () => {
    for (const [method, path, body] of ROUTES) {
      const response = await api(baseUrl, method, path, body, { auth: false });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it("[C16] every route of spec 3 answers 403 to a limited remote device", async () => {
    const restore = await openLimit();
    try {
      for (const [method, path, body] of ROUTES) {
        const response = await api(baseUrl, method, path, body);
        expect(response.status, `${method} ${path}`).toBe(403);
      }
    } finally {
      restore();
    }
  });

  it("[C17] creates a dataset with a generated name and empty affix under the project of the path", async () => {
    const projectId = await project("Dataset create");
    const created = await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/datasets`, {});
    expect(created.status, created.text).toBe(201);
    expect(typeof created.body.id).toBe("string");
    expect(created.body.projectId).toBe(projectId);
    expect(created.body.name).toMatch(/^Dataset \d+$/);
    expect(created.body.prefix).toBe("");
    expect(created.body.suffix).toBe("");
    const second = await createDataset(projectId);
    expect(second.name).not.toBe(created.body.name);
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/datasets`);
    expect(listed.status).toBe(200);
    expect(listed.body.map((row: any) => row.id)).toContain(created.body.id);
  });

  it("[C1] creates a dataset with a generated name from an empty body and reads it back", async () => {
    const projectId = await project("Dataset plus");
    const created = await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/datasets`);
    expect(created.status, created.text).toBe(201);
    expect(created.body.name).toMatch(/^Dataset \d+$/);
    const view = await getDataset(created.body.id);
    expect(view.id).toBe(created.body.id);
    expect(view.name).toBe(created.body.name);
    expect(view.items).toEqual([]);
  });

  it("[C18] create dataset answers 404 for an unknown project", async () => {
    const response = await api(
      baseUrl,
      "POST",
      `/prompt-studio/projects/unknown-project/datasets`,
      {}
    );
    expect(response.status).toBe(404);
  });

  it("[C2] reports item count, average and median token counts of the latest item texts", async () => {
    const projectId = await project("Dataset stats");
    const dataset = await createDataset(projectId);
    for (const text of ["abcd", "abcdefgh", "abcdefghijklmnopqrstuvwxyz"]) {
      await addItem(dataset.id, { text });
    }
    // token counts: 1, 2, 7 -> average 3.33 -> 3; median 2
    const view = await getDataset(dataset.id);
    expect(view.itemCount).toBe(3);
    expect(view.averageTokenCount).toBe(3);
    expect(view.medianTokenCount).toBe(2);
    expect(view.items).toHaveLength(3);
    expect(view.items.map((item: any) => item.text).sort()).toEqual(
      ["abcd", "abcdefgh", "abcdefghijklmnopqrstuvwxyz"].sort()
    );
  });

  it("[C19] reads a dataset with items, statistics and using prompts; 404 for an unknown id", async () => {
    const projectId = await project("Dataset read");
    const dataset = await createDataset(projectId);
    const first = await addItem(dataset.id, { text: "first text" });
    const second = await addItem(dataset.id, { text: "second text" });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [first, second]);
    const view = await getDataset(dataset.id);
    expect(view.itemCount).toBe(2);
    expect(view.items.map((item: any) => item.id)).toEqual([second.id, first.id]);
    expect(view.items[0]).toMatchObject({ id: second.id, text: "second text", order: second.order });
    expect(typeof view.averageTokenCount).toBe("number");
    expect(typeof view.medianTokenCount).toBe("number");
    expect(view.prompts).toEqual([{ id: prompt.id, name: expect.any(String) }]);
    const missing = await api(baseUrl, "GET", `/prompt-studio/datasets/unknown-ds`);
    expect(missing.status).toBe(404);
  });

  it("[C11] the dataset view lists the prompts that use it in a data block", async () => {
    const projectId = await project("Dataset prompts");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "used" });
    const unused = await createDataset(projectId);
    await addItem(unused.id, { text: "unused" });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [item]);
    const usedView = await getDataset(dataset.id);
    expect(usedView.prompts.map((row: any) => row.id)).toEqual([prompt.id]);
    const unusedView = await getDataset(unused.id);
    expect(unusedView.prompts).toEqual([]);
  });

  it("[C6] saving a used item head creates version number + 1 leaving the used version unchanged; an unused head is overwritten in place", async () => {
    const projectId = await project("Item versions");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "first" });
    expect(item.version).toBe(1);
    const overwritten = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: "second",
    });
    expect(overwritten.status, overwritten.text).toBe(200);
    expect(overwritten.body.version).toBe(1);
    expect(overwritten.body.text).toBe("second");
    const service = await studio();
    const head = await service.latestVersion(item.id);
    expect(head.body).toBe("second");
    expect(head.usedAt).toBeUndefined();

    const prompt = await promptWithDataBlock(projectId, dataset.id, [item]);
    const done = await generateDone(prompt.id);
    expect(done.status).toBe("done");
    const used = await service.latestVersion(item.id);
    expect(typeof used.usedAt).toBe("number");
    const usedRow = (await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion).read(
      used.id
    )) as any;
    expect(usedRow.number).toBe(1);
    expect(usedRow.body).toBe("second");

    const next = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: "third",
    });
    expect(next.status, next.text).toBe(200);
    expect(next.body.version).toBe(2);
    expect(next.body.text).toBe("third");
    const oldRow = (await ModelService.forModel<any, ModelService<any>>(PromptStudioVersion).read(
      used.id
    )) as any;
    expect(oldRow.body).toBe("second");
    expect(oldRow.usedAt).toBe(used.usedAt);
    const fresh = await service.latestVersion(item.id);
    expect(fresh.number).toBe(2);
    expect(fresh.body).toBe("third");
  });

  it("[C20] patches a dataset name, prefix and suffix; 400 stores nothing for invalid bodies; 404 unknown", async () => {
    const projectId = await project("Dataset patch");
    const dataset = await createDataset(projectId);
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      name: "Renamed",
      prefix: "[[",
      suffix: "]]",
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body).toMatchObject({ name: "Renamed", prefix: "[[", suffix: "]]" });

    for (const body of [
      { name: 42 },
      { prefix: 7 },
      { suffix: true },
      { name: "x".repeat(201) },
      { baseUpdatedAt: -1 },
      { baseUpdatedAt: "now" },
      { unknown: "field" },
    ]) {
      const refused = await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
    }
    const view = await getDataset(dataset.id);
    expect(view).toMatchObject({ name: "Renamed", prefix: "[[", suffix: "]]" });
    const missing = await api(baseUrl, "PATCH", `/prompt-studio/datasets/unknown-ds`, {
      name: "A",
    });
    expect(missing.status).toBe(404);
  });

  it("[C23] creates an item storing its text and name; 400 storing nothing for non-string fields; 404 unknown dataset", async () => {
    const projectId = await project("Item create");
    const dataset = await createDataset(projectId);
    const created = await api(baseUrl, "POST", `/prompt-studio/datasets/${dataset.id}/items`, {
      text: "Seed text",
      name: "Seed",
    });
    expect(created.status, created.text).toBe(201);
    expect(created.body).toMatchObject({
      datasetId: dataset.id,
      name: "Seed",
      text: "Seed text",
      version: 1,
    });
    for (const body of [{ text: 5 }, { name: 5 }]) {
      const refused = await api(
        baseUrl,
        "POST",
        `/prompt-studio/datasets/${dataset.id}/items`,
        body
      );
      expect(refused.status, JSON.stringify(body)).toBe(400);
    }
    const view = await getDataset(dataset.id);
    expect(view.itemCount).toBe(1);
    const missing = await api(baseUrl, "POST", `/prompt-studio/datasets/unknown-ds/items`, {});
    expect(missing.status).toBe(404);
  });

  it("[C13] answers 413 for an item text over 200000 characters and for a 501st item, storing nothing", async () => {
    const projectId = await project("Item limits");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "ok" });
    const tooLong = "a".repeat(200001);
    const createRefused = await api(
      baseUrl,
      "POST",
      `/prompt-studio/datasets/${dataset.id}/items`,
      { text: tooLong }
    );
    expect(createRefused.status).toBe(413);
    const patchRefused = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: tooLong,
    });
    expect(patchRefused.status).toBe(413);
    expect((await getDataset(dataset.id)).items[0].text).toBe("ok");
    expect((await getDataset(dataset.id)).itemCount).toBe(1);

    const service = await studio();
    const bulk = await createDataset(projectId);
    for (let index = 0; index < 500; index += 1) {
      const row = await service.createItem(bulk.id, { text: `item ${index}` });
      expect(row.id).toBeTruthy();
    }
    const over = await api(baseUrl, "POST", `/prompt-studio/datasets/${bulk.id}/items`, {
      text: "501",
    });
    expect(over.status).toBe(413);
    expect((await getDataset(bulk.id)).itemCount).toBe(500);
  });

  it("[C24] patches item text and name under the versioning rule; 400 non-string; 404 unknown", async () => {
    const projectId = await project("Item patch");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "old" });
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: "new",
      name: "Renamed item",
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body).toMatchObject({ name: "Renamed item", text: "new", version: 1 });
    for (const body of [{ text: 9 }, { name: 9 }, { baseUpdatedAt: -1 }, { baseUpdatedAt: "x" }]) {
      const refused = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
    }
    const view = await getDataset(dataset.id);
    expect(view.items[0]).toMatchObject({ text: "new", name: "Renamed item" });
    const missing = await api(baseUrl, "PATCH", `/prompt-studio/items/unknown-item`, {
      text: "x",
    });
    expect(missing.status).toBe(404);
  });

  it("[C14] deleting the active item of a data block makes the first remaining item active", async () => {
    const projectId = await project("Item active");
    const dataset = await createDataset(projectId);
    const first = await addItem(dataset.id, { text: "one" });
    const second = await addItem(dataset.id, { text: "two" });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [second, first]);
    const before = await readPrompt(prompt.id);
    const activeBefore = before.messages
      .flatMap((message: any) => message.blocks)
      .find((block: any) => block.id === "data-block").activeId;
    expect(activeBefore).toBe(second.id);
    const removed = await api(baseUrl, "DELETE", `/prompt-studio/items/${second.id}`);
    expect(removed.status).toBe(204);
    const after = await readPrompt(prompt.id);
    const activeAfter = after.messages
      .flatMap((message: any) => message.blocks)
      .find((block: any) => block.id === "data-block").activeId;
    expect(activeAfter).toBe(first.id);
  });

  it("[C25] deletes an item and its versions; 404 unknown; 409 while a live batch completion holds it", async () => {
    const projectId = await project("Item delete");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "gone" });
    await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, { text: "gone v1" });
    const removed = await api(baseUrl, "DELETE", `/prompt-studio/items/${item.id}`);
    expect(removed.status).toBe(204);
    const service = await studio();
    const versions = await service.select(
      (await import("@decaf-ts/harness-prompt-studio/shared")).PromptStudioVersion
    );
    expect(versions.filter((row: any) => row.ownerId === item.id)).toHaveLength(0);
    const missing = await api(baseUrl, "DELETE", `/prompt-studio/items/unknown-item`);
    expect(missing.status).toBe(404);

    const liveDataset = await createDataset(projectId);
    const a = await addItem(liveDataset.id, { text: "a" });
    const b = await addItem(liveDataset.id, { text: "b" });
    const c = await addItem(liveDataset.id, { text: "c" });
    const prompt = await promptWithDataBlock(projectId, liveDataset.id, [a, b, c], "local", "alpha");
    fake.replies.length = 0;
    fake.replies.push({ text: "1", delayMs: 400 }, { text: "2", delayMs: 400 }, { text: "3", delayMs: 400 });
    const batch = await api(baseUrl, "POST", `/prompt-studio/prompts/${prompt.id}/batches`, {
      blockId: prompt.dataBlockId,
    });
    expect(batch.status, batch.text).toBe(202);
    const held = await api(baseUrl, "DELETE", `/prompt-studio/items/${a.id}`);
    expect(held.status).toBe(409);
    const cancel = await api(baseUrl, "POST", `/prompt-studio/batches/${batch.body.batchId}/cancel`);
    expect(cancel.status).toBe(200);
    const after = await api(baseUrl, "DELETE", `/prompt-studio/items/${a.id}`);
    expect(after.status).toBe(204);
  });

  it("[C12] refuses to delete a dataset used by a data block with 409 naming the prompts and removes nothing", async () => {
    const projectId = await project("Dataset in use");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "kept" });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [item]);
    const promptView = await readPrompt(prompt.id);
    const refused = await api(baseUrl, "DELETE", `/prompt-studio/datasets/${dataset.id}`);
    expect(refused.status).toBe(409);
    const message = `${refused.body?.message ?? ""} ${refused.text ?? ""}`;
    expect(message).toContain(promptView.name);
    const view = await getDataset(dataset.id);
    expect(view.itemCount).toBe(1);
  });

  it("[C21] deletes a dataset with its items and versions while completions keep frozen texts; 404 unknown", async () => {
    const projectId = await project("Dataset delete");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "frozen item" });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [item], "local", "alpha");
    fake.replies.length = 0;
    fake.replies.push({ text: "answer" });
    const done = await generateDone(prompt.id);
    expect(done.status).toBe("done");
    expect(done.fragments.some((fragment: any) => fragment.refId === item.id && fragment.text === "frozen item")).toBe(true);
    // Removing the data block lets the dataset go; the completion keeps its fragment.
    await patchPrompt(prompt.id, {
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "text-block",
              kind: "text",
              muted: false,
              activeId: prompt.textVariantId,
              variants: [{ id: prompt.textVariantId }],
            },
          ],
        },
      ],
    });
    const removed = await api(baseUrl, "DELETE", `/prompt-studio/datasets/${dataset.id}`);
    expect(removed.status).toBe(204);
    const missingView = await api(baseUrl, "GET", `/prompt-studio/datasets/${dataset.id}`);
    expect(missingView.status).toBe(404);
    const service = await studio();
    expect(await service.latestVersion(item.id)).toBeUndefined();
    const page = await api(baseUrl, "GET", `/prompt-studio/prompts/${prompt.id}/completions`);
    expect(page.status).toBe(200);
    const kept = page.body.rows.find((row: any) => row.id === done.id);
    expect(kept.fragments.some((fragment: any) => fragment.refId === item.id && fragment.text === "frozen item")).toBe(true);
    const missing = await api(baseUrl, "DELETE", `/prompt-studio/datasets/unknown-ds`);
    expect(missing.status).toBe(404);
  });

  it("[C44] deleting a dataset removes its items and versions and keeps completions frozen", async () => {
    const projectId = await project("Dataset delete frozen");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "keep me" });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [item], "local", "alpha");
    fake.replies.length = 0;
    fake.replies.push({ text: "answer" });
    const done = await generateDone(prompt.id);
    await patchPrompt(prompt.id, {
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: "text-block",
              kind: "text",
              muted: false,
              activeId: prompt.textVariantId,
              variants: [{ id: prompt.textVariantId }],
            },
          ],
        },
      ],
    });
    const removed = await api(baseUrl, "DELETE", `/prompt-studio/datasets/${dataset.id}`);
    expect(removed.status).toBe(204);
    const service = await studio();
    // The item and its version rows are gone (no orphan left by the delete).
    const stored = await service.select(
      (await import("@decaf-ts/harness-prompt-studio/shared")).PromptStudioItem
    );
    expect(stored.some((row: any) => row.datasetId === dataset.id)).toBe(false);
    const page = await api(baseUrl, "GET", `/prompt-studio/prompts/${prompt.id}/completions`);
    const kept = page.body.rows.find((row: any) => row.id === done.id);
    expect(kept.fragments.some((fragment: any) => fragment.refId === item.id && fragment.text === "keep me")).toBe(true);
  });

  it("[C22] deletes every item of a dataset keeping the dataset; 404 for an unknown dataset", async () => {
    const projectId = await project("Dataset clear");
    const dataset = await createDataset(projectId);
    const first = await addItem(dataset.id, { text: "one" });
    const second = await addItem(dataset.id, { text: "two" });
    const deletedIds = [first.id, second.id];
    const service = await studio();
    const before = await service.select(PromptStudioVersion);
    expect(before.filter((row: any) => deletedIds.includes(row.ownerId))).toHaveLength(2);
    const cleared = await api(baseUrl, "DELETE", `/prompt-studio/datasets/${dataset.id}/items`);
    expect(cleared.status, cleared.text).toBe(200);
    expect(cleared.body.deleted).toBe(2);
    const view = await getDataset(dataset.id);
    expect(view.id).toBe(dataset.id);
    expect(view.itemCount).toBe(0);
    expect(view.items).toEqual([]);
    const after = await service.select(PromptStudioVersion);
    expect(after.filter((row: any) => deletedIds.includes(row.ownerId))).toHaveLength(0);
    const missing = await api(baseUrl, "DELETE", `/prompt-studio/datasets/unknown-ds/items`);
    expect(missing.status).toBe(404);
  });

  it("[F3] a stale item base never overwrites: both unused-head texts are kept as versions", async () => {
    const projectId = await project("Item stale base");
    const dataset = await createDataset(projectId);
    const created = await addItem(dataset.id, { text: "base" });
    const first = await api(baseUrl, "PATCH", `/prompt-studio/items/${created.id}`, {
      text: "FROM TAB B",
      baseVersion: created.version,
      baseUpdatedAt: created.updatedAt,
    });
    expect(first.status, first.text).toBe(200);
    expect(first.body).toMatchObject({ text: "FROM TAB B", version: 1 });
    expect(first.body.conflict).toBeUndefined();
    const stale = await api(baseUrl, "PATCH", `/prompt-studio/items/${created.id}`, {
      text: "FROM TAB A",
      baseVersion: created.version,
      baseUpdatedAt: created.updatedAt,
    });
    expect(stale.status, stale.text).toBe(200);
    expect(stale.body).toMatchObject({ text: "FROM TAB A", version: 2, conflict: true });
    const view = await getDataset(dataset.id);
    expect(view.items[0]).toMatchObject({ id: created.id, text: "FROM TAB A", version: 2 });
    const service = await studio();
    const versions = (await service.select(PromptStudioVersion)).filter(
      (row: any) => row.ownerId === created.id
    );
    expect(versions.map((row: any) => [row.number, row.body]).sort()).toEqual([
      [1, "FROM TAB B"],
      [2, "FROM TAB A"],
    ]);
  });

  it("[F3-dataset] a dataset write with a stale base answers 409 and stores nothing", async () => {
    const projectId = await project("Dataset stale base");
    const dataset = await createDataset(projectId);
    const first = await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      prefix: "[",
      baseUpdatedAt: dataset.updatedAt,
    });
    expect(first.status, first.text).toBe(200);
    expect(first.body.prefix).toBe("[");
    const stale = await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      suffix: "]",
      baseUpdatedAt: dataset.updatedAt,
    });
    expect(stale.status).toBe(409);
    const view = await getDataset(dataset.id);
    expect(view).toMatchObject({ prefix: "[", suffix: "" });
    const fresh = await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      suffix: "]",
      baseUpdatedAt: first.body.updatedAt,
    });
    expect(fresh.status, fresh.text).toBe(200);
    expect(fresh.body).toMatchObject({ prefix: "[", suffix: "]" });
  });

  it("[C46] deleting all items keeps the dataset and data blocks that use it compose as empty", async () => {
    const projectId = await project("Dataset compose empty");
    const dataset = await createDataset(projectId);
    const item = await addItem(dataset.id, { text: "payload" });
    await api(baseUrl, "PATCH", `/prompt-studio/datasets/${dataset.id}`, {
      prefix: "PRE:",
      suffix: ":SUF",
    });
    const prompt = await promptWithDataBlock(projectId, dataset.id, [item], "local", "alpha");
    fake.replies.length = 0;
    fake.replies.push({ text: "with item" });
    const withItem = await generateDone(prompt.id);
    expect(withItem.sent.find((message: any) => message.role === "user").text).toBe(
      "Hello\n\nPRE:payload:SUF"
    );
    const cleared = await api(baseUrl, "DELETE", `/prompt-studio/datasets/${dataset.id}/items`);
    expect(cleared.status).toBe(200);
    expect(cleared.body.deleted).toBe(1);
    expect((await getDataset(dataset.id)).id).toBe(dataset.id);
    fake.replies.push({ text: "without item" });
    const without = await generateDone(prompt.id);
    expect(without.status).toBe("done");
    expect(without.sent.find((message: any) => message.role === "user").text).toBe("Hello");
    expect(JSON.stringify(without.fragments)).not.toContain("PRE:");
  });
});
