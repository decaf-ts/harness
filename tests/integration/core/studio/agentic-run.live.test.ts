import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgenticRunView } from "../../../../src/backend/core/agentic/types";
import type { AgentProfileView } from "../../../../src/backend/core/studio/types";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  assistantText,
  bootHarness,
  postJson,
  request,
  serverUrl,
} from "../../server/server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const repoRoot = process.cwd();
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agentic-live-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agentic-live-home-"));

function readOptional(path: string): string {
  try {
    return readFileSync(path, "utf8").trim();
  } catch {
    return "";
  }
}

// The key is read once and only ever written into the process environment; no
// test, assertion message, or report echoes it.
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
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 180000, hookTimeout: 180000 });

type SessionEventLike = {
  type: string;
  payload: Record<string, any>;
};

const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";
const liveDescribe = hasLiveCredentials ? describe : describe.skip;

liveDescribe(
  "agentic Studio run live DeepSeek smoke (.apiKey + .provider present)",
  () => {
    let server: HarnessServer;
    let baseUrl = "";

    async function createProfile(
      body: Record<string, any>
    ): Promise<AgentProfileView> {
      const response = await postJson<AgentProfileView>(
        `${baseUrl}/agents`,
        body
      );
      expect(response.status).toBe(201);
      return response.body;
    }

    async function readEvents(sessionId: string): Promise<SessionEventLike[]> {
      const response = await request<SessionEventLike[]>(
        `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
      );
      expect(response.status).toBe(200);
      return response.body;
    }

    beforeAll(async () => {
      server = await bootHarness({
        persistence: {
          adapter: "ram",
          alias: `agentic-run-live-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [],
        enabledPlugins: [PROVIDERS_PLUGIN],
      });
      baseUrl = serverUrl(server);
    });

    afterAll(async () => {
      await server?.close();
    });

    it("runs a real root -> child delegation with a persisted transcript", async () => {
      const child = await createProfile({
        name: "Live child",
        persona:
          "You are a concise status reporter. Reply in one short sentence.",
        model: liveModel,
        provider: "deepseek",
        tools: [],
      });
      const root = await createProfile({
        name: "Live root",
        persona:
          "You are an orchestrator. You MUST call the delegate tool exactly once before answering. Never answer without delegating.",
        model: liveModel,
        provider: "deepseek",
        tools: [],
        settings: { delegates: [child.id] },
      });

      const response = await postJson<AgenticRunView>(
        `${baseUrl}/agents/runs`,
        {
          rootAgentId: root.id,
          prompt:
            "Use the delegate tool to ask the child agent to reply with the single word ALPHA, then reply with the child's answer.",
          label: "live-smoke",
          wait: true,
          budget: {
            maxDepth: 1,
            maxChildren: 2,
            maxSteps: 3,
            maxTokens: 32000,
            maxOutputTokensPerCall: 1024,
          },
        }
      );

      expect(response.status).toBe(201);
      const view = response.body;
      expect(view.status).toBe("done");
      expect(view.error).toBeUndefined();
      expect(view.sessions.length).toBeGreaterThanOrEqual(2);
      expect(JSON.stringify(view)).not.toContain(liveApiKey);

      const childSession = view.sessions.find(
        (session) => session.agentId === child.id && session.depth === 1
      );
      expect(childSession).toBeDefined();
      expect(childSession!.parentSessionId).toBe(view.rootSessionId);

      const fetched = await request<AgenticRunView>(
        `${baseUrl}/agents/runs/${encodeURIComponent(view.runId)}`
      );
      expect(fetched.status).toBe(200);
      expect(fetched.body.status).toBe("done");
      expect(fetched.body.sessions.length).toBeGreaterThanOrEqual(2);

      const rootEvents = await readEvents(view.rootSessionId);
      const delegation = rootEvents.find(
        (event) => event.type === "agentic/delegate"
      );
      expect(delegation).toBeDefined();
      expect(delegation!.payload?.agentId).toBe(child.id);
      expect(delegation!.payload?.childSessionId).toBe(childSession!.sessionId);
      const runEnd = rootEvents.find(
        (event) => event.type === "agentic/run-end"
      );
      expect(runEnd?.payload?.status).toBe("done");

      const childEvents = await readEvents(childSession!.sessionId);
      const childAssistant = childEvents
        .filter((event) => event.type === "assistant/message")
        .map((event) => assistantText(event.payload))
        .join("\n")
        .trim();
      expect(childAssistant.length).toBeGreaterThan(0);
    });
  }
);
