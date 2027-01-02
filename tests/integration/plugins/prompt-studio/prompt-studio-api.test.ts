import "reflect-metadata";
import { randomUUID } from "node:crypto";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { PromptStudioCompletion } from "@decaf-ts/harness-prompt-studio/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  configurePrompt,
  createPrompt,
  libService,
  newProject,
  prepareEnv,
  PROVIDERS_PLUGIN,
  waitCompletion,
  waitFor,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-api-");

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

const ROUTES: Array<[string, string, unknown?]> = [
  ["GET", "/prompt-studio/projects/default/prompts"],
  ["POST", "/prompt-studio/projects/default/prompts", {}],
  ["GET", "/prompt-studio/projects/default/datasets"],
  ["GET", "/prompt-studio/prompts/x"],
  ["PATCH", "/prompt-studio/prompts/x", { revision: 1 }],
  ["POST", "/prompt-studio/prompts/x/duplicate"],
  ["DELETE", "/prompt-studio/prompts/x"],
  ["POST", "/prompt-studio/prompts/x/completions"],
  ["GET", "/prompt-studio/prompts/x/completions"],
  ["POST", "/prompt-studio/completions/x/cancel"],
  ["GET", "/prompt-studio/models/info?provider=mock&model=mock-model"],
];

describe("Prompt Studio API", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PS${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function studio(): Promise<any> {
    return libService("harness-prompt-studio");
  }

  async function cost(): Promise<any> {
    return libService("harness-cost");
  }

  async function openLimit(): Promise<() => void> {
    const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, LIMITED);
    test.server.app.getHttpServer().prependListener("request", inject);
    return () => test.server.app.getHttpServer().removeListener("request", inject);
  }

  beforeAll(async () => {
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
  });

  afterAll(async () => {
    await test?.close();
    await removeDir(env.root);
  });

  it("[C12] every Prompt Studio route answers 401 with no session", async () => {
    for (const [method, path, body] of ROUTES) {
      const response = await api(baseUrl, method, path, body, { auth: false });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it("[C13] every Prompt Studio route answers 403 to a limited remote device", async () => {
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

  it("[C14] lists the prompts of a project with their count of completions", async () => {
    const projectId = await project("List prompts");
    const first = await createPrompt(baseUrl, projectId, "First");
    const second = await createPrompt(baseUrl, projectId, "Second");
    await configurePrompt(baseUrl, first, "Hello");
    const generated = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${first.id}/completions`
    );
    expect(generated.status).toBe(202);
    await waitCompletion(baseUrl, first.id, generated.body.id);
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/prompts`);
    expect(listed.status).toBe(200);
    expect(Array.isArray(listed.body)).toBe(true);
    const firstRow = listed.body.find((row: any) => row.id === first.id);
    const secondRow = listed.body.find((row: any) => row.id === second.id);
    expect(firstRow.completionCount).toBe(1);
    expect(secondRow.completionCount).toBe(0);
    const empty = await project("Empty prompts");
    const none = await api(baseUrl, "GET", `/prompt-studio/projects/${empty}/prompts`);
    expect(none.status).toBe(200);
    expect(none.body).toEqual([]);
  });

  it("[C15] answers 404 listing the prompts of an unknown project", async () => {
    const response = await api(
      baseUrl,
      "GET",
      "/prompt-studio/projects/unknown-project/prompts"
    );
    expect(response.status).toBe(404);
  });

  it("[C16] lists the datasets of a project with their count of items", async () => {
    const projectId = await project("List datasets");
    const service = await studio();
    const dataset = await service.createDataset(projectId, {
      name: "Cases",
      prefix: "Q: ",
      suffix: "\nA:",
    });
    await service.createItem(dataset.id, { name: "One", order: 0 });
    await service.createItem(dataset.id, { name: "Two", order: 1 });
    const listed = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/datasets`);
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0]).toMatchObject({
      id: dataset.id,
      projectId,
      name: "Cases",
      prefix: "Q: ",
      suffix: "\nA:",
      itemCount: 2,
    });
    const empty = await project("Empty datasets");
    const none = await api(baseUrl, "GET", `/prompt-studio/projects/${empty}/datasets`);
    expect(none.status).toBe(200);
    expect(none.body).toEqual([]);
  });

  it("[C17] answers 404 listing the datasets of an unknown project", async () => {
    const response = await api(
      baseUrl,
      "GET",
      "/prompt-studio/projects/unknown-project/datasets"
    );
    expect(response.status).toBe(404);
  });

  it("[C18] creates a prompt with a generated name and the default messages", async () => {
    const projectId = await project("Create prompt");
    const created = await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/prompts`, {});
    expect(created.status).toBe(201);
    const prompt = created.body;
    expect(typeof prompt.name).toBe("string");
    expect(prompt.name.length).toBeGreaterThan(0);
    expect(prompt.projectId).toBe(projectId);
    expect(prompt.revision).toBe(1);
    expect(prompt.messages).toHaveLength(2);
    expect(prompt.messages[0]).toMatchObject({ role: "system", blocks: [] });
    const user = prompt.messages[1];
    expect(user.role).toBe("user");
    expect(user.blocks).toHaveLength(1);
    const block = user.blocks[0];
    expect(block.kind).toBe("text");
    expect(block.muted).toBe(false);
    expect(block.variants).toHaveLength(1);
    expect(block.activeId).toBe(block.variants[0].id);
    expect(prompt.texts[block.activeId]).toBe("");
  });

  it("[C19] refuses an invalid name and stores nothing", async () => {
    const projectId = await project("Invalid name");
    const before = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/prompts`);
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/prompts`, { name: 123 })).status
    ).toBe(400);
    expect(
      (
        await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/prompts`, {
          name: "x".repeat(201),
        })
      ).status
    ).toBe(400);
    const after = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/prompts`);
    expect(after.body).toEqual(before.body);
  });

  it("[C20] answers 404 creating a prompt in an unknown project", async () => {
    const response = await api(
      baseUrl,
      "POST",
      "/prompt-studio/projects/unknown-project/prompts",
      {}
    );
    expect(response.status).toBe(404);
  });

  it("[C21] refuses a duplicate name ignoring case and generates distinct names", async () => {
    const projectId = await project("Duplicate names");
    const first = await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/prompts`, {
      name: "Alpha",
    });
    expect(first.status).toBe(201);
    const duplicate = await api(baseUrl, "POST", `/prompt-studio/projects/${projectId}/prompts`, {
      name: "alpha",
    });
    expect(duplicate.status).toBe(409);
    const a = await createPrompt(baseUrl, projectId);
    const b = await createPrompt(baseUrl, projectId);
    const rows = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/prompts`);
    const nameA = rows.body.find((row: any) => row.id === a.id).name;
    const nameB = rows.body.find((row: any) => row.id === b.id).name;
    expect(nameA).not.toBe(nameB);
  });

  it("[C22] reads a prompt with the latest text of each variant", async () => {
    const projectId = await project("Read prompt");
    const fixture = await createPrompt(baseUrl, projectId);
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      texts: { [fixture.variantId]: "Hello variant" },
    });
    expect(patched.status).toBe(200);
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(read.status).toBe(200);
    expect(read.body.id).toBe(fixture.id);
    expect(read.body.texts[fixture.variantId]).toBe("Hello variant");
  });

  it("[C23] answers 404 reading an unknown prompt", async () => {
    const response = await api(baseUrl, "GET", "/prompt-studio/prompts/unknown-prompt");
    expect(response.status).toBe(404);
  });

  it("[C24] patches the editable fields and stores no other field", async () => {
    const projectId = await project("Patch prompt");
    const fixture = await createPrompt(baseUrl, projectId);
    const initial = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const messages = initial.body.messages;
    messages[1].blocks[0].name = "Main";
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      name: "Renamed",
      notes: "A note",
      provider: "mock",
      model: "mock-model",
      params: { temperature: 0.5, topP: 0.8, maxTokens: 100, stop: ["END"] },
      messages,
      texts: { [fixture.variantId]: "New text" },
      id: "hacked",
      projectId: "hacked-project",
      bogus: true,
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.revision).toBe(2);
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(read.body).toMatchObject({
      id: fixture.id,
      projectId,
      name: "Renamed",
      notes: "A note",
      revision: 2,
      provider: "mock",
      model: "mock-model",
      params: { temperature: 0.5, topP: 0.8, maxTokens: 100, stop: ["END"] },
      messages,
    });
    expect(read.body.texts[fixture.variantId]).toBe("New text");
    expect(read.body.bogus).toBeUndefined();
  });

  it("[C25] refuses an invalid patch and stores nothing", async () => {
    const projectId = await project("Invalid patch");
    const fixture = await createPrompt(baseUrl, projectId);
    for (const body of [
      { notes: "no revision" },
      { revision: 1.5, notes: "bad revision" },
      { revision: 1, notes: 123 },
      { revision: 1, name: "x".repeat(201) },
    ]) {
      const response = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, body);
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(read.body.revision).toBe(1);
    expect(read.body.notes).toBeUndefined();
  });

  it("[name] refuses a blank name on PATCH and keeps the stored name", async () => {
    const projectId = await project("Blank name");
    const fixture = await createPrompt(baseUrl, projectId, "Keep me");
    const response = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      name: "   ",
    });
    expect(response.status, response.text).toBe(400);
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(read.body.name).toBe("Keep me");
    expect(read.body.revision).toBe(1);
  });

  it("[C26] answers 404 patching an unknown prompt", async () => {
    const response = await api(baseUrl, "PATCH", "/prompt-studio/prompts/unknown-prompt", {
      revision: 1,
    });
    expect(response.status).toBe(404);
  });

  it("[C27] answers 409 for a stale revision or a duplicate name and leaves the prompt unchanged", async () => {
    const projectId = await project("Patch conflicts");
    const first = await createPrompt(baseUrl, projectId, "First");
    const second = await createPrompt(baseUrl, projectId, "Second");
    const ok = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${first.id}`, {
      revision: 1,
      name: "Renamed",
    });
    expect(ok.status).toBe(200);
    const stale = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${first.id}`, {
      revision: 1,
      name: "Older",
    });
    expect(stale.status).toBe(409);
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${first.id}`);
    expect(read.body.name).toBe("Renamed");
    expect(read.body.revision).toBe(2);
    const duplicate = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${first.id}`, {
      revision: 2,
      name: second.id === first.id ? "x" : "second",
    });
    expect(duplicate.status).toBe(409);
    const again = await api(baseUrl, "GET", `/prompt-studio/prompts/${first.id}`);
    expect(again.body.name).toBe("Renamed");
    expect(again.body.revision).toBe(2);
  });

  it("[C28] answers 422 naming the parameter for an unsupported or out-of-range parameter", async () => {
    const projectId = await project("Invalid parameter");
    const fixture = await createPrompt(baseUrl, projectId);
    const configured = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      provider: "mock",
      model: "mock-model",
    });
    expect(configured.status).toBe(200);
    const unsupported = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: configured.body.revision,
      params: { seed: 1 },
    });
    expect(unsupported.status).toBe(422);
    expect(unsupported.text).toContain("seed");
    const outOfRange = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: configured.body.revision,
      params: { temperature: 3 },
    });
    expect(outOfRange.status).toBe(422);
    expect(outOfRange.text).toContain("temperature");
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(read.body.revision).toBe(configured.body.revision);
    expect(read.body.params).toEqual({});
  });

  it("[C28] accepts and keeps an unchanged stored parameter the chosen model does not take", async () => {
    const projectId = await project("Stored untaken parameter");
    const fixture = await createPrompt(baseUrl, projectId);
    const stored = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      params: { seed: 7, temperature: 0.5 },
    });
    expect(stored.status, stored.text).toBe(200);
    expect(stored.body.params).toEqual({ seed: 7, temperature: 0.5 });
    const switched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: stored.body.revision,
      provider: "mock",
      model: "mock-model",
    });
    expect(switched.status, switched.text).toBe(200);
    expect(switched.body.params).toEqual({ seed: 7, temperature: 0.5 });
    const unchanged = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: switched.body.revision,
      params: { seed: 7, temperature: 0.3 },
    });
    expect(unchanged.status, unchanged.text).toBe(200);
    expect(unchanged.body.params).toEqual({ seed: 7, temperature: 0.3 });
    const changed = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: unchanged.body.revision,
      params: { seed: 8, temperature: 0.3 },
    });
    expect(changed.status).toBe(422);
    expect(changed.text).toContain("seed");
    const outOfRange = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: unchanged.body.revision,
      params: { seed: 7, temperature: 3 },
    });
    expect(outOfRange.status).toBe(422);
    expect(outOfRange.text).toContain("temperature");
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    expect(read.body.revision).toBe(unchanged.body.revision);
    expect(read.body.params).toEqual({ seed: 7, temperature: 0.3 });
  });

  it("[C28] refuses a newly set reasoning effort the model does not take and keeps a stored one", async () => {
    const projectId = await project("Reasoning effort");
    const provider = `ps-efforts-${randomUUID().slice(0, 8)}`;
    const created = await api(baseUrl, "POST", "/providers", {
      id: provider,
      label: "PS Efforts",
      protocol: "openai-completions",
      baseUrl: "https://api.example.test/v1",
      models: [{ id: "thinker", reasoningEfforts: ["low", "high"] }],
      apiKey: "ps-efforts-key",
    });
    expect(created.status, created.text).toBe(201);
    const fixture = await createPrompt(baseUrl, projectId);
    const configured = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: 1,
      provider,
      model: "thinker",
      texts: { [fixture.variantId]: "Think" },
    });
    expect(configured.status, configured.text).toBe(200);
    const bogus = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: configured.body.revision,
      params: { reasoningEffort: "banana" },
    });
    expect(bogus.status, bogus.text).toBe(422);
    expect(bogus.text).toContain("reasoningEffort");
    const accepted = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: configured.body.revision,
      params: { reasoningEffort: "high" },
    });
    expect(accepted.status, accepted.text).toBe(200);
    expect(accepted.body.params).toEqual({ reasoningEffort: "high" });

    const onMock = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, onMock, "No efforts");
    const untakenNew = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${onMock.id}`, {
      revision: (await api(baseUrl, "GET", `/prompt-studio/prompts/${onMock.id}`)).body.revision,
      params: { reasoningEffort: "high" },
    });
    expect(untakenNew.status, untakenNew.text).toBe(422);
    expect(untakenNew.text).toContain("reasoningEffort");

    const switched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: accepted.body.revision,
      provider: "mock",
      model: "mock-model",
    });
    expect(switched.status, switched.text).toBe(200);
    expect(switched.body.params).toEqual({ reasoningEffort: "high" });
    const kept = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: switched.body.revision,
      params: { reasoningEffort: "high", temperature: 0.2 },
    });
    expect(kept.status, kept.text).toBe(200);
    expect(kept.body.params).toEqual({ reasoningEffort: "high", temperature: 0.2 });
    const changed = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: kept.body.revision,
      params: { reasoningEffort: "low", temperature: 0.2 },
    });
    expect(changed.status, changed.text).toBe(422);
    expect(changed.text).toContain("reasoningEffort");
    const queued = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(queued.status, queued.text).toBe(202);
    expect(queued.body.params).toEqual({ temperature: 0.2 });
    await waitCompletion(baseUrl, fixture.id, queued.body.id);
  });

  it("[provider] refuses a provider that runs tools of its own on PATCH and on generate", async () => {
    const llm = await libService<any>("harness-llm");
    const dispose = llm.registerProvider({
      kind: "llm-provider",
      id: "claude-cli",
      label: "Claude CLI",
      models: ["cli-model"],
      ownTools: true,
    });
    let disposeLater: (() => void) | undefined;
    try {
      const projectId = await project("Own tools provider");
      const fixture = await createPrompt(baseUrl, projectId);
      const refused = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
        revision: 1,
        provider: "claude-cli",
        model: "cli-model",
      });
      expect(refused.status, refused.text).toBe(422);
      expect(refused.text).toContain("claude-cli");
      const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
      expect(read.body.provider).toBeUndefined();

      disposeLater = llm.registerProvider({
        kind: "llm-provider",
        id: "codex-cli",
        label: "Codex CLI",
        models: ["codex-model"],
      });
      const stored = await configurePrompt(
        baseUrl,
        fixture,
        "Cli text",
        {},
        "codex-cli",
        "codex-model"
      );
      expect(stored.provider).toBe("codex-cli");
      disposeLater();
      disposeLater = llm.registerProvider({
        kind: "llm-provider",
        id: "codex-cli",
        label: "Codex CLI",
        models: ["codex-model"],
        ownTools: true,
      });
      const queued = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(queued.status, queued.text).toBe(422);
      const page = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(page.body.total).toBe(0);
    } finally {
      dispose();
      disposeLater?.();
    }
  });

  it("[C29] duplicates blocks, variants, latest texts, variables and evaluators with no completion", async () => {
    const projectId = await project("Duplicate prompt");
    const fixture = await createPrompt(baseUrl, projectId, "Original");
    await configurePrompt(baseUrl, fixture, "Latest text");
    const service = await studio();
    await service.setPromptVariables(fixture.id, { tone: "formal" });
    await service.createEvaluator(fixture.id, {
      name: "Length",
      description: "At least one",
      kind: "length",
      order: 1,
      body: '{"min":1}',
    });
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status).toBe(202);
    await waitCompletion(baseUrl, fixture.id, generated.body.id);
    const original = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const duplicated = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/duplicate`
    );
    expect(duplicated.status, duplicated.text).toBe(201);
    expect(duplicated.body.id).not.toBe(fixture.id);
    expect(duplicated.body.name).not.toBe(original.body.name);
    expect(duplicated.body.variables).toEqual({ tone: "formal" });
    expect(duplicated.body.provider).toBe("mock");
    expect(duplicated.body.model).toBe("mock-model");
    expect(duplicated.body.messages).toHaveLength(original.body.messages.length);
    const newUser = duplicated.body.messages.find((message: any) => message.role === "user");
    const oldUser = original.body.messages.find((message: any) => message.role === "user");
    const newBlock = newUser.blocks[0];
    const oldBlock = oldUser.blocks[0];
    expect(newBlock.id).not.toBe(oldBlock.id);
    expect(newBlock.kind).toBe(oldBlock.kind);
    expect(newBlock.muted).toBe(oldBlock.muted);
    expect(newBlock.variants).toHaveLength(oldBlock.variants.length);
    expect(newBlock.variants[0].id).not.toBe(oldBlock.variants[0].id);
    expect(newBlock.activeId).toBe(newBlock.variants[0].id);
    expect(duplicated.body.texts[newBlock.activeId]).toBe("Latest text");
    const evaluators = await service.listEvaluators(duplicated.body.id);
    expect(evaluators).toHaveLength(1);
    expect(evaluators[0]).toMatchObject({
      name: "Length",
      description: "At least one",
      kind: "length",
      order: 1,
      text: '{"min":1}',
    });
    expect(evaluators[0].id).not.toBe(
      (await service.listEvaluators(fixture.id))[0].id
    );
    const completions = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${duplicated.body.id}/completions`
    );
    expect(completions.status).toBe(200);
    expect(completions.body).toEqual({
      rows: [],
      total: 0,
      allTotal: 0,
      costs: [],
      unpricedCount: 0,
    });
  });

  it("[C30] answers 404 duplicating an unknown prompt", async () => {
    const response = await api(baseUrl, "POST", "/prompt-studio/prompts/unknown-prompt/duplicate");
    expect(response.status).toBe(404);
  });

  it("[C31] deletes a prompt, its versions, completions and evaluators and keeps cost rows", async () => {
    const projectId = await project("Delete prompt");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    const costService = await cost();
    costService.registerPrice("mock", "mock-model", {
      inputPerMillion: 2,
      outputPerMillion: 4,
      currency: "USD",
    });
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: "Hello answer",
      usage: { inputTokens: 100, outputTokens: 10 },
    });
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status).toBe(202);
    const done = await waitCompletion(baseUrl, fixture.id, generated.body.id);
    expect(done.status).toBe("done");
    const service = await studio();
    await service.createEvaluator(fixture.id, { name: "Len", kind: "length", body: "{}" });
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}`);
    expect(deleted.status).toBe(204);
    expect((await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`)).status).toBe(404);
    expect(await service.latestVersion(fixture.variantId)).toBeUndefined();
    // Spec 5 C2: an unknown (deleted) prompt now answers 404 from the evaluators route.
    expect(
      (await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/evaluators`)).status
    ).toBe(404);
    expect(await service.completionsForPrompt(fixture.id)).toEqual([]);
    const rows = costService.rows();
    expect(rows.some((row: any) => row.id === generated.body.id)).toBe(true);
  });

  it("[versions] deletes the versions of variants dropped by a patch", async () => {
    const projectId = await project("Dropped versions");
    const fixture = await createPrompt(baseUrl, projectId);
    const service = await studio();
    const extraVariantId = "var-extra";
    const extraVariant2Id = "var-extra-2";
    const initial = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const user = initial.body.messages.find((message: any) => message.role === "user");
    user.blocks.push({
      id: "block-extra",
      kind: "text",
      muted: false,
      activeId: extraVariantId,
      variants: [{ id: extraVariantId }, { id: extraVariant2Id }],
    });
    const added = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: initial.body.revision,
      messages: initial.body.messages,
      texts: { [extraVariantId]: "extra", [extraVariant2Id]: "second" },
    });
    expect(added.status, added.text).toBe(200);
    expect((await service.latestVersion(extraVariantId))?.body).toBe("extra");
    expect((await service.latestVersion(extraVariant2Id))?.body).toBe("second");

    const withBoth = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const extraBlock = withBoth.body.messages
      .find((message: any) => message.role === "user")
      .blocks.find((block: any) => block.id === "block-extra");
    extraBlock.variants = extraBlock.variants.filter(
      (variant: any) => variant.id !== extraVariant2Id
    );
    const removedVariant = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: withBoth.body.revision,
      messages: withBoth.body.messages,
    });
    expect(removedVariant.status, removedVariant.text).toBe(200);
    expect(await service.latestVersion(extraVariant2Id)).toBeUndefined();
    expect((await service.latestVersion(extraVariantId))?.body).toBe("extra");

    const withBlock = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    withBlock.body.messages.find((message: any) => message.role === "user").blocks =
      withBlock.body.messages
        .find((message: any) => message.role === "user")
        .blocks.filter((block: any) => block.id !== "block-extra");
    const removedBlock = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: withBlock.body.revision,
      messages: withBlock.body.messages,
    });
    expect(removedBlock.status, removedBlock.text).toBe(200);
    expect(await service.latestVersion(extraVariantId)).toBeUndefined();
    expect(await service.latestVersion(fixture.variantId)).toBeDefined();

    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}`);
    expect(deleted.status).toBe(204);
    expect(await service.latestVersion(fixture.variantId)).toBeUndefined();
  });

  it("[versions] keeps a used version of a variant dropped by a patch and deletes it with the prompt", async () => {
    const projectId = await project("Dropped used versions");
    const fixture = await createPrompt(baseUrl, projectId);
    const service = await studio();
    const usedId = "var-used";
    const unusedId = "var-unused";
    const initial = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const user = initial.body.messages.find((message: any) => message.role === "user");
    user.blocks.push({
      id: "block-used",
      kind: "text",
      muted: false,
      activeId: usedId,
      variants: [{ id: usedId }, { id: unusedId }],
    });
    const added = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: initial.body.revision,
      provider: "mock",
      model: "mock-model",
      messages: initial.body.messages,
      texts: {
        [fixture.variantId]: "main text",
        [usedId]: "used text",
        [unusedId]: "unused text",
      },
    });
    expect(added.status, added.text).toBe(200);
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: "ok",
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status, generated.text).toBe(202);
    const done = await waitCompletion(baseUrl, fixture.id, generated.body.id);
    expect(done.status).toBe("done");
    const usedVersion = await service.latestVersion(usedId);
    expect(usedVersion?.body).toBe("used text");
    expect(usedVersion?.usedAt).toBeDefined();

    const withBoth = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    withBoth.body.messages
      .find((message: any) => message.role === "user")
      .blocks = withBoth.body.messages
        .find((message: any) => message.role === "user")
        .blocks.filter((block: any) => block.id !== "block-used");
    const dropped = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: withBoth.body.revision,
      messages: withBoth.body.messages,
    });
    expect(dropped.status, dropped.text).toBe(200);
    expect(await service.latestVersion(unusedId)).toBeUndefined();
    const kept = await service.latestVersion(usedId);
    expect(kept?.id).toBe(usedVersion?.id);
    expect(kept?.body).toBe("used text");
    expect(kept?.usedAt).toBeDefined();

    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}`);
    expect(deleted.status, deleted.text).toBe(204);
    expect(await service.latestVersion(usedId)).toBeUndefined();
  });

  it("[versions] reuses the current version when the text is unchanged", async () => {
    const projectId = await project("Version reuse");
    const fixture = await createPrompt(baseUrl, projectId);
    const service = await studio();
    await configurePrompt(baseUrl, fixture, "Same text");
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: "ok",
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status, generated.text).toBe(202);
    const done = await waitCompletion(baseUrl, fixture.id, generated.body.id);
    expect(done.status).toBe("done");
    const head = await service.latestVersion(fixture.variantId);
    expect(head?.number).toBe(1);
    expect(head?.usedAt).toBeDefined();
    const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
    const same = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: current.body.revision,
      texts: { [fixture.variantId]: "Same text" },
    });
    expect(same.status, same.text).toBe(200);
    const reused = await service.latestVersion(fixture.variantId);
    expect(reused?.id).toBe(head?.id);
    expect(reused?.number).toBe(1);
    expect(reused?.body).toBe("Same text");
    expect(reused?.usedAt).toBe(head?.usedAt);
    const next = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
      revision: same.body.revision,
      texts: { [fixture.variantId]: "Changed text" },
    });
    expect(next.status, next.text).toBe(200);
    const created = await service.latestVersion(fixture.variantId);
    expect(created?.id).not.toBe(head?.id);
    expect(created?.number).toBe(2);
    expect(created?.body).toBe("Changed text");
    const stored = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions?limit=100`);
    const row = stored.body.rows.find((entry: any) => entry.id === done.id);
    expect(row.fragments[0]).toMatchObject({
      versionId: head?.id,
      versionNumber: 1,
      text: "Same text",
    });
  });

  it("[C32] answers 404 deleting an unknown prompt", async () => {
    const response = await api(baseUrl, "DELETE", "/prompt-studio/prompts/unknown-prompt");
    expect(response.status).toBe(404);
  });

  it("[C33] answers 409 deleting a prompt with a queued or running completion", async () => {
    const projectId = await project("Delete busy");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Slow");
    const llm = await libService("harness-llm");
    llm.providerService.enqueue({ text: "slow", delayMs: 2000 });
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status).toBe(202);
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${fixture.id}`);
    expect(deleted.status).toBe(409);
    expect((await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`)).status).toBe(200);
    const completions = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(completions.body.total).toBe(1);
    await api(baseUrl, "POST", `/prompt-studio/completions/${generated.body.id}/cancel`);
  });

  it("[C34] answers 202 with a queued completion", async () => {
    const projectId = await project("Generate queued");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status).toBe(202);
    expect(generated.body.status).toBe("queued");
    expect(typeof generated.body.id).toBe("string");
    await waitCompletion(baseUrl, fixture.id, generated.body.id);
  });

  it("[C35] answers 404 generating an unknown prompt", async () => {
    const response = await api(
      baseUrl,
      "POST",
      "/prompt-studio/prompts/unknown-prompt/completions"
    );
    expect(response.status).toBe(404);
  });

  it("[C36] answers 409 at the POST for a paused project and stores no completion", async () => {
    const projectId = await project("Paused project");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    const paused = await api(baseUrl, "POST", `/projects/${projectId}/pause`, {});
    expect(paused.status, paused.text).toBeLessThan(300);
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status).toBe(409);
    expect(generated.text.toLowerCase()).toContain("paused");
    const completions = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(completions.body.total).toBe(0);
  });

  it("[C37] answers 409 at the POST for an archived project and stores no completion", async () => {
    const projectId = await project("Archived project");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    const archived = await api(baseUrl, "POST", `/projects/${projectId}/archive`);
    expect(archived.status, archived.text).toBeLessThan(300);
    const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(generated.status).toBe(409);
    expect(generated.text.toLowerCase()).toContain("archived");
    const completions = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(completions.body.total).toBe(0);
  });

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

  it("[C38] answers 409 at the POST for a budget stop and stores no completion", async () => {
    const projectId = await project("Budget stop");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    await setBudget("stop");
    try {
      const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(generated.status).toBe(409);
      expect(generated.text.length).toBeGreaterThan(0);
      const completions = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(completions.body.total).toBe(0);
    } finally {
      await clearBudget();
    }
  });

  it("[C39] answers 409 at the POST for a budget limit that only asks", async () => {
    const projectId = await project("Budget ask");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    await setBudget("ask");
    try {
      const generated = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(generated.status).toBe(409);
      expect(generated.text.length).toBeGreaterThan(0);
      const completions = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(completions.body.total).toBe(0);
    } finally {
      await clearBudget();
    }
  });

  it("[C40] answers 422 when the prompt has no provider, no model or no content", async () => {
    const projectId = await project("Empty prompt");
    const noModel = await createPrompt(baseUrl, projectId);
    await api(baseUrl, "PATCH", `/prompt-studio/prompts/${noModel.id}`, {
      revision: 1,
      texts: { [noModel.variantId]: "Hello" },
    });
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/prompts/${noModel.id}/completions`)).status
    ).toBe(422);
    const empty = await createPrompt(baseUrl, projectId);
    await api(baseUrl, "PATCH", `/prompt-studio/prompts/${empty.id}`, {
      revision: 1,
      provider: "mock",
      model: "mock-model",
    });
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/prompts/${empty.id}/completions`)).status
    ).toBe(422);
    const muted = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, muted, "Hello");
    const read = await api(baseUrl, "GET", `/prompt-studio/prompts/${muted.id}`);
    const messages = read.body.messages;
    for (const message of messages) {
      for (const block of message.blocks) block.muted = true;
    }
    const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${muted.id}`, {
      revision: read.body.revision,
      messages,
    });
    expect(patched.status).toBe(200);
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/prompts/${muted.id}/completions`)).status
    ).toBe(422);
    for (const [id] of [[noModel.id], [empty.id], [muted.id]]) {
      const page = await api(baseUrl, "GET", `/prompt-studio/prompts/${id}/completions`);
      expect(page.body.total, id).toBe(0);
    }
  });

  it("[C41] pages completions newest first, 20 at a time, with the total", async () => {
    const projectId = await project("Pagination");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    const ids: string[] = [];
    for (let i = 0; i < 45; i += 1) {
      const created = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(created.status).toBe(202);
      ids.push(created.body.id);
    }
    await waitFor(
      async () => {
        const page = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        return page.body.total === 45 &&
          page.body.rows.every((row: any) => !["queued", "running"].includes(row.status))
          ? page.body
          : undefined;
      },
      30000,
      "45 completions done"
    );
    const page1 = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(page1.status).toBe(200);
    expect(page1.body.total).toBe(45);
    expect(page1.body.rows).toHaveLength(20);
    expect(page1.body.rows[0].id).toBe(ids[44]);
    expect(page1.body.rows[19].id).toBe(ids[25]);
    const page2 = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?page=2`
    );
    expect(page2.body.total).toBe(45);
    expect(page2.body.rows).toHaveLength(20);
    expect(page2.body.rows[0].id).toBe(ids[24]);
    expect(page2.body.rows[19].id).toBe(ids[5]);
    const page3 = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?page=3&limit=20`
    );
    expect(page3.body.rows).toHaveLength(5);
    expect(page3.body.rows[0].id).toBe(ids[4]);
    expect(page3.body.rows[4].id).toBe(ids[0]);
  });

  it("[costs] sums the known cost of every completion per currency, not only of the page", async () => {
    const projectId = await project("Costs page");
    const fixture = await createPrompt(baseUrl, projectId);
    const service = await studio();
    const now = Date.now();
    const seed = async (
      cost: number | undefined,
      currency: string | undefined,
      priceKnown = true
    ): Promise<void> => {
      await service.createCompletion(
        new PromptStudioCompletion({
          id: `completion-${randomUUID()}`,
          projectId,
          promptId: fixture.id,
          status: "done",
          provider: "mock",
          model: "mock-model",
          params: {},
          sent: [],
          hash: "h",
          fragments: [],
          variables: [],
          refs: "",
          priceKnown,
          ...(priceKnown && cost !== undefined ? { cost } : {}),
          ...(priceKnown && currency !== undefined ? { currency } : {}),
          evaluations: [],
          createdAt: now,
          updatedAt: now,
        })
      );
    };
    for (let i = 0; i < 22; i += 1) await seed(1, "USD");
    await seed(5, "USD");
    await seed(2, "EUR");
    await seed(undefined, undefined, false);
    const page1 = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(page1.status, page1.text).toBe(200);
    expect(page1.body.total).toBe(25);
    expect(page1.body.rows).toHaveLength(20);
    const expected = [
      { currency: "EUR", cost: 2 },
      { currency: "USD", cost: 27 },
    ];
    expect(page1.body.costs).toEqual(expected);
    const page2 = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?page=2`
    );
    expect(page2.status, page2.text).toBe(200);
    expect(page2.body.rows).toHaveLength(5);
    expect(page2.body.costs).toEqual(expected);
  });

  it("[unpriced] counts finished unpriced completions of the whole prompt, not only of the page", async () => {
    const projectId = await project("Unpriced count");
    const fixture = await createPrompt(baseUrl, projectId);
    const service = await studio();
    const now = Date.now();
    const seed = async (
      status: PromptStudioCompletion["status"],
      priceKnown: boolean
    ): Promise<void> => {
      await service.createCompletion(
        new PromptStudioCompletion({
          id: `completion-${randomUUID()}`,
          projectId,
          promptId: fixture.id,
          status,
          provider: "mock",
          model: "mock-model",
          params: {},
          sent: [],
          hash: "h",
          fragments: [],
          variables: [],
          refs: "",
          priceKnown,
          ...(priceKnown ? { cost: 1, currency: "USD" } : {}),
          evaluations: [],
          createdAt: now,
          updatedAt: now,
        })
      );
    };
    for (let i = 0; i < 22; i += 1) await seed("done", true);
    await seed("done", false);
    await seed("done", false);
    await seed("failed", false);
    await seed("running", false);
    await seed("queued", false);
    const page1 = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(page1.status, page1.text).toBe(200);
    expect(page1.body.total).toBe(27);
    expect(page1.body.rows).toHaveLength(20);
    expect(page1.body.unpricedCount).toBe(2);
    const page2 = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?page=2`
    );
    expect(page2.status, page2.text).toBe(200);
    expect(page2.body.rows).toHaveLength(7);
    expect(page2.body.unpricedCount).toBe(2);
    const small = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/completions?page=3&limit=10`
    );
    expect(small.status, small.text).toBe(200);
    expect(small.body.rows).toHaveLength(7);
    expect(small.body.unpricedCount).toBe(2);
  });

  it("[C42] answers 400 for an invalid page or limit", async () => {
    const projectId = await project("Bad page");
    const fixture = await createPrompt(baseUrl, projectId);
    for (const query of ["page=0", "page=abc", "limit=0", "limit=101", "limit=abc"]) {
      const response = await api(
        baseUrl,
        "GET",
        `/prompt-studio/prompts/${fixture.id}/completions?${query}`
      );
      expect(response.status, query).toBe(400);
    }
  });

  it("[C43] answers 404 listing completions of an unknown prompt", async () => {
    const response = await api(
      baseUrl,
      "GET",
      "/prompt-studio/prompts/unknown-prompt/completions"
    );
    expect(response.status).toBe(404);
  });

  it("[C44] cancels a queued or running completion", async () => {
    const projectId = await project("Cancel completion");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Slow");
    const llm = await libService("harness-llm");
    for (let i = 0; i < 5; i += 1) {
      llm.providerService.enqueue({ text: `slow-${i}`, delayMs: 2000 });
    }
    const created: string[] = [];
    for (let i = 0; i < 5; i += 1) {
      const response = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/completions`
      );
      expect(response.status).toBe(202);
      created.push(response.body.id);
    }
    const settled = await waitFor(
      async () => {
        const page = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        const rows = page.body.rows;
        const running = rows.filter((row: any) => row.status === "running");
        const queued = rows.filter((row: any) => row.status === "queued");
        return running.length === 4 && queued.length === 1
          ? { running, queued }
          : undefined;
      },
      10000,
      "4 running and 1 queued"
    );
    const queuedCancel = await api(
      baseUrl,
      "POST",
      `/prompt-studio/completions/${settled.queued[0].id}/cancel`
    );
    expect(queuedCancel.status).toBe(200);
    expect(queuedCancel.body.status).toBe("cancelled");
    const runningCancel = await api(
      baseUrl,
      "POST",
      `/prompt-studio/completions/${settled.running[0].id}/cancel`
    );
    expect(runningCancel.status).toBe(200);
    expect(runningCancel.body.status).toBe("cancelled");
    for (const row of settled.running.slice(1)) {
      await api(baseUrl, "POST", `/prompt-studio/completions/${row.id}/cancel`);
    }
  });

  it("[C45] answers 404 cancelling an unknown completion", async () => {
    const response = await api(
      baseUrl,
      "POST",
      "/prompt-studio/completions/unknown-completion/cancel"
    );
    expect(response.status).toBe(404);
  });

  it("[C46] answers 409 cancelling a completion that is not queued or running", async () => {
    const projectId = await project("Cannot cancel");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello");
    const done = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    await waitCompletion(baseUrl, fixture.id, done.body.id, ["done"]);
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/completions/${done.body.id}/cancel`)).status
    ).toBe(409);
    const llm = await libService("harness-llm");
    llm.providerService.enqueue({ error: "boom" });
    const failed = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    await waitCompletion(baseUrl, fixture.id, failed.body.id, ["failed"]);
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/completions/${failed.body.id}/cancel`)).status
    ).toBe(409);
    llm.providerService.enqueue({ text: "slow", delayMs: 1500 });
    const cancelled = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/completions`
    );
    await waitFor(
      async () => {
        const page = await api(
          baseUrl,
          "GET",
          `/prompt-studio/prompts/${fixture.id}/completions?limit=100`
        );
        return page.body.rows.find(
          (row: any) => row.id === cancelled.body.id && row.status === "running"
        );
      },
      5000,
      "completion running"
    );
    expect(
      (
        await api(
          baseUrl,
          "POST",
          `/prompt-studio/completions/${cancelled.body.id}/cancel`
        )
      ).status
    ).toBe(200);
    expect(
      (
        await api(
          baseUrl,
          "POST",
          `/prompt-studio/completions/${cancelled.body.id}/cancel`
        )
      ).status
    ).toBe(409);
    const service = await studio();
    const now = Date.now();
    const interrupted = await service.createCompletion(
      new PromptStudioCompletion({
        id: `completion-${randomUUID()}`,
        projectId,
        promptId: fixture.id,
        status: "interrupted",
        provider: "mock",
        model: "mock-model",
        params: {},
        sent: [],
        hash: "h",
        fragments: [],
        variables: [],
        refs: "",
        priceKnown: false,
        evaluations: [],
        createdAt: now,
        updatedAt: now,
      })
    );
    expect(
      (await api(baseUrl, "POST", `/prompt-studio/completions/${interrupted.id}/cancel`)).status
    ).toBe(409);
  });

  it("[C47] answers model info with price, context window, efforts and supported parameters", async () => {
    const provider = `ps-provider-${randomUUID().slice(0, 8)}`;
    const created = await api(baseUrl, "POST", "/providers", {
      id: provider,
      label: "PS Provider",
      protocol: "openai-responses",
      baseUrl: "https://api.example.test/v1",
      models: [
        {
          id: "alpha",
          contextWindow: 32000,
          reasoningEfforts: ["low", "high"],
          inputPerMillion: 2,
          outputPerMillion: 4,
          currency: "USD",
        },
      ],
      apiKey: "ps-provider-key",
    });
    expect(created.status, created.text).toBe(201);
    const info = await api(
      baseUrl,
      "GET",
      `/prompt-studio/models/info?provider=${provider}&model=alpha`
    );
    expect(info.status, info.text).toBe(200);
    expect(info.body).toMatchObject({
      provider,
      model: "alpha",
      priceKnown: true,
      inputPerMillion: 2,
      outputPerMillion: 4,
      currency: "USD",
      contextWindow: 32000,
      efforts: ["low", "high"],
      supportedParameters: ["responseFormat", "webSearch"],
    });
  });

  it("[C48] answers 400 when provider or model is missing from the query", async () => {
    for (const query of ["", "?provider=mock", "?model=mock-model", "?provider=&model="]) {
      const response = await api(baseUrl, "GET", `/prompt-studio/models/info${query}`);
      expect(response.status, query).toBe(400);
    }
  });

  it("[C49] answers unknown price, context window and empty capabilities for an unregistered pair", async () => {
    const response = await api(
      baseUrl,
      "GET",
      "/prompt-studio/models/info?provider=ghost&model=missing"
    );
    expect(response.status).toBe(200);
    expect(response.body.priceKnown).toBe(false);
    expect(response.body.inputPerMillion).toBeUndefined();
    expect(response.body.outputPerMillion).toBeUndefined();
    expect(response.body.currency).toBeUndefined();
    expect(response.body.contextWindow).toBe("unknown");
    expect(response.body.contextWindow).not.toBe(0);
    expect(response.body.efforts).toEqual([]);
    expect(response.body.supportedParameters).toEqual([]);
  });
});
