import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import { postJson, serverUrl } from "../../server/server-support";
import {
  bootHarnessFromLib,
  libService,
} from "../../server/terminal-server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const repoRoot = process.cwd();
let persistenceRoot = "";
let workspaceRoot = "";
let harnessHome = "";
const alias = `auto-resume-loop-${randomUUID()}`;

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
// The settled-process policy would auto-resume, but the previous process in
// this scenario never settles, so crash-loop protection must select
// `unsettledPolicy` (ask) instead of spending a model turn.
process.env.SESSION_AUTO_RESUME__POLICY = "resume";
process.env.SESSION_AUTO_RESUME__UNSETTLED_POLICY = "ask";
process.env.SESSION_AUTO_RESUME__SETTLE_MS = "60000";
process.env.HARNESS__GUARD = "auto";
delete process.env.HARNESS__AUTH__TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 300000, hookTimeout: 300000 });

const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";
const AUTO_RESUME_PLUGIN = "@decaf-ts/harness-session-auto-resume";
const CONTINUATION_SOURCE = "session-auto-resume";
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
}

interface LiveSessionLog {
  createSession(input?: Record<string, any>): Promise<LiveSession>;
  append(
    sessionId: string,
    type: string,
    payload?: Record<string, any>
  ): Promise<LiveSessionEvent>;
  history(sessionId: string): Promise<LiveSessionEvent[]>;
}

interface AutoResumeItem {
  sessionId: string;
  status: string;
}

interface AutoResumeView {
  previousRun: string;
  policy: string;
  unsettledPolicy: string;
  items: AutoResumeItem[];
}

interface AutoResumeServiceLike {
  view(): AutoResumeView;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(
  probe: () => Promise<T> | T,
  predicate: (value: T) => boolean,
  timeoutMs = 120000,
  intervalMs = 100
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (predicate(value)) return value;
    if (Date.now() > deadline) {
      throw new Error(`waitFor timed out after ${timeoutMs}ms`);
    }
    await delay(intervalMs);
  }
}

async function boot(): Promise<HarnessServer> {
  return bootHarnessFromLib({
    persistence: { adapter: "fs", root: persistenceRoot, alias },
    port: 0,
    host: "127.0.0.1",
    profile: "base",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
    enabledPlugins: [PROVIDERS_PLUGIN, AUTO_RESUME_PLUGIN],
  });
}

function continuationMessages(
  events: ReadonlyArray<LiveSessionEvent>
): LiveSessionEvent[] {
  return events.filter(
    (event) =>
      event.type === "user/message" &&
      event.payload?.source?.kind === CONTINUATION_SOURCE
  );
}

liveDescribe(
  "P1-3 auto-resume crash-loop protection live DeepSeek (.apiKey + .provider present)",
  () => {
    beforeAll(() => {
      // Owned, labeled temp resources: created here so a skipped live suite
      // leaves nothing behind, and removed in afterAll.
      persistenceRoot = mkdtempSync(
        join(tmpdir(), "harness-auto-resume-loop-data-")
      );
      workspaceRoot = mkdtempSync(
        join(tmpdir(), "harness-auto-resume-loop-ws-")
      );
      harnessHome = mkdtempSync(
        join(tmpdir(), "harness-auto-resume-loop-home-")
      );
      process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
      process.env.HARNESS__HOME = harnessHome;
    });

    afterAll(() => {
      if (persistenceRoot) {
        rmSync(persistenceRoot, { recursive: true, force: true });
      }
      if (workspaceRoot) {
        rmSync(workspaceRoot, { recursive: true, force: true });
      }
      if (harnessHome) {
        rmSync(harnessHome, { recursive: true, force: true });
      }
    });

    it("applies unsettledPolicy instead of auto-resuming a crash loop, then resumes once on a user decision", async () => {
      let sessionId = "";
      let crashedHistory!: LiveSessionEvent[];

      // Boot 1: leave an open turn and stop before the process can settle, as a
      // crash loop does.
      const first = await boot();
      try {
        const sessions =
          await libService<LiveSessionLog>("harness-sessions");
        const session = await sessions.createSession({
          title: "P1-3 auto-resume crash loop live",
          model: liveModel,
        });
        sessionId = session.sessionId;
        await sessions.append(sessionId, "turn/start", {
          turnId: "crashed-turn",
          sessionId,
          model: liveModel,
        });
        await sessions.append(sessionId, "user/message", {
          id: "crashed-user",
          role: "user",
          content: "Reply with the single word READY.",
        });
        crashedHistory = await sessions.history(sessionId);
      } finally {
        await first.close();
      }

      // Boot 2: the previous run was unsettled, so the plugin asks instead of
      // invoking the model, and the session is left untouched.
      const second = await boot();
      const baseUrl = serverUrl(second);
      try {
        const service = await libService<AutoResumeServiceLike>(
          "harness-session-auto-resume"
        );
        await waitFor(
          () => service.view(),
          (view) =>
            view.previousRun === "unsettled" &&
            view.items.some(
              (item) =>
                item.sessionId === sessionId &&
                item.status === "awaiting-decision"
            )
        );

        const view = service.view();
        expect(view.policy).toBe("resume");
        expect(view.unsettledPolicy).toBe("ask");

        const sessions =
          await libService<LiveSessionLog>("harness-sessions");
        expect(await sessions.history(sessionId)).toHaveLength(
          crashedHistory.length
        );
        expect(continuationMessages(crashedHistory)).toHaveLength(0);

        // The user explicitly resumes: exactly one real continuation turn.
        const decided = await postJson<AutoResumeView>(
          `${baseUrl}/session-auto-resume/decide`,
          { resume: [sessionId] }
        );
        expect(decided.status).toBe(201);
        await waitFor(
          () => service.view(),
          (current) =>
            current.items.some(
              (item) =>
                item.sessionId === sessionId && item.status === "resumed"
            )
        );

        const resumed = await sessions.history(sessionId);
        expect(JSON.stringify(resumed)).not.toContain(liveApiKey);
        expect(continuationMessages(resumed)).toHaveLength(1);
        expect(
          resumed.filter((event) => event.type === "assistant/message").length
        ).toBeGreaterThanOrEqual(1);
        expect(
          resumed.filter((event) => event.type === "turn/start")
        ).toHaveLength(2);
        expect(
          resumed.filter((event) => event.type === "turn/end")
        ).toHaveLength(1);
      } finally {
        await second.close();
      }
    });
  }
);
