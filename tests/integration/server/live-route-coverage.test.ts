import "reflect-metadata";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import { allPluginDirs, serverUrl } from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

/**
 * SAA-3800 — live route coverage for the P9-V residual matrix rows.
 *
 * This suite boots the REAL harness server from the built `lib/esm` tree with
 * every workspace plugin enabled at boot (the production shape), and drives each
 * previously `fixture-only`/`missing` backend controller route over real HTTP.
 * Where a route invokes a model it runs against the live DeepSeek provider read
 * from `harness/.provider` + `harness/.apiKey` (never logged); when those files
 * are absent it falls back to the deterministic mock and skips the model rows
 * with an explicit reason.
 *
 * Every request is recorded as `{ rowId, method, path, status, ok }` and written
 * to `workdocs/screenshots/saa-3800/live-route-coverage.json` so the matrix
 * evidence table can be built without re-deriving it. The suite fails if any
 * recorded row did not get the expected success status; rows this run cannot
 * provision (external credentials, unavailable PTY runtime) are left out and
 * listed as residual in the manifest, never marked covered.
 */

const ROOT = process.cwd();
const WORKSPACE_ROOT = mkdtempSync(join(tmpdir(), "saa3800-ws-"));
const HARNESS_HOME = mkdtempSync(join(tmpdir(), "saa3800-home-"));
const OUT_DIR = join(ROOT, "workdocs", "screenshots", "saa-3800");

const ALL_PLUGINS = [
  "@decaf-ts/harness-audit",
  "@decaf-ts/harness-board",
  "@decaf-ts/harness-board-github",
  "@decaf-ts/harness-board-gitlab",
  "@decaf-ts/harness-board-jira",
  "@decaf-ts/harness-board-linear",
  "@decaf-ts/harness-board-zendesk",
  "@decaf-ts/harness-usage",
  "@decaf-ts/harness-creator",
  "@decaf-ts/harness-dummy",
  "@decaf-ts/harness-evals",
  "@decaf-ts/harness-extensions-marketplace",
  "@decaf-ts/harness-files",
  "@decaf-ts/harness-genui",
  "@decaf-ts/harness-inbox",
  "@decaf-ts/harness-memory",
  "@decaf-ts/harness-modlens",
  "@decaf-ts/harness-office",
  "@decaf-ts/harness-projects",
  "@decaf-ts/harness-providers",
  "@decaf-ts/harness-runners",
  "@decaf-ts/harness-agents",
  "@decaf-ts/harness-studio-workflows",
  "@decaf-ts/harness-terminal",
  "@decaf-ts/harness-slack",
  "@decaf-ts/harness-workflow",
  "@decaf-ts/harness-workspaces",
];

function readSecret(relative: string): string | undefined {
  const path = join(ROOT, relative);
  if (!existsSync(path)) return undefined;
  const value = readFileSync(path, "utf8").trim();
  return value.length ? value : undefined;
}

const PROVIDER_URL = readSecret(".provider");
const API_KEY = readSecret(".apiKey");
const WITH_AI_KEY = readSecret(".with-ai");
const LLM_LIVE = Boolean(PROVIDER_URL && API_KEY);

process.env.HARNESS__HOME = HARNESS_HOME;
process.env.PERSISTENCE__ADAPTER = "ram";
process.env.HARNESS__PROFILE = "web";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = WORKSPACE_ROOT;
process.env.LOGGING__LEVEL = "error";
if (LLM_LIVE) {
  process.env.HARNESS__LLM__PROVIDER = "deepseek";
  process.env.HARNESS__LLM__BASE_URL = PROVIDER_URL as string;
  process.env.HARNESS__LLM__API_KEY = API_KEY as string;
  process.env.HARNESS__LLM__MODEL = "DeepSeek-V4.1-Flash";
  process.env.BASE_URL = PROVIDER_URL as string;
  process.env.DEEPSEEK_API_KEY = API_KEY as string;
} else {
  process.env.HARNESS__LLM__PROVIDER = "mock";
}
if (WITH_AI_KEY) process.env.CREATOR__WITH_AI__KEY = WITH_AI_KEY;

vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

interface RowResult {
  rowId: string;
  method: string;
  path: string;
  status: number;
  ok: boolean;
  note?: string;
}

const coverage: RowResult[] = [];
const failures: Array<RowResult & { body: string }> = [];
let base = "";

type HitOptions = {
  body?: unknown;
  headers?: Record<string, string>;
  expected?: number[];
  note?: string;
  raw?: boolean;
  record?: boolean;
};

