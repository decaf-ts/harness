import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  assistantText,
  postJson,
  serverUrl,
} from "../../server/server-support";
import {
  bootHarnessFromLib,
  libService,
} from "../../server/terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const repoRoot = process.cwd();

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
const liveModel =
  process.env.HARNESS_LIVE_MODEL?.trim() || "DeepSeek-V4.1-Flash";
const hasLiveCredentials = liveApiKey.length > 0 && liveBaseUrl.length > 0;

if (hasLiveCredentials) {
  process.env.HARNESS__LLM__PROVIDER = "deepseek";
  process.env.HARNESS__LLM__BASE_URL = liveBaseUrl;
  process.env.HARNESS__LLM__API_KEY = liveApiKey;
  process.env.HARNESS__LLM__MODEL = liveModel;
}
process.env.HARNESS__GUARD = "auto";
delete process.env.HARNESS__AUTH__TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";
const REWIND_PLUGIN = "@decaf-ts/harness-rewind";
const liveDescribe = hasLiveCredentials ? describe : describe.skip;

interface LiveSessionEvent {
  id: string;
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
  ts: number;
}

interface LiveSession {
  sessionId: string;
  title: string;
  model: string;
  status: string;
  parentSessionId?: string;
  origin?: string;
  inheritedEventCount?: number;
}

interface LiveSessionLog {
  history(sessionId: string): Promise<LiveSessionEvent[]>;
  getSession(sessionId: string): Promise<LiveSession>;
}

interface LiveSessionsApi {
  whenIdle(sessionId: string): Promise<void>;
  failureOf(sessionId: string): string | undefined;
}

interface RewindResult {
  newSessionId: string;
  sourceArchived: boolean;
}

function userText(event: LiveSessionEvent): string | undefined {
  if (event.type !== "user/message") return undefined;
  const content = event.payload?.content;
  return typeof content === "string" ? content : undefined;
}

function assistantContent(event: LiveSessionEvent): string {
  if (event.type !== "assistant/message") return "";
  return assistantText(event.payload).trim();
}

