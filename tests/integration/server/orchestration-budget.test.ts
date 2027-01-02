/**
 * @module harness/tests/integration/server/orchestration-budget.test
 * @summary Budget caps on the real server: the gate before each model call,
 * the task that waits for the person, the caps after a restart and the rows
 * of the runs.
 */
import "reflect-metadata";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { Injectables } from "@decaf-ts/injectable-decorators";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { CostService } from "../../../src/backend/core/cost/CostService";
import type { AgentHierarchyService } from "../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { LlmRequest } from "../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { ProjectService } from "../../../src/backend/core/project/ProjectService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { TaskController } from "../../../src/backend/server/controllers/tasks.controller";
import { TaskRoutingService } from "../../../src/backend/core/task/TaskRoutingService";
import { gitCommand } from "./git-server-support";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
  sessionsApi,
} from "./server-support";
import { waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = mkdtempSync(join(tmpdir(), "harness-orchestration-budget-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
const TOKEN = "orchestration-budget-token";
for (const dir of [workspaceRoot, harnessHome]) mkdirSync(dir, { recursive: true });

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
delete process.env.HARNESS__AI__COST;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const MEMORY_PLUGIN = "@decaf-ts/harness-memory";

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function userText(request: LlmRequest): string {
  return [...(request.messages ?? [])]
    .filter((message) => message.role === "user")
    .map((message) => textContent(message.content))
    .join("\n");
}

describe("budget caps on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let cost: CostService;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let projects: ProjectService;
  let sessions: SessionLogService;
  let flow: TaskFlowService;
  let tasks: TaskService;
  let workspaceId: string;
  let worker: any;
  let lead: any;
  let requests: LlmRequest[];

  async function call(
    method: string,
    path: string,
    body?: unknown,
    options: { auth?: boolean; headers?: Record<string, string> } = {}
  ) {
    const headers: Record<string, string> = {
      ...(options.auth === false
        ? {}
        : { authorization: `Bearer ${TOKEN}` }),
      ...(options.headers ?? {}),
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    return request(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  async function newProfile(
    name: string,
    extra: Record<string, any> = {}
  ): Promise<any> {
    return profiles.create({
      name,
      description: `${name} description`,
      persona: `${name.toUpperCase()}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });
  }

  async function newTeam(
    name: string,
    options: Record<string, any> = {}
  ): Promise<string> {
    const team = await hierarchies.create({
      name,
      rootAgentId: lead.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
      ...options,
    });
    return team.id;
  }

  async function companyBudget(limit: number): Promise<void> {
    const saved = await call("PUT", "/ai/budget", {
      limit,
      currency: "USD",
      warningThreshold: 0.8,
      hardStopThreshold: 1,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function companySpent(): Promise<number> {
    const view = await call("GET", "/ai/budget");
    expect(view.status, view.text).toBe(200);
    return view.body.spent;
  }

  async function newConversation(title: string): Promise<string> {
    const created = await call("POST", "/sessions", {
      title,
      provider: "mock",
      model: "mock-model",
    });
    expect(created.status, created.text).toBe(201);
    return created.body.sessionId;
  }

  async function send(
    sessionId: string,
    content: string,
    usage = { inputTokens: 1000, outputTokens: 0 },
    withResponse = true
  ): Promise<string | undefined> {
    if (withResponse) {
      mock.enqueue({ text: "Noted.", finishReason: "stop", usage });
    }
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/messages`,
      { content }
    );
    expect(sent.status, sent.text).toBe(201);
    const api = await sessionsApi(server);
    await api.whenIdle(sessionId);
    return api.failureOf(sessionId);
  }

  async function costRows(): Promise<number> {
    return cost.rows().length;
  }

  function modelCallCount(): number {
    return vi.mocked(mock.mockClient.stream).mock.calls.length;
  }

  async function gitRepoWorkspace(name: string): Promise<{
    dir: string;
    workspaceId: string;
  }> {
    const dir = mkdtempSync(join(root, `${name}-`));
    writeFileSync(join(dir, "README.md"), "hello\n", "utf8");
    gitCommand(dir, "init", "-q", "-b", "main");
    gitCommand(dir, "config", "user.name", "Test User");
    gitCommand(dir, "config", "user.email", "test@example.com");
    gitCommand(dir, "add", ".");
    gitCommand(dir, "commit", "-q", "-m", "initial");
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: name,
    });
    expect(created.status, created.text).toBe(201);
    return {
      dir,
      workspaceId:
        created.body.workspace?.workspaceId ?? created.body.workspaceId,
    };
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "orchestration-budget" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [
        ...DEFAULT_ENABLED_PLUGINS,
        MEMORY_PLUGIN,
        "@decaf-ts/harness-rewind",
      ],
    });
    baseUrl = serverUrl(server);
    bus = Service.get<EventBus>("harness-event-bus");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    cost = Service.get<CostService>("harness-cost");
    cost.registerPrice("mock", "mock-model", {
      inputPerMillion: 1000,
      outputPerMillion: 0,
      currency: "USD",
    });
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    hierarchies = Service.get<AgentHierarchyService>("harness-agent-hierarchies");
    projects = Service.get<ProjectService>("harness-projects");
    sessions = Service.get<SessionLogService>("harness-sessions");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    tasks = Service.get<TaskService>("harness-tasks");
    requests = [];
    bus.register("agent/request", "serial", (request: LlmRequest) => {
      requests.push(request);
      return undefined;
    });
    workspaceId = await (async () => {
      const dir = mkdtempSync(join(root, "budget-workspace-"));
      const created = await call("POST", "/workspaces", {
        path: dir,
        title: "Budget workspace",
      });
      expect(created.status, created.text).toBe(201);
      return (
        created.body.workspace?.workspaceId ?? created.body.workspaceId
      ) as string;
    })();
    vi.spyOn(mock.mockClient, "stream");
    lead = await newProfile("Lead One", { description: "Leads the team" });
    worker = await newProfile("Worker One", { description: "Does the work" });
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
  });

  it("with no cap an ordinary conversation makes the same calls as before", async () => {
    const sessionId = await newConversation("Plain talk");
    requests.length = 0;
    const before = await costRows();
    expect(await send(sessionId, "first")).toBeUndefined();
    expect(await send(sessionId, "second")).toBeUndefined();
    expect(requests.filter((r) => r.sessionId === sessionId)).toHaveLength(2);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message")
    ).toHaveLength(2);
    await waitFor(() => costRows(), (count) => count >= before + 2, 10_000, 10);
  });

  it("at the cap no other model call is made, and an ordinary conversation fails with the text, keeps the message and calls no model", async () => {
    const spent = await companySpent();
    await companyBudget(Number((spent + 1).toFixed(6)));
    const sessionId = await newConversation("Capped talk");
    const beforeRows = await costRows();
    expect(await send(sessionId, "first")).toBeUndefined();
    await waitFor(() => costRows(), (count) => count >= beforeRows + 1, 10_000, 10);
    const callsBefore = modelCallCount();
    const rowsBefore = await costRows();
    const failure = await send(sessionId, "second", undefined, false);
    expect(failure).toContain("Budget reached: company reached");
    expect(failure).toContain("Raise it in the settings, or in the card of the task, and send again.");
    expect(modelCallCount()).toBe(callsBefore);
    expect(await costRows()).toBe(rowsBefore);
    const history = await sessions.history(sessionId);
    expect(
      history.some(
        (event) =>
          event.type === "user/message" &&
          JSON.stringify(event.payload).includes("second")
      )
    ).toBe(true);
    expect(
      history.filter((event) => event.type === "assistant/message")
    ).toHaveLength(1);
    await companyBudget(100_000);
  });

  it("the task waits for the person and names the cap; raised and tried again, it goes on in the same conversation", async () => {
    await companyBudget(100_000);
    const task = await tasks.create({
      title: "Login",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
      budgetUsd: 1,
    });
    mock.enqueue({
      toolCalls: [
        {
          id: "call-1",
          name: "fs_write",
          arguments: JSON.stringify({ path: "note.txt", content: "hi" }),
        },
      ],
      finishReason: "tool-calls",
      usage: { inputTokens: 1000, outputTokens: 0 },
    });
    const callsBefore = modelCallCount();
    const started = await call("POST", `/tasks/${task.id}/start`, {});
    expect(started.status, started.text).toBe(201);
    const waiting = await waitFor(
      async () => tasks.get(task.id),
      (view) =>
        view.status === "blocked" &&
        view.waiting?.on === "budget" &&
        Boolean(view.sessionId),
      60_000,
      50
    );
    expect(waiting.waiting).toEqual({
      on: "budget",
      who: "person",
      why: 'task "Login" reached 1 of 1 USD',
    });
    expect(waiting.attempts ?? 0).toBe(0);
    expect(waiting.holder).toBeUndefined();
    const runId = waiting.runId;
    const sessionId = waiting.sessionId;
    expect(runId).toBeTruthy();
    expect(modelCallCount() - callsBefore).toBe(1);
    const thread = await tasks.wholeThread(task.id);
    expect(
      thread.some(
        (row) =>
          row.kind === "status" &&
          row.author === "program" &&
          row.text === 'task "Login" reached 1 of 1 USD'
      )
    ).toBe(true);

    const raised = await call("PATCH", `/tasks/${task.id}`, {
      budgetUsd: 5,
    });
    expect(raised.status, raised.text).toBe(200);
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const retried = await call("POST", `/tasks/${task.id}/retry`, {});
    expect(retried.status, retried.text).toBe(201);
    const done = await waitFor(
      async () => tasks.get(task.id),
      (view) =>
        view.status === "in_review" &&
        view.waiting?.on === "person" &&
        !view.holder,
      60_000,
      50
    );
    expect(done.runId).toBe(runId);
    expect(done.sessionId).toBe(sessionId);
    expect(modelCallCount() - callsBefore).toBe(2);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message").length
    ).toBeGreaterThanOrEqual(2);
  });

  it("a task that would start stays and says why, and starts after another is tried again", async () => {
    await companyBudget(100_000);
    const first = await tasks.create({
      title: "First capped",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
      budgetUsd: 0,
    });
    const second = await tasks.create({
      title: "Second capped",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
      budgetUsd: 0,
    });
    const requester = await newConversation("Requester talk");
    await tasks.settle(first.id, { requesterSessionId: requester });
    await tasks.settle(second.id, { requesterSessionId: requester });
    await flow.recover();
    const both = await waitFor(
      async () =>
        Promise.all([tasks.get(first.id), tasks.get(second.id)]),
      (views) =>
        views.every(
          (view) =>
            view.status === "todo" &&
            view.waiting?.on === "budget" &&
            view.waiting?.why.includes("reached 0 of 0 USD")
        ),
      30_000,
      25
    );
    expect(both.map((view) => view.waiting?.why)).toEqual([
      'task "First capped" reached 0 of 0 USD',
      'task "Second capped" reached 0 of 0 USD',
    ]);
    expect(both.every((view) => !view.runId)).toBe(true);

    const clearedSecond = await call("PATCH", `/tasks/${second.id}`, {
      budgetUsd: null,
    });
    expect(clearedSecond.status, clearedSecond.text).toBe(200);
    expect(clearedSecond.body.budgetUsd).toBeUndefined();
    const clearedFirst = await call("PATCH", `/tasks/${first.id}`, {
      budgetUsd: null,
    });
    expect(clearedFirst.status, clearedFirst.text).toBe(200);
    mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
    mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
    const retried = await call("POST", `/tasks/${first.id}/retry`, {});
    expect(retried.status, retried.text).toBe(201);
    const started = await waitFor(
      async () =>
        Promise.all([tasks.get(first.id), tasks.get(second.id)]),
      (views) =>
        views.every(
          (view) =>
            view.status === "in_review" &&
            view.waiting?.on === "person" &&
            !view.holder
        ),
      60_000,
      50
    );
    expect(started.every((view) => Boolean(view.runId))).toBe(true);
    expect(started.every((view) => view.waiting?.on === "person")).toBe(true);
  });

  it("a call of a continued run and one of a review have project, task, agent and run", async () => {
    await companyBudget(100_000);
    const repo = await gitRepoWorkspace("budget-review");
    const project = await projects.create({
      name: "Budget project",
      key: "BUD",
      workspaceId: repo.workspaceId,
    });
    const reviewer = await newProfile("Budget Reviewer", {
      description: "Reviews the work",
    });
    const team = await newTeam("Budget review team", {
      reviewerAgentId: reviewer.id,
    });
    const task = await tasks.create({
      title: "Budgeted code",
      description: "Do the work",
      status: "todo",
      kind: "code",
      projectId: project.id,
      workspaceId: repo.workspaceId,
      agentProfileId: worker.id,
      budgetUsd: 1,
    });
    await tasks.settle(task.id, { teamId: team, worktrees: true });
    const dispose = bus.register(
      "agent/request",
      "serial",
      (payload: LlmRequest) => {
        const text = userText(payload);
        if (text.includes("Review, round ")) {
          mock.enqueue({
            text: "Looks good.\nVERDICT: APPROVE",
            finishReason: "stop",
            usage: { inputTokens: 50, outputTokens: 0 },
          });
          return undefined;
        }
        if (
          text.includes("Title: Budgeted code") &&
          (payload.messages ?? []).some((message) => message.role === "tool")
        ) {
          mock.enqueue({
            text: "Done.\nSTATUS: DONE",
            finishReason: "stop",
            usage: { inputTokens: 100, outputTokens: 0 },
          });
        }
        return undefined;
      }
    );
    try {
      mock.enqueue({
        toolCalls: [
          {
            id: "call-change",
            name: "fs_write",
            arguments: JSON.stringify({
              path: "change.txt",
              content: "work\n",
            }),
          },
        ],
        finishReason: "tool-calls",
        usage: { inputTokens: 1000, outputTokens: 0 },
      });
      const started = await call("POST", `/tasks/${task.id}/start`, {});
      expect(started.status, started.text).toBe(201);
      const waiting = await waitFor(
        async () => tasks.get(task.id),
        (view) =>
          view.status === "blocked" &&
          view.waiting?.on === "budget" &&
          Boolean(view.runId),
        60_000,
        50
      );
      const workerRunId = waiting.runId;
      const raised = await call("PATCH", `/tasks/${task.id}`, {
        budgetUsd: 5,
      });
      expect(raised.status, raised.text).toBe(200);
      const retried = await call("POST", `/tasks/${task.id}/retry`, {});
      expect(retried.status, retried.text).toBe(201);
      const finished = await waitFor(
        async () => ({
          task: await tasks.get(task.id),
        }),
        (value) =>
          value.task.status === "in_review" &&
          value.task.waiting?.on === "person" &&
          !value.task.holder,
        90_000,
        50
      );
      expect(finished.task.runId).toBe(workerRunId);
    } finally {
      dispose();
    }
    const rows = (await cost.all()).filter(
      (row) => row.taskId === task.id
    ) as any[];
    const workerRows = rows.filter((row) => row.agentId === worker.id);
    const reviewRows = rows.filter((row) => row.agentId === reviewer.id);
    expect(workerRows.length).toBeGreaterThanOrEqual(2);
    expect(reviewRows.length).toBeGreaterThanOrEqual(1);
    for (const row of [...workerRows, ...reviewRows]) {
      expect(row.projectId).toBe(project.id);
      expect(row.taskId).toBe(task.id);
      expect(row.runId).toBeTruthy();
    }
    expect(new Set(workerRows.map((row) => row.runId)).size).toBe(1);
    expect(
      workerRows.every((row) => row.runId === workerRows[0].runId)
    ).toBe(true);
    expect(reviewRows[0].runId).not.toBe(workerRows[0].runId);
  });

  it("a limit reached last month lets the call of this month go on", async () => {
    const spent = await companySpent();
    await companyBudget(Number((spent + 0.5).toFixed(6)));
    const now = new Date();
    const lastMonth = new Date(
      now.getFullYear(),
      now.getMonth() - 1,
      15,
      12
    ).getTime();
    cost.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 10_000_000, outputTokens: 0 },
      pricing: { inputPerMillion: 1000, outputPerMillion: 0, currency: "USD" },
      createdAt: lastMonth,
    });
    const sessionId = await newConversation("New month talk");
    const beforeRows = await costRows();
    const failure = await send(sessionId, "first");
    expect(failure).toBeUndefined();
    await waitFor(() => costRows(), (count) => count >= beforeRows + 1, 10_000, 10);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message")
    ).toHaveLength(1);
    await companyBudget(100_000);
  });

  it("a limited device cannot change a cap", async () => {
    const task = await tasks.create({
      title: "Capped card",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      [REMOTE_VISITOR]: limited,
    } as unknown as Record<string, string>;
    const context = new DecafRequestContext({} as any);
    const controller = new TaskController(
      context,
      server.app.get(TaskRoutingService)
    );
    let error: any;
    try {
      await controller.update(task.id, { budgetUsd: 3 }, headers);
    } catch (caught: unknown) {
      error = caught;
    }
    expect(error?.code).toBe(403);
    const unchanged = await tasks.get(task.id);
    expect(unchanged.budgetUsd).toBeUndefined();
  });
});