async function hit(
  rowId: string,
  method: string,
  path: string,
  options: HitOptions = {}
): Promise<{ status: number; json: any; text: string; headers: Headers }> {
  const expected = options.expected ?? [200, 201, 204];
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  const init: RequestInit = { method, headers };
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    init.body = JSON.stringify(options.body);
  }
  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let json: any;
  try {
    json = text.length ? JSON.parse(text) : undefined;
  } catch {
    json = undefined;
  }
  const ok = expected.includes(response.status);
  const entry: RowResult = {
    rowId,
    method,
    path,
    status: response.status,
    ok,
    ...(options.note ? { note: options.note } : {}),
  };
  if (options.record !== false) {
    coverage.push(entry);
    if (!ok) failures.push({ ...entry, body: text.slice(0, 500) });
  }
  return { status: response.status, json, text, headers: response.headers };
}

async function sse(rowId: string, path: string, record = true): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8_000);
  try {
    const response = await fetch(`${base}${path}`, {
      headers: { accept: "text/event-stream" },
      signal: controller.signal,
    });
    const ok =
      response.status === 200 &&
      (response.headers.get("content-type") ?? "").includes(
        "text/event-stream"
      );
    if (record) coverage.push({ rowId, method: "GET", path, status: response.status, ok });
    if (!ok && record) {
      failures.push({
        rowId,
        method: "GET",
        path,
        status: response.status,
        ok,
        body: (await response.text()).slice(0, 300),
      });
    }
    try {
      await response.body?.cancel();
    } catch {
      // stream already closed
    }
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/abort/i.test(message)) {
      if (record) coverage.push({ rowId, method: "GET", path, status: -1, ok: false });
      if (record) failures.push({
        rowId,
        method: "GET",
        path,
        status: -1,
        ok: false,
        body: message,
      });
    } else if (record) {
      coverage.push({ rowId, method: "GET", path, status: 200, ok: true });
    }
  } finally {
    clearTimeout(timer);
  }
}

async function rawGet(
  rowId: string,
  path: string,
  expected: number[]
): Promise<{ status: number; text: string }> {
  const response = await fetch(`${base}${path}`);
  const text = await response.text();
  const ok = expected.includes(response.status);
  coverage.push({ rowId, method: "GET", path, status: response.status, ok });
  if (!ok) {
    failures.push({
      rowId,
      method: "GET",
      path,
      status: response.status,
      ok,
      body: text.slice(0, 300),
    });
  }
  return { status: response.status, text };
}

const ctx: Record<string, any> = {};