liveDescribe(
  "P1-2 rewind continuation live DeepSeek (.apiKey + .provider present)",
  () => {
    let server: HarnessServer;
    let baseUrl = "";
    let workspaceRoot = "";
    let harnessHome = "";

    beforeAll(async () => {
      // Owned, labeled temp resources: created here so a skipped live suite
      // leaves nothing behind, and removed in afterAll.
      workspaceRoot = mkdtempSync(join(tmpdir(), "harness-rewind-live-ws-"));
      harnessHome = mkdtempSync(join(tmpdir(), "harness-rewind-live-home-"));
      process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
      process.env.HARNESS__HOME = harnessHome;
      server = await bootHarnessFromLib({
        persistence: {
          adapter: "ram",
          alias: `rewind-continuation-live-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [join(process.cwd(), "node_modules")],
        enabledPlugins: [PROVIDERS_PLUGIN, REWIND_PLUGIN],
      });
      baseUrl = serverUrl(server);
    });

    afterAll(async () => {
      await server?.close();
      rmSync(workspaceRoot, { recursive: true, force: true });
      rmSync(harnessHome, { recursive: true, force: true });
    });

    it("rewinds a real two-turn session and completes a new turn on the rewound branch", async () => {
      const sessions = await libService<LiveSessionLog>("harness-sessions");
      const api = await libService<LiveSessionsApi>("harness-session-api");

      const created = await postJson<LiveSession>(`${baseUrl}/sessions`, {
        title: "P1-2 rewind live",
        model: liveModel,
      });
      expect(created.status).toBe(201);
      const sourceId = created.body.sessionId;
      const sendUrl = `${baseUrl}/sessions/${encodeURIComponent(sourceId)}/messages`;

      const first = await postJson(sendUrl, {
        content: "Reply with the single word ALPHA.",
      });
      expect(first.status).toBe(201);
      await api.whenIdle(sourceId);
      expect(api.failureOf(sourceId)).toBeUndefined();

      const second = await postJson(sendUrl, {
        content: "Reply with the single word BETA.",
      });
      expect(second.status).toBe(201);
      await api.whenIdle(sourceId);
      expect(api.failureOf(sourceId)).toBeUndefined();

      const sourceBefore = await sessions.history(sourceId);
      expect(JSON.stringify(sourceBefore)).not.toContain(liveApiKey);
      const alpha = sourceBefore.find(
        (event) => userText(event) === "Reply with the single word ALPHA."
      );
      const beta = sourceBefore.find(
        (event) => userText(event) === "Reply with the single word BETA."
      );
      expect(alpha).toBeDefined();
      expect(beta).toBeDefined();
      expect(typeof beta!.payload.id).toBe("string");
      expect(
        sourceBefore.filter((event) => assistantContent(event).length > 0).length
      ).toBeGreaterThanOrEqual(2);

      const rewound = await postJson<RewindResult>(
        `${baseUrl}/sessions/${encodeURIComponent(sourceId)}/rewind`,
        { retractedUserMessageId: beta!.payload.id }
      );
      expect(rewound.status).toBe(200);
      expect(rewound.body.sourceArchived).toBe(true);
      const childId = rewound.body.newSessionId;
      expect(childId).not.toBe(sourceId);

      const child = await sessions.getSession(childId);
      expect(child.parentSessionId).toBe(sourceId);
      expect(child.origin).toBe("rewind");
      expect(child.status).toBe("active");
      expect(child.model).toBe(liveModel);

      const childBefore = await sessions.history(childId);
      expect(JSON.stringify(childBefore)).not.toContain(liveApiKey);
      const seed = childBefore.find(
        (event) => event.type === "session/end-seed"
      );
      expect(seed).toBeDefined();
      expect(seed!.seq).toBe(child.inheritedEventCount);
      expect(
        childBefore.filter(
          (event) => userText(event) === "Reply with the single word ALPHA."
        ).length
      ).toBe(1);
      expect(
        childBefore.some(
          (event) => userText(event) === "Reply with the single word BETA."
        )
      ).toBe(false);

      const childSendUrl = `${baseUrl}/sessions/${encodeURIComponent(childId)}/messages`;
      const continued = await postJson(childSendUrl, {
        content: "Reply with the single word GAMMA.",
      });
      expect(continued.status).toBe(201);
      await api.whenIdle(childId);
      expect(api.failureOf(childId)).toBeUndefined();

      const childAfter = await sessions.history(childId);
      expect(JSON.stringify(childAfter)).not.toContain(liveApiKey);
      expect(childAfter.length).toBeGreaterThan(childBefore.length);
      const seedSeq = seed!.seq;
      const gamma = childAfter.find(
        (event) =>
          userText(event) === "Reply with the single word GAMMA." &&
          event.seq > seedSeq
      );
      expect(gamma).toBeDefined();
      expect(gamma!.seq).toBeGreaterThan(seedSeq);

      const liveReplies = childAfter.filter(
        (event) => event.seq > seedSeq && assistantContent(event).length > 0
      );
      expect(liveReplies.length).toBeGreaterThanOrEqual(1);
      expect(
        childAfter.some(
          (event) => event.seq > seedSeq && event.type === "turn/end"
        )
      ).toBe(true);

      // The rewound branch must not replay the retracted turn's user message.
      expect(
        childAfter.some(
          (event) => userText(event) === "Reply with the single word BETA."
        )
      ).toBe(false);

      // The source is archived but its retracted history stays readable.
      const sourceAfter = await sessions.getSession(sourceId);
      expect(sourceAfter.status).toBe("archived");
      const reread = await sessions.history(sourceId);
      expect(
        reread.some(
          (event) => userText(event) === "Reply with the single word BETA."
        )
      ).toBe(true);
    });
  }
);
