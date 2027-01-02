import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarnessFromLib, libService } from "../../server/terminal-server-support";
import { allPluginDirs, request, serverUrl, type JsonResponse } from "../../server/server-support";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";

export { libService };
export const PROMPT_STUDIO_PLUGIN = "@decaf-ts/harness-prompt-studio";
export const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";
export const TOKEN = "prompt-studio-integration-token";
export const AUTH = { authorization: `Bearer ${TOKEN}` };

export interface TestServer {
  server: HarnessServer;
  baseUrl: string;
  close(): Promise<void>;
}

export function prepareEnv(prefix: string): { root: string; home: string; workspace: string } {
  const root = mkdtempSync(join(tmpdir(), prefix));
  const home = join(root, "home");
  const workspace = join(root, "workspace");
  mkdirSync(home, { recursive: true });
  mkdirSync(workspace, { recursive: true });
  process.env.HARNESS__LLM__PROVIDER = "mock";
  process.env.HARNESS__GUARD = "auto";
  process.env.HARNESS__HOME = home;
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspace;
  process.env.HARNESS__AUTH__TOKEN = TOKEN;
  process.env.HARNESS__PROVIDERS__ALLOWED_HOSTS = "127.0.0.1";
  delete process.env.HARNESS__AI__COST;
  for (const key of Object.keys(process.env)) {
    if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
  }
  return { root, home, workspace };
}

export async function bootPromptStudio(
  options: {
    plugins?: string[];
    persistence?: Record<string, unknown>;
  } = {}
): Promise<TestServer> {
  const server = await bootHarnessFromLib({
    persistence:
      options.persistence ??
      ({ adapter: "ram", alias: `ps-${randomUUID()}` } as any),
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    pluginRoots: [],
    pluginDirs: allPluginDirs(),
    enabledPlugins: [PROMPT_STUDIO_PLUGIN, ...(options.plugins ?? [])],
  });
  return { server, baseUrl: serverUrl(server), close: () => server.close() };
}

