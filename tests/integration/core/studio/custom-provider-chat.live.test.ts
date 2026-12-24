import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { HarnessServer } from "../../../../src/backend/server/bootstrap";
import {
  assistantText,
  postJson,
  request,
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
// test, assertion message, or report echoes it. The custom-provider flow reads
// it through an organization-scoped credential binding, never a raw value.
const liveApiKey = readOptional(join(repoRoot, ".apiKey"));
const liveBaseUrl = readOptional(join(repoRoot, ".provider"));
const liveModel =
  process.env.HARNESS_LIVE_MODEL?.trim() || "DeepSeek-V4.1-Flash";
const hasLiveCredentials = liveApiKey.length > 0 && liveBaseUrl.length > 0;

const CREDENTIAL_KEY = "HARNESS_LIVE_CUSTOM_PROVIDER_KEY";
const PROVIDER_ID = "live-custom";
const PROVIDER_BASE_URL = liveBaseUrl;

if (hasLiveCredentials) {
  process.env.HARNESS__LLM__PROVIDER = "deepseek";
  process.env.HARNESS__LLM__BASE_URL = liveBaseUrl;
  process.env.HARNESS__LLM__API_KEY = liveApiKey;
  process.env.HARNESS__LLM__MODEL = liveModel;
  process.env[CREDENTIAL_KEY] = liveApiKey;
  process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS = CREDENTIAL_KEY;
}
process.env.HARNESS__GUARD = "auto";
delete process.env.HARNESS__AUTH__TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

const PROVIDERS_PLUGIN = "@decaf-ts/harness-providers";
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

interface LiveSessionsApi {
  whenIdle(sessionId: string): Promise<void>;
  failureOf(sessionId: string): string | undefined;
}

interface ProviderSettingsView {
  id: string;
  label: string;
  baseUrl: string;
  models: string[];
  defaultModel: string;
  enabled: boolean;
  credentialRef?: string;
  hasCredential: boolean;
}

interface LlmSelectorLike {
  selectProvider(
    providerId: string,
    options?: { model?: string }
  ): Promise<Record<string, any>>;
}

function assistantContent(event: LiveSessionEvent): string {
  if (event.type !== "assistant/message") return "";
  return assistantText(event.payload).trim();
}

liveDescribe(
  "P1-4 custom-provider chat live DeepSeek (.apiKey + .provider present)",
  () => {
    let server: HarnessServer;
    let baseUrl = "";
    let workspaceRoot = "";
    let harnessHome = "";

    beforeAll(async () => {
      // Owned, labeled temp resources: created here so a skipped live suite
      // leaves nothing behind, and removed in afterAll.
      workspaceRoot = mkdtempSync(
        join(tmpdir(), "harness-provider-chat-live-ws-")
      );
      harnessHome = mkdtempSync(
        join(tmpdir(), "harness-provider-chat-live-home-")
      );
      process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
      process.env.HARNESS__HOME = harnessHome;
      server = await bootHarnessFromLib({
        persistence: {
          adapter: "ram",
          alias: `provider-chat-live-${randomUUID()}`,
        },
        port: 0,
        host: "127.0.0.1",
        profile: "base",
        patchPath: false,
        pluginRoots: [join(process.cwd(), "node_modules")],
        enabledPlugins: [PROVIDERS_PLUGIN],
      });
      baseUrl = serverUrl(server);
    });

    afterAll(async () => {
      await server?.close();
      rmSync(workspaceRoot, { recursive: true, force: true });
      rmSync(harnessHome, { recursive: true, force: true });
      delete process.env[CREDENTIAL_KEY];
      delete process.env.HARNESS__PROVIDERS__ENV_CREDENTIALS;
    });

    it("drives a real chat turn through a user-managed provider whose credential resolves from a scoped secret", async () => {
      const sessionsUrl = `${baseUrl}/sessions`;

      // A scoped (organization) credential binding points at an allowlisted
      // environment secret; the provider row stores only its reference token.
      const binding = await postJson(`${baseUrl}/credentials`, {
        key: CREDENTIAL_KEY,
        secretRef: `secretRef:${CREDENTIAL_KEY}`,
        provider: PROVIDER_ID,
        description: "Live custom-provider chat credential",
      });
      expect(binding.status).toBe(201);
      expect(JSON.stringify(binding.body)).not.toContain(liveApiKey);

      const createdProvider = await postJson<ProviderSettingsView>(
        `${baseUrl}/providers`,
        {
          id: PROVIDER_ID,
          label: "Live custom provider",
          baseUrl: PROVIDER_BASE_URL,
          models: [liveModel],
          defaultModel: liveModel,
          enabled: true,
          credentialRef: `\${credential:${CREDENTIAL_KEY}}`,
        }
      );
      expect(createdProvider.status).toBe(201);
      const provider = createdProvider.body;
      expect(provider.id).toBe(PROVIDER_ID);
      expect(provider.hasCredential).toBe(true);
      expect(provider.credentialRef).toBe(`\${credential:${CREDENTIAL_KEY}}`);
      expect(JSON.stringify(provider)).not.toContain(liveApiKey);

      const listed = await request<ProviderSettingsView[]>(
        `${baseUrl}/providers`
      );
      expect(listed.status).toBe(200);
      expect(listed.body.some((entry) => entry.id === PROVIDER_ID)).toBe(true);
      expect(JSON.stringify(listed.body)).not.toContain(liveApiKey);

      const llm = await libService<LlmSelectorLike>("harness-llm");
      await llm.selectProvider(PROVIDER_ID, { model: liveModel });

      const createdSession = await postJson<LiveSession>(sessionsUrl, {
        title: "P1-4 custom provider chat live",
        model: liveModel,
      });
      expect(createdSession.status).toBe(201);
      const sessionId = createdSession.body.sessionId;

      const api = await libService<LiveSessionsApi>("harness-session-api");
      const sent = await postJson(
        `${sessionsUrl}/${encodeURIComponent(sessionId)}/messages`,
        { content: "Reply with the single word DELTA." }
      );
      expect(sent.status).toBe(201);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();

      const events = await request<LiveSessionEvent[]>(
        `${sessionsUrl}/${encodeURIComponent(sessionId)}/events`
      );
      expect(events.status).toBe(200);
      const replies = events.body
        .filter((event) => event.type === "assistant/message")
        .map(assistantContent)
        .filter((text) => text.length > 0);
      expect(replies.length).toBeGreaterThanOrEqual(1);
      expect(events.body.some((event) => event.type === "turn/end")).toBe(
        true
      );

      const transcript = JSON.stringify(events.body);
      expect(transcript).not.toContain(liveApiKey);

      const sessionView = await request<LiveSession>(
        `${sessionsUrl}/${encodeURIComponent(sessionId)}`
      );
      expect(sessionView.status).toBe(200);
      expect(JSON.stringify(sessionView.body)).not.toContain(liveApiKey);
    });
  }
);