describe("budget caps across a restart", () => {
  const dataRoot = mkdtempSync(join(tmpdir(), "harness-budget-restart-"));
  const token = "budget-restart-token";

  function clearServices(): void {
    const registry = Injectables.getRegistry() as unknown as {
      cache?: Record<PropertyKey, { instance?: unknown }>;
    };
    for (const key of Reflect.ownKeys(registry.cache ?? {})) {
      const entry = (registry.cache as Record<PropertyKey, { instance?: unknown }>)[key];
      if (entry && typeof entry === "object") entry.instance = undefined;
    }
    resetHarnessProcessState();
  }

  function boot() {
    return bootHarness({
      persistence: { adapter: "fs", root: dataRoot, alias: "budget-restart" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
  }

  it("the caps hold after a restart", async () => {
    process.env.HARNESS__AUTH__TOKEN = token;
    clearServices();
    let sessionId!: string;
    let taskId!: string;
    const first = await boot();
    try {
      const url = serverUrl(first);
      const selector = Service.get<LlmSelector>("harness-llm");
      await selector.ensureReady();
      const mock = selector.providerService as unknown as MockLlmService;
      const cost = Service.get<any>("harness-cost");
      cost.registerPrice("mock", "mock-model", {
        inputPerMillion: 1000,
        outputPerMillion: 0,
        currency: "USD",
      });
      const headers = {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      };

      const budget = await request(`${url}/ai/budget`, {
        method: "PUT",
        headers,
        body: JSON.stringify({
          limit: 1,
          currency: "USD",
          warningThreshold: 0.8,
          hardStopThreshold: 1,
        }),
      });
      expect(budget.status, budget.text).toBe(200);
      const created = await request(`${url}/sessions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: "Across restart",
          provider: "mock",
          model: "mock-model",
        }),
      });
      expect(created.status, created.text).toBe(201);
      sessionId = created.body.sessionId;
      mock.enqueue({
        text: "Noted.",
        finishReason: "stop",
        usage: { inputTokens: 1000, outputTokens: 0 },
      });
      const sent = await request(
        `${url}/sessions/${encodeURIComponent(sessionId)}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ content: "first" }),
        }
      );
      expect(sent.status, sent.text).toBe(201);
      const api = await sessionsApi(first);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      await waitFor(
        async () => (await cost.saved("1970-01-01", "9999-12-31")).length,
        (count: number) => count >= 1,
        15_000,
        25
      );
      const task = await request(`${url}/tasks`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          title: "Persisted cap",
          status: "todo",
          budgetUsd: 2,
        }),
      });
      expect(task.status, task.text).toBe(201);
      taskId = task.body.id;
      expect(task.body.budgetUsd).toBe(2);
    } finally {
      await first.close();
    }

    clearServices();
    const second = await boot();
    try {
      const url = serverUrl(second);
      const selector = Service.get<LlmSelector>("harness-llm");
      await selector.ensureReady();
      const mock = selector.providerService as unknown as MockLlmService;
      const headers = {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      };
      const view = await request(`${url}/ai/budget`, { headers });
      expect(view.status, view.text).toBe(200);
      expect(view.body.limit).toBe(1);
      const task = await request(`${url}/tasks/${taskId}`, { headers });
      expect(task.status, task.text).toBe(200);
      expect(task.body.budgetUsd).toBe(2);
      const sent = await request(
        `${url}/sessions/${encodeURIComponent(sessionId)}/messages`,
        {
          method: "POST",
          headers,
          body: JSON.stringify({ content: "second" }),
        }
      );
      expect(sent.status, sent.text).toBe(201);
      const api = await sessionsApi(second);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toContain(
        "Budget reached: company reached 1 of 1 USD"
      );
      expect(mock.pendingResponses).toBe(0);
      const sessions = Service.get<SessionLogService>("harness-sessions");
      const history = await sessions.history(sessionId);
      expect(
        history.filter((event) => event.type === "assistant/message")
      ).toHaveLength(1);
      expect(
        history.filter((event) => event.type === "user/message")
      ).toHaveLength(2);
    } finally {
      await second.close();
      delete process.env.HARNESS__AUTH__TOKEN;
    }
  });
});
