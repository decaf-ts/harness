import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";
import { createServer, type Server } from "node:http";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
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
  waitCompletion,
  waitFor,
  type TestServer,
} from "./prompt-studio-support";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

// Public-looking host name that passes the static egress check; the resolver below answers it
// with a loopback address, so only the run-time DNS guard can stop it. Patched on the CommonJS
// exports of `node:dns` before the egress module loads its named import.
const STUB_HOST = "external-check.example";
const STUB_ADDRESS = "127.0.0.1";
const dnsRegistry = createRequire(import.meta.url)("node:dns") as typeof import("node:dns");
const originalLookup = dnsRegistry.lookup;
dnsRegistry.lookup = ((
  hostname: string,
  options: number | { all?: boolean } | undefined,
  callback: (...args: any[]) => void
) => {
  if (String(hostname).toLowerCase() !== STUB_HOST) {
    return (originalLookup as any).call(dnsRegistry, hostname, options, callback);
  }
  if (options && typeof options === "object" && options.all) {
    callback(null, [{ address: STUB_ADDRESS, family: 4 }]);
  } else {
    callback(null, STUB_ADDRESS, 4);
  }
}) as typeof dnsRegistry.lookup;

const env = prepareEnv("harness-ps-external-");

interface Captured {
  method: string;
  url: string;
  headers: Record<string, string | string[] | undefined>;
  body: string;
}

function setPrivateHosts(enabled: boolean): void {
  if (enabled) process.env.DECAF_EGRESS_ALLOW_PRIVATE_HOSTS = "1";
  else delete process.env.DECAF_EGRESS_ALLOW_PRIVATE_HOSTS;
}

