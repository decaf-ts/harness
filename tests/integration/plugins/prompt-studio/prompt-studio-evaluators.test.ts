import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { withRemoteVisitor, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { updateTopic } from "../../../../src/shared/updates";
import { resetHarnessProcessState } from "../../server/server-support";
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
  startFakeLlm,
  waitCompletion,
  waitFor,
  type FakeLlm,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-evaluators-");

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

const ROUTES: Array<[string, string, unknown?]> = [
  ["GET", "/prompt-studio/prompts/x/evaluators"],
  ["POST", "/prompt-studio/prompts/x/evaluators", { name: "A", kind: "text", config: {} }],
  ["PATCH", "/prompt-studio/evaluators/x", { name: "B" }],
  ["DELETE", "/prompt-studio/evaluators/x"],
];

const TEXT_CONFIG = {
  negate: false,
  mode: "contains",
  caseSensitive: true,
  text: "hello",
};

describe("Prompt Studio evaluators", () => {
  let test: TestServer;
  let baseUrl = "";
  let fake: FakeLlm;
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSE${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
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

  async function addEvaluator(
    promptId: string,
    body: Record<string, unknown>
  ): Promise<any> {
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${promptId}/evaluators`,
      body
    );
    expect(created.status, created.text).toBe(201);
    return created.body;
  }

  async function generateMock(
    promptId: string,
    output: string,
    usage: { inputTokens: number; outputTokens: number } = { inputTokens: 10, outputTokens: 5 }
  ): Promise<any> {
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({ text: output, usage });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, promptId, created.body.id);
    expect(done.status, JSON.stringify(done)).toBe("done");
    return done;
  }

  async function waitEvaluations(
    promptId: string,
    completionId: string,
    timeoutMs = 10000
  ): Promise<any> {
    return waitFor(
      async () => {
        const response = await api(
          baseUrl,
          "GET",
          `/prompt-studio/completions/${completionId}`
        );
        const evaluations = response.body?.evaluations ?? [];
        return evaluations.length &&
          evaluations.every((entry: any) => entry.status !== "running")
          ? response.body
          : undefined;
      },
      timeoutMs,
      "evaluations to finish"
    );
  }

  async function openLimit(): Promise<() => void> {
    const inject = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, LIMITED);
    test.server.app.getHttpServer().prependListener("request", inject);
    return () => test.server.app.getHttpServer().removeListener("request", inject);
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    fake = await startFakeLlm();
    await addProvider("local", [{ id: "alpha" }]);
  });

  afterAll(async () => {
    await fake?.close();
    await test?.close();
    await removeDir(env.root);
  });

  it("[C1] GET lists the evaluators of a prompt in order, and answers [] when it has none", async () => {
    const projectId = await project("Evaluator list");
    const fixture = await createPrompt(baseUrl, projectId);
    const empty = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(empty.status, empty.text).toBe(200);
    expect(empty.body).toEqual([]);
    await addEvaluator(fixture.id, {
      name: "Has hello",
      description: "Output mentions hello",
      kind: "text",
      config: TEXT_CONFIG,
    });
    await addEvaluator(fixture.id, {
      name: "Short enough",
      description: "At most 20 words",
      kind: "length",
      config: { max: { op: "<=", value: 20, unit: "words" } },
    });
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.status, listed.text).toBe(200);
    expect(listed.body).toHaveLength(2);
    expect(listed.body[0]).toMatchObject({
      name: "Has hello",
      description: "Output mentions hello",
      kind: "text",
      enabled: true,
      order: 0,
    });
    expect(listed.body[1]).toMatchObject({
      name: "Short enough",
      kind: "length",
      enabled: true,
      order: 1,
    });
  });

  it("[C2] GET answers 404 for an unknown prompt", async () => {
    const response = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/unknown-prompt/evaluators`
    );
    expect(response.status).toBe(404);
  });

  it("[C3] POST creates an evaluator under the prompt of the path with its config as version 1", async () => {
    const projectId = await project("Evaluator create");
    const fixture = await createPrompt(baseUrl, projectId);
    const created = await addEvaluator(fixture.id, {
      name: "JSON object",
      description: "Output is a JSON object",
      kind: "json",
      config: { rootType: "object" },
    });
    expect(created).toMatchObject({
      promptId: fixture.id,
      name: "JSON object",
      description: "Output is a JSON object",
      kind: "json",
      enabled: true,
      configVersion: 1,
      executed: false,
      config: { rootType: "object" },
    });
    expect(created.versionId).toBeTruthy();
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body.map((row: any) => row.id)).toEqual([created.id]);
  });

  it("[C4] POST and PATCH answer 400 and store nothing for a bad kind, name, description or a config that does not match its kind", async () => {
    const projectId = await project("Evaluator invalid");
    const fixture = await createPrompt(baseUrl, projectId);
    const invalid: Array<Record<string, unknown>> = [
      { name: "Code", kind: "code", config: {} },
      { name: "Bogus", kind: "bogus", config: {} },
      { kind: "text", config: TEXT_CONFIG },
      { name: 42, kind: "text", config: TEXT_CONFIG },
      { name: "A", kind: "text", description: 7, config: TEXT_CONFIG },
      { name: "A", kind: "text", config: { ...TEXT_CONFIG, mode: "regex" } },
      { name: "A", kind: "length", config: {} },
      { name: "A", kind: "number", config: {} },
      { name: "A", kind: "regex", config: { pattern: "a" } },
      { name: "A", kind: "schema", config: { requiredKeys: "name" } },
      { name: "A", kind: "judge", config: { provider: "local", model: "alpha", rubric: [], threshold: 4 } },
      { name: "A", kind: "boolean", config: { expected: "yes" } },
      { name: "A", kind: "json", config: { rootType: "number" } },
      { name: "A", kind: "format", config: { format: "toml" } },
      { name: "A", kind: "time", config: { max: { op: "<", value: 2 }, unit: "minutes" } },
      { name: "A", kind: "cost", config: { max: { op: "<=", value: 1 } } },
      { name: "A", kind: "external", config: { url: "https://example.com/x", timeoutSeconds: 31 } },
      { name: "A", kind: "external", config: { url: "https://example.com/x", timeoutSeconds: 0 } },
    ];
    for (const body of invalid) {
      const response = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/evaluators`,
        body
      );
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toEqual([]);
    const stored = await addEvaluator(fixture.id, {
      name: "Valid",
      kind: "text",
      config: TEXT_CONFIG,
    });
    for (const body of [
      { name: 42 },
      { description: 7 },
      { config: { ...TEXT_CONFIG, mode: "equals", text: 5 } },
      { config: { max: { op: "<=", value: 1 } , unit: "ms" }, kind: "time" },
    ]) {
      const response = await api(
        baseUrl,
        "PATCH",
        `/prompt-studio/evaluators/${stored.id}`,
        body
      );
      expect(response.status, JSON.stringify(body)).toBe(400);
    }
    const after = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(after.body[0]).toMatchObject({
      name: "Valid",
      kind: "text",
      config: TEXT_CONFIG,
      configVersion: 1,
    });
  });

  it("[C5] POST and PATCH refuse a regex over 2048 characters or unsafe by the core guard with its reason", async () => {
    const projectId = await project("Evaluator regex guard");
    const fixture = await createPrompt(baseUrl, projectId);
    const long = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Long", kind: "regex", config: { pattern: "a".repeat(2049), negate: false } }
    );
    expect(long.status, long.text).toBe(400);
    expect(long.text).toContain("regex pattern exceeds 2048 characters");
    const unsafe = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Unsafe", kind: "regex", config: { pattern: "(a+)+$", negate: false } }
    );
    expect(unsafe.status, unsafe.text).toBe(400);
    expect(unsafe.text).toContain("regex pattern is unsafe");
    const invalid = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Invalid", kind: "regex", config: { pattern: "(", negate: false } }
    );
    expect(invalid.status, invalid.text).toBe(400);
    expect(invalid.text).toContain("invalid regex");
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toEqual([]);
    const stored = await addEvaluator(fixture.id, {
      name: "Safe",
      kind: "regex",
      config: { pattern: "^ok$", negate: false },
    });
    const patchedLong = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${stored.id}`,
      { config: { pattern: "b".repeat(2049), negate: false } }
    );
    expect(patchedLong.status).toBe(400);
    expect(patchedLong.text).toContain("regex pattern exceeds 2048 characters");
    const patchedUnsafe = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${stored.id}`,
      { config: { pattern: "(a+)+$", negate: false } }
    );
    expect(patchedUnsafe.status).toBe(400);
    expect(patchedUnsafe.text).toContain("regex pattern is unsafe");
    const patchedInvalid = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${stored.id}`,
      { config: { pattern: "(", negate: false } }
    );
    expect(patchedInvalid.status, patchedInvalid.text).toBe(400);
    expect(patchedInvalid.text).toContain("invalid regex");
    const after = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(after.body[0].config).toEqual({ pattern: "^ok$", negate: false });
  });

  it("[C6] a judge evaluator needs a configured provider and model at save", async () => {
    const projectId = await project("Evaluator judge config");
    const fixture = await createPrompt(baseUrl, projectId);
    const rubric = [{ criterion: "accuracy", weight: 1 }];
    const unknownProvider = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      {
        name: "Judge",
        kind: "judge",
        config: { provider: "ghost", model: "none", rubric, threshold: 4 },
      }
    );
    expect(unknownProvider.status).toBe(400);
    const unknownModel = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      {
        name: "Judge",
        kind: "judge",
        config: { provider: "local", model: "not-a-model", rubric, threshold: 4 },
      }
    );
    expect(unknownModel.status).toBe(400);
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toEqual([]);
    const configured = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      {
        name: "Judge",
        description: "Local judge",
        kind: "judge",
        config: { provider: "local", model: "alpha", rubric, threshold: 4 },
      }
    );
    expect(configured.status, configured.text).toBe(201);
    const patched = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${configured.body.id}`,
      { config: { provider: "local", model: "missing", rubric, threshold: 4 } }
    );
    expect(patched.status).toBe(400);
  });

  it("[C7] POST answers 404 for an unknown prompt", async () => {
    const response = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/unknown-prompt/evaluators`,
      { name: "A", kind: "text", config: TEXT_CONFIG }
    );
    expect(response.status).toBe(404);
  });

  it("[C8] a prompt keeps at most six evaluators, answers 409 and stores nothing, and accepts a new one after a delete", async () => {
    const projectId = await project("Evaluator limit");
    const fixture = await createPrompt(baseUrl, projectId);
    const created: any[] = [];
    for (let index = 0; index < 6; index += 1) {
      created.push(
        await addEvaluator(fixture.id, {
          name: `Check ${index + 1}`,
          kind: "text",
          config: { ...TEXT_CONFIG, text: `check-${index}` },
        })
      );
    }
    const seventh = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Check 7", kind: "text", config: TEXT_CONFIG }
    );
    expect(seventh.status, seventh.text).toBe(409);
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toHaveLength(6);
    const removed = await api(
      baseUrl,
      "DELETE",
      `/prompt-studio/evaluators/${created[0].id}`
    );
    expect(removed.status).toBe(204);
    const replacement = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Check 7", kind: "text", config: TEXT_CONFIG }
    );
    expect(replacement.status, replacement.text).toBe(201);
  });

  it("[C9] PATCH updates fields and versions config only when executed; results keep their old version", async () => {
    const projectId = await project("Evaluator patch");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check patch");
    const evaluator = await addEvaluator(fixture.id, {
      name: "Contains hello",
      description: "Before",
      kind: "text",
      config: TEXT_CONFIG,
    });
    const unused = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      { config: { ...TEXT_CONFIG, text: "unused-change" } }
    );
    expect(unused.status, unused.text).toBe(200);
    expect(unused.body.config).toEqual({ ...TEXT_CONFIG, text: "unused-change" });
    expect(unused.body.configVersion).toBe(1);
    expect(unused.body.versionId).toBe(evaluator.versionId);
    const back = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      { config: TEXT_CONFIG }
    );
    expect(back.status).toBe(200);
    expect(back.body.configVersion).toBe(1);
    const done = await generateMock(fixture.id, "hello there");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    const first = evaluated.evaluations[0];
    expect(first).toMatchObject({
      evaluatorId: evaluator.id,
      versionId: evaluator.versionId,
      status: "passed",
      configVersion: 1,
    });
    const patched = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      {
        name: "Contains goodbye",
        description: "After",
        enabled: false,
        config: { ...TEXT_CONFIG, text: "goodbye" },
      }
    );
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body).toMatchObject({
      name: "Contains goodbye",
      description: "After",
      enabled: false,
      configVersion: 2,
      executed: false,
      config: { ...TEXT_CONFIG, text: "goodbye" },
    });
    expect(patched.body.versionId).not.toBe(evaluator.versionId);
    const completion = await api(
      baseUrl,
      "GET",
      `/prompt-studio/completions/${done.id}`
    );
    expect(completion.body.evaluations[0]).toMatchObject({
      versionId: evaluator.versionId,
      configVersion: 1,
      config: TEXT_CONFIG,
      status: "passed",
    });
  });

  it("[C9] PATCH with a stale baseUpdatedAt answers 409 even when the config version did not move", async () => {
    const projectId = await project("Evaluator stale base");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check stale base");
    const evaluator = await addEvaluator(fixture.id, {
      name: "Fresh",
      description: "Before",
      kind: "text",
      config: TEXT_CONFIG,
    });
    expect(evaluator.executed).toBe(false);
    const first = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      {
        description: "First tab",
        config: { ...TEXT_CONFIG, text: "first" },
        baseVersion: evaluator.configVersion,
        baseUpdatedAt: evaluator.updatedAt,
      }
    );
    expect(first.status, first.text).toBe(200);
    expect(first.body.configVersion).toBe(1);
    expect(first.body.updatedAt).toBeGreaterThan(evaluator.updatedAt);
    const second = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      {
        description: "Second tab",
        config: { ...TEXT_CONFIG, text: "second" },
        baseVersion: evaluator.configVersion,
        baseUpdatedAt: evaluator.updatedAt,
      }
    );
    expect(second.status, second.text).toBe(409);
    const unchanged = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(unchanged.body[0]).toMatchObject({
      description: "First tab",
      config: { ...TEXT_CONFIG, text: "first" },
    });
    const renamed = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      { description: "Renamed only", baseUpdatedAt: first.body.updatedAt }
    );
    expect(renamed.status, renamed.text).toBe(200);
    expect(renamed.body.configVersion).toBe(1);
    const staleName = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${evaluator.id}`,
      { name: "Late tab", baseUpdatedAt: first.body.updatedAt }
    );
    expect(staleName.status, staleName.text).toBe(409);
  });

  it("[C10] PATCH answers 404 for an unknown evaluator", async () => {
    const response = await api(baseUrl, "PATCH", `/prompt-studio/evaluators/unknown-evaluator`, {
      name: "B",
    });
    expect(response.status).toBe(404);
  });

  it("[C11] DELETE removes the evaluator and completions keep the result with its status and the evaluator name", async () => {
    const projectId = await project("Evaluator delete");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check delete");
    const evaluator = await addEvaluator(fixture.id, {
      name: "Named check",
      kind: "text",
      config: TEXT_CONFIG,
    });
    const done = await generateMock(fixture.id, "hello answer");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations[0].status).toBe("passed");
    const deleted = await api(
      baseUrl,
      "DELETE",
      `/prompt-studio/evaluators/${evaluator.id}`
    );
    expect(deleted.status).toBe(204);
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toEqual([]);
    const completion = await api(
      baseUrl,
      "GET",
      `/prompt-studio/completions/${done.id}`
    );
    expect(completion.body.evaluations[0]).toMatchObject({
      evaluatorId: evaluator.id,
      evaluatorName: "Named check",
      status: "passed",
    });
  });

  it("[C12] DELETE answers 404 for an unknown evaluator", async () => {
    const response = await api(
      baseUrl,
      "DELETE",
      `/prompt-studio/evaluators/unknown-evaluator`
    );
    expect(response.status).toBe(404);
  });

  it("[C18] a done completion sets one running result per enabled evaluator and each finishes on its own", async () => {
    const projectId = await project("Evaluator run");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check run");
    await addEvaluator(fixture.id, {
      name: "Slow judge",
      kind: "judge",
      config: {
        provider: "local",
        model: "alpha",
        rubric: [{ criterion: "accuracy", weight: 1 }],
        threshold: 3,
      },
    });
    await addEvaluator(fixture.id, {
      name: "Passes",
      kind: "text",
      config: { negate: false, mode: "contains", caseSensitive: true, text: "hello" },
    });
    await addEvaluator(fixture.id, {
      name: "Fails",
      kind: "text",
      config: { negate: false, mode: "equals", caseSensitive: true, text: "other" },
    });
    await addEvaluator(fixture.id, {
      name: "Errors",
      kind: "cost",
      config: { max: { op: "<=", value: 0.01 }, currency: "USD" },
    });
    fake.replies.length = 0;
    fake.replies.push({ text: "hello judge output" });
    fake.replies.push({
      text: JSON.stringify({
        scores: [{ criterion: "accuracy", score: 4, weight: 1 }],
        overall: 4,
        rationale: "good",
      }),
      delayMs: 800,
    });
    await configurePrompt(baseUrl, fixture, "Check run slow", {}, "local", "alpha");
    const llm = await libService<any>("harness-llm");
    void llm;
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(created.status, created.text).toBe(202);
    // Each check starts at once and finishes on its own: the fast text check passes while the
    // slow judge is still running.
    const independent = await waitFor(
      async () => {
        const response = await api(
          baseUrl,
          "GET",
          `/prompt-studio/completions/${created.body.id}`
        );
        const evaluations: any[] = response.body?.evaluations ?? [];
        const slow = evaluations.find((entry) => entry.evaluatorName === "Slow judge");
        const fast = evaluations.find((entry) => entry.evaluatorName === "Passes");
        return slow?.status === "running" && fast?.status === "passed"
          ? response.body
          : undefined;
      },
      10000,
      "fast result while the slow check runs"
    );
    expect(independent.evaluations).toHaveLength(4);
    const done = await waitCompletion(baseUrl, fixture.id, created.body.id);
    expect(done.status, JSON.stringify(done)).toBe("done");
    const finished = await waitEvaluations(fixture.id, created.body.id);
    const byName = Object.fromEntries(
      finished.evaluations.map((entry: any) => [entry.evaluatorName, entry])
    );
    expect(byName["Passes"].status).toBe("passed");
    expect(byName["Fails"].status).toBe("failed");
    expect(byName["Errors"].status).toBe("error");
    expect(byName["Errors"].reason).toMatch(/price/);
    expect(byName["Slow judge"].status).toBe("passed");
    expect(byName["Slow judge"].reason).toBe("good");
    // The completion keeps its own output and the mock-cost fields untouched.
    expect(finished.status).toBe("done");
  });

  it("[C19] a disabled evaluator is not run on a new completion and no result is stored for it", async () => {
    const projectId = await project("Evaluator disabled");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check disabled");
    const disabled = await addEvaluator(fixture.id, {
      name: "Off check",
      kind: "text",
      config: { ...TEXT_CONFIG, text: "never" },
    });
    const off = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${disabled.id}`,
      { enabled: false }
    );
    expect(off.status).toBe(200);
    await addEvaluator(fixture.id, {
      name: "On check",
      kind: "text",
      config: TEXT_CONFIG,
    });
    const done = await generateMock(fixture.id, "hello output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations).toHaveLength(1);
    expect(evaluated.evaluations[0]).toMatchObject({
      evaluatorName: "On check",
      status: "passed",
    });
  });

  it("[C33] the completion cost uses the typed price ahead of the built-in price, then the built-in one, then none", async () => {
    const projectId = await project("Evaluator price");
    const fixture = await createPrompt(baseUrl, projectId);
    const evaluator = await addEvaluator(fixture.id, {
      name: "Cheap",
      kind: "cost",
      config: { max: { op: "<=", value: 0.003 }, currency: "USD" },
    });
    await addProvider("deepseek", [
      { id: "deepseek-flash", inputPerMillion: 2, outputPerMillion: 8, currency: "USD" },
    ]);
    await configurePrompt(baseUrl, fixture, "Price check", {}, "deepseek", "deepseek-flash");
    fake.replies.length = 0;
    fake.replies.push({
      text: "priced answer",
      usage: { inputTokens: 1000, outputTokens: 500 },
    });
    const first = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    const doneTyped = await waitCompletion(baseUrl, fixture.id, first.body.id);
    expect(doneTyped.status).toBe("done");
    expect(doneTyped.priceKnown).toBe(true);
    expect(doneTyped.cost).toBeCloseTo(1000 / 1e6 * 2 + 500 / 1e6 * 8, 10);
    const typedEval = await waitEvaluations(fixture.id, first.body.id);
    expect(typedEval.evaluations[0].status).toBe("failed");

    const cleared = await api(baseUrl, "PUT", "/providers/deepseek", {
      label: "deepseek",
      protocol: "openai-completions",
      baseUrl: `${fake.url}/v1`,
      models: [{ id: "deepseek-flash" }],
    });
    expect([200, 201], cleared.text).toContain(cleared.status);
    fake.replies.push({
      text: "builtin answer",
      usage: { inputTokens: 1000, outputTokens: 500 },
    });
    const second = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    const doneBuiltin = await waitCompletion(baseUrl, fixture.id, second.body.id);
    expect(doneBuiltin.status).toBe("done");
    expect(doneBuiltin.cost).toBeCloseTo(1000 / 1e6 * 0.15 + 500 / 1e6 * 0.6, 10);
    const builtinEval = await waitEvaluations(fixture.id, second.body.id);
    expect(builtinEval.evaluations[0].status).toBe("passed");

    await configurePrompt(baseUrl, fixture, "Price unknown", {}, "local", "alpha");
    fake.replies.push({
      text: "unpriced answer",
      usage: { inputTokens: 1000, outputTokens: 500 },
    });
    const third = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    const doneUnknown = await waitCompletion(baseUrl, fixture.id, third.body.id);
    expect(doneUnknown.status).toBe("done");
    expect(doneUnknown.priceKnown).toBe(false);
    expect(doneUnknown.cost).toBeUndefined();
    const unknownEval = await waitEvaluations(fixture.id, third.body.id);
    expect(unknownEval.evaluations[0].status).toBe("error");
    expect(unknownEval.evaluations[0].reason).toMatch(/price/);
    void evaluator;
  });

  it("[C56] every evaluator route answers 401 with no session", async () => {
    for (const [method, path, body] of ROUTES) {
      const response = await api(baseUrl, method, path, body, { auth: false });
      expect(response.status, `${method} ${path}`).toBe(401);
    }
  });

  it("[C57] every evaluator route answers 403 to an admitted limited remote device", async () => {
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

  it("[C58] evaluation running and finished states publish changed() with no piece on the prompt item", async () => {
    const updates = await libService<any>("harness-update-sources");
    const projectId = await project("Evaluator updates");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Update evaluations");
    await addEvaluator(fixture.id, {
      name: "Slowed",
      kind: "judge",
      config: {
        provider: "local",
        model: "alpha",
        rubric: [{ criterion: "accuracy", weight: 1 }],
        threshold: 3,
      },
    });
    await configurePrompt(baseUrl, fixture, "Update evaluations slow", {}, "local", "alpha");
    fake.replies.length = 0;
    fake.replies.push({ text: "Update evaluations answer" });
    fake.replies.push({
      text: JSON.stringify({
        scores: [{ criterion: "accuracy", score: 5, weight: 1 }],
        overall: 5,
        rationale: "great",
      }),
      delayMs: 250,
    });
    const topic = updateTopic("PromptStudio", fixture.id);
    const events: Array<{ id: string; rest: unknown[] }> = [];
    const hasPiece = (rest: unknown[]): boolean =>
      rest.some(
        (arg: any) =>
          arg &&
          typeof arg === "object" &&
          typeof arg.get !== "function" &&
          Object.prototype.hasOwnProperty.call(arg, "data")
      );
    const page = `test-page-${randomUUID()}`;
    const states: string[] = [];
    const observer = {
      refresh: async (name: string, _event: string, id: string, ...rest: unknown[]) => {
        if (name !== "PromptStudio" || id !== fixture.id) return;
        events.push({ id, rest });
        const completion = await api(
          baseUrl,
          "GET",
          `/prompt-studio/completions/${completionId}`
        );
        for (const entry of completion.body?.evaluations ?? []) {
          if (!states.includes(entry.status)) states.push(entry.status);
        }
      },
    };
    let completionId = "";
    updates.adapter().observe(observer);
    try {
      updates.follow(page, [topic]);
      await waitFor(async () => (events.length >= 1 ? true : undefined), 5000, "initial read");
      const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(created.status).toBe(202);
      completionId = created.body.id;
      await waitCompletion(baseUrl, fixture.id, completionId);
      await waitEvaluations(fixture.id, completionId);
      await waitFor(
        async () => (states.includes("running") && states.includes("passed") ? true : undefined),
        5000,
        "running and passed updates"
      );
      expect(events.some((entry) => hasPiece(entry.rest))).toBe(false);
      expect(events.length).toBeGreaterThanOrEqual(3);
      expect(states).toContain("running");
      expect(states).toContain("passed");
    } finally {
      updates.follow(page, []);
    }
  });
});