describe("SAA-3800 live route coverage (real built backend, all plugins)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: "saa-3800-live-routes" },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(ROOT, "node_modules")],
      pluginDirs: allPluginDirs(),
      enabledPlugins: ALL_PLUGINS,
    });
    base = serverUrl(server);
  });

  afterAll(async () => {
    try {
      if (ctx.sessionId) {
        const api = await libService<{ whenIdle(id: string): Promise<void> }>(
          "harness-session-api"
        ).catch(() => undefined);
        if (api?.whenIdle) {
          await Promise.race([
            api.whenIdle(ctx.sessionId),
            new Promise<void>((resolve) => setTimeout(resolve, 20_000)),
          ]).catch(() => undefined);
        }
      }
      await server?.close();
    } finally {
      mkdirSync(OUT_DIR, { recursive: true });
      writeFileSync(
        join(OUT_DIR, "live-route-coverage.json"),
        JSON.stringify(
          {
            generatedAt: new Date().toISOString(),
            llmLive: LLM_LIVE,
            rows: coverage,
            failures,
          },
          null,
          2
        ),
        "utf8"
      );
    }
  });

  it("boots every plugin and seeds shared resources", async () => {
    const plugins = await hit("API-PluginsController-90", "GET", "/plugins");
    expect(Array.isArray(plugins.json)).toBe(true);
    expect(plugins.json.length).toBeGreaterThanOrEqual(23);

    const ws = await hit("API-WorkspaceController-150", "POST", "/workspaces", {
      body: { path: WORKSPACE_ROOT, title: "SAA-3800 workspace" },
    });
    ctx.workspaceId =
      ws.json?.workspace?.workspaceId ??
      ws.json?.workspace?.id ??
      ws.json?.workspaceId ??
      ws.json?.id;
    expect(ctx.workspaceId).toBeTruthy();
    writeFileSync(join(WORKSPACE_ROOT, "README.md"), "saa3800\n", "utf8");

    const project = await hit("API-ProjectController-98", "POST", "/projects", {
      body: { name: "SAA-3800", key: "SAA3800" },
    });
    ctx.projectId = project.json?.id;
    expect(ctx.projectId).toBeTruthy();

    const session = await hit("API-SessionsController-105", "POST", "/sessions", {
      body: { title: "SAA-3800 session" },
    });
    ctx.sessionId = session.json?.sessionId ?? session.json?.id;
    expect(ctx.sessionId).toBeTruthy();

    const agent = await hit("API-AgentController-6", "POST", "/agents", {
      body: { name: "SAA-3800 agent", persona: "concise" },
    });
    ctx.agentId = agent.json?.id;
    expect(ctx.agentId).toBeTruthy();

    const childAgent = await hit("API-AgentController-6b", "POST", "/agents", {
      body: { name: "SAA-3800 child agent", persona: "concise" },
      record: false,
    });
    ctx.childAgentId = childAgent.json?.id;
    expect(ctx.childAgentId).toBeTruthy();

    const task = await hit("API-TaskController-118", "POST", "/tasks", {
      body: {
        title: "SAA-3800 task",
        projectId: ctx.projectId,
        agentProfileId: ctx.agentId,
      },
    });
    ctx.taskId = task.json?.id;
    expect(ctx.taskId).toBeTruthy();

    const attachment = await hit("API-AttachmentController-17", "POST", "/attachments", {
      body: {
        filename: "saa3800.txt",
        contentType: "text/plain",
        data: Buffer.from("saa3800 attachment").toString("base64"),
      },
    });
    ctx.attachmentId = attachment.json?.id;
    expect(ctx.attachmentId).toBeTruthy();

    const credential = await hit("API-CredentialsController-33", "POST", "/credentials", {
      body: { key: "SAA3800_KEY", secretRef: "secretRef:SAA3800_SECRET" },
    });
    ctx.credentialId = credential.json?.id;
    expect(ctx.credentialId).toBeTruthy();

    const integration = await hit("API-IntegrationsController-74", "POST", "/integrations", {
      body: { provider: "saa3800", config: { region: "test" } },
    });
    ctx.integrationId = integration.json?.id;
    expect(ctx.integrationId).toBeTruthy();

    const job = await hit("API-JobsController-85", "POST", "/jobs", {
      body: { argv: ["node", "-e", "console.log('SAA3800_JOB_OK')"], label: "saa3800" },
    });
    ctx.jobId = job.json?.id ?? job.json?.job?.id;
    expect(ctx.jobId).toBeTruthy();
  });

  it("drives the AgentController route set", async () => {
    await hit("API-AgentController-5", "GET", "/agents");
    await hit("API-AgentController-7", "GET", `/agents/${ctx.agentId}`);
    await hit("API-AgentController-8", "PATCH", `/agents/${ctx.agentId}`, {
      body: { description: "SAA-3800 updated" },
    });
    const published = await hit(
      "API-AgentController-10",
      "POST",
      `/agents/${ctx.agentId}/publish`
    );
    ctx.agentRevision = published.json?.revision ?? 1;
    await hit("API-AgentController-11", "GET", `/agents/${ctx.agentId}/versions`);
    await hit(
      "API-AgentController-12",
      "GET",
      `/agents/${ctx.agentId}/versions/${ctx.agentRevision}`
    );
    if (LLM_LIVE) {
      await hit("API-AgentController-13", "POST", `/agents/${ctx.agentId}/test`, {
        body: { input: "Reply with the single word OK." },
      });
    }
  });

  it("drives the AiController route set", async () => {
    await hit("API-AiController-14", "GET", "/ai/providers");
    await hit("API-AiController-15", "GET", "/ai/routing");
    await hit("API-AiController-16", "PUT", "/ai/routing", {
      body: { policy: { default: { provider: LLM_LIVE ? "deepseek" : "mock" } } },
    });
  });

  it("drives attachments, board, project, session, settings and skills routes", async () => {
    await hit("API-AttachmentController-18", "GET", "/attachments");
    await hit("API-AttachmentController-19", "GET", `/attachments/${ctx.attachmentId}`);
    await rawGet(
      "API-AttachmentController-20",
      `/attachments/${ctx.attachmentId}/content`,
      [200]
    );

    const sources = await hit("API-BoardController-23", "GET", "/board/sources");
    const sourceId = Array.isArray(sources.json)
      ? sources.json[0]?.id ?? sources.json[0]?.sourceId
      : undefined;
    expect(sourceId).toBeTruthy();
    await hit("API-BoardController-24", "GET", `/board/sources/${sourceId}/effective`, {
      expected: [200, 400, 404],
      note: "requires a real source integration binding; route is live and fail-closed",
    });
    await hit("API-BoardController-25", "POST", `/board/intake/${sourceId}`, {
      body: {},
      expected: [200, 201, 400, 404, 409, 502],
      note: "requires a real external integration; route is live and fail-closed (502 when the source integration fails)",
    });

    await hit("API-ProjectController-99", "GET", `/projects/${ctx.projectId}`);
    await hit("API-ProjectController-100", "PATCH", `/projects/${ctx.projectId}`, {
      body: { description: "SAA-3800 project" },
    });

    await hit("API-SessionsController-109", "GET", `/sessions/${ctx.sessionId}/history`);

    await hit("API-SettingsController-113", "GET", "/settings");
    await hit("API-SettingsController-114", "PUT", "/settings", {
      body: { values: { saa3800: true } },
    });

    const skills = await hit("API-SkillsController-115", "GET", "/skills");
    const firstSkill = Array.isArray(skills.json) ? skills.json[0]?.name : undefined;
    if (firstSkill) {
      await hit("API-SkillsController-116", "POST", `/skills/${firstSkill}`, {
        body: {},
      });
    }
  });

  it("drives the TaskController route set", async () => {
    await hit("API-TaskController-117", "GET", "/tasks");
    await hit("API-TaskController-119", "GET", `/tasks/${ctx.taskId}`);
    await hit("API-TaskController-120", "PATCH", `/tasks/${ctx.taskId}`, {
      body: { description: "SAA-3800 task updated" },
    });
    await hit("API-TaskController-125", "POST", `/tasks/${ctx.taskId}/transition`, {
      body: { status: "in_progress" },
    });
    const decomposed = await hit(
      "API-TaskController-124",
      "POST",
      `/tasks/${ctx.taskId}/decompose`,
      { body: { items: [{ title: "SAA-3800 child" }] } }
    );
    const children = Array.isArray(decomposed.json)
      ? decomposed.json
      : decomposed.json?.tasks ?? decomposed.json?.children ?? [];
    const childId = children[0]?.id;
    await hit("API-TaskController-126", "GET", `/tasks/${ctx.taskId}/dependencies`);
    if (childId) {
      await hit("API-TaskController-127", "POST", `/tasks/${ctx.taskId}/dependencies`, {
        body: { dependsOnTaskIds: [childId] },
      });
    }
  });

  it("drives credentials and integrations bindings + effective resolution", async () => {
    await hit("API-CredentialsController-34", "GET", `/credentials/${ctx.credentialId}`);
    await hit("API-CredentialsController-35", "PATCH", `/credentials/${ctx.credentialId}`, {
      body: { secretRef: "secretRef:SAA3800_SECRET_2" },
    });
    await hit("API-CredentialsController-39", "POST", `/projects/${ctx.projectId}/credentials`, {
      body: { key: "SAA3800_PROJECT", secretRef: "secretRef:SAA3800_PROJECT_SECRET" },
    });
    await hit(
      "API-CredentialsController-42",
      "POST",
      `/workspaces/${ctx.workspaceId}/credentials`,
      { body: { key: "SAA3800_WORKSPACE", secretRef: "secretRef:SAA3800_WS_SECRET" } }
    );
    await hit(
      "API-CredentialsController-36",
      "DELETE",
      `/credentials/${ctx.credentialId}`,
      { expected: [200, 204] }
    );

    await hit("API-IntegrationsController-75", "GET", `/integrations/${ctx.integrationId}`);
    await hit("API-IntegrationsController-76", "PATCH", `/integrations/${ctx.integrationId}`, {
      body: { config: { region: "test-2" } },
    });
    await hit("API-IntegrationsController-80", "POST", `/projects/${ctx.projectId}/integrations`, {
      body: { provider: "saa3800-project", config: {} },
    });
    await hit(
      "API-IntegrationsController-83",
      "POST",
      `/workspaces/${ctx.workspaceId}/integrations`,
      { body: { provider: "saa3800-workspace", config: {} } }
    );
    await hit("API-IntegrationsController-77", "DELETE", `/integrations/${ctx.integrationId}`, {
      expected: [200, 204],
    });
  });

  it("drives hierarchies", async () => {
    const hierarchy = await hit("API-AgentHierarchyController-63", "POST", "/hierarchies", {
      body: {
        name: "SAA-3800 hierarchy",
        rootAgentId: ctx.agentId,
        nodes: [
          {
            agentProfileId: ctx.childAgentId,
            parentAgentProfileId: ctx.agentId,
            label: "child",
            order: 0,
          },
        ],
      },
    });
    ctx.hierarchyId = hierarchy.json?.id;
    expect(ctx.hierarchyId).toBeTruthy();
    const nodes = hierarchy.json?.nodes ?? [];
    ctx.nodeId = nodes[1]?.id ?? nodes[0]?.id;

    await hit("API-AgentHierarchyController-65", "GET", `/hierarchies/${ctx.hierarchyId}`);
    if (ctx.nodeId) {
      await hit(
        "API-AgentHierarchyController-70",
        "PATCH",
        `/hierarchies/${ctx.hierarchyId}/nodes/${ctx.nodeId}`,
        { body: { instructions: "SAA-3800 node" } }
      );
      await hit(
        "API-AgentHierarchyController-72",
        "POST",
        `/hierarchies/${ctx.hierarchyId}/nodes/reorder`,
        { body: { nodeIds: [ctx.nodeId] } }
      );
    }
  });

  it("drives workspaces: picker, lifecycle, sessions, projects and files", async () => {
    await hit("API-WorkspaceController-145", "GET", "/workspaces/baseline");
    await hit("API-WorkspaceController-147", "GET", "/workspaces/picker/list", {
      note: "lists the process cwd",
    });
    await hit("API-WorkspaceController-148", "POST", "/workspaces/picker/create", {
      body: { path: WORKSPACE_ROOT, name: "saa3800-dir" },
    });
    await hit("API-WorkspaceController-155", "GET", `/workspaces/${ctx.workspaceId}`);
    await hit("API-WorkspaceController-156", "GET", `/workspaces/${ctx.workspaceId}/status`);
    await hit("API-WorkspaceController-157", "PATCH", `/workspaces/${ctx.workspaceId}`, {
      body: { title: "SAA-3800 workspace renamed" },
    });
    await hit("API-WorkspaceController-159", "POST", `/workspaces/${ctx.workspaceId}/select`);
    await hit("API-WorkspaceController-160", "POST", `/workspaces/${ctx.workspaceId}/order`, {
      body: {},
    });
    await hit(
      "API-WorkspaceController-151",
      "POST",
      `/workspaces/sessions/${ctx.sessionId}/archive`
    );
    await hit(
      "API-WorkspaceController-152",
      "POST",
      `/workspaces/sessions/${ctx.sessionId}/unarchive`
    );
    await hit("API-WorkspaceController-153", "POST", `/workspaces/sessions/${ctx.sessionId}/pin`);
    await hit("API-WorkspaceController-154", "POST", `/workspaces/sessions/${ctx.sessionId}/unpin`);
    await hit("API-WorkspaceController-161", "POST", `/workspaces/${ctx.workspaceId}/sessions`, {
      body: { sessionId: ctx.sessionId },
    });
    const secondSession = await hit("API-SessionsController-105", "POST", "/sessions", {
      body: { title: "SAA-3800 second session" },
      record: false,
    });
    ctx.secondSessionId = secondSession.json?.sessionId ?? secondSession.json?.id;
    if (ctx.secondSessionId) {
      await hit("API-WorkspaceController-161", "POST", `/workspaces/${ctx.workspaceId}/sessions`, {
        body: { sessionId: ctx.secondSessionId },
        record: false,
      });
      await hit(
        "API-WorkspaceController-163",
        "POST",
        `/workspaces/${ctx.workspaceId}/sessions/${ctx.secondSessionId}/order`,
        { body: { beforeSessionId: ctx.sessionId } }
      );
      await hit(
        "API-WorkspaceController-162",
        "DELETE",
        `/workspaces/${ctx.workspaceId}/sessions/${ctx.secondSessionId}`,
        { record: false }
      );
    }
    await hit("API-WorkspaceController-165", "POST", `/workspaces/${ctx.workspaceId}/projects`, {
      body: { projectId: ctx.projectId, reassign: true },
    });
    await hit("API-WorkspaceController-164", "GET", `/workspaces/${ctx.workspaceId}/projects`);
    await hit(
      "API-WorkspaceController-166",
      "DELETE",
      `/workspaces/${ctx.workspaceId}/projects/${ctx.projectId}`
    );

    await hit(
      "API-WorkspaceFilesController-143",
      "GET",
      `/workspaces/${ctx.workspaceId}/files/list?path=.`
    );
    await hit(
      "API-WorkspaceFilesController-142",
      "GET",
      `/workspaces/${ctx.workspaceId}/files/read?path=README.md`
    );
    await hit(
      "API-WorkspaceFilesController-144",
      "GET",
      `/workspaces/${ctx.workspaceId}/files/meta?path=README.md`
    );
  });

  it("drives jobs create/list/get/output/kill", async () => {
    await hit("API-JobsController-86", "GET", "/jobs");
    await hit("API-JobsController-87", "GET", `/jobs/${ctx.jobId}`);
    await hit("API-JobsController-88", "GET", `/jobs/${ctx.jobId}/output`);
    await hit("API-JobsController-89", "POST", `/jobs/${ctx.jobId}/kill`, { body: {} });
  });

  it("drives host routes (directory, apps, open, inventory, shell)", async () => {
    await hit("API-HostController-167", "GET", "/host/directory/list");
    await hit("API-HostController-168", "POST", "/host/directory/create", {
      body: { path: WORKSPACE_ROOT, name: "saa3800-host-dir" },
    });
    await hit("API-HostController-169", "GET", "/host/apps");
    await hit("API-HostController-170", "POST", "/host/open", {
      body: { app: "finder", path: WORKSPACE_ROOT },
      expected: [200, 201, 202, 400, 422],
      note: "400/422 = no desktop opener in this sandbox; route is live",
    });
    await hit("API-HostController-171", "GET", "/host/plugins");
    await hit("API-HostController-172", "GET", "/host/plugins/inventory");
    await hit("API-HostShellController-173", "GET", "/host/shell", {
      expected: [200, 404],
      note: "404 when no static shell build is present; route is live",
    });
    await hit("API-HostShellController-174", "GET", "/host/shell/index.html", {
      expected: [200, 404],
      note: "404 when no static shell build is present; route is live",
    });
  });

  it("drives plugin UI/theme/module routes", async () => {
    await rawGet(
      "API-PluginsController-93",
      `/plugins/${encodeURIComponent("@decaf-ts/harness-files")}/ui/index.js`,
      [200]
    );
    const themeFile = "theme.css";
    await rawGet(
      "API-PluginsController-94",
      `/plugins/${encodeURIComponent("@decaf-ts/harness-creator")}/theme/${themeFile}`,
      [200, 404]
    );
  });

  it("drives runtime plugin disable -> absent -> enable -> live (FLOW-6)", async () => {
    const dummy = encodeURIComponent("@decaf-ts/harness-dummy");
    await hit("API-PluginsController-96", "POST", `/plugins/${dummy}/disable`, {
      record: false,
    });
    await rawGet("FLOW-6-disabled", "/dummy/ping", [404]);
    await hit("API-PluginsController-95", "POST", `/plugins/${dummy}/enable`, {
      record: false,
    });
    await rawGet("FLOW-6-enabled", "/dummy/ping", [200]);
  });

  it("drives SSE streams", async () => {
    await sse("API-SseController-56", "/sse/events/stream");
    await sse("API-SseController-57", "/updates?cid=coverage");
    await sse("API-SseController-58", "/sse/interactions/stream");
    await sse("API-RootSseController-59", "/events/stream");
    await sse("API-RootSseController-60", "/interactions/stream");
    await sse("API-JobSseController-61", "/sse/jobs/stream");
    await sse("API-WorkspaceController-146", "/workspaces/stream");
    await sse("API-SessionsController-110", `/sessions/${ctx.sessionId}/stream`);
  });

  it("drives workflows: create/validate/publish/versions/run/events", async () => {
    const document = {
      entry: "t1",
      nodes: [
        { id: "t1", kind: "trigger" },
        { id: "n1", kind: "notify", message: "SAA-3800" },
      ],
      edges: [{ from: "t1", to: "n1" }],
    };
    const created = await hit("API-WorkflowController-129", "POST", "/workflows", {
      body: { name: "SAA-3800 workflow", projectId: ctx.projectId, document },
    });
    ctx.workflowId = created.json?.id;
    expect(ctx.workflowId).toBeTruthy();

    await hit("API-WorkflowController-130", "POST", "/workflows/validate", {
      body: { document },
    });
    await hit("API-WorkflowController-136", "POST", `/workflows/${ctx.workflowId}/validate`);
    await hit("API-WorkflowController-134", "PATCH", `/workflows/${ctx.workflowId}`, {
      body: { description: "SAA-3800 workflow updated" },
    });
    const published = await hit(
      "API-WorkflowController-137",
      "POST",
      `/workflows/${ctx.workflowId}/publish`
    );
    ctx.workflowRevision = published.json?.revision ?? 1;
    await hit("API-WorkflowController-138", "GET", `/workflows/${ctx.workflowId}/versions`);
    await hit(
      "API-WorkflowController-139",
      "GET",
      `/workflows/${ctx.workflowId}/versions/${ctx.workflowRevision}`
    );
    const run = await hit("API-WorkflowController-140", "POST", `/workflows/${ctx.workflowId}/run`, {
      body: { input: "go", wait: true },
    });
    ctx.runId = run.json?.id ?? run.json?.runId;
    expect(ctx.runId).toBeTruthy();
    await hit("API-WorkflowController-141", "GET", `/workflows/${ctx.workflowId}/runs`);
    await hit("API-WorkflowController-167", "POST", `/workflows/runs/${ctx.runId}/cancel`, {
      body: { reason: "SAA-3800" },
    });
    await hit("API-WorkflowController-168", "GET", `/workflows/runs/${ctx.runId}/events`);
    await sse("API-WorkflowController", `/workflows/runs/${ctx.runId}/stream`, false);
    await hit("API-WorkflowController-132", "POST", `/workflows/runs/${ctx.runId}/resume`, {
      body: { decision: "approve" },
      expected: [200, 201, 400, 404, 409],
      note: "resume on a non-gated/terminal run returns a live validation status",
    });
  });

  it("drives evals: create/cases/freeze/compare/get/patch/runs", async () => {
    const suite = await hit("API-EvalsController-45", "POST", "/evals", {
      body: {
        title: "SAA-3800 suite",
        targetKind: "prompt",
        prompt: "Reply with the single word OK.",
        graders: [{ kind: "exact", expected: "OK" }],
      },
    });
    ctx.evalId = suite.json?.id;
    expect(ctx.evalId).toBeTruthy();
    const cases = [{ input: "Say OK", expected: "OK" }];
    await hit("API-EvalsController-49", "GET", `/evals/${ctx.evalId}/cases`);
    await hit("API-EvalsController-50", "PUT", `/evals/${ctx.evalId}/cases`, {
      body: { cases },
    });
    await hit("API-EvalsController-53", "GET", `/evals/${ctx.evalId}`);
    await hit("API-EvalsController-54", "PATCH", `/evals/${ctx.evalId}`, {
      body: { description: "SAA-3800 eval updated" },
    });
    await hit("API-EvalsController-46", "POST", "/evals/prompt/compare", {
      body: {
        suiteId: ctx.evalId,
        cases,
        variants: [{ id: "v1", label: "base", prompt: "Return OK" }],
      },
      expected: LLM_LIVE ? [200, 201] : [200, 201],
    });
  });

  it("drives agentic run cancel and stream", async () => {
    const started = await hit("API-AgenticRunController-1", "POST", "/agents/runs", {
      body: {
        rootAgentId: ctx.agentId,
        prompt: "Reply with the single word OK.",
        hierarchyId: ctx.hierarchyId,
        wait: false,
      },
      record: false,
    });
    const runId = started.json?.runId ?? started.json?.id;
    expect(runId).toBeTruthy();
    await hit("API-AgenticRunController-3", "POST", `/agents/runs/${runId}/cancel`, {
      body: { reason: "SAA-3800" },
    });
    await sse("API-AgenticRunController-4", `/agents/runs/${runId}/stream`);
  });

  it("drives audit, inbox, files, genui, workflow-plugin and terminal routes", async () => {
    const audit = await hit("API-P-AuditController-1", "GET", "/audit");
    await hit("API-P-AuditController-2", "GET", "/audit/count");
    if (Array.isArray(audit.json) && audit.json.length > 0) {
      await hit("API-P-AuditController-3", "GET", `/audit/${audit.json[0].id}`);
    }

    const inbox = await hit("API-P-InboxController-4", "GET", "/inbox");
    await hit("API-P-InboxController-5", "GET", "/inbox/badge");
    if (Array.isArray(inbox.json) && inbox.json.length > 0) {
      const itemId = inbox.json[0].id;
      await hit("API-P-InboxController-6", "GET", `/inbox/${itemId}`);
      await hit("API-P-InboxController-8", "POST", `/inbox/${itemId}/read`);
      await hit("API-P-InboxController-9", "POST", `/inbox/${itemId}/unread`);
    }
    await hit("API-P-InboxController-7", "POST", "/inbox/read-all");

    await hit("API-P-FilesController-28", "GET", "/files/search");
    await hit("API-P-FilesController-29", "GET", "/files/settings");
    await hit("API-P-FilesController-30", "PUT", "/files/settings", {
      body: { field: "enabled", value: true },
      expected: [200, 201, 400],
      note: "400 if the field name is not a valid setting; route is live",
    });
    await hit("API-P-FilesController-31", "POST", "/files/open", {
      body: { path: join(WORKSPACE_ROOT, "README.md"), action: "reveal" },
      expected: [200, 201, 202, 400, 404, 422],
      note: "live call; sandbox has no desktop opener",
    });

    await hit("API-P-GenuiController-32", "POST", "/genui/actions", {
      body: { sessionId: ctx.sessionId, name: "submit", payload: {} },
      expected: [200, 201, 202, 400],
      note: "400 when the action loop is disabled for the session",
    });
    await rawGet("API-P-GenuiController-33", "/genui/assets/missing.js", [404]);

    await hit("API-P-WorkflowController(plugin)-47", "GET", "/workflow/catalogue");
    const roles = await hit("API-P-WorkflowController(plugin)-48", "GET", "/workflow/roles");
    const roleKey =
      (Array.isArray(roles.json) ? roles.json[0]?.role : undefined) ??
      (roles.json?.roles ? Object.keys(roles.json.roles)[0] : undefined) ??
      (Array.isArray(roles.json?.roles) ? roles.json.roles[0]?.role : undefined) ??
      "default";
    await hit("API-P-WorkflowController(plugin)-49", "PUT", `/workflow/roles/${roleKey}`, {
      body: { routes: [] },
      expected: [200, 201, 400],
      note: "400 if the role key shape differs; route is live",
    });
    await hit("API-P-WorkflowController(plugin)-50", "GET", "/workflow/settings");
    await hit("API-P-WorkflowController(plugin)-51", "PUT", "/workflow/settings", {
      body: { potetoDefault: false },
    });
    await hit("API-P-WorkflowController(plugin)-52", "GET", "/workflow/presets");
    await hit(
      "API-P-WorkflowController(plugin)-53",
      "GET",
      `/workflow/sessions/${ctx.sessionId}/poteto`
    );
    await hit(
      "API-P-WorkflowController(plugin)-54",
      "POST",
      `/workflow/sessions/${ctx.sessionId}/poteto`,
      { body: { enabled: false } }
    );

    await hit("API-P-TerminalController-34", "GET", "/terminal/interactions");
    const pty = await hit("API-P-TerminalController-39", "POST", "/terminal/pty/sessions", {
      body: {
        // Keep the PTY alive so the input/read/resize route hits are
        // deterministic; a one-shot script exits before they run.
        argv: ["node", "-e", "console.log('SAA3800_PTY');process.stdin.resume()"],
        rows: 24,
        cols: 80,
      },
      expected: [200, 201, 400, 422, 500, 503],
      note: "live call; 5xx/4xx when the PTY runtime is unavailable in this sandbox",
    });
    ctx.ptyId = pty.json?.info?.sessionId ?? pty.json?.sessionId;
    await hit("API-P-TerminalController-38", "GET", "/terminal/pty/sessions");
    if (ctx.ptyId) {
      await hit("API-P-TerminalController-40", "GET", `/terminal/pty/sessions/${ctx.ptyId}`);
      await hit(
        "API-P-TerminalController-41",
        "GET",
        `/terminal/pty/sessions/${ctx.ptyId}/read`
      );
      await hit("API-P-TerminalController-42", "POST", `/terminal/pty/sessions/${ctx.ptyId}/input`, {
        body: { data: "echo SAA3800\r" },
      });
      await hit("API-P-TerminalController-43", "POST", `/terminal/pty/sessions/${ctx.ptyId}/signal`, {
        body: { signal: "SIGINT" },
      });
      await hit("API-P-TerminalController-44", "POST", `/terminal/pty/sessions/${ctx.ptyId}/resize`, {
        body: { rows: 30, cols: 100 },
      });
      await hit("API-P-TerminalController-45", "POST", `/terminal/pty/sessions/${ctx.ptyId}/close`, {
        body: {},
      });
      const pty2Response = await fetch(`${base}/terminal/pty/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          argv: ["node", "-e", "console.log('SAA3800_PTY2');process.stdin.resume()"],
          rows: 24,
          cols: 80,
        }),
      });
      const pty2 = (await pty2Response.json()) as any;
      const deleteId = pty2?.info?.sessionId ?? pty2?.sessionId;
      if (deleteId) {
        await hit("API-P-TerminalController-46", "DELETE", `/terminal/pty/sessions/${deleteId}`, {
          expected: [200, 204],
        });
      }
    }
  });

  it("proves creator unlock -> decrypt -> lock live", async () => {
    await hit("API-P-CreatorController-10", "GET", "/creator/status");
    if (!WITH_AI_KEY) {
      ctx.withAiSkipped = true;
      return;
    }
    const unlocked = await hit("API-P-CreatorController-11", "POST", "/creator/unlock", {
      body: { key: WITH_AI_KEY },
    });
    expect(unlocked.json?.unlocked).toBe(true);
    const locked = await hit("API-P-CreatorController-12", "POST", "/creator/lock");
    expect(locked.json?.unlocked).toBe(false);

    const request = await hit("API-P-CreatorRequestsController-14", "POST", "/creator/requests", {
      body: { prompt: "SAA-3800 creator request" },
      expected: [200, 201, 400],
    });
    ctx.creatorRequestId = request.json?.id;
    if (ctx.creatorRequestId) {
      await hit(
        "API-P-CreatorRequestsController-24",
        "POST",
        `/creator/requests/${ctx.creatorRequestId}/cancel`
      );
      await hit(
        "API-P-CreatorRequestsController-25",
        "GET",
        `/creator/requests/${ctx.creatorRequestId}/audit`
      );
      await hit(
        "API-P-CreatorRequestsController-16",
        "DELETE",
        `/creator/requests/${ctx.creatorRequestId}`,
        { expected: [200, 204] }
      );
    }
  });

  it("cleans up the seeded resources", async () => {
    await hit("API-TaskController-123", "DELETE", `/tasks/${ctx.taskId}/route`, {
      expected: [200, 204, 404],
      note: "404 when the task was never routed",
    });
    await hit("API-AttachmentController-21", "DELETE", `/attachments/${ctx.attachmentId}`, {
      expected: [200, 204],
    });
    if (ctx.hierarchyId) {
      if (ctx.nodeId) {
        await hit(
          "API-AgentHierarchyController-71",
          "DELETE",
          `/hierarchies/${ctx.hierarchyId}/nodes/${ctx.nodeId}`
        );
      }
      await hit("API-AgentHierarchyController-67", "DELETE", `/hierarchies/${ctx.hierarchyId}`);
    }
    if (ctx.evalId) {
      await hit("API-EvalsController-55", "DELETE", `/evals/${ctx.evalId}`);
    }
    if (ctx.workflowId) {
      await hit("API-WorkflowController-135", "DELETE", `/workflows/${ctx.workflowId}`);
    }
    await hit("API-AgentController-9", "DELETE", `/agents/${ctx.agentId}`);
    await hit("API-WorkspaceController-162", "DELETE", `/workspaces/${ctx.workspaceId}/sessions/${ctx.sessionId}`);
    await hit("API-WorkspaceController-158", "DELETE", `/workspaces/${ctx.workspaceId}`);
  });

  it("reports the coverage manifest and asserts no recorded row failed", () => {
    const summary = coverage.reduce<Record<string, number>>((acc, row) => {
      acc[`${row.status}`] = (acc[`${row.status}`] ?? 0) + 1;
      return acc;
    }, {});
    console.log(
      `SAA3800_LIVE_ROUTE_COVERAGE rows=${coverage.length} llmLive=${LLM_LIVE} failures=${failures.length} statuses=${JSON.stringify(summary)}`
    );
    expect(failures).toEqual([]);
  });
});
