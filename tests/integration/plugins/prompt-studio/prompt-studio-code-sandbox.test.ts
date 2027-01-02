import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { resetHarnessProcessState } from "../../server/server-support";
import { removeDir } from "../../../unit/core/tools/support";
import {
  api,
  bootPromptStudio,
  configurePrompt,
  createPrompt,
  libService,
  newProject,
  patchPromptBody,
  prepareEnv,
  waitCodeSandbox,
  waitCompletion,
  waitFor,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-code-sandbox-");

describe("Prompt Studio code evaluator sandbox", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSS${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function addCode(promptId: string, name: string, code: string): Promise<any> {
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${promptId}/evaluators`,
      { name, kind: "code", config: { code } }
    );
    expect(created.status, created.text).toBe(201);
    return created.body;
  }

  async function waitEvaluations(
    promptId: string,
    completionId: string,
    timeoutMs = 20000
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

  async function generateMock(promptId: string, output: string, delayMs?: number): Promise<any> {
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: output,
      usage: { inputTokens: 10, outputTokens: 5 },
      ...(delayMs ? { delayMs } : {}),
    });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, promptId, created.body.id);
    expect(done.status, JSON.stringify(done)).toBe("done");
    return done;
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    test = await bootPromptStudio();
    baseUrl = test.baseUrl;
    await waitCodeSandbox();
  });

  afterAll(async () => {
    await test?.close();
    removeDir(env.root);
  });

  it("[C4] CodeEvaluatorRunner runs a code evaluator on the running Node version", async () => {
    const runner = await libService<any>("harness-code-evaluator-runner");
    expect(typeof runner?.run).toBe("function");
    const outcome = await runner.run(
      "return { passed: output === 'node check', score: 1, reason: 'ran' };",
      { output: "node check", variables: [], sent: [] }
    );
    expect(outcome).toEqual({ status: "passed", score: 1, reason: "ran" });
  });

  it("reports how the code sandbox confines a check", async () => {
    const response = await api(baseUrl, "GET", "/prompt-studio/code-sandbox");
    expect(response.status, response.text).toBe(200);
    expect(typeof response.body.bwrap).toBe("boolean");
    expect(typeof response.body.networkIsolated).toBe("boolean");
  });

  it("[C24] two completions of the same prompt reaching done at the same time keep their own output, variables and sent", async () => {
    const projectId = await project("Code concurrency");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Say {{name}}", {
      variables: { name: "One" },
    });
    await addCode(
      fixture.id,
      "Own input",
      [
        "const end = Date.now() + 250; while (Date.now() < end) {}",
        "const variable = Array.isArray(variables) ? variables.find(function (v) { return v && v.name === 'name'; }) : undefined;",
        "const name = variable ? variable.value : '';",
        "const last = Array.isArray(sent) && sent.length ? sent[sent.length - 1].text : '';",
        "return { passed: output === name + ' output' && last === 'Say ' + name, reason: 'output=' + output + ';name=' + name + ';sent=' + last };",
      ].join("\n")
    );
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({ text: "One output", delayMs: 400 });
    llm.providerService.enqueue({ text: "Two output", delayMs: 400 });
    const first = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(first.status, first.text).toBe(202);
    await patchPromptBody(baseUrl, fixture.id, { variables: { name: "Two" } });
    const second = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
    expect(second.status, second.text).toBe(202);
    const doneFirst = await waitCompletion(baseUrl, fixture.id, first.body.id);
    const doneSecond = await waitCompletion(baseUrl, fixture.id, second.body.id);
    expect(doneFirst.variables).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "name", value: "One" })])
    );
    expect(doneSecond.variables).toEqual(
      expect.arrayContaining([expect.objectContaining({ name: "name", value: "Two" })])
    );
    const evalFirst = await waitEvaluations(fixture.id, doneFirst.id);
    const evalSecond = await waitEvaluations(fixture.id, doneSecond.id);
    expect(evalFirst.evaluations[0]).toMatchObject({
      status: "passed",
      reason: "output=One output;name=One;sent=Say One",
    });
    expect(evalSecond.evaluations[0]).toMatchObject({
      status: "passed",
      reason: "output=Two output;name=Two;sent=Say Two",
    });
    expect(JSON.stringify(evalFirst)).not.toContain("Two");
    expect(JSON.stringify(evalSecond)).not.toContain("One");
  });

  it("many concurrent completions run their code evaluators with bounded sandbox processes", async () => {
    const runner = await libService<any>("harness-code-evaluator-runner");
    const projectId = await project("Code bounded");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Bounded check");
    for (let index = 0; index < 3; index += 1) {
      await addCode(
        fixture.id,
        `Slow ${index + 1}`,
        "const end = Date.now() + 80; while (Date.now() < end) {} return true;"
      );
    }
    const llm = await libService<any>("harness-llm");
    const replies = 4;
    for (let index = 0; index < replies; index += 1) {
      llm.providerService.enqueue({ text: `bounded-${index}`, delayMs: 80 });
    }
    const created: string[] = [];
    for (let index = 0; index < replies; index += 1) {
      const response = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(response.status, response.text).toBe(202);
      created.push(response.body.id);
    }
    let max = 0;
    const probe = setInterval(() => {
      const running = Number(runner?.running ?? 0);
      if (running > max) max = running;
    }, 10);
    try {
      for (const id of created) {
        const done = await waitCompletion(baseUrl, fixture.id, id);
        expect(done.status).toBe("done");
        const evaluated = await waitEvaluations(fixture.id, id);
        expect(evaluated.evaluations).toHaveLength(3);
        expect(
          evaluated.evaluations.every((entry: any) => entry.status === "passed")
        ).toBe(true);
      }
    } finally {
      clearInterval(probe);
    }
    expect(max).toBeLessThanOrEqual(4);
    expect(max).toBeGreaterThanOrEqual(1);
  });

  it("crashing the sandbox child leaves the server up and healthy", async () => {
    const projectId = await project("Code crash");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Crash check");
    await addCode(
      fixture.id,
      "Crash",
      "const rows = []; for (let i = 0; i < 20000000; i += 1) rows.push({ i }); return true;"
    );
    const done = await generateMock(fixture.id, "crash output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations[0].status).toBe("error");
    expect(evaluated.evaluations[0].reason).toMatch(/64 MB/);
    const prompts = await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/prompts`);
    expect(prompts.status).toBe(200);
    const next = await generateMock(fixture.id, "crash output two");
    expect(next.status).toBe("done");
  });

  it("[C37] cancelling a completion while its code evaluation runs answers 409 and the evaluation finishes", async () => {
    const projectId = await project("Code cancel evaluation");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Cancel evaluation check");
    await addCode(
      fixture.id,
      "Slow evaluation",
      "const end = Date.now() + 1400; while (Date.now() < end) {} return true;"
    );
    const done = await generateMock(fixture.id, "cancel evaluation output");
    await waitFor(
      async () => {
        const response = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
        return response.body?.evaluations?.[0]?.status === "running" ? true : undefined;
      },
      5000,
      "evaluation running"
    );
    const cancel = await api(baseUrl, "POST", `/prompt-studio/completions/${done.id}/cancel`);
    expect(cancel.status, cancel.text).toBe(409);
    expect(cancel.text).toMatch(/cannot be cancelled/);
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.status).toBe("done");
    expect(evaluated.evaluations[0]).toMatchObject({ status: "passed" });
    expect((await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`)).status).toBe(200);
  });

  it("deleting a completion or a prompt while its code evaluator runs keeps the server up", async () => {
    const projectId = await project("Code delete running");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Delete running check");
    await addCode(
      fixture.id,
      "Slow",
      "const end = Date.now() + 1400; while (Date.now() < end) {} return true;"
    );
    const done = await generateMock(fixture.id, "delete running output");
    await waitFor(
      async () => {
        const response = await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`);
        return response.body?.evaluations?.[0]?.status === "running" ? true : undefined;
      },
      5000,
      "evaluation running"
    );
    const removed = await api(baseUrl, "DELETE", `/prompt-studio/completions/${done.id}`);
    expect(removed.status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect((await api(baseUrl, "GET", `/prompt-studio/completions/${done.id}`)).status).toBe(404);

    const second = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, second, "Delete prompt running check");
    await addCode(
      second.id,
      "Slow prompt",
      "const end = Date.now() + 1400; while (Date.now() < end) {} return true;"
    );
    const doneSecond = await generateMock(second.id, "delete prompt output");
    await waitFor(
      async () => {
        const response = await api(baseUrl, "GET", `/prompt-studio/completions/${doneSecond.id}`);
        return response.body?.evaluations?.[0]?.status === "running" ? true : undefined;
      },
      5000,
      "second evaluation running"
    );
    const deleted = await api(baseUrl, "DELETE", `/prompt-studio/prompts/${second.id}`);
    expect(deleted.status).toBe(204);
    await new Promise((resolve) => setTimeout(resolve, 1700));
    expect((await api(baseUrl, "GET", `/prompt-studio/prompts/${second.id}`)).status).toBe(404);
    expect((await api(baseUrl, "GET", `/prompt-studio/projects/${projectId}/prompts`)).status).toBe(200);
  });
});
