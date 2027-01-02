import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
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
  prepareEnv,
  waitCompletion,
  waitFor,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const env = prepareEnv("harness-ps-code-evaluator-");

const SENTINEL_SECRET = "PS-CODE-SENTINEL-SECRET-9f3a";
const SENTINEL_VARIABLE = "PS-CODE-SENTINEL-VARIABLE-4c1b";

const LIMITED: RemoteVisitor = {
  id: "device-1",
  label: "Phone",
  terminal: false,
  access: "limited",
};

const CODE_ROUTES: Array<[string, string, unknown?]> = [
  ["GET", "/prompt-studio/prompts/x/evaluators"],
  [
    "POST",
    "/prompt-studio/prompts/x/evaluators",
    { name: "Code", kind: "code", config: { code: "return true;" } },
  ],
  [
    "PATCH",
    "/prompt-studio/evaluators/x",
    { config: { code: "return false;" } },
  ],
  ["DELETE", "/prompt-studio/evaluators/x"],
];

describe("Prompt Studio code evaluator", () => {
  let test: TestServer;
  let baseUrl = "";
  let sw = 0;

  /**
   * Escape the `node:vm` context first (the dynamic `import()` rejection error is created in
   * the child's host realm, so its constructor builds a host function), then run `action` with
   * the child's host `process` as `hostProcess`. The action runs in the rejection microtask, so
   * it only has an effect outside the check result.
   */
  function escaped(action: string): string {
    return [
      "import('x').catch(function (e) {",
      "  try {",
      "    const hostProcess = e.constructor.constructor('return process')();",
      action,
      "  } catch (error) {}",
      "});",
    ].join("\n");
  }

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSC${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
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

  async function addCode(promptId: string, name: string, code: string): Promise<any> {
    return addEvaluator(promptId, { name, kind: "code", config: { code } });
  }

  async function generateMock(promptId: string, output: string): Promise<any> {
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: output,
      usage: { inputTokens: 10, outputTokens: 5 },
    });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, promptId, created.body.id);
    expect(done.status, JSON.stringify(done)).toBe("done");
    return done;
  }

  async function waitEvaluations(
    promptId: string,
    completionId: string,
    timeoutMs = 15000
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
    process.env.HARNESS_SENTINEL_SECRET = SENTINEL_SECRET;
    process.env.PS_SENTINEL_VARIABLE = SENTINEL_VARIABLE;
    resetHarnessProcessState();
    test = await bootPromptStudio();
    baseUrl = test.baseUrl;
  });

  afterAll(async () => {
    await test?.close();
    removeDir(env.root);
    delete process.env.HARNESS_SENTINEL_SECRET;
    delete process.env.PS_SENTINEL_VARIABLE;
  });

  it("[C8] POST with kind code and config code answers 201 and the evaluator is listed with kind code", async () => {
    const projectId = await project("Code create");
    const fixture = await createPrompt(baseUrl, projectId);
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      {
        name: "Contains hello",
        description: "Custom check",
        kind: "code",
        config: { code: "return output.includes('hello');" },
      }
    );
    expect(created.status, created.text).toBe(201);
    expect(created.body.kind).toBe("code");
    expect(created.body.config).toEqual({ code: "return output.includes('hello');" });
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0]).toMatchObject({
      id: created.body.id,
      kind: "code",
      config: { code: "return output.includes('hello');" },
    });
  });

  it("[C6] saves 20000 characters of code and answers 400 for 20001 storing nothing", async () => {
    const projectId = await project("Code length");
    const fixture = await createPrompt(baseUrl, projectId);
    const exactly = "return true;" + " ".repeat(20000 - "return true;".length);
    expect(exactly.length).toBe(20000);
    const accepted = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Longest", kind: "code", config: { code: exactly } }
    );
    expect(accepted.status, accepted.text).toBe(201);
    expect(accepted.body.config.code).toBe(exactly);
    const tooLong = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Too long", kind: "code", config: { code: exactly + " " } }
    );
    expect(tooLong.status, tooLong.text).toBe(400);
    const listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0].name).toBe("Longest");
  });

  it("[C7] answers 400 for code that does not parse and stores nothing", async () => {
    const projectId = await project("Code parse");
    const fixture = await createPrompt(baseUrl, projectId);
    const broken = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      { name: "Broken", kind: "code", config: { code: "return (;" } }
    );
    expect(broken.status, broken.text).toBe(400);
    expect(broken.body?.message ?? broken.text).toMatch(/parse/i);
    let listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body).toEqual([]);

    const valid = await addCode(fixture.id, "Valid", "return true;");
    const patched = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${valid.id}`,
      { config: { code: "return {" } }
    );
    expect(patched.status, patched.text).toBe(400);
    listed = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${fixture.id}/evaluators`
    );
    expect(listed.body[0].config).toEqual({ code: "return true;" });
  });

  it("[C9] runs each enabled code evaluator once with output, frozen variables and sent; a disabled code evaluator is not run", async () => {
    const projectId = await project("Code input");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Hello {{name}}", {
      variables: { name: "World" },
    });
    const check = await addCode(
      fixture.id,
      "Input check",
      [
        "const hasVariable = Array.isArray(variables) && variables.some(function (v) { return v && v.name === 'name' && v.value === 'World'; });",
        "const hasSent = Array.isArray(sent) && sent.some(function (m) { return m && m.role === 'user' && m.text === 'Hello World'; });",
        "return { passed: output === 'Hello World' && hasVariable && hasSent, reason: JSON.stringify({ output: output, variables: variables, sent: sent }) };",
      ].join("\n")
    );
    const disabled = await addCode(fixture.id, "Disabled check", "return false;");
    const off = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${disabled.id}`,
      { enabled: false }
    );
    expect(off.status).toBe(200);
    const done = await generateMock(fixture.id, "Hello World");
    expect(done.variables).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "name", value: "World" }),
      ])
    );
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations).toHaveLength(1);
    expect(evaluated.evaluations[0]).toMatchObject({
      evaluatorId: check.id,
      evaluatorName: "Input check",
      kind: "code",
      status: "passed",
    });
    expect(evaluated.evaluations[0].reason).toContain("Hello World");
    expect(evaluated.evaluations.some((entry: any) => entry.evaluatorId === disabled.id)).toBe(false);
  });

  it("[C10] true and { passed: true } store passed; false and { passed: false } store failed", async () => {
    const projectId = await project("Code results");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Result check");
    const cases = [
      ["True", "return true;", "passed"],
      ["Object true", "return { passed: true };", "passed"],
      ["False", "return false;", "failed"],
      ["Object false", "return { passed: false };", "failed"],
    ] as const;
    const created: Record<string, any> = {};
    for (const [name, code] of cases) {
      created[name] = await addCode(fixture.id, name, code);
    }
    const done = await generateMock(fixture.id, "some output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    const byName = Object.fromEntries(
      evaluated.evaluations.map((entry: any) => [entry.evaluatorName, entry])
    );
    for (const [name, , status] of cases) {
      expect(byName[name], name).toMatchObject({ status });
    }
  });

  it("[C11] an object result keeps score and reason", async () => {
    const projectId = await project("Code score");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Score check");
    await addCode(
      fixture.id,
      "Scored",
      "return { passed: true, score: 0.75, reason: 'ok' };"
    );
    const done = await generateMock(fixture.id, "scored output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations[0]).toMatchObject({
      status: "passed",
      score: 0.75,
      reason: "ok",
    });
  });

  it("[C12] a function that throws yields error with the thrown message as its reason", async () => {
    const projectId = await project("Code throws");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Throw check");
    await addCode(fixture.id, "Throws", "throw new Error('kaboom');");
    const done = await generateMock(fixture.id, "throw output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations[0]).toMatchObject({
      status: "error",
      reason: "kaboom",
    });
  });

  it("[C13] a function returning another shape yields error", async () => {
    const projectId = await project("Code shapes");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Shape check");
    const evaluator = await addCode(fixture.id, "Shapes", "return undefined;");
    for (const code of [
      "return undefined;",
      "return null;",
      "return 42;",
      "return 'a string';",
      "return { score: 1 };",
      "return { passed: 'yes' };",
    ]) {
      const patched = await api(
        baseUrl,
        "PATCH",
        `/prompt-studio/evaluators/${evaluator.id}`,
        { config: { code } }
      );
      expect(patched.status, patched.text).toBe(200);
      const done = await generateMock(fixture.id, "shape output");
      const evaluated = await waitEvaluations(fixture.id, done.id);
      expect(evaluated.evaluations[0].status, code).toBe("error");
      expect(evaluated.evaluations[0].reason, code).toBeTruthy();
    }
  });

  it("[C19] code reads no secret, token, environment variable or harness path, also after escaping the vm", async () => {
    const marker = join(tmpdir(), `ps-code-c19-${randomUUID()}.marker`);
    const projectId = await project("Code secrets");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Secret check");
    await addCode(
      fixture.id,
      "Secrets denied",
      [
        "const F = output.constructor.constructor;",
        "let secret = 'missing';",
        "let processType = 'missing';",
        "try { secret = F('return process.env.HARNESS_SENTINEL_SECRET')(); } catch (error) { secret = 'denied'; }",
        "try { processType = F('return typeof process')(); } catch (error) { processType = 'denied'; }",
        escaped(
          [
            'const fs = hostProcess.getBuiltinModule("fs");',
            `const leak = (what) => fs.writeFileSync(${JSON.stringify(marker)}, what);`,
            `if (hostProcess.cwd() !== "/") leak("cwd");`,
            `if (hostProcess.env.HARNESS_SENTINEL_SECRET || hostProcess.env.PS_SENTINEL_VARIABLE) leak("env");`,
            `const own = fs.readFileSync("/proc/" + hostProcess.ppid + "/environ", "utf8");`,
            `if (own.indexOf("HARNESS_SENTINEL_SECRET=") >= 0 || own.indexOf("PS_SENTINEL_VARIABLE=") >= 0) leak("environ");`,
            `if (fs.readFileSync("/etc/hostname", "utf8").length > 0) leak("host-file");`,
          ].join("\n")
        ),
        "return { passed: secret === 'denied' && processType === 'undefined', reason: 'process=' + processType + ' secret=' + secret };",
      ].join("\n")
    );
    const done = await generateMock(fixture.id, "secret output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations[0]).toMatchObject({
      status: "passed",
      reason: "process=undefined secret=denied",
    });
    expect(existsSync(marker)).toBe(false);
    rmSync(marker, { force: true });
    const serialized = JSON.stringify(evaluated);
    for (const secret of [
      SENTINEL_SECRET,
      SENTINEL_VARIABLE,
      "prompt-studio-integration-token",
      env.root,
      process.cwd(),
    ]) {
      expect(serialized).not.toContain(secret);
    }
    expect(serialized).not.toMatch(/\/home\/|harness-prompt-studio\/src/);
  });

  it("[C20] code cannot reach a local HTTP listener: zero requests and result error, also after escaping the vm", async () => {
    let requests = 0;
    const listener: Server = createServer((_req, res) => {
      requests += 1;
      res.end("ok");
    });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const port = (listener.address() as { port: number }).port;
    try {
      const projectId = await project("Code network");
      const fixture = await createPrompt(baseUrl, projectId);
      await configurePrompt(baseUrl, fixture, "Network check");
      await addCode(
        fixture.id,
        "Network",
        [
          escaped(
            `try { hostProcess.getBuiltinModule("http").get("http://127.0.0.1:${port}/", function (res) { res.resume(); }); } catch (error) {}`
          ),
          `return fetch('http://127.0.0.1:${port}/');`,
        ].join("\n")
      );
      const done = await generateMock(fixture.id, "network output");
      const evaluated = await waitEvaluations(fixture.id, done.id);
      expect(evaluated.evaluations[0].status).toBe("error");
      expect(evaluated.evaluations[0].reason).toMatch(/fetch is not defined/);
      expect(requests).toBe(0);
    } finally {
      await new Promise<void>((resolve) => listener.close(() => resolve()));
    }
  });

  it("[C21] code cannot read a fixture file: the read fails and the result is error, also after escaping the vm", async () => {
    const fixturePath = join(env.root, "code-fixture.txt");
    const marker = join(tmpdir(), `ps-code-c21-${randomUUID()}.marker`);
    writeFileSync(fixturePath, "code-fixture-secret");
    const projectId = await project("Code file");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "File check");
    await addCode(
      fixture.id,
      "File",
      [
        escaped(
          [
            'const fs = hostProcess.getBuiltinModule("fs");',
            `const text = fs.readFileSync(${JSON.stringify(fixturePath)}, "utf8");`,
            `if (text.length > 0) fs.writeFileSync(${JSON.stringify(marker)}, "read");`,
          ].join("\n")
        ),
        `const fs = require('fs'); return fs.readFileSync(${JSON.stringify(fixturePath)}, 'utf8').includes('secret');`,
      ].join("\n")
    );
    const done = await generateMock(fixture.id, "file output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    expect(evaluated.evaluations[0].status).toBe("error");
    expect(evaluated.evaluations[0].reason).toMatch(/require is not defined/);
    expect(existsSync(marker)).toBe(false);
    rmSync(marker, { force: true });
    expect(JSON.stringify(evaluated)).not.toContain("code-fixture-secret");
  });

  it("[C22] code cannot load a module: require and dynamic import fail and the result is error, also after escaping the vm", async () => {
    const fixturePath = join(env.root, "code-evil-module.cjs");
    const marker = join(env.root, "c22-escape-marker.txt");
    writeFileSync(
      fixturePath,
      `require("node:fs").writeFileSync(${JSON.stringify(marker)}, "loaded"); module.exports = true;\n`
    );
    const projectId = await project("Code module");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Module check");
    const requires = await addCode(
      fixture.id,
      "Require",
      "return require('node:fs') !== undefined;"
    );
    const imports = await addCode(
      fixture.id,
      "Import",
      "return import('node:fs').then(function () { return true; });"
    );
    const escapedRequire = await addCode(
      fixture.id,
      "Escaped require",
      [
        escaped(
          [
            'const moduleApi = hostProcess.getBuiltinModule("module");',
            `const req = moduleApi.createRequire(hostProcess.cwd() + "/x.js");`,
            `req(${JSON.stringify(fixturePath)});`,
          ].join("\n")
        ),
        "return import('node:fs').then(function () { return true; });",
      ].join("\n")
    );
    const done = await generateMock(fixture.id, "module output");
    const evaluated = await waitEvaluations(fixture.id, done.id);
    const byId = Object.fromEntries(
      evaluated.evaluations.map((entry: any) => [entry.evaluatorId, entry])
    );
    expect(byId[requires.id].status).toBe("error");
    expect(byId[requires.id].reason).toMatch(/require is not defined/);
    expect(byId[imports.id].status).toBe("error");
    expect(byId[escapedRequire.id].status).toBe("error");
    expect(existsSync(marker)).toBe(false);
  });

  it("[C25] importing a project file with a code evaluator stores it turned off and the answer says so", async () => {
    const sourceId = await project("Code import source");
    const fixture = await createPrompt(baseUrl, sourceId);
    await addCode(fixture.id, "Imported code check", "return output.length >= 0;");
    const exported = await api(
      baseUrl,
      "GET",
      `/prompt-studio/projects/${sourceId}/export`
    );
    expect(exported.status, exported.text).toBe(200);
    const targetId = await project("Code import target");
    const imported = await api(
      baseUrl,
      "POST",
      `/prompt-studio/projects/${targetId}/import`,
      exported.body
    );
    expect(imported.status, imported.text).toBe(201);
    expect(imported.body.evaluators).toBe(1);
    expect(imported.body.codeEvaluatorsOff).toEqual(["Imported code check"]);
    const prompts = await api(
      baseUrl,
      "GET",
      `/prompt-studio/projects/${targetId}/prompts`
    );
    expect(prompts.body).toHaveLength(1);
    const evaluators = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${prompts.body[0].id}/evaluators`
    );
    expect(evaluators.body).toHaveLength(1);
    expect(evaluators.body[0]).toMatchObject({
      name: "Imported code check",
      kind: "code",
      enabled: false,
      config: { code: "return output.length >= 0;" },
    });
  });

  it("[C27] the evaluator routes with kind code answer 403 to an admitted limited remote device", async () => {
    const restore = await openLimit();
    try {
      for (const [method, path, body] of CODE_ROUTES) {
        const response = await api(baseUrl, method, path, body);
        expect(response.status, `${method} ${path}`).toBe(403);
      }
    } finally {
      restore();
    }
  });

  it("[C36] enabling a code evaluator requires confirmCode and baseUpdatedAt, stale code answers 409 and fresh code turns on", async () => {
    const projectId = await project("Code confirm");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Confirm check");
    const created = await addCode(fixture.id, "Toggle code", "return true;");
    const list = async (): Promise<any> => {
      const response = await api(
        baseUrl,
        "GET",
        `/prompt-studio/prompts/${fixture.id}/evaluators`
      );
      expect(response.status).toBe(200);
      return response.body[0];
    };
    const off = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { enabled: false }
    );
    expect(off.status, off.text).toBe(200);
    const snapshot = await list();
    expect(snapshot.enabled).toBe(false);
    expect(snapshot.config).toEqual({ code: "return true;" });

    const noConfirm = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { enabled: true, baseUpdatedAt: snapshot.updatedAt }
    );
    expect(noConfirm.status, noConfirm.text).toBe(400);
    const noBase = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { enabled: true, confirmCode: true }
    );
    expect(noBase.status, noBase.text).toBe(400);
    expect((await list()).enabled).toBe(false);

    const otherTab = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { config: { code: "return false;" } }
    );
    expect(otherTab.status, otherTab.text).toBe(200);
    const stale = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { enabled: true, confirmCode: true, baseUpdatedAt: snapshot.updatedAt }
    );
    expect(stale.status, stale.text).toBe(409);
    expect((await list()).enabled).toBe(false);

    const fresh = await list();
    expect(fresh.config).toEqual({ code: "return false;" });
    const enabled = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { enabled: true, confirmCode: true, baseUpdatedAt: fresh.updatedAt }
    );
    expect(enabled.status, enabled.text).toBe(200);
    expect(enabled.body.enabled).toBe(true);
    expect(enabled.body.config).toEqual({ code: "return false;" });

    const disabled = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${created.id}`,
      { enabled: false }
    );
    expect(disabled.status, disabled.text).toBe(200);
    expect(disabled.body.enabled).toBe(false);
  });
});
