import "reflect-metadata";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { removeDir } from "../../unit/core/tools/support";
import { bootHarness, postJson, putJson, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "onboarding-integration-token";
const VOICE = "@decaf-ts/harness-voice";
const harnessHome = mkdtempSync(join(tmpdir(), "harness-onboarding-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

describe("harness server integration: onboarding", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "onboarding-integration" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "plugins")],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("C27 plugins that are off say how they are shown", async () => {
    // With a credential configured and none sent, the route answers 401.
    const anonymous = await request(`${baseUrl}/plugins`);
    expect(anonymous.status).toBe(401);
    const answer = await request<Array<Record<string, any>>>(`${baseUrl}/plugins`, {
      headers: { authorization: `Bearer ${TOKEN}` },
    });
    expect(answer.status).toBe(200);
    const voice = answer.body.find((plugin) => plugin.name === VOICE);
    expect(voice).toBeDefined();
    expect(voice?.enabled).toBe(false);
    expect(voice?.onboarding).toEqual({
      order: 40,
      optional: true,
      title: { en: "Voice", pt: "Voz" },
      description: {
        en: "Dictate in the chat. May download a voice model",
        pt: "Ditar no chat. Pode baixar um modelo de voz",
      },
    });
  });
});

/** The text of every file under a folder. */
function everything(folder: string): string {
  return readdirSync(folder)
    .map((name) => join(folder, name))
    .map((path) => (statSync(path).isDirectory() ? everything(path) : readFileSync(path, "utf8")))
    .join("\n");
}

