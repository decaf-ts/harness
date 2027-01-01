import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  bootHarness,
  openSseStream,
  postJson,
  request,
  serverUrl,
  waitForSseFrame,
  type SseFrame,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { MockInstance } from "vitest";

const repoRoot = process.cwd();

function readOptional(path: string): string {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
}

// The key is read once and only ever written into the process environment; no
// assertion or report echoes it.
const liveApiKey = readOptional(join(repoRoot, ".apiKey"));
const liveBaseUrl = readOptional(join(repoRoot, ".provider"));
const liveModel = process.env.HARNESS_LIVE_MODEL?.trim() || "DeepSeek-V4.1-Flash";
const hasLiveCredentials = liveApiKey.length > 0 && liveBaseUrl.length > 0;

if (hasLiveCredentials) {
  process.env.HARNESS__LLM__PROVIDER = "deepseek";
  process.env.HARNESS__LLM__BASE_URL = liveBaseUrl;
  process.env.HARNESS__LLM__API_KEY = liveApiKey;
  process.env.HARNESS__LLM__MODEL = liveModel;
}
process.env.HARNESS__GUARD = "auto";

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";
const liveDescribe = hasLiveCredentials ? describe : describe.skip;

const LIVE_DOCUMENT = {
  nodes: [
    { id: "trigger", kind: "trigger" },
    {
      id: "llm",
      kind: "llm",
      prompt: "Reply with the single word PONG.",
      provider: "deepseek",
      model: liveModel,
    },
    { id: "notify", kind: "notify", message: "{{last}}" },
  ],
  edges: [
    { from: "trigger", to: "llm" },
    { from: "llm", to: "notify" },
  ],
  entry: "trigger",
};

interface RunEventFrame {
  runId: string;
  seq: number;
  type: string;
  blockId?: string;
  status?: string;
  payload: Record<string, any>;
}

function eventsFromFrames(frames: SseFrame[]): RunEventFrame[] {
  return frames
    .map((frame) => frame.data as RunEventFrame | undefined)
    .filter(
      (event): event is RunEventFrame =>
        Boolean(event) &&
        typeof event!.seq === "number" &&
        typeof event!.type === "string"
    );
}

liveDescribe(
  "SAA-3643 workflow live DeepSeek smoke (.apiKey + .provider present)",
  () => {
    let server: HarnessServer;
    let baseUrl = "";
    let fetchSpy: MockInstance | undefined;
    let providerCalls: string[] = [];
    let workspaceRoot = "";
    let harnessHome = "";

    beforeAll(async () => {
      // Owned, labeled temp resources: created here so a skipped live suite
      // leaves nothing behind, and removed in afterAll.
      workspaceRoot = mkdtempSync(join(tmpdir(), "harness-saa-3643-live-ws-"));
      harnessHome = mkdtempSync(join(tmpdir(), "harness-saa-3643-live-home-"));
      process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
      process.env.HARNESS__HOME = harnessHome;
      server = await bootHarness({
        persistence: {
          adapter: "ram",
          alias: `workflow-run-live-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "web",
        patchPath: false,
        pluginRoots: [],
        enabledPlugins: [PROVIDERS_PLUGIN],
      });
      baseUrl = serverUrl(server);
      const realFetch = globalThis.fetch.bind(globalThis);
      providerCalls = [];
      // Counting spy on the provider transport: calls the real request unchanged.
      fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input, init) => {
        providerCalls.push(
          typeof input === "string"
            ? input
            : input instanceof URL
              ? input.href
              : input.url
        );
        return realFetch(input, init);
      });
    });

    afterAll(async () => {
      fetchSpy?.mockRestore();
      await server?.close();
      if (workspaceRoot) rmSync(workspaceRoot, { recursive: true, force: true });
      if (harnessHome) rmSync(harnessHome, { recursive: true, force: true });
    });

    it("executes one real llm block end-to-end, streams chunks and a succeeded terminal, with one call", async () => {
      const created = await postJson<{ id: string }>(`${baseUrl}/workflows`, {
        name: "SAA-3643 live smoke",
        document: LIVE_DOCUMENT,
      });
      expect(created.status).toBe(201);
      const workflowId = created.body.id;

      const run = await postJson<{ id: string; status: string }>(
        `${baseUrl}/workflows/${workflowId}/run`,
        { input: "ping", wait: false }
      );
      expect(run.status).toBe(201);
      expect(run.body.status).toBe("running");
      const runId = run.body.id;

      const stream = await openSseStream(
        `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/stream`
      );
      try {
        const end = await waitForSseFrame(
          stream.frames,
          (frame) => frame.event === "workflow/run-end",
          150000
        );
        expect(end.data?.status).toBe("succeeded");

        const streamed = eventsFromFrames(stream.frames);
        expect(streamed[0]?.type).toBe("workflow/run-start");
        expect(streamed[streamed.length - 1]?.type).toBe("workflow/run-end");

        const chunks = streamed.filter(
          (event) =>
            event.type === "workflow/chunk" &&
            event.blockId === "llm" &&
            typeof event.payload?.text === "string" &&
            event.payload.text.length > 0
        );
        expect(chunks.length).toBeGreaterThanOrEqual(1);

        const persisted = await request<RunEventFrame[]>(
          `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}/events`
        );
        expect(persisted.status).toBe(200);
        expect(
          persisted.body.filter((event) => event.type === "workflow/chunk").length
        ).toBeGreaterThanOrEqual(1);
        expect(
          persisted.body.find((event) => event.type === "workflow/run-end")
            ?.status
        ).toBe("succeeded");

        const view = await request<Record<string, any>>(
          `${baseUrl}/workflows/runs/${encodeURIComponent(runId)}`
        );
        expect(view.status).toBe(200);
        expect(view.body.status).toBe("succeeded");
        expect(JSON.stringify(view.body)).not.toContain(liveApiKey);

        expect(
          providerCalls.filter(
            (url) =>
              url.startsWith(liveBaseUrl) && url.endsWith("/chat/completions")
          )
        ).toHaveLength(1);
      } finally {
        await stream.close();
      }
    });
  }
);