export async function api(
  baseUrl: string,
  method: string,
  path: string,
  body?: unknown,
  options: { headers?: Record<string, string>; auth?: boolean } = {}
): Promise<JsonResponse> {
  const headers: Record<string, string> = {
    ...(options.auth === false ? {} : AUTH),
    ...(options.headers ?? {}),
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  return request(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

export async function newProject(
  baseUrl: string,
  name: string,
  key: string
): Promise<string> {
  const created = await api(baseUrl, "POST", "/projects", { name, key });
  if (created.status !== 201) {
    throw new Error(`project create failed: ${created.status} ${created.text}`);
  }
  return created.body.id;
}

export interface PromptFixture {
  id: string;
  variantId: string;
}

export async function createPrompt(
  baseUrl: string,
  projectId = "default",
  name?: string
): Promise<PromptFixture> {
  const created = await api(
    baseUrl,
    "POST",
    `/prompt-studio/projects/${projectId}/prompts`,
    name === undefined ? {} : { name }
  );
  if (created.status !== 201) {
    throw new Error(`prompt create failed: ${created.status} ${created.text}`);
  }
  const user = created.body.messages.find((message: any) => message.role === "user");
  const block = user.blocks[0];
  return { id: created.body.id, variantId: block.activeId };
}

export async function configurePrompt(
  baseUrl: string,
  fixture: PromptFixture,
  text: string,
  extra: Record<string, unknown> = {},
  provider = "mock",
  model = "mock-model"
): Promise<any> {
  const current = await api(baseUrl, "GET", `/prompt-studio/prompts/${fixture.id}`);
  if (current.status !== 200) {
    throw new Error(`prompt read failed: ${current.status} ${current.text}`);
  }
  const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${fixture.id}`, {
    revision: current.body.revision,
    provider,
    model,
    texts: { [fixture.variantId]: text },
    ...extra,
  });
  if (patched.status !== 200) {
    throw new Error(`prompt patch failed: ${patched.status} ${patched.text}`);
  }
  return patched.body;
}

export const CODE_SANDBOX_PLAN_ID = "prompt-studio.code-sandbox";

/**
 * Waits for the Prompt Studio code sandbox package install the host installer started when the
 * plugin registered. The test downloads the pinned tarballs from the npm registry through the
 * real installer; without network the install fails and this throws the install code.
 */
export async function waitCodeSandbox(timeoutMs = 180_000): Promise<void> {
  const installer = await libService<any>("harness-external-installer");
  await waitFor(
    async () => {
      const state = await installer.state(CODE_SANDBOX_PLAN_ID);
      if (state.state === "failed") {
        throw new Error(`the code sandbox install failed: ${state.code ?? "failed"}`);
      }
      return state.state === "ready" ? true : undefined;
    },
    timeoutMs,
    "the code sandbox install"
  );
}

export async function waitCompletion(
  baseUrl: string,
  promptId: string,
  id: string,
  statuses: string[] = ["done", "failed", "cancelled", "interrupted"],
  timeoutMs = 10000
): Promise<any> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const page = await api(
      baseUrl,
      "GET",
      `/prompt-studio/prompts/${promptId}/completions?limit=100`
    );
    const row = page.body?.rows?.find((entry: any) => entry.id === id);
    if (row && statuses.includes(row.status)) return row;
    if (Date.now() >= deadline) {
      throw new Error(
        `Timed out waiting for completion ${id} (last: ${JSON.stringify(row)})`
      );
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export async function waitFor<T>(
  probe: () => T | undefined | null | false | Promise<T | undefined | null | false>,
  timeoutMs = 10000,
  label = "condition"
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value as T;
    if (Date.now() >= deadline) throw new Error(`Timed out waiting for ${label}`);
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

export interface FakeRequest {
  url: string;
  auth: string;
  body: any;
}

export type FakeReply =
  | {
      text?: string;
      model?: string;
      usage?: { inputTokens?: number; outputTokens?: number };
      /** Answer with no usage frame at all (a provider that reports no tokens). */
      noUsage?: true;
      delayMs?: number;
    }
  | { status: number; body: string }
  | { error: string };

export interface FakeLlm {
  url: string;
  requests: FakeRequest[];
  replies: FakeReply[];
  aborted: number;
  active: number;
  maxActive: number;
  resetConcurrency(): void;
  close(): Promise<void>;
}

/** Local OpenAI-compatible provider for the run tests; never reaches the network. */
export async function startFakeLlm(): Promise<FakeLlm> {
  const requests: FakeRequest[] = [];
  const replies: FakeReply[] = [];
  let aborted = 0;
  let active = 0;
  let maxActive = 0;
  const server: Server = createServer(
    (req: IncomingMessage, res: ServerResponse) => {
      let raw = "";
      req.on("data", (chunk) => (raw += chunk));
      req.on("end", () => {
        const body = raw ? JSON.parse(raw) : undefined;
        requests.push({
          url: String(req.url),
          auth: String(req.headers.authorization ?? ""),
          body,
        });
        const isChat = String(req.url).includes("/chat/completions");
        let released = false;
        const release = (): void => {
          if (released) return;
          released = true;
          if (isChat) active -= 1;
        };
        if (isChat) {
          active += 1;
          if (active > maxActive) maxActive = active;
          res.on("finish", release);
          res.on("close", release);
        }
        const reply: FakeReply = replies.shift() ?? { text: "ok" };
        if ("status" in reply) {
          res.writeHead(reply.status, { "content-type": "application/json" });
          res.end(reply.body);
          return;
        }
        const send = (): void => {
          if (res.destroyed) return;
          if ("error" in reply) {
            const frame = `data: ${JSON.stringify({
              error: { message: reply.error },
            })}\n\n`;
            res.writeHead(200, { "content-type": "text/event-stream" });
            res.end(frame);
            return;
          }
          const usage = reply.usage ?? { inputTokens: 100, outputTokens: 10 };
          const frames = [
            `data: ${JSON.stringify({
              ...(reply.model ? { model: reply.model } : {}),
              choices: [{ delta: { content: reply.text ?? "ok" }, finish_reason: "stop" }],
            })}\n\n`,
            ...(reply.noUsage
              ? []
              : [
                  `data: ${JSON.stringify({
                    choices: [],
                    usage: {
                      prompt_tokens: usage.inputTokens ?? 100,
                      completion_tokens: usage.outputTokens ?? 10,
                      total_tokens:
                        (usage.inputTokens ?? 100) + (usage.outputTokens ?? 10),
                    },
                  })}\n\n`,
                ]),
            "data: [DONE]\n\n",
          ];
          res.writeHead(200, { "content-type": "text/event-stream" });
          for (const frame of frames) res.write(frame);
          res.end();
        };
        if ("delayMs" in reply && reply.delayMs) {
          const timer = setTimeout(send, reply.delayMs);
          res.on("close", () => {
            clearTimeout(timer);
            if (!res.writableEnded) aborted += 1;
          });
        } else {
          send();
        }
      });
    }
  );
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address() as { port: number };
  return {
    url: `http://127.0.0.1:${address.port}`,
    requests,
    replies,
    get aborted() {
      return aborted;
    },
    get active() {
      return active;
    },
    get maxActive() {
      return maxActive;
    },
    resetConcurrency() {
      active = 0;
      maxActive = 0;
    },
    close: async () => {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    },
  };
}

/** Creates a dataset under a project and answers its view. */
export async function createDataset(
  baseUrl: string,
  projectId: string,
  body: unknown = {}
): Promise<any> {
  const created = await api(
    baseUrl,
    "POST",
    `/prompt-studio/projects/${projectId}/datasets`,
    body
  );
  if (created.status !== 201) {
    throw new Error(`dataset create failed: ${created.status} ${created.text}`);
  }
  return created.body;
}

/** Adds an item to a dataset and answers its view. */
export async function addDatasetItem(
  baseUrl: string,
  datasetId: string,
  body: unknown = {}
): Promise<any> {
  const created = await api(baseUrl, "POST", `/prompt-studio/datasets/${datasetId}/items`, body);
  if (created.status !== 201) {
    throw new Error(`item create failed: ${created.status} ${created.text}`);
  }
  return created.body;
}

/** Reads a dataset view. */
export async function readDataset(baseUrl: string, id: string): Promise<any> {
  const response = await api(baseUrl, "GET", `/prompt-studio/datasets/${id}`);
  if (response.status !== 200) {
    throw new Error(`dataset read failed: ${response.status} ${response.text}`);
  }
  return response.body;
}

/** Reads a prompt view. */
export async function readPrompt(baseUrl: string, id: string): Promise<any> {
  const response = await api(baseUrl, "GET", `/prompt-studio/prompts/${id}`);
  if (response.status !== 200) {
    throw new Error(`prompt read failed: ${response.status} ${response.text}`);
  }
  return response.body;
}

/** PATCHes a prompt with its current revision (and optional extra body). */
export async function patchPromptBody(
  baseUrl: string,
  id: string,
  body: Record<string, unknown>
): Promise<any> {
  const current = await readPrompt(baseUrl, id);
  const patched = await api(baseUrl, "PATCH", `/prompt-studio/prompts/${id}`, {
    revision: current.revision,
    ...body,
  });
  if (patched.status !== 200) {
    throw new Error(`prompt patch failed: ${patched.status} ${patched.text}`);
  }
  return patched.body;
}

/**
 * Creates a prompt with a system message (empty) and a user message holding a text block plus a
 * data block over the dataset. Answers the prompt fixture, the text variant id and the data block.
 */
export async function promptWithDataBlock(
  baseUrl: string,
  projectId: string,
  datasetId: string,
  items: Array<{ id: string }>,
  options: {
    provider?: string;
    model?: string;
    text?: string;
    activeId?: string;
    name?: string;
    textBlocks?: Array<{ id: string; activeId: string; variants: Array<{ id: string; name?: string }> }>;
  } = {}
): Promise<{ id: string; dataBlockId: string; textVariantId: string }> {
  const fixture = await createPrompt(
    baseUrl,
    projectId,
    options.name ?? `Prompt ${Math.random().toString(36).slice(2, 8)}`
  );
  const textVariantId = fixture.variantId;
  const texts: Record<string, string> = { [textVariantId]: options.text ?? "Hello" };
  const extraBlocks = (options.textBlocks ?? []).map((block) => {
    for (const variant of block.variants) texts[variant.id] = texts[variant.id] ?? "";
    return {
      id: block.id,
      kind: "text" as const,
      muted: false,
      activeId: block.activeId,
      variants: block.variants,
    };
  });
  await patchPromptBody(baseUrl, fixture.id, {
    provider: options.provider ?? "mock",
    model: options.model ?? "mock-model",
    messages: [
      { role: "system", blocks: [] },
      {
        role: "user",
        blocks: [
          ...extraBlocks,
          {
            id: "text-block",
            kind: "text",
            muted: false,
            activeId: textVariantId,
            variants: [{ id: textVariantId }],
          },
          {
            id: "data-block",
            kind: "data",
            datasetId,
            muted: false,
            activeId: options.activeId ?? items[0]?.id ?? "item-missing",
            variants: [],
          },
        ],
      },
    ],
    texts,
  });
  return { id: fixture.id, dataBlockId: "data-block", textVariantId };
}