/** Local OpenAI-compatible provider: lists two models, refuses `bad-model`, answers `good-model`. */
async function startProvider(): Promise<{ url: string; close(): void }> {
  const answer = (req: IncomingMessage, res: ServerResponse): void => {
    let raw = "";
    req.on("data", (chunk) => (raw += chunk));
    req.on("end", () => {
      if (req.url?.endsWith("/models")) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ data: [{ id: "good-model" }, { id: "bad-model" }] }));
        return;
      }
      const body = JSON.parse(raw || "{}") as { model?: string };
      if (body.model === "bad-model") {
        res.writeHead(401, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: { message: "refused" } }));
        return;
      }
      res.writeHead(200, { "content-type": "text/event-stream" });
      res.end(
        `data: ${JSON.stringify({
          choices: [{ delta: { content: "ok" }, finish_reason: "stop" }],
          usage: { prompt_tokens: 100, completion_tokens: 1 },
        })}\n\ndata: [DONE]\n\n`
      );
    });
  };
  const server = createServer(answer);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}/v1`, close: () => server.close() };
}

describe("harness server integration: onboarding default provider", () => {
  const KEY = "sk-onboarding-integration-secret-42";
  const workRoot = mkdtempSync(join(tmpdir(), "harness-onboarding-provider-"));
  const dataRoot = join(workRoot, "data");
  const names = [
    "HARNESS__AUTH__TOKEN",
    "HARNESS__HOME",
    "HARNESS__LLM__PROVIDER",
    "HARNESS__PROVIDERS__ALLOWED_HOSTS",
    "HARNESS__SECRETS__KEY_SECRET",
    "PERSISTENCE__ROOT",
    "PERSISTENCE__ALIAS",
    "PERSISTENCE__ADAPTER",
  ];
  const saved: Record<string, string | undefined> = {};
  let provider: { url: string; close(): void };
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let base = "";
  let logs = "";
  const stdout = process.stdout.write.bind(process.stdout);
  const stderr = process.stderr.write.bind(process.stderr);

  beforeAll(async () => {
    for (const name of names) saved[name] = process.env[name];
    provider = await startProvider();
    delete process.env.HARNESS__AUTH__TOKEN;
    mkdirSync(join(workRoot, "home"), { recursive: true });
    process.env.HARNESS__HOME = join(workRoot, "home");
    process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS = "127.0.0.1";
    process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
    process.env.PERSISTENCE__ROOT = dataRoot;
    process.env.PERSISTENCE__ALIAS = "onboarding-provider";
    process.env.PERSISTENCE__ADAPTER = "fs";
    process.env.HARNESS__LLM__PROVIDER = "mock";
    process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      logs += String(chunk);
      return (stdout as (...args: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof process.stdout.write;
    process.stderr.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      logs += String(chunk);
      return (stderr as (...args: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof process.stderr.write;
    server = await bootHarness({
      persistence: { adapter: "fs", alias: "onboarding-provider", root: dataRoot },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
    });
    base = serverUrl(server);
  });

  afterAll(async () => {
    process.stdout.write = stdout as typeof process.stdout.write;
    process.stderr.write = stderr as typeof process.stderr.write;
    await server?.close();
    resetHarnessProcessState();
    provider?.close();
    await removeDir(workRoot);
    for (const name of names) {
      if (saved[name] === undefined) delete process.env[name];
      else process.env[name] = saved[name];
    }
  });

  it("C45 the key is stored once and a refused provider is not offered", async () => {
    const answers: string[] = [];
    const created = await postJson<{ id: string; enabled: boolean; hasCredential: boolean }>(
      `${base}/providers`,
      {
        label: "Onboarding Test",
        protocol: "openai-completions",
        baseUrl: provider.url,
        models: [
          { id: "bad-model", enabled: true },
          { id: "good-model", enabled: false },
        ],
        enabled: false,
        apiKey: KEY,
        apiKeyOrigin: provider.url,
      }
    );
    answers.push(created.text);
    expect(created.status).toBe(201);
    expect(created.body.enabled).toBe(false);
    expect(created.body.hasCredential).toBe(true);
    const id = created.body.id;

    const refused = await postJson<{ ok: boolean }>(`${base}/providers/${encodeURIComponent(id)}/test-model`, {
      model: "bad-model",
    });
    answers.push(refused.text);
    expect(refused.status).toBe(200);
    expect(refused.body.ok).toBe(false);

    const listed = await request<Array<{ id: string; enabled: boolean }>>(`${base}/providers`);
    answers.push(listed.text);
    expect(listed.status).toBe(200);
    expect(listed.body).toHaveLength(1);
    expect(listed.body[0]).toMatchObject({ id, enabled: false });

    const offered = await request<Array<{ id: string }>>(`${base}/ai/providers`);
    answers.push(offered.text);
    expect(offered.status).toBe(200);
    expect(offered.body.map((entry) => entry.id)).not.toContain(id);

    const changed = await putJson<{ models: Array<{ id: string; enabled?: boolean }> }>(
      `${base}/providers/${encodeURIComponent(id)}`,
      {
        label: "Onboarding Test",
        protocol: "openai-completions",
        baseUrl: provider.url,
        models: [
          { id: "good-model", enabled: true },
          { id: "bad-model", enabled: false },
        ],
      }
    );
    answers.push(changed.text);
    expect(changed.status).toBe(200);

    const good = await postJson<{ ok: boolean }>(`${base}/providers/${encodeURIComponent(id)}/test-model`, {
      model: "good-model",
    });
    answers.push(good.text);
    expect(good.status).toBe(200);
    expect(good.body.ok).toBe(true);

    const on = await putJson(`${base}/providers/${encodeURIComponent(id)}`, { enabled: true });
    answers.push(on.text);
    expect(on.status).toBe(200);

    const fallback = await putJson<{ provider: string; model: string }>(`${base}/providers/default`, {
      provider: id,
      model: "good-model",
    });
    answers.push(fallback.text);
    expect(fallback.status).toBe(200);
    expect(fallback.body).toMatchObject({ provider: id, model: "good-model" });

    const present = await request<Array<{ id: string; models: string[] }>>(`${base}/ai/providers`);
    answers.push(present.text);
    expect(present.body.map((entry) => entry.id)).toContain(id);
    const chosen = present.body.find((entry) => entry.id === id);
    expect(chosen?.models).toEqual(["good-model"]);

    for (const answer of answers) expect(answer).not.toContain(KEY);
    expect(everything(dataRoot)).not.toContain(KEY);
    expect(logs).not.toContain(KEY);
  });
});

describe("harness server integration: the onboarding path across a restart", () => {
  const KEY = "sk-onboarding-path-secret-57";
  const workRoot = mkdtempSync(join(tmpdir(), "harness-onboarding-path-"));
  const workspaceFolder = join(workRoot, "projects", "demo");
  let provider: { url: string; close(): void };

  async function life(phase: string, root: string): Promise<Record<string, any>> {
    const { stdout } = await promisify(execFile)(
      process.execPath,
      [join(__dirname, "onboarding", "path-driver.mjs"), phase, root, workspaceFolder, provider.url, KEY],
      {
        cwd: process.cwd(),
        env: {
          PATH: process.env.PATH,
          HOME: join(root, "home"),
          XDG_CONFIG_HOME: join(root, "home", ".config"),
          APPDATA: join(root, "home", "AppData", "Roaming"),
        },
        encoding: "utf8",
        timeout: 120_000,
      }
    );
    const line = stdout.split("\n").filter((entry) => entry.startsWith("RESULT ")).pop() ?? "";
    return JSON.parse(line.slice(7));
  }

  beforeAll(async () => {
    provider = await startProvider();
  });

  afterAll(async () => {
    provider?.close();
    await removeDir(workRoot);
  });

  it("C57 what the three steps store survives a restart", async () => {
    vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });
    const firstRoot = join(workRoot, "first");
    const path = await life("path", firstRoot);
    expect(path.error).toBeUndefined();
    expect(path.initial).toBe("");
    expect(path.opening).toEqual({ status: 200, value: "providers.onboarding" });
    expect(path.listing).toMatchObject({ status: 200, models: ["good-model", "bad-model"] });
    expect(path.created).toEqual({ status: 201, enabled: false });
    expect(path.asked).toEqual({ status: 200, ok: true });
    expect(path.enabled).toBe(200);
    expect(path.chosen).toEqual({ status: 200, provider: path.providerId, model: "good-model" });
    expect(path.toPlugins).toBe("core.onboarding");
    expect(path.statuses).toBe(200);
    expect(path.ticked.length).toBeGreaterThan(0);
    expect(path.toWorkspace).toBe("workspaces.onboarding");
    expect(path.mode).toBe(200);
    expect(path.workspaceStatus).toBeLessThan(300);
    expect(path.workspaceId.length).toBeGreaterThan(0);
    expect(path.done).toEqual({ status: 200, value: "done" });
    // The order of the routes is the one of the window: progress first, then the provider, the plugins,
    // the workspace and the end.
    expect(path.calls.slice(0, 8)).toEqual([
      "GET /general-settings",
      "PUT /general-settings onboarding",
      "POST /providers/models",
      "POST /providers/test-model",
      "POST /providers",
      "PUT /providers/:id {enabled}",
      "PUT /providers/default provider,model",
      "PUT /general-settings onboarding",
    ]);
    expect(path.calls.slice(-4)).toEqual([
      "PUT /general-settings onboarding",
      "PUT /general-settings sessionPermission",
      "POST /workspaces",
      "PUT /general-settings onboarding",
    ]);

    // After the restart Home opens: the end is stored, the provider is the default and listed, the workspace exists.
    const home = await life("home", firstRoot);
    expect(home.error).toBeUndefined();
    expect(home.onboarding).toBe("done");
    expect(home.default).toMatchObject({ provider: path.providerId, model: "good-model" });
    expect(home.providers).toContain(path.providerId);
    expect(home.workspaces).toContain(path.workspaceId);

    // Closed at step 2: a fresh data folder continues at the stored step after a restart.
    const secondRoot = join(workRoot, "second");
    const step2 = await life("step2", secondRoot);
    expect(step2.error).toBeUndefined();
    expect(step2.initial).toBe("");
    expect(step2.first).toBe(200);
    expect(step2.second).toBe(200);
    const after = await life("step2-after", secondRoot);
    expect(after.error).toBeUndefined();
    expect(after.onboarding).toBe("core.onboarding");
  });
});
