import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { withRemoteVisitor, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { updateTopic } from "../../../../src/shared/updates";
import { resetHarnessProcessState } from "../../server/server-support";
import { removeDir } from "../../../unit/core/tools/support";
import {
  addDatasetItem,
  api,
  bootPromptStudio,
  configurePrompt,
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

const env = prepareEnv("harness-ps-completions-");
const ORIGINAL_RUNS = process.env.PROMPT_STUDIO__RUNS_AT_ONCE;

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

const ROUTES: Array<[string, string, unknown?]> = [
  ["GET", "/prompt-studio/prompts/x/completions"],
  ["GET", "/prompt-studio/prompts/x/ratings"],
  ["GET", "/prompt-studio/completions/x"],
  ["PATCH", "/prompt-studio/completions/x", { rating: "great" }],
  ["DELETE", "/prompt-studio/completions/x"],
  ["DELETE", "/prompt-studio/prompts/x/completions"],
  ["GET", "/prompt-studio/variants/x/versions"],
];

describe("Prompt Studio completions", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSC${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function cost(): Promise<any> {
    return libService("harness-cost");
  }

  async function generateDone(
    promptId: string,
    output: string,
    usage: { inputTokens: number; outputTokens: number } = { inputTokens: 100, outputTokens: 10 }
  ): Promise<any> {
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({ text: output, usage });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, promptId, created.body.id);
    expect(done.status, JSON.stringify(done)).toBe("done");
    return done;
  }

  async function listCompletions(promptId: string, query = ""): Promise<any> {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${promptId}/completions${query ? `?${query}` : ""}`
    );
    expect(response.status, response.text).toBe(200);
    return response.body;
  }

  async function openLimit(): Promise<() => void> {
    const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, LIMITED);
    test.server.app.getHttpServer().prependListener("request", inject);
    return () => test.server.app.getHttpServer().removeListener("request", inject);
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    process.env.PROMPT_STUDIO__RUNS_AT_ONCE = "1";
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    const created = await api(baseUrl, "POST", "/providers", {
      id: "slow",
      label: "slow",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "slow-model" }],
      apiKey: "slow-key",
    });
    expect(created.status, created.text).toBe(201);
    const costService = await cost();
    costService.registerPrice("mock", "mock-model", {
      inputPerMillion: 2,
      outputPerMillion: 4,
      currency: "USD",
    });
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    if (ORIGINAL_RUNS === undefined) delete process.env.PROMPT_STUDIO__RUNS_AT_ONCE;
    else process.env.PROMPT_STUDIO__RUNS_AT_ONCE = ORIGINAL_RUNS;
    resetHarnessProcessState();
    await removeDir(env.root);
  });

  it("[C1] PATCH stores each grade, null clears it, GET returns the same value and the same grade twice keeps one value", async () => {
    const projectId = await project("Rating");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Rate me");
    const done = await generateDone(fixture.id, "Rated answer");
    for (const grade of ["great", "good", "neutral", "bad"] as const) {
      const patched = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, {
        rating: grade,
      });
      expect(patched.status, patched.text).toBe(200);
      expect(patched.body.rating).toBe(grade);
      const read = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
      expect(read.status).toBe(200);
      expect(read.body.rating).toBe(grade);
    }
    const again = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, {
      rating: "bad",
    });
    expect(again.status).toBe(200);
    expect(again.body.rating).toBe("bad");
    const cleared = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, {
      rating: null,
    });
    expect(cleared.status).toBe(200);
    expect(cleared.body.rating).toBeUndefined();
    const read = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
    expect(read.body.rating).toBeUndefined();
  });

  it("[C2] PATCH answers 400 and stores nothing for an invalid rating or archived value", async () => {
    const projectId = await project("Rating validation");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Validate me");
    const done = await generateDone(fixture.id, "Validated");
    const rated = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, {
      rating: "great",
    });
    expect(rated.status).toBe(200);
    for (const body of [
      { rating: "excellent" },
      { rating: 5 },
      { archived: null },
      { archived: "true" },
      { archived: 1 },
    ]) {
      const refused = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
    }
    const read = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
    expect(read.body.rating).toBe("great");
    expect(read.body.archivedAt).toBeUndefined();
    const list = await listCompletions(fixture.id);
    expect(list.total).toBe(1);
    expect(list.rows[0].rating).toBe("great");
    expect(list.rows[0].archivedAt).toBeUndefined();
  });

  it("[C3] PATCH answers 404 for an unknown completion id", async () => {
    const response = await api(baseUrl, "PATCH", `/prompt-studio/completions/unknown-completion`, {
      rating: "great",
    });
    expect(response.status).toBe(404);
  });

  it("[C4] GET ratings counts each grade per ref id, archived included and unrated excluded", async () => {
    const projectId = await project("Ratings counts");
    const fixture = await createPrompt(baseUrl, projectId);
    const second = `var-${randomUUID()}`;
    const initial = await readPrompt(baseUrl, fixture.id);
    const blockId = initial.messages.find((message: any) => message.role === "user").blocks[0].id;
    await patchPromptBody(baseUrl, fixture.id, {
      provider: "mock",
      model: "mock-model",
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: blockId,
              kind: "text",
              muted: false,
              activeId: fixture.variantId,
              variants: [{ id: fixture.variantId }, { id: second, name: "Second" }],
            },
          ],
        },
      ],
      texts: { [fixture.variantId]: "First text", [second]: "Second text" },
    });
    const batch = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId,
    });
    expect(batch.status, batch.text).toBe(202);
    const firstVariantCompletion = batch.body.completions.find(
      (row: any) => row.fragments.some((fragment: any) => fragment.refId === fixture.variantId)
    );
    const secondVariantCompletion = batch.body.completions.find(
      (row: any) => row.fragments.some((fragment: any) => fragment.refId === second)
    );
    await waitCompletion(baseUrl, fixture.id, firstVariantCompletion.id);
    await waitCompletion(baseUrl, fixture.id, secondVariantCompletion.id);
    // First variant: one great and archived, one unrated.
    const rated = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/completions/${firstVariantCompletion.id}`,
      { rating: "great" }
    );
    expect(rated.status).toBe(200);
    const archived = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/completions/${firstVariantCompletion.id}`,
      { archived: true }
    );
    expect(archived.status).toBe(200);
    await generateDone(fixture.id, "Unrated on first");
    // Second variant: one good (archived), counted all the same.
    const good = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/completions/${secondVariantCompletion.id}`,
      { rating: "good" }
    );
    expect(good.status).toBe(200);
    const archivedGood = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/completions/${secondVariantCompletion.id}`,
      { archived: true }
    );
    expect(archivedGood.status).toBe(200);
    const ratings = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/ratings`);
    expect(ratings.status, ratings.text).toBe(200);
    expect(ratings.body[fixture.variantId]).toEqual({
      great: 1,
      good: 0,
      neutral: 0,
      bad: 0,
    });
    expect(ratings.body[second]).toEqual({
      great: 0,
      good: 1,
      neutral: 0,
      bad: 0,
    });
  });

  it("[C5] GET ratings answers 404 for an unknown prompt id", async () => {
    const response = await api(baseUrl, "GET", `/prompt-studio/prompts/unknown-prompt/ratings`);
    expect(response.status).toBe(404);
  });

  it("[C6] archived true leaves the default list and shows it in the archived view; archived false restores it", async () => {
    const projectId = await project("Archive");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Archive me");
    const done = await generateDone(fixture.id, "Archivable");
    expect((await listCompletions(fixture.id)).rows.map((row: any) => row.id)).toEqual([done.id]);
    const archived = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, {
      archived: true,
    });
    expect(archived.status, archived.text).toBe(200);
    expect(typeof archived.body.archivedAt).toBe("number");
    expect((await listCompletions(fixture.id)).rows).toEqual([]);
    expect((await listCompletions(fixture.id, "archived=true")).rows.map((row: any) => row.id)).toEqual([
      done.id,
    ]);
    const restored = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, {
      archived: false,
    });
    expect(restored.status, restored.text).toBe(200);
    expect(restored.body.archivedAt).toBeUndefined();
    expect((await listCompletions(fixture.id)).rows.map((row: any) => row.id)).toEqual([done.id]);
    expect((await listCompletions(fixture.id, "archived=true")).rows).toEqual([]);
  });

  it("[C10] GET completion returns the stored frozen fields", async () => {
    const projectId = await project("Read completion");
    const fixture = await createPrompt(baseUrl, projectId);
    const configured = await configurePrompt(baseUrl, fixture, "Hello {{name}}", {
      variables: { name: "World" },
    });
    expect(configured.variables).toEqual({ name: "World" });
    const done = await generateDone(fixture.id, "Frozen answer");
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, { rating: "good" });
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, { archived: true });
    const read = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
    expect(read.status, read.text).toBe(200);
    const expected = (await listCompletions(fixture.id, "archived=true")).rows.find(
      (row: any) => row.id === done.id
    );
    expect(expected).toBeDefined();
    expect(read.body).toEqual(expected);
    for (const key of [
      "sent",
      "hash",
      "fragments",
      "variables",
      "params",
      "output",
      "usage",
      "cost",
      "rating",
      "archivedAt",
    ]) {
      expect(read.body[key], key).toBeDefined();
    }
    expect(read.body.rating).toBe("good");
    expect(read.body.sent.find((entry: any) => entry.role === "user").text).toBe("Hello World");
    expect(read.body.fragments[0]).toMatchObject({
      role: "user",
      refId: fixture.variantId,
      versionNumber: 1,
      text: "Hello World",
    });
    expect(read.body.variables).toEqual([{ name: "name", scope: "prompt", value: "World" }]);
    expect(typeof read.body.cost).toBe("number");
  });

  it("[C11] GET completion answers 404 for an unknown id", async () => {
    const response = await api(baseUrl, "GET", `/prompt-studio/completions/unknown-completion`);
    expect(response.status).toBe(404);
  });

  it("[C12] the completion keeps its sent, hash and fragments after the prompt, its blocks and a dataset item change or disappear", async () => {
    const projectId = await project("Frozen traceability");
    const dataset = await createDataset(baseUrl, projectId, { name: "Trace" });
    const item = await addDatasetItem(baseUrl, dataset.id, { text: "Item v1" });
    const fixture = await promptWithDataBlock(baseUrl, projectId, dataset.id, [item], {
      text: "Text v1",
      name: "Traceable",
    });
    const done = await generateDone(fixture.id, "Trace answer");
    const before = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
    expect(before.status).toBe(200);
    expect(before.body.fragments).toHaveLength(2);
    // Edit the prompt text and delete the text block.
    await patchPromptBody(baseUrl, fixture.id, {
      texts: { [fixture.textVariantId]: "Text v2 edited" },
    });
    await patchPromptBody(baseUrl, fixture.id, {
      messages: [
        { role: "system", blocks: [] },
        { role: "user", blocks: [] },
      ],
    });
    // Edit the dataset item and delete it.
    const editedItem = await api(baseUrl, "PATCH", `/prompt-studio/items/${item.id}`, {
      text: "Item v2 edited",
    });
    expect(editedItem.status, editedItem.text).toBe(200);
    const deletedItem = await api(baseUrl, "DELETE", `/prompt-studio/items/${item.id}`);
    expect(deletedItem.status).toBe(204);
    const after = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
    expect(after.status).toBe(200);
    expect(after.body.sent).toEqual(before.body.sent);
    expect(after.body.hash).toBe(before.body.hash);
    expect(after.body.fragments).toEqual(before.body.fragments);
    const textFragment = after.body.fragments.find(
      (fragment: any) => fragment.refId === fixture.textVariantId
    );
    expect(textFragment).toMatchObject({
      refId: fixture.textVariantId,
      versionNumber: 1,
      text: "Text v1",
      role: "user",
    });
    const dataFragment = after.body.fragments.find((fragment: any) => fragment.refId === item.id);
    expect(dataFragment).toMatchObject({ refId: item.id, text: "Item v1", role: "user" });
  });

  it("[C18] GET variant versions returns every version with number, body and usedAt", async () => {
    const projectId = await project("Versions");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "One");
    const done = await generateDone(fixture.id, "Answer");
    expect(done.fragments[0].versionNumber).toBe(1);
    await patchPromptBody(baseUrl, fixture.id, {
      texts: { [fixture.variantId]: "Two" },
    });
    await patchPromptBody(baseUrl, fixture.id, {
      texts: { [fixture.variantId]: "Three" },
    });
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/variants/${fixture.variantId}/versions`
    );
    expect(response.status, response.text).toBe(200);
    const versions = response.body;
    expect(Array.isArray(versions)).toBe(true);
    expect(versions.map((version: any) => version.number)).toEqual([2, 1]);
    const first = versions.find((version: any) => version.number === 1);
    expect(first.body).toBe("One");
    expect(typeof first.usedAt).toBe("number");
    const second = versions.find((version: any) => version.number === 2);
    expect(second.body).toBe("Three");
    expect(second.usedAt).toBeUndefined();
  });

  it("[C19] GET variant versions answers 404 for an unknown id", async () => {
    const response = await api(baseUrl, "GET", `/prompt-studio/variants/unknown-variant/versions`);
    expect(response.status).toBe(404);
  });

  it("[C20] search keeps completions whose output holds the text ignoring case and excludes matches of sent or fragments only", async () => {
    const projectId = await project("Search");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Needle in the prompt text");
    const withoutOutput = await generateDone(fixture.id, "Clean reply");
    const withOutput = await generateDone(fixture.id, "The NEEDLE arrives here");
    const result = await listCompletions(fixture.id, "search=needle");
    expect(result.total).toBe(1);
    expect(result.rows.map((row: any) => row.id)).toEqual([withOutput.id]);
    const upper = await listCompletions(fixture.id, "search=NEEDLE");
    expect(upper.rows.map((row: any) => row.id)).toEqual([withOutput.id]);
    expect(result.rows.some((row: any) => row.id === withoutOutput.id)).toBe(false);
  });

  it("[C21] rating filter keeps one of the chosen grades and excludes other grades and unrated completions", async () => {
    const projectId = await project("Grade filter");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Filter me");
    const great = await generateDone(fixture.id, "Great answer");
    const bad = await generateDone(fixture.id, "Bad answer");
    const neutral = await generateDone(fixture.id, "Neutral answer");
    await generateDone(fixture.id, "Unrated answer");
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${great.id}`, { rating: "great" });
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${bad.id}`, { rating: "bad" });
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${neutral.id}`, { rating: "neutral" });
    const onlyGreat = await listCompletions(fixture.id, "rating=great");
    expect(onlyGreat.total).toBe(1);
    expect(onlyGreat.rows.map((row: any) => row.id)).toEqual([great.id]);
    const both = await listCompletions(fixture.id, "rating=great&rating=bad");
    expect(both.total).toBe(2);
    expect(new Set(both.rows.map((row: any) => row.id))).toEqual(new Set([great.id, bad.id]));
    expect(both.rows.some((row: any) => row.id === neutral.id)).toBe(false);
  });

  it("[C22] ref filter keeps only completions whose refs hold a variant or item id", async () => {
    const projectId = await project("Ref filter");
    const fixture = await createPrompt(baseUrl, projectId);
    const second = `var-${randomUUID()}`;
    const initial = await readPrompt(baseUrl, fixture.id);
    const blockId = initial.messages.find((message: any) => message.role === "user").blocks[0].id;
    await patchPromptBody(baseUrl, fixture.id, {
      provider: "mock",
      model: "mock-model",
      messages: [
        { role: "system", blocks: [] },
        {
          role: "user",
          blocks: [
            {
              id: blockId,
              kind: "text",
              muted: false,
              activeId: fixture.variantId,
              variants: [{ id: fixture.variantId }, { id: second, name: "Second" }],
            },
          ],
        },
      ],
      texts: { [fixture.variantId]: "First text", [second]: "Second text" },
    });
    const batch = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/batches`, {
      blockId,
    });
    expect(batch.status, batch.text).toBe(202);
    for (const row of batch.body.completions) {
      await waitCompletion(baseUrl, fixture.id, row.id);
    }
    const onFirst = batch.body.completions.find((row: any) =>
      row.fragments.some((fragment: any) => fragment.refId === fixture.variantId)
    );
    const onSecond = batch.body.completions.find((row: any) =>
      row.fragments.some((fragment: any) => fragment.refId === second)
    );
    const firstFiltered = await listCompletions(fixture.id, `ref=${fixture.variantId}`);
    expect(firstFiltered.total).toBe(1);
    expect(firstFiltered.rows.map((row: any) => row.id)).toEqual([onFirst.id]);
    const secondFiltered = await listCompletions(fixture.id, `ref=${second}`);
    expect(secondFiltered.rows.map((row: any) => row.id)).toEqual([onSecond.id]);
    // A dataset item id in refs filters the same way.
    const dataset = await createDataset(baseUrl, projectId, { name: "Items" });
    const item = await addDatasetItem(baseUrl, dataset.id, { text: "Item text" });
    const dataPrompt = await promptWithDataBlock(baseUrl, projectId, dataset.id, [item], {
      text: "Data prompt",
      name: "Data prompt",
    });
    const dataDone = await generateDone(dataPrompt.id, "Data answer");
    const itemFiltered = await listCompletions(dataPrompt.id, `ref=${item.id}`);
    expect(itemFiltered.rows.map((row: any) => row.id)).toEqual([dataDone.id]);
    const variantFiltered = await listCompletions(dataPrompt.id, `ref=${dataPrompt.textVariantId}`);
    expect(variantFiltered.total).toBe(1);
    expect(variantFiltered.rows[0].id).toBe(dataDone.id);
    const none = await listCompletions(dataPrompt.id, "ref=var-none");
    expect(none.total).toBe(0);
  });

  it("[C23] combined filters page by 20 newest first with total equal to every matching row", async () => {
    const projectId = await project("Combined filters");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Combined");
    const matching: string[] = [];
    for (let i = 0; i < 24; i += 1) {
      const done = await generateDone(fixture.id, `needle answer ${i + 1}`);
      await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, { rating: "good" });
      matching.push(done.id);
    }
    const otherGrade = await generateDone(fixture.id, "needle other grade");
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${otherGrade.id}`, { rating: "bad" });
    const otherOutput = await generateDone(fixture.id, "unrelated answer");
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${otherOutput.id}`, { rating: "good" });
    const archived = await generateDone(fixture.id, "needle archived");
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${archived.id}`, { rating: "good" });
    await api(baseUrl, "PATCH", `/prompt-studio/completions/${archived.id}`, { archived: true });
    const query = `search=needle&rating=good&ref=${fixture.variantId}&archived=false&limit=20`;
    const pageOne = await listCompletions(fixture.id, `${query}&page=1`);
    expect(pageOne.rows).toHaveLength(20);
    expect(pageOne.total).toBe(24);
    expect(pageOne.allTotal).toBe(27);
    expect(pageOne.rows[0].id).toBe(matching[matching.length - 1]);
    expect(pageOne.rows[0].createdAt).toBeGreaterThanOrEqual(pageOne.rows[19].createdAt);
    const pageTwo = await listCompletions(fixture.id, `${query}&page=2`);
    expect(pageTwo.rows).toHaveLength(4);
    expect(pageTwo.total).toBe(24);
    expect(pageTwo.rows[pageTwo.rows.length - 1].id).toBe(matching[0]);
    const ids = [...pageOne.rows, ...pageTwo.rows].map((row: any) => row.id);
    expect(new Set(ids)).toEqual(new Set(matching));
    expect(ids).not.toContain(otherGrade.id);
    expect(ids).not.toContain(otherOutput.id);
    expect(ids).not.toContain(archived.id);
    const archivedView = await listCompletions(
      fixture.id,
      `search=needle&rating=good&ref=${fixture.variantId}&archived=true`
    );
    expect(archivedView.rows.map((row: any) => row.id)).toEqual([archived.id]);
  });

  it("[C24] list answers 400 for bad page, limit, rating or archived values", async () => {
    const projectId = await project("List validation");
    const fixture = await createPrompt(baseUrl, projectId);
    for (const query of [
      "page=0",
      "page=abc",
      "limit=0",
      "limit=101",
      "rating=meh",
      "archived=maybe",
    ]) {
      const response = await api(
        baseUrl,
        "GET",
        `/prompt-studio/prompts/${fixture.id}/completions?${query}`
      );
      expect(response.status, query).toBe(400);
    }
  });

  it("[C25] list answers 404 for an unknown prompt id", async () => {
    const response = await api(baseUrl, "GET", `/prompt-studio/prompts/unknown-prompt/completions`);
    expect(response.status).toBe(404);
  });

  it("[C35] DELETE completion answers 204, removes it and keeps its cost row", async () => {
    const projectId = await project("Delete one");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Delete me");
    const done = await generateDone(fixture.id, "Costed answer");
    const costService = await cost();
    expect(costService.rows().some((row: any) => row.id === done.id)).toBe(true);
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/completions/${done.id}`);
    expect(deleted.status, deleted.text).toBe(204);
    expect((await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`)).status).toBe(404);
    expect((await listCompletions(fixture.id)).total).toBe(0);
    expect(costService.rows().some((row: any) => row.id === done.id)).toBe(true);
  });

  it("[C36] DELETE completion answers 404 for an unknown id", async () => {
    const response = await api(baseUrl, "DELETE", `/prompt-studio/completions/unknown-completion`);
    expect(response.status).toBe(404);
  });

  it("[C37] DELETE completion answers 409 while queued or running and removes nothing", async () => {
    const projectId = await project("Delete live");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Slow", {}, "slow", "slow-model");
    fake.replies.length = 0;
    fake.replies.push({ text: "one", delayMs: 700 });
    fake.replies.push({ text: "two", delayMs: 700 });
    const first = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    const second = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(first.status, first.text).toBe(202);
    expect(second.status, second.text).toBe(202);
    const live = await waitFor(
      async () => {
        const page = await listCompletions(fixture.id);
        const byId = new Map(page.rows.map((row: any) => [row.id, row]));
        const running = byId.get(first.body.id) as any;
        const queued = byId.get(second.body.id) as any;
        return running?.status === "running" && queued?.status === "queued"
          ? { running, queued }
          : undefined;
      },
      5000,
      "running and queued completions"
    );
    for (const id of [live.running.id, live.queued.id]) {
      const refused = await api(baseUrl, "DELETE", `/prompt-studio/completions/${id}`);
      expect(refused.status, id).toBe(409);
    }
    const still = await listCompletions(fixture.id);
    expect(still.total).toBe(2);
    await waitCompletion(baseUrl, fixture.id, first.body.id, ["done", "failed", "cancelled"]);
    await waitCompletion(baseUrl, fixture.id, second.body.id, ["done", "failed", "cancelled"]);
  });

  it("[C38] DELETE prompt completions answers 200 with the deleted count, removes all and keeps cost rows", async () => {
    const projectId = await project("Delete all");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Delete all");
    const first = await generateDone(fixture.id, "First answer");
    const second = await generateDone(fixture.id, "Second answer");
    const costService = await cost();
    const response = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(response.status, response.text).toBe(200);
    expect(response.body).toEqual({ deleted: 2 });
    expect((await listCompletions(fixture.id)).total).toBe(0);
    expect((await api(baseUrl, "GET", `/prompt-studio/completions/${first.id}`)).status).toBe(404);
    expect((await api(baseUrl, "GET", `/prompt-studio/completions/${second.id}`)).status).toBe(404);
    const rows = costService.rows();
    expect(rows.some((row: any) => row.id === first.id)).toBe(true);
    expect(rows.some((row: any) => row.id === second.id)).toBe(true);
  });

  it("[C39] DELETE prompt completions answers 404 for an unknown prompt id", async () => {
    const response = await api(
      baseUrl,
      "DELETE",
      `/prompt-studio/prompts/unknown-prompt/completions`
    );
    expect(response.status).toBe(404);
  });

  it("[C40] DELETE prompt completions answers 409 while any completion is live and deletes none", async () => {
    const projectId = await project("Delete all live");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Slow all", {}, "slow", "slow-model");
    const finished = await (async () => {
      fake.replies.push({ text: "done first" });
      const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      await waitCompletion(baseUrl, fixture.id, created.body.id);
      return created.body.id;
    })();
    fake.replies.push({ text: "slow one", delayMs: 700 });
    const live = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(live.status, live.text).toBe(202);
    await waitFor(
      async () => {
        const page = await listCompletions(fixture.id);
        const row = page.rows.find((entry: any) => entry.id === live.body.id);
        return row?.status === "running" ? true : undefined;
      },
      5000,
      "running completion"
    );
    const refused = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(refused.status).toBe(409);
    const remaining = await listCompletions(fixture.id);
    expect(remaining.total).toBe(2);
    expect(remaining.rows.some((row: any) => row.id === finished)).toBe(true);
    await waitCompletion(baseUrl, fixture.id, live.body.id, ["done", "failed", "cancelled"]);
  });

  it("[C41] a version keeps usedAt and body after the last completion using it is deleted", async () => {
    const projectId = await project("Used at stays");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Kept text");
    const done = await generateDone(fixture.id, "Answer");
    const before = await api(
      baseUrl,
      "GET",
      `/prompt-studio/variants/${fixture.variantId}/versions`
    );
    expect(before.body[0].usedAt).toBeDefined();
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/completions/${done.id}`);
    expect(deleted.status).toBe(204);
    const after = await api(baseUrl, "GET", `/prompt-studio/variants/${fixture.variantId}/versions`);
    expect(after.status).toBe(200);
    expect(after.body[0].usedAt).toBe(before.body[0].usedAt);
    expect(after.body[0].body).toBe("Kept text");
  });

  it("[C45] list totals and costs count archived completions too", async () => {
    const projectId = await project("Archived costs");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Archived cost");
    const active = await generateDone(fixture.id, "Active answer");
    const archived = await generateDone(fixture.id, "Archived answer");
    const before = await listCompletions(fixture.id);
    expect(before.allTotal).toBe(2);
    expect(before.total).toBe(2);
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/completions/${archived.id}`, {
      archived: true,
    });
    expect(patched.status, patched.text).toBe(200);
    const activeList = await listCompletions(fixture.id);
    expect(activeList.total).toBe(1);
    expect(activeList.allTotal).toBe(2);
    expect(activeList.costs).toEqual(before.costs);
    expect(activeList.costs).toHaveLength(1);
    expect(activeList.costs[0].cost).toBeCloseTo(
      (active.cost as number) + (archived.cost as number),
      10
    );
    const archivedList = await listCompletions(fixture.id, "archived=true");
    expect(archivedList.total).toBe(1);
    expect(archivedList.costs).toEqual(before.costs);
  });

  it("[finding 3] rating a running completion never overwrites the run's final write", async () => {
    const projectId = await project("Running rating");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Slow rate", {}, "slow", "slow-model");
    fake.replies.length = 0;
    fake.replies.push({ text: "Finished answer", delayMs: 500 });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(created.status, created.text).toBe(202);
    await waitFor(
      async () => {
        const page = await listCompletions(fixture.id);
        return page.rows.find((row: any) => row.id === created.body.id)?.status === "running"
          ? true
          : undefined;
      },
      5000,
      "running completion"
    );
    const studio = await libService<any>("harness-prompt-studio");
    const original = studio.updateCompletion.bind(studio);
    let releaseWrite!: () => void;
    const held = new Promise<void>((resolve) => {
      releaseWrite = resolve;
    });
    let heldOnce = false;
    studio.updateCompletion = async (row: any, ...args: any[]) => {
      if (
        !heldOnce &&
        row?.id === created.body.id &&
        row?.status === "running" &&
        row?.rating === "great"
      ) {
        heldOnce = true;
        await held;
      }
      return original(row, ...args);
    };
    let patch: Awaited<ReturnType<typeof api>>;
    try {
      const pending = api(baseUrl, "PATCH", `/prompt-studio/completions/${created.body.id}`, {
        rating: "great",
      });
      await waitFor(() => (heldOnce ? true : undefined), 5000, "rating write held");
      await waitFor(
        () => (fake.requests.length > 0 && fake.active === 0 ? true : undefined),
        5000,
        "answer finished"
      );
      await new Promise((resolve) => setTimeout(resolve, 150));
      releaseWrite();
      patch = await pending;
    } finally {
      releaseWrite?.();
      studio.updateCompletion = original;
    }
    expect(patch.status, patch.text).toBe(200);
    expect(patch.body.rating).toBe("great");
    const done = await waitCompletion(baseUrl, fixture.id, created.body.id);
    expect(done.status, JSON.stringify(done)).toBe("done");
    expect(done.rating).toBe("great");
    expect(done.output).toContain("Finished answer");
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/completions/${created.body.id}`);
    expect(deleted.status, deleted.text).toBe(204);
  });

  it("[C46] every new completion route answers 401 with no session", async () => {
    for (const [method, path, body] of ROUTES) {
      const response = await api(baseUrl, method, path, body, { auth: false });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it("[C47] every new completion route answers 403 to an admitted limited remote device", async () => {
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

  it("[C48] a PATCH that rates, clears, archives or restores publishes changed() with no piece and the open page re-reads completions and ratings", async () => {
    const updates = await libService<any>("harness-update-sources");
    const projectId = await project("Rating updates");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Update rating");
    const done = await generateDone(fixture.id, "Update rating answer");
    const topic = updateTopic("PromptStudio", fixture.id);
    const hasPiece = (rest: unknown[]): boolean =>
      rest.some(
        (arg: any) =>
          arg &&
          typeof arg === "object" &&
          typeof arg.get !== "function" &&
          Object.prototype.hasOwnProperty.call(arg, "data")
      );
    const events: Array<{ id: string; rest: unknown[] }> = [];
    const reads: Array<{ rating?: string; archived: boolean }> = [];
    const page = `test-page-${randomUUID()}`;
    const observer = {
      refresh: async (name: string, _event: string, id: string, ...rest: unknown[]) => {
        if (name !== "PromptStudio" || id !== fixture.id) return;
        events.push({ id, rest });
        const active = await listCompletions(fixture.id);
        const archivedList = await listCompletions(fixture.id, "archived=true");
        const ratings = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/ratings`);
        const row = [...active.rows, ...archivedList.rows].find(
          (entry: any) => entry.id === done.id
        );
        const counts = ratings.body[fixture.variantId] ?? {};
        expect(counts).toBeDefined();
        reads.push({
          rating: row?.rating,
          archived: typeof row?.archivedAt === "number",
        });
      },
    };
    updates.adapter().observe(observer);
    try {
      updates.follow(page, [topic]);
      await waitFor(async () => (reads.length >= 1 ? true : undefined), 5000, "initial read");
      const initialEvents = events.length;
      const initialReads = reads.length;
      const bodies = [
        { rating: "great" },
        { rating: null },
        { rating: "bad" },
        { archived: true },
        { archived: false },
      ];
      for (let index = 0; index < bodies.length; index += 1) {
        const body = bodies[index];
        const patched = await api(baseUrl, "PATCH", `/prompt-studio/completions/${done.id}`, body);
        expect(patched.status, JSON.stringify(body)).toBe(200);
        await waitFor(
          async () => (reads.length >= initialReads + index + 1 ? true : undefined),
          5000,
          `update ${index + 1}`
        );
      }
      const after = events.slice(initialEvents);
      expect(after.length).toBeGreaterThanOrEqual(5);
      expect(after.every((entry) => !hasPiece(entry.rest))).toBe(true);
      const newReads = reads.slice(initialReads);
      expect(newReads.some((read) => read.rating === "great")).toBe(true);
      expect(newReads.some((read) => read.rating === "bad")).toBe(true);
      expect(newReads.some((read) => read.rating === undefined)).toBe(true);
      expect(newReads.some((read) => read.archived)).toBe(true);
      const ratings = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/ratings`);
      expect(ratings.status).toBe(200);
    } finally {
      updates.leave(page);
      updates.adapter().unObserve(observer);
    }
  });
});
