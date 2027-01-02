/**
 * @module harness/tests/integration/server/agents-plugin.test
 * @summary The agents plugin on a booted server: on and locked, its fixed addresses, who may
 * call each route, and the settings that reach the next team run and the next test.
 */
import "reflect-metadata";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  DEFAULT_LEAD_INSTRUCTIONS,
  DEFAULT_REVIEWER_INSTRUCTIONS,
  DEFAULT_WORKER_INSTRUCTIONS,
} from "../../../src/shared/agents";
import { removeDir } from "../../unit/core/tools/support";
import {
  postJson,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { bootHarnessFromLib, libService } from "./terminal-server-support";
import type { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../../src/backend/core/llm/MockLlmService";
import type { LlmOfflineResponse, LlmRequest } from "../../../../src/backend/core/llm/interfaces";
import { afterAll, describe, expect, it, vi } from "vitest";

const AGENTS = "@decaf-ts/harness-agents";
const OLD = "@decaf-ts/harness-studio-agents";
const TOKEN = "agents-plugin-integration-token";
const DEFAULTS = {
  id: "agents",
  maxDepth: 1,
  maxChildren: 6,
  maxSteps: 4,
  maxTokens: 24_000,
  maxOutputTokens: 1_024,
  tasksAtOnce: 3,
  reviewRounds: 2,
  checkMinutes: 5,
  stallMinutes: 20,
  chainDepth: 4,
  chainRequests: 24,
  chainTurns: 48,
  chainTotal: 300,
  chainFailures: 5,
  testCalls: 30,
  testSpend: 5,
  worktrees: true,
  afterMerge: "remove",
  talk: "under",
  protectedBranches: "main, master",
  taskNotices: false,
  followPullRequests: "fix",
  pullRequestSeconds: 30,
  leadInstructions: DEFAULT_LEAD_INSTRUCTIONS,
  workerInstructions: DEFAULT_WORKER_INSTRUCTIONS,
  reviewerInstructions: DEFAULT_REVIEWER_INSTRUCTIONS,
  questionCardOnQuestion: true,
};

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-agents-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-agents-home-"));
const dataRoot = mkdtempSync(join(tmpdir(), "harness-agents-data-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
delete process.env.HARNESS__AUTH__TOKEN;

vi.setConfig({ testTimeout: 240000, hookTimeout: 240000 });

interface Json {
  status: number;
  body: any;
  text: string;
}

let boots = 0;

async function boot(options: { enabledPlugins?: string[]; data?: boolean; root?: string } = {}): Promise<{
  server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  base: string;
}> {
  boots += 1;
  const server = await bootHarnessFromLib({
    persistence: options.data
      ? ({ adapter: "fs", alias: "harness-agents-plugin", root: options.root ?? dataRoot } as never)
      : { adapter: "ram", alias: `agents-plugin-${boots}-${Date.now()}` },
    port: 0,
    host: "127.0.0.1",
    patchPath: false,
    ...(options.enabledPlugins ? { enabledPlugins: options.enabledPlugins } : {}),
  });
  return { server, base: serverUrl(server) };
}

async function close(server: Awaited<ReturnType<typeof bootHarnessFromLib>>): Promise<void> {
  await server.close();
  resetHarnessProcessState();
}

function call(
  base: string,
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<Json> {
  return request(`${base}${path}`, {
    method,
    headers: {
      ...(body !== undefined ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

async function createAgent(base: string, body: Record<string, unknown>): Promise<any> {
  const created = await call(base, "POST", "/agents", { persona: "persona", ...body });
  expect(created.status, created.text).toBe(201);
  return created.body;
}

/** The row as the filesystem store keeps it, not what the service answers. */
function storedRow(root: string, table: string): Record<string, any> | undefined {
  const files = (readdirSync(root, { recursive: true }) as string[]).filter(
    (path) => path.includes(table) && path.endsWith(".json") && !path.includes("indexes")
  );
  if (!files.length) return undefined;
  return JSON.parse(readFileSync(join(root, files[0]), "utf8")).record;
}

afterAll(async () => {
  await removeDir(workspaceRoot);
  await removeDir(harnessHome);
  await removeDir(dataRoot);
  delete process.env.PLUGINS__DISABLED__0;
  delete process.env.HARNESS__AUTH__TOKEN;
});

describe("harness server integration: the agents plugin", () => {
  it("the instructions answer their default, and restoring it stores nothing", async () => {
    const root = mkdtempSync(join(tmpdir(), "harness-agents-instructions-"));
    const { server, base } = await boot({ data: true, root });
    try {
      const read = await call(base, "GET", "/agents/settings");
      expect(read.status, read.text).toBe(200);
      expect(read.body.leadInstructions).toBe(DEFAULT_LEAD_INSTRUCTIONS);
      expect(read.body.workerInstructions).toBe(DEFAULT_WORKER_INSTRUCTIONS);
      expect(read.body.reviewerInstructions).toBe(DEFAULT_REVIEWER_INSTRUCTIONS);

      const saved = await call(base, "PUT", "/agents/settings", {
        leadInstructions: DEFAULT_LEAD_INSTRUCTIONS,
        workerInstructions: "Custom worker text.",
        reviewerInstructions: `  ${DEFAULT_REVIEWER_INSTRUCTIONS}  `,
      });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.leadInstructions).toBe(DEFAULT_LEAD_INSTRUCTIONS);
      expect(saved.body.workerInstructions).toBe("Custom worker text.");
      expect(saved.body.reviewerInstructions).toBe(DEFAULT_REVIEWER_INSTRUCTIONS);
      const stored = storedRow(root, "harness_agents_settings");
      expect(stored).toBeDefined();
      expect(stored?.leadInstructions ?? "").toBe("");
      expect(stored?.reviewerInstructions ?? "").toBe("");
      expect(stored?.workerInstructions).toBe("Custom worker text.");

      const blank = await call(base, "PUT", "/agents/settings", {
        workerInstructions: "   ",
      });
      expect(blank.status, blank.text).toBe(200);
      expect(blank.body.workerInstructions).toBe(DEFAULT_WORKER_INSTRUCTIONS);
      expect(storedRow(root, "harness_agents_settings")?.workerInstructions ?? "").toBe("");
    } finally {
      await close(server);
      await removeDir(root);
    }
  });

  it("C32 the plugin is never off", async () => {
    const cases: Array<{ name: string; env?: string; enabledPlugins?: string[] }> = [
      { name: "new name in disabled", env: AGENTS },
      { name: "old name in disabled", env: OLD },
      { name: "explicit list without it", enabledPlugins: ["@decaf-ts/harness-chat"] },
    ];
    for (const entry of cases) {
      if (entry.env) process.env.PLUGINS__DISABLED__0 = entry.env;
      else delete process.env.PLUGINS__DISABLED__0;
      const { server, base } = await boot(
        entry.enabledPlugins ? { enabledPlugins: entry.enabledPlugins } : {}
      );
      try {
        const listed = await call(base, "GET", "/agents");
        expect(listed.status, `${entry.name}: ${listed.text}`).toBe(200);
        const plugin = (await call(base, "GET", "/plugins")).body.find(
          (item: any) => item.name === AGENTS
        );
        expect(plugin, entry.name).toMatchObject({ enabled: true, locked: true });
        const refused = await postJson(`${base}/plugins/${encodeURIComponent(AGENTS)}/disable`, {});
        expect(refused.status, entry.name).toBe(409);
        await expect(server.loader.remove(AGENTS)).rejects.toMatchObject({ code: 409 });
      } finally {
        await close(server);
        delete process.env.PLUGINS__DISABLED__0;
      }
    }
  });

  it("C33 the fixed addresses come before the id", async () => {
    const { server, base } = await boot();
    try {
      const settings = await call(base, "GET", "/agents/settings");
      expect(settings.status, settings.text).toBe(200);
      expect(settings.body).toEqual(DEFAULTS);

      const tools = await call(base, "GET", "/agents/tools");
      expect(tools.status, tools.text).toBe(200);
      expect(Array.isArray(tools.body)).toBe(true);
      expect(tools.body.length).toBeGreaterThan(0);
      for (const tool of tools.body) {
        expect(typeof tool.name).toBe("string");
        expect(typeof tool.description).toBe("string");
        expect(tool.name.startsWith("subagent_")).toBe(false);
        expect(tool.name.startsWith("pstack_")).toBe(false);
        expect(tool.name.startsWith("team_")).toBe(false);
        expect(tool.name.startsWith("agent_delegate_")).toBe(false);
      }

      const rules = await call(base, "GET", "/agents/rules");
      expect(rules.status, rules.text).toBe(200);
      expect(Array.isArray(rules.body)).toBe(true);
      expect(rules.body[0]).toMatchObject({ id: "ask-user", builtin: true, on: true, global: true });

      const createdRule = await call(base, "POST", "/agents/rules", {
        name: "Brief answers",
        text: "Keep answers short.",
      });
      expect(createdRule.status, createdRule.text).toBe(201);
      const ruleId = createdRule.body.id as string;
      const patchedRule = await call(base, "PATCH", `/agents/rules/${ruleId}`, {
        name: "Shorter answers",
      });
      expect(patchedRule.status, patchedRule.text).toBe(200);
      expect(patchedRule.body.name).toBe("Shorter answers");
      const restoredRule = await call(base, "POST", "/agents/rules/ask-user/restore", {});
      expect(restoredRule.status, restoredRule.text).toBe(201);
      expect(restoredRule.body.id).toBe("ask-user");
      const removedRule = await call(base, "DELETE", `/agents/rules/${ruleId}`);
      expect(removedRule.status, removedRule.text).toBe(200);
      expect(removedRule.body).toEqual({ id: ruleId, removed: true });

      const switched = await call(base, "PUT", "/agents/settings", {
        questionCardOnQuestion: false,
      });
      expect(switched.status, switched.text).toBe(200);
      expect(switched.body.questionCardOnQuestion).toBe(false);
      const switchedBack = await call(base, "PUT", "/agents/settings", {
        questionCardOnQuestion: true,
      });
      expect(switchedBack.status, switchedBack.text).toBe(200);
      expect(switchedBack.body.questionCardOnQuestion).toBe(true);

      const agent = await createAgent(base, { name: "Run root", persona: "root" });
      const started = await call(base, "POST", "/agents/runs", {
        rootAgentId: agent.id,
        prompt: "Answer once.",
        wait: true,
      });
      expect(started.status, started.text).toBe(201);
      const fetched = await call(base, "GET", `/agents/runs/${encodeURIComponent(started.body.runId)}`);
      expect(fetched.status, fetched.text).toBe(200);
      expect(fetched.body.runId).toBe(started.body.runId);
    } finally {
      await close(server);
    }
  });

  it("C34 every route asks who calls", async () => {
    const routes: Array<[string, string, unknown?]> = [
      ["GET", "/agents"],
      ["POST", "/agents", { name: "C34 token", persona: "p" }],
      ["GET", "/agents/id"],
      ["PATCH", "/agents/id", { name: "x" }],
      ["DELETE", "/agents/id"],
      ["POST", "/agents/id/publish"],
      ["GET", "/agents/id/versions"],
      ["GET", "/agents/id/versions/1"],
      ["POST", "/agents/id/versions/1/restore"],
      ["POST", "/agents/id/test", { input: "hi" }],
      ["GET", "/agents/tools"],
      ["GET", "/agents/settings"],
      ["PUT", "/agents/settings", { maxDepth: 1 }],
      ["GET", "/agents/rules"],
      ["POST", "/agents/rules", { name: "C34 rule", text: "Stay brief." }],
      ["PATCH", "/agents/rules/ask-user", { name: "C34 edited" }],
      ["POST", "/agents/rules/ask-user/restore", {}],
      ["DELETE", "/agents/rules/ask-user"],
    ];
    process.env.HARNESS__AUTH__TOKEN = TOKEN;
    let booted = await boot();
    try {
      for (const [method, path, body] of routes) {
        const res = await call(booted.base, method, path, body);
        expect(res.status, `${method} ${path}: ${res.text}`).toBe(401);
      }
    } finally {
      await close(booted.server);
      delete process.env.HARNESS__AUTH__TOKEN;
    }

    booted = await boot();
    try {
      const { base } = booted;
      const created = await call(base, "POST", "/agents", {
        name: "C34 Agent",
        persona: "p",
      });
      expect(created.status, created.text).toBe(201);
      const agentId = created.body.id as string;
      const listed = await call(base, "GET", "/agents");
      expect(listed.status, listed.text).toBe(200);
      expect(listed.body.some((agent: any) => agent.id === agentId)).toBe(true);
      const fetched = await call(base, "GET", `/agents/${agentId}`);
      expect(fetched.status, fetched.text).toBe(200);
      expect(fetched.body.id).toBe(agentId);
      const patched = await call(base, "PATCH", `/agents/${agentId}`, { name: "C34 Agent edited" });
      expect(patched.status, patched.text).toBe(200);
      expect(patched.body.name).toBe("C34 Agent edited");
      const published = await call(base, "POST", `/agents/${agentId}/publish`);
      expect(published.status, published.text).toBe(201);
      const versions = await call(base, "GET", `/agents/${agentId}/versions`);
      expect(versions.status, versions.text).toBe(200);
      expect(Array.isArray(versions.body)).toBe(true);
      const version = await call(base, "GET", `/agents/${agentId}/versions/1`);
      expect(version.status, version.text).toBe(200);
      expect(version.body.revision).toBe(1);
      const restored = await call(base, "POST", `/agents/${agentId}/versions/1/restore`);
      expect(restored.status, restored.text).toBe(201);
      const tested = await call(base, "POST", `/agents/${agentId}/test`, { input: "ping" });
      expect(tested.status, tested.text).toBe(201);
      const tools = await call(base, "GET", "/agents/tools");
      expect(tools.status, tools.text).toBe(200);
      const settings = await call(base, "GET", "/agents/settings");
      expect(settings.status, settings.text).toBe(200);
      const saved = await call(base, "PUT", "/agents/settings", { maxDepth: 1 });
      expect(saved.status, saved.text).toBe(200);
      const removed = await call(base, "DELETE", `/agents/${agentId}`);
      expect(removed.status, removed.text).toBe(200);
      expect(removed.body).toEqual({ id: agentId, removed: true });
    } finally {
      await close(booted.server);
    }
  });

  it("C35 a limit holds in the next run", async () => {
    let { server, base } = await boot({ data: true, enabledPlugins: [] });
    const runScripted = async (
      script: (delegateToolName: string) => LlmOfflineResponse[],
      runRequest: Record<string, unknown>
    ) => {
      const bus = await libService<EventBus>("harness-event-bus");
      const selector = await libService<LlmSelector>("harness-llm");
      await selector.ensureReady();
      const mock = selector.providerService as unknown as MockLlmService;
      expect(mock.pendingResponses).toBe(0);
      let enqueued = false;
      const dispose = bus.register(
        "agent/request",
        "waterfall",
        (llmRequest: LlmRequest) => {
          if (enqueued) return undefined;
          const tool = (llmRequest?.tools ?? []).find(
            (entry: any) =>
              typeof entry?.name === "string" && entry.name.startsWith("agent_delegate_")
          );
          if (!tool) return undefined;
          enqueued = true;
          for (const response of script(tool.name)) mock.enqueue(response);
          return undefined;
        }
      );
      try {
        const started = await call(base, "POST", "/agents/runs", runRequest);
        expect(started.status, started.text).toBe(201);
        return { view: started.body, enqueued };
      } finally {
        dispose();
      }
    };
    try {
      const before = await call(base, "GET", "/agents/settings");
      expect(before.body).toEqual(DEFAULTS);

      const saved = await call(base, "PUT", "/agents/settings", { maxChildren: 1 });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.maxChildren).toBe(1);

      const refused = await call(base, "PUT", "/agents/settings", { maxChildren: 13 });
      expect(refused.status, refused.text).toBe(400);
      expect(refused.text).toContain("maxChildren");
      expect((await call(base, "GET", "/agents/settings")).body).toEqual(saved.body);

      const child = await createAgent(base, {
        name: "C35 writer",
        persona: "CHILD persona",
        provider: "mock",
        model: "mock-model",
      });
      const root = await createAgent(base, {
        name: "C35 root",
        persona: "ROOT persona",
        provider: "mock",
        model: "mock-model",
        settings: { delegates: [child.id] },
      });
      const { view, enqueued } = await runScripted(
        (delegateTool) => [
          {
            toolCalls: [
              {
                id: "call-1",
                name: delegateTool,
                arguments: JSON.stringify({ agent: child.id, prompt: "First delegation." }),
              },
            ],
            finishReason: "tool-calls",
            usage: { inputTokens: 10, outputTokens: 5 },
          },
          {
            text: "CHILD_REPLY",
            finishReason: "stop",
            usage: { inputTokens: 8, outputTokens: 4 },
          },
          {
            toolCalls: [
              {
                id: "call-2",
                name: delegateTool,
                arguments: JSON.stringify({ agent: child.id, prompt: "Second delegation." }),
              },
            ],
            finishReason: "tool-calls",
            usage: { inputTokens: 10, outputTokens: 5 },
          },
          {
            text: "ROOT_FINAL",
            finishReason: "stop",
            usage: { inputTokens: 9, outputTokens: 4 },
          },
        ],
        { rootAgentId: root.id, prompt: "Delegate twice.", wait: true }
      );
      expect(enqueued).toBe(true);
      expect(view.status).toBe("done");
      expect(view.budget.maxChildren).toBe(1);
      expect(view.budgetExceeded).toBe(true);
      expect(view.sessions).toHaveLength(2);
      const events = await call(
        base,
        "GET",
        `/sessions/${encodeURIComponent(view.rootSessionId)}/events`
      );
      expect(events.status, events.text).toBe(200);
      const failed = (events.body as any[]).filter(
        (event) =>
          event.type === "tool/result" &&
          (event.payload?.result?.isError === true || event.payload?.isError === true)
      );
      expect(JSON.stringify(failed.map((event) => event.payload)).toLowerCase()).toContain(
        "child limit"
      );

      await close(server);
      const restarted = await boot({ data: true, enabledPlugins: [] });
      server = restarted.server;
      base = restarted.base;
      const kept = await call(base, "GET", "/agents/settings");
      expect(kept.status, kept.text).toBe(200);
      expect(kept.body.maxChildren).toBe(1);
    } finally {
      await close(server);
    }
  });

  it("C36 the limits of the test hold", async () => {
    const { server, base } = await boot();
    try {
      const saved = await call(base, "PUT", "/agents/settings", { testCalls: 1 });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.testCalls).toBe(1);
      const agent = await createAgent(base, { name: "C36 Tested", persona: "persona" });
      const first = await call(base, "POST", `/agents/${agent.id}/test`, { input: "ping" });
      expect(first.status, first.text).toBe(201);
      const second = await call(base, "POST", `/agents/${agent.id}/test`, { input: "ping again" });
      expect(second.status, second.text).toBe(429);
    } finally {
      await close(server);
    }
  });

  it("the operator's ceilings win over the settings, at the start and on a save", async () => {
    process.env.HARNESS__STUDIO__TESTBENCH__MAX_CALLS = "1";
    let booted = await boot();
    try {
      const { base } = booted;
      const read = await call(base, "GET", "/agents/settings");
      expect(read.status, read.text).toBe(200);
      expect(read.body.testCalls).toBe(1);
      const saved = await call(base, "PUT", "/agents/settings", read.body);
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toEqual(read.body);
      const above = await call(base, "PUT", "/agents/settings", { testCalls: 30 });
      expect(above.status, above.text).toBe(400);
      const agent = await createAgent(base, { name: "Ceiling agent", persona: "persona" });
      const first = await call(base, "POST", `/agents/${agent.id}/test`, { input: "first" });
      expect(first.status, first.text).toBe(201);
      const second = await call(base, "POST", `/agents/${agent.id}/test`, { input: "second" });
      expect(second.status, second.text).toBe(429);
      const third = await call(base, "POST", `/agents/${agent.id}/test`, { input: "third" });
      expect(third.status, third.text).toBe(429);
    } finally {
      await close(booted.server);
      delete process.env.HARNESS__STUDIO__TESTBENCH__MAX_CALLS;
    }

    process.env.HARNESS__AGENTIC__MAX_CHILDREN = "1";
    process.env.HARNESS__AGENTIC__MAX_TOKENS = "10000";
    booted = await boot();
    try {
      const { base } = booted;
      const read = await call(base, "GET", "/agents/settings");
      expect(read.status, read.text).toBe(200);
      expect(read.body.maxChildren).toBe(1);
      expect(read.body.maxTokens).toBe(10_000);
      const saved = await call(base, "PUT", "/agents/settings", read.body);
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toEqual(read.body);
      const aboveChildren = await call(base, "PUT", "/agents/settings", { maxChildren: 6 });
      expect(aboveChildren.status, aboveChildren.text).toBe(400);
      const aboveTokens = await call(base, "PUT", "/agents/settings", { maxTokens: 24_000 });
      expect(aboveTokens.status, aboveTokens.text).toBe(400);
      const another = await call(base, "PUT", "/agents/settings", { testCalls: 2 });
      expect(another.status, another.text).toBe(200);
      expect(another.body.maxChildren).toBe(1);
      expect(another.body.maxTokens).toBe(10_000);

      const root = await createAgent(base, { name: "Ceiling root", persona: "root" });
      const started = await call(base, "POST", "/agents/runs", {
        rootAgentId: root.id,
        prompt: "Answer once.",
        wait: true,
      });
      expect(started.status, started.text).toBe(201);
      expect(started.body.budget.maxChildren).toBe(1);
      expect(started.body.budget.maxTokens).toBe(10_000);
    } finally {
      await close(booted.server);
      delete process.env.HARNESS__AGENTIC__MAX_CHILDREN;
      delete process.env.HARNESS__AGENTIC__MAX_TOKENS;
    }
  });
  it("the settings answer the new fields with their defaults", async () => {
    const { server, base } = await boot();
    try {
      const read = await call(base, "GET", "/agents/settings");
      expect(read.status, read.text).toBe(200);
      expect(read.body).toMatchObject({
        worktrees: true,
        tasksAtOnce: 3,
        reviewRounds: 2,
        talk: "under",
        stallMinutes: 20,
        protectedBranches: "main, master",
        followPullRequests: "fix",
        pullRequestSeconds: 30,
      });
    } finally {
      await close(server);
    }
  });

  it("a switch, an option and a text are stored, and a wrong one is refused with its name", async () => {
    const { server, base } = await boot();
    try {
      const saved = await call(base, "PUT", "/agents/settings", {
        worktrees: false,
        talk: "team",
        protectedBranches: "main",
        followPullRequests: "ask",
        pullRequestSeconds: 45,
      });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toMatchObject({
        worktrees: false,
        talk: "team",
        protectedBranches: "main",
        followPullRequests: "ask",
        pullRequestSeconds: 45,
      });
      const kept = await call(base, "GET", "/agents/settings");
      expect(kept.status, kept.text).toBe(200);
      expect(kept.body).toMatchObject({
        worktrees: false,
        talk: "team",
        protectedBranches: "main",
        followPullRequests: "ask",
        pullRequestSeconds: 45,
      });

      const refused: Array<[string, unknown]> = [
        ["worktrees", "yes"],
        ["afterMerge", "both"],
        ["taskNotices", "yes"],
        ["followPullRequests", "always"],
        ["talk", "everyone"],
        ["protectedBranches", "x".repeat(501)],
        ["tasksAtOnce", 13],
        ["reviewRounds", 6],
        ["stallMinutes", 0],
        ["pullRequestSeconds", 14],
        ["pullRequestSeconds", 3601],
      ];
      for (const [field, value] of refused) {
        const answer = await call(base, "PUT", "/agents/settings", { [field]: value });
        expect(answer.status, `${field}: ${answer.text}`).toBe(400);
        expect(answer.text).toContain(field);
      }
      const after = await call(base, "GET", "/agents/settings");
      expect(after.status, after.text).toBe(200);
      expect(after.body).toMatchObject({
        worktrees: false,
        talk: "team",
        protectedBranches: "main",
        tasksAtOnce: 3,
        reviewRounds: 2,
        stallMinutes: 20,
        followPullRequests: "ask",
        pullRequestSeconds: 45,
      });
    } finally {
      await close(server);
    }
  });

  it("talk takes any agent, and refuses another word", async () => {
    const { server, base } = await boot();
    try {
      const saved = await call(base, "PUT", "/agents/settings", {
        talk: "any",
      });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.talk).toBe("any");
      const kept = await call(base, "GET", "/agents/settings");
      expect(kept.status, kept.text).toBe(200);
      expect(kept.body.talk).toBe("any");
      for (const word of ["everyone", "all", ""]) {
        const answer = await call(base, "PUT", "/agents/settings", {
          talk: word,
        });
        expect(answer.status, `${word}: ${answer.text}`).toBe(400);
        expect(answer.text).toContain("talk");
      }
      const after = await call(base, "GET", "/agents/settings");
      expect(after.status, after.text).toBe(200);
      expect(after.body.talk).toBe("any");
    } finally {
      await close(server);
    }
  });

  it("the new defaults reach the teams with no restart", async () => {
    const { server, base } = await boot();
    try {
      const agent = await createAgent(base, { name: "Defaults root", persona: "root" });
      const team = await call(base, "POST", "/hierarchies", {
        name: "Defaults team",
        rootAgentId: agent.id,
      });
      expect(team.status, team.text).toBe(201);
      const hierarchies = await libService<{
        rulesOf(id: string): Promise<{ reviewRounds: number; tasksAtOnce: number }>;
      }>("harness-agent-hierarchies");
      expect(await hierarchies.rulesOf(team.body.id)).toMatchObject({
        reviewRounds: 2,
        tasksAtOnce: 3,
      });
      const saved = await call(base, "PUT", "/agents/settings", {
        reviewRounds: 4,
        tasksAtOnce: 7,
      });
      expect(saved.status, saved.text).toBe(200);
      expect(await hierarchies.rulesOf(team.body.id)).toMatchObject({
        reviewRounds: 4,
        tasksAtOnce: 7,
      });
    } finally {
      await close(server);
    }
  });

  it("the two times are two settings", async () => {
    const { server, base } = await boot();
    try {
      const saved = await call(base, "PUT", "/agents/settings", {
        checkMinutes: 12,
        stallMinutes: 40,
      });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toMatchObject({ checkMinutes: 12, stallMinutes: 40 });

      const checkOnly = await call(base, "PUT", "/agents/settings", { checkMinutes: 7 });
      expect(checkOnly.status, checkOnly.text).toBe(200);
      expect(checkOnly.body).toMatchObject({ checkMinutes: 7, stallMinutes: 40 });

      const stallOnly = await call(base, "PUT", "/agents/settings", { stallMinutes: 90 });
      expect(stallOnly.status, stallOnly.text).toBe(200);
      expect(stallOnly.body).toMatchObject({ checkMinutes: 7, stallMinutes: 90 });

      for (const value of [0, 61]) {
        const refused = await call(base, "PUT", "/agents/settings", { checkMinutes: value });
        expect(refused.status, `${value}: ${refused.text}`).toBe(400);
        expect(refused.text).toContain("checkMinutes");
      }
    } finally {
      await close(server);
    }
  });

  it("the limits of a chain", async () => {
    const { server, base } = await boot();
    try {
      const read = await call(base, "GET", "/agents/settings");
      expect(read.status, read.text).toBe(200);
      expect(read.body).toMatchObject({
        chainDepth: 4,
        chainRequests: 24,
        chainTurns: 48,
        chainTotal: 300,
        chainFailures: 5,
      });
      const saved = await call(base, "PUT", "/agents/settings", {
        chainDepth: 7,
        chainRequests: 40,
        chainTurns: 80,
        chainTotal: 900,
        chainFailures: 9,
      });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body).toMatchObject({
        chainDepth: 7,
        chainRequests: 40,
        chainTurns: 80,
        chainTotal: 900,
        chainFailures: 9,
      });
      const flow = await libService<{ settings(): Record<string, unknown> }>(
        "harness-task-flow"
      );
      expect(flow.settings()).toMatchObject({
        chainDepth: 7,
        chainRequests: 40,
        chainTurns: 80,
        chainTotal: 900,
        chainFailures: 9,
      });
      const answered = await call(base, "GET", "/agents/settings");
      expect(answered.status, answered.text).toBe(200);
      expect(answered.body).toMatchObject({
        chainDepth: 7,
        chainRequests: 40,
        chainTurns: 80,
        chainTotal: 900,
        chainFailures: 9,
      });
      const bounds: Record<string, [number, number]> = {
        chainDepth: [1, 10],
        chainRequests: [1, 200],
        chainTurns: [1, 500],
        chainTotal: [10, 5_000],
        chainFailures: [1, 50],
      };
      for (const [field, [min, max]] of Object.entries(bounds)) {
        for (const value of [min - 1, max + 1]) {
          const refused = await call(base, "PUT", "/agents/settings", {
            [field]: value,
          });
          expect(refused.status, `${field}=${value}: ${refused.text}`).toBe(400);
          expect(refused.text).toContain(field);
        }
        const atMin = await call(base, "PUT", "/agents/settings", {
          [field]: min,
        });
        expect(atMin.status, `${field}=${min}: ${atMin.text}`).toBe(200);
        const atMax = await call(base, "PUT", "/agents/settings", {
          [field]: max,
        });
        expect(atMax.status, `${field}=${max}: ${atMax.text}`).toBe(200);
      }
    } finally {
      await close(server);
    }
  });

  it("the permission of code is kept, published and taken away", async () => {
    const { server, base } = await boot();
    try {
      const created = await createAgent(base, { name: "Code Asker", persona: "asks" });
      expect(created.askCode).toBeUndefined();
      const patched = await call(base, "PATCH", `/agents/${created.id}`, { askCode: true });
      expect(patched.status, patched.text).toBe(200);
      expect(patched.body.askCode).toBe(true);
      const fetched = await call(base, "GET", `/agents/${created.id}`);
      expect(fetched.status, fetched.text).toBe(200);
      expect(fetched.body.askCode).toBe(true);
      const published = await call(base, "POST", `/agents/${created.id}/publish`);
      expect(published.status, published.text).toBe(201);
      const first = await call(base, "GET", `/agents/${created.id}/versions/1`);
      expect(first.status, first.text).toBe(200);
      expect(first.body.snapshot.askCode).toBe(true);
      const cleared = await call(base, "PATCH", `/agents/${created.id}`, { askCode: null });
      expect(cleared.status, cleared.text).toBe(200);
      expect(cleared.body.askCode).toBeUndefined();
      const afterClear = await call(base, "GET", `/agents/${created.id}`);
      expect(afterClear.status, afterClear.text).toBe(200);
      expect(afterClear.body.askCode).toBeUndefined();
      expect(afterClear.body.state).toBe("changed");
      const off = await call(base, "PATCH", `/agents/${created.id}`, { askCode: false });
      expect(off.status, off.text).toBe(200);
      expect(off.body.askCode).toBe(false);
      const second = await call(base, "POST", `/agents/${created.id}/publish`);
      expect(second.status, second.text).toBe(201);
      const versionTwo = await call(base, "GET", `/agents/${created.id}/versions/2`);
      expect(versionTwo.status, versionTwo.text).toBe(200);
      expect(versionTwo.body.snapshot.askCode).toBe(false);
      const restored = await call(base, "POST", `/agents/${created.id}/versions/1/restore`);
      expect(restored.status, restored.text).toBe(201);
      expect(restored.body.askCode).toBe(true);
      const refused = await call(base, "PATCH", `/agents/${created.id}`, { askCode: "yes" });
      expect(refused.status, refused.text).toBe(400);
      expect(refused.text).toContain("askCode");
    } finally {
      await close(server);
    }
  });

  it("a text above the limit is refused with its name", async () => {
    const { server, base } = await boot();
    try {
      for (const field of [
        "leadInstructions",
        "workerInstructions",
        "reviewerInstructions",
      ]) {
        const refused = await call(base, "PUT", "/agents/settings", {
          [field]: "x".repeat(20_001),
        });
        expect(refused.status, `${field}: ${refused.text}`).toBe(400);
        expect(refused.text).toContain(field);
      }
      const saved = await call(base, "PUT", "/agents/settings", {
        leadInstructions: "x".repeat(20_000),
      });
      expect(saved.status, saved.text).toBe(200);
      expect(saved.body.leadInstructions).toBe("x".repeat(20_000));
    } finally {
      await close(server);
    }
  });
});