describe("Prompt Studio external evaluator", () => {
  let test: TestServer;
  let baseUrl = "";
  let server: Server;
  let serverUrl = "";
  let captured: Captured[] = [];
  let replies: Array<{ status?: number; headers?: Record<string, string>; body: string; delayMs?: number }> = [];
  let sw = 0;

  async function project(label: string): Promise<string> {
    sw += 1;
    return newProject(baseUrl, label, `PSEX${sw}${randomUUID().slice(0, 6).toUpperCase()}`);
  }

  async function addEvaluator(promptId: string, url: string, timeoutSeconds = 10): Promise<any> {
    const created = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${promptId}/evaluators`,
      { name: "External check", kind: "external", config: { url, timeoutSeconds } }
    );
    expect(created.status, created.text).toBe(201);
    return created.body;
  }

  async function generateAndEvaluate(promptId: string, output: string): Promise<any> {
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({ text: output, usage: { inputTokens: 10, outputTokens: 5 } });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${promptId}/completions`);
    expect(created.status, created.text).toBe(202);
    const done = await waitCompletion(baseUrl, promptId, created.body.id, ["done"], 20000);
    expect(done.status).toBe("done");
    return waitFor(
      async () => {
        const response = await api(baseUrl, "GET", `/prompt-studio/completions/${created.body.id}`);
        const evaluations = response.body?.evaluations ?? [];
        return evaluations.length && evaluations.every((entry: any) => entry.status !== "running")
          ? response.body
          : undefined;
      },
      20000,
      "external evaluation"
    );
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    setPrivateHosts(false);
    test = await bootPromptStudio({ plugins: [PROVIDERS_PLUGIN] });
    baseUrl = test.baseUrl;
    server = createServer((req, res) => {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        captured.push({
          method: req.method ?? "",
          url: String(req.url),
          headers: req.headers,
          body: raw,
        });
        const reply = replies.shift() ?? {
          status: 200,
          body: JSON.stringify({ passed: true, score: 0.8, reason: "accepted" }),
        };
        const send = (): void => {
          if (res.destroyed) return;
          res.writeHead(reply.status ?? 200, {
            "content-type": "application/json",
            ...(reply.headers ?? {}),
          });
          res.end(reply.body);
        };
        if (reply.delayMs) setTimeout(send, reply.delayMs);
        else send();
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as { port: number };
    serverUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(() => {
    setPrivateHosts(false);
    replies = [];
  });

  afterAll(async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await test?.close();
    await removeDir(env.root);
  });

  it("[C34] posts the door 3 body as JSON and takes passed, score and reason from a 200 answer", async () => {
    setPrivateHosts(true);
    const projectId = await project("External protocol");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check external", { variables: { tone: "formal" } });
    await addEvaluator(fixture.id, `${serverUrl}/evaluate`);
    captured = [];
    replies = [
      { status: 200, body: JSON.stringify({ passed: true, score: 0.9, reason: "looks good" }) },
    ];
    const passed = await generateAndEvaluate(fixture.id, "Hello output");
    expect(captured).toHaveLength(1);
    expect(captured[0].method).toBe("POST");
    expect(captured[0].url).toBe("/evaluate");
    expect(String(captured[0].headers["content-type"])).toContain("application/json");
    const body = JSON.parse(captured[0].body);
    expect(Object.keys(body).sort()).toEqual(["output", "sent", "variables", "version"]);
    expect(body.version).toBe(1);
    expect(body.output).toBe("Hello output");
    expect(Array.isArray(body.sent)).toBe(true);
    expect(Array.isArray(body.variables)).toBe(true);
    expect(passed.evaluations[0]).toMatchObject({
      status: "passed",
      score: 0.9,
      reason: "looks good",
    });
    replies = [
      { status: 200, body: JSON.stringify({ passed: false, score: 0.2, reason: "too short" }) },
    ];
    const failed = await generateAndEvaluate(fixture.id, "No");
    expect(failed.evaluations[0]).toMatchObject({
      status: "failed",
      score: 0.2,
      reason: "too short",
    });
  });

  it("[C35] refuses a bad external URL at save unless the operator allows private hosts", async () => {
    const projectId = await project("External save");
    const fixture = await createPrompt(baseUrl, projectId);
    const bad = [
      "ftp://example.com/x",
      "file:///etc/passwd",
      "https://user:pass@example.com/x",
      "http://127.0.0.1:9/x",
      "http://169.254.169.254/latest",
    ];
    setPrivateHosts(false);
    for (const url of bad) {
      const response = await api(
        baseUrl,
        "POST",
        `/prompt-studio/prompts/${fixture.id}/evaluators`,
        { name: "Bad URL", kind: "external", config: { url, timeoutSeconds: 5 } }
      );
      expect(response.status, url).toBe(400);
    }
    const listed = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}/evaluators`);
    expect(listed.body).toEqual([]);
    setPrivateHosts(true);
    const accepted = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${fixture.id}/evaluators`,
      {
        name: "Loopback",
        kind: "external",
        config: { url: "http://127.0.0.1:9/x", timeoutSeconds: 5 },
      }
    );
    expect(accepted.status, accepted.text).toBe(201);
    const stored = await addEvaluator(fixture.id, `${serverUrl}/evaluate`);
    setPrivateHosts(false);
    const patched = await api(
      baseUrl,
      "PATCH",
      `/prompt-studio/evaluators/${stored.id}`,
      {
        config: {
          url: "https://user:pass@example.com/x",
          timeoutSeconds: 5,
        },
      }
    );
    expect(patched.status).toBe(400);
  });

  it("[C36] at run time a private, loopback, link-local or reserved address receives zero requests and is error; the operator switch lets it run", async () => {
    const projectId = await project("External runtime");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check runtime");
    setPrivateHosts(true);
    const loopback = await addEvaluator(fixture.id, `${serverUrl}/runtime-loopback`);
    // A public-looking name that resolves (stubbed resolver) to loopback: it passes the static
    // URL check and only the run-time DNS guard refuses it.
    const hostnameUrl = serverUrl.replace("127.0.0.1", STUB_HOST);
    const hostname = await addEvaluator(fixture.id, `${hostnameUrl}/runtime-hostname`);
    const privateHost = await addEvaluator(fixture.id, "http://10.0.0.1:9/check");
    const linkLocal = await addEvaluator(fixture.id, "http://169.254.169.254/latest");
    const reserved = await addEvaluator(fixture.id, "http://240.0.0.1:9/check");
    const all = [loopback, hostname, privateHost, linkLocal, reserved];
    const onlyEnabled = async (keepId: string): Promise<void> => {
      for (const evaluator of all) {
        const patched = await api(
          baseUrl,
          "PATCH",
          `/prompt-studio/evaluators/${evaluator.id}`,
          { enabled: evaluator.id === keepId }
        );
        expect(patched.status, patched.text).toBe(200);
      }
    };
    const evaluate = async (evaluatorId: string, output: string): Promise<any> => {
      await onlyEnabled(evaluatorId);
      const llm = await libService<any>("harness-llm");
      llm.providerService.enqueue({ text: output, usage: { inputTokens: 10, outputTokens: 5 } });
      const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${fixture.id}/completions`);
      expect(created.status, created.text).toBe(202);
      await waitCompletion(baseUrl, fixture.id, created.body.id, ["done"], 20000);
      const finished = await waitFor(
        async () => {
          const response = await api(baseUrl, "GET", `/prompt-studio/completions/${created.body.id}`);
          const evaluations = response.body?.evaluations ?? [];
          return evaluations.length &&
            evaluations.every((entry: any) => entry.status !== "running")
            ? response.body
            : undefined;
        },
        20000,
        "evaluation"
      );
      return finished.evaluations[0];
    };
    setPrivateHosts(false);
    captured = [];
    for (const evaluator of all) {
      const blocked = await evaluate(evaluator.id, `Blocked ${evaluator.id}`);
      expect(blocked.status, evaluator.id).toBe("error");
      if (evaluator.id === hostname.id) {
        expect(blocked.reason, "stubbed name resolved to loopback").toContain(
          "resolves to blocked address"
        );
      }
    }
    expect(captured).toHaveLength(0);
    setPrivateHosts(true);
    replies = [{ status: 200, body: JSON.stringify({ passed: true, reason: "allowed" }) }];
    const allowed = await evaluate(loopback.id, "Allowed output");
    expect(allowed.status).toBe("passed");
    expect(captured).toHaveLength(1);
    expect(captured[0].url).toBe("/runtime-loopback");
    replies = [{ status: 200, body: JSON.stringify({ passed: true, reason: "allowed hostname" }) }];
    const allowedHostname = await evaluate(hostname.id, "Allowed hostname output");
    expect(allowedHostname.status).toBe("passed");
    expect(captured).toHaveLength(2);
    expect(captured[1].url).toBe("/runtime-hostname");
  });

  it("[C37] a redirect, non-200, over 64 kB, timeout or bad shape answer error and redirects are not followed", async () => {
    setPrivateHosts(true);
    const projectId = await project("External failures");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check failures");
    const evaluator = await addEvaluator(fixture.id, `${serverUrl}/case`);
    const run = async (
      reply: { status?: number; headers?: Record<string, string>; body: string; delayMs?: number },
      timeoutSeconds = 10
    ): Promise<any> => {
      const patched = await api(
        baseUrl,
        "PATCH",
        `/prompt-studio/evaluators/${evaluator.id}`,
        { config: { url: `${serverUrl}/case`, timeoutSeconds } }
      );
      expect(patched.status, patched.text).toBe(200);
      replyQueue(reply);
      const evaluated = await generateAndEvaluate(fixture.id, "Output");
      return evaluated.evaluations[0];
    };
    const replyQueue = (reply: any): void => {
      replies = [reply];
    };
    captured = [];
    const redirect = await run({
      status: 302,
      headers: { location: `${serverUrl}/redirect-target` },
      body: "",
    });
    expect(redirect.status).toBe("error");
    expect(captured.some((entry) => entry.url === "/redirect-target")).toBe(false);
    expect(replies).toHaveLength(0);
    const non200 = await run({ status: 500, body: JSON.stringify({ passed: true }) });
    expect(non200.status).toBe("error");
    const tooLarge = await run({
      status: 200,
      body: JSON.stringify({ passed: true, reason: "x".repeat(70 * 1024) }),
    });
    expect(tooLarge.status).toBe("error");
    expect(tooLarge.reason).toMatch(/larger/);
    const slow = await run(
      { status: 200, body: JSON.stringify({ passed: true }), delayMs: 1600 },
      1
    );
    expect(slow.status).toBe("error");
    const notJson = await run({ status: 200, body: "not json" });
    expect(notJson.status).toBe("error");
    const badShape = await run({ status: 200, body: JSON.stringify({ passed: "yes" }) });
    expect(badShape.status).toBe("error");
  });

  it("[C38] a body over 1 MB or a paused project sends no request and answers error", async () => {
    setPrivateHosts(true);
    const projectId = await project("External guards");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check guards");
    await addEvaluator(fixture.id, `${serverUrl}/target`);
    captured = [];
    replies = [];
    const huge = await generateAndEvaluate(fixture.id, "x".repeat(1_100_000));
    expect(huge.evaluations[0].status).toBe("error");
    expect(huge.evaluations[0].reason).toMatch(/larger/);
    expect(captured).toHaveLength(0);

    // Paused project: the project pauses while the completion is still generating.
    const secondFixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, secondFixture, "Check paused");
    const slow = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${secondFixture.id}/evaluators`,
      {
        name: "Slow first",
        kind: "external",
        config: { url: `${serverUrl}/slow`, timeoutSeconds: 10 },
      }
    );
    expect(slow.status, slow.text).toBe(201);
    const target = await api(
      baseUrl,
      "POST",
      `/prompt-studio/prompts/${secondFixture.id}/evaluators`,
      {
        name: "Target",
        kind: "external",
        config: { url: `${serverUrl}/target`, timeoutSeconds: 10 },
      }
    );
    expect(target.status, target.text).toBe(201);
    captured = [];
    replies = [];
    const llm = await libService<any>("harness-llm");
    llm.providerService.enqueue({
      text: "paused output",
      usage: { inputTokens: 10, outputTokens: 5 },
      delayMs: 1200,
    });
    const created = await api(baseUrl, "POST", `/prompt-studio/prompts/${secondFixture.id}/completions`);
    expect(created.status, created.text).toBe(202);
    await waitFor(
      async () => (llm.providerService.pendingResponses === 0 ? true : undefined),
      10000,
      "completion generating"
    );
    const paused = await api(baseUrl, "POST", `/projects/${projectId}/pause`, {});
    expect(paused.status, paused.text).toBeLessThan(300);
    const done = await waitCompletion(baseUrl, secondFixture.id, created.body.id, ["done"], 20000);
    expect(done.status).toBe("done");
    const finished = await waitFor(
      async () => {
        const response = await api(baseUrl, "GET", `/prompt-studio/completions/${created.body.id}`);
        const evaluations = response.body?.evaluations ?? [];
        return evaluations.length === 2 &&
          evaluations.every((entry: any) => entry.status !== "running")
          ? response.body
          : undefined;
      },
      20000,
      "paused evaluations"
    );
    for (const evaluatorId of [slow.body.id, target.body.id]) {
      const result = finished.evaluations.find(
        (entry: any) => entry.evaluatorId === evaluatorId
      );
      expect(result.status).toBe("error");
      expect(result.reason.toLowerCase()).toContain("paused");
    }
    expect(captured).toHaveLength(0);
  });

  it("[C39] sends no key, token, cookie or stored header and only the four body fields", async () => {
    setPrivateHosts(true);
    const projectId = await project("External headers");
    const fixture = await createPrompt(baseUrl, projectId);
    await configurePrompt(baseUrl, fixture, "Check headers");
    const createdProvider = await api(baseUrl, "POST", "/providers", {
      id: "external-key",
      label: "external-key",
      protocol: "openai-completions",
      baseUrl: `${serverUrl}/v1`,
      models: [{ id: "keyed" }],
      apiKey: "sk-external-secret-key",
    });
    expect(createdProvider.status, createdProvider.text).toBe(201);
    await addEvaluator(fixture.id, `${serverUrl}/headers`);
    captured = [];
    replies = [{ status: 200, body: JSON.stringify({ passed: true }) }];
    const evaluated = await generateAndEvaluate(fixture.id, "Header output");
    expect(evaluated.evaluations[0].status).toBe("passed");
    expect(captured).toHaveLength(1);
    const headers = captured[0].headers;
    expect(headers["authorization"]).toBeUndefined();
    expect(headers["cookie"]).toBeUndefined();
    expect(headers["x-api-key"]).toBeUndefined();
    const allowed = new Set(["host", "content-type", "accept", "content-length", "connection"]);
    for (const name of Object.keys(headers)) {
      expect(allowed.has(name), `unexpected header ${name}`).toBe(true);
    }
    const raw = JSON.stringify(headers);
    expect(raw).not.toContain("sk-external-secret-key");
    expect(raw).not.toContain("prompt-studio-integration-token");
    const body = JSON.parse(captured[0].body);
    expect(Object.keys(body).sort()).toEqual(["output", "sent", "variables", "version"]);
  });
});
