/**
 * @module harness/tests/integration/server/budget-watch.test
 * @summary The budget watch on the real server with the file adapter: alerts
 * told once and remembered across a restart and a new month, the change log,
 * tasks that waited in todo started when the limit rises or the day ends, the
 * `Budget` update source, the list of budgets and alerts, concurrent changes,
 * the limited device and the routes of the budgets.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { BudgetWatch } from "../../../src/backend/server/services/BudgetWatch";
import { BUDGET_ALERT_CHANNEL } from "../../../src/backend/server/services/BudgetService";
import type { BudgetsView } from "../../../src/backend/server/models/budget.model";
import type { CostService } from "../../../src/backend/core/cost/CostService";
import { spentIn } from "../../../src/backend/core/cost/spent";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { TaskView } from "../../../src/backend/core/task/types";
import { CONNECTION_TYPE, BUDGET_UPDATES } from "../../../src/shared/updates";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir, sleep } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const TOKEN = "budget-watch-token";
const ALIAS = "budget-watch";
const workRoot = mkdtempSync(join(tmpdir(), "harness-budget-watch-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
const dataRoot = join(workRoot, "data");

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
delete process.env.HARNESS__AI__COST;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const PRICE = {
  inputPerMillion: 1_000_000,
  outputPerMillion: 0,
  currency: "USD",
};

const CLEAR = {
  limit: null,
  daily: null,
  currency: "USD",
  warningThreshold: 0.8,
  hardStopThreshold: 1,
  providerCaps: {},
  agentCaps: {},
  perRun: null,
  perTask: null,
  onCap: "stop",
  askAbove: null,
  cheaperAtAlert: false,
};

interface AlertPayload {
  scope: "company" | "project";
  projectId?: string;
  name: string;
  limit: string;
  state: "warning" | "hard-stop";
  ask: boolean;
}

/** Waits by counting real timer ticks, so a frozen `Date` does not stop the clock. */
async function until<T>(
  probe: () => Promise<T>,
  predicate: (value: T) => boolean,
  timeoutMs = 10_000,
  intervalMs = 20
): Promise<T> {
  let waited = 0;
  for (;;) {
    const value = await probe();
    if (predicate(value)) return value;
    if (waited >= timeoutMs) {
      throw new Error(`until timed out after ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, intervalMs));
    waited += intervalMs;
  }
}

describe("harness server integration: the budget watch", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let cost: CostService;
  let bus: EventBus;
  let mock: MockLlmService;
  let tasks: TaskService;
  let flow: TaskFlowService;
  let alerts: AlertPayload[] = [];
  let stopAlerts: (() => void) | undefined;
  let workerId = "";
  let workspaceId = "";
  let requesterId = "";

  const bearer = { authorization: `Bearer ${TOKEN}` };

  async function call<T = any>(
    method: string,
    path: string,
    body?: unknown,
    options: { auth?: boolean; headers?: Record<string, string> } = {}
  ) {
    const headers: Record<string, string> = {
      ...(options.auth === false ? {} : bearer),
      ...(options.headers ?? {}),
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    return request<T>(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  async function bindServices(): Promise<void> {
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    cost = Service.get<CostService>("harness-cost");
    cost.registerPrice("mock", "mock-model", PRICE);
    bus = Service.get<EventBus>("harness-event-bus");
    tasks = Service.get<TaskService>("harness-tasks");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    alerts = [];
    stopAlerts = bus.register(
      BUDGET_ALERT_CHANNEL,
      "emit",
      (payload: AlertPayload) => {
        alerts.push(payload);
      }
    );
  }

  async function startServer(): Promise<void> {
    server = await bootHarness({
      persistence: { adapter: "fs", alias: ALIAS, root: dataRoot } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    await bindServices();
  }

  async function closeServer(): Promise<void> {
    stopAlerts?.();
    stopAlerts = undefined;
    await server.close();
    resetHarnessProcessState();
  }

  function recordCost(
    tokens: number,
    extra: { projectId?: string; agentId?: string } = {}
  ): void {
    cost.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: tokens, outputTokens: 0 },
      ...(extra.projectId ? { projectId: extra.projectId } : {}),
      ...(extra.agentId ? { agentId: extra.agentId } : {}),
    });
  }

  async function waitAlerts(count: number, timeoutMs = 5_000): Promise<void> {
    await until(async () => alerts.length, (n) => n >= count, timeoutMs, 20);
  }

  async function spentNow(): Promise<number> {
    const rows = await cost.all();
    const sum = spentIn(rows, {}, "month", Date.now());
    return sum.amounts.USD ?? 0;
  }

  async function clearBudget(): Promise<void> {
    const saved = await call("PUT", "/ai/budget", CLEAR);
    expect(saved.status, saved.text).toBe(200);
  }

  async function setBudget(fields: Record<string, unknown>): Promise<void> {
    const saved = await call("PUT", "/ai/budget", {
      currency: "USD",
      warningThreshold: 0.8,
      hardStopThreshold: 1,
      ...fields,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function setProjectBudget(
    projectId: string,
    fields: Record<string, unknown> = {}
  ): Promise<any> {
    const saved = await call("PUT", "/ai/budget", {
      scope: "project",
      projectId,
      currency: "USD",
      warningThreshold: 0.8,
      hardStopThreshold: 1,
      ...fields,
    });
    expect(saved.status, saved.text).toBe(200);
    return saved.body;
  }

  async function clearProjectBudget(projectId: string): Promise<void> {
    const saved = await call("PUT", "/ai/budget", {
      scope: "project",
      projectId,
      ...CLEAR,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function newProject(name: string, key: string): Promise<string> {
    const created = await call("POST", "/projects", { name, key });
    expect(created.status, created.text).toBe(201);
    return created.body.id as string;
  }

  async function ensureFlowSetup(): Promise<void> {
    if (!workerId) {
      const profiles = Service.get<AgentProfileService>(
        "harness-agent-profiles"
      );
      const worker = await profiles.create({
        name: "Budget worker",
        description: "Budget worker",
        persona: "You are the budget worker.",
        provider: "mock",
        model: "mock-model",
        toolsMode: "only",
        tools: [],
      });
      workerId = worker.id;
    }
    if (!workspaceId) {
      const dir = join(workspaceRoot, "task-ws");
      mkdirSync(dir, { recursive: true });
      const created = await call("POST", "/workspaces", {
        path: dir,
        title: "Budget watch workspace",
      });
      expect(created.status, created.text).toBe(201);
      workspaceId =
        created.body.workspace?.workspaceId ?? created.body.workspaceId;
    }
    if (!requesterId) {
      const created = await call("POST", "/sessions", {
        title: "Requester",
        provider: "mock",
        model: "mock-model",
      });
      expect(created.status, created.text).toBe(201);
      requesterId = created.body.sessionId;
    }
  }

  function injectVisitor(visitor: RemoteVisitor): () => void {
    const http = server.app.getHttpServer();
    const inject = (incoming: {
      headers: Record<string | symbol, unknown>;
    }) => withRemoteVisitor(incoming.headers, visitor);
    http.prependListener("request", inject);
    return () => http.removeListener("request", inject);
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    await startServer();
  });

  afterAll(async () => {
    vi.useRealTimers();
    await closeServer();
    await removeDir(workRoot);
  });

  it("tells once at the alert and once at the limit", async () => {
    alerts.length = 0;
    await clearBudget();
    recordCost(1);
    await sleep(100);
    expect(alerts).toEqual([]);
    await setBudget({ limit: 2.4 });
    await sleep(100);
    expect(alerts).toEqual([]);
    recordCost(1);
    await waitAlerts(1);
    expect(alerts[0]).toEqual({
      scope: "company",
      name: "",
      limit: "limit",
      state: "warning",
      ask: false,
    });
    recordCost(1);
    await waitAlerts(2);
    expect(alerts[1]).toEqual({
      scope: "company",
      name: "",
      limit: "limit",
      state: "hard-stop",
      ask: false,
    });
    recordCost(1);
    await sleep(300);
    expect(alerts).toHaveLength(2);

    await clearBudget();
    await sleep(100);
    const beforeProvider = alerts.length;
    await setBudget({ providerCaps: { mock: 5 } });
    await waitAlerts(beforeProvider + 1);
    expect(alerts[beforeProvider]).toEqual({
      scope: "company",
      name: "",
      limit: "provider:mock",
      state: "warning",
      ask: false,
    });
    recordCost(1);
    await waitAlerts(beforeProvider + 2);
    expect(alerts[beforeProvider + 1]).toEqual({
      scope: "company",
      name: "",
      limit: "provider:mock",
      state: "hard-stop",
      ask: false,
    });
    recordCost(1);
    await sleep(300);
    expect(alerts).toHaveLength(beforeProvider + 2);

    await setBudget({ hardStopThreshold: 1.5 });
    await sleep(300);
    expect(alerts).toHaveLength(beforeProvider + 2);
    recordCost(1);
    await sleep(300);
    expect(alerts).toHaveLength(beforeProvider + 2);
    await setBudget({ hardStopThreshold: 1 });
    await sleep(300);
    expect(alerts).toHaveLength(beforeProvider + 2);

    await clearBudget();
    await sleep(100);
  });

  it("a restart does not tell again", async () => {
    alerts.length = 0;
    await clearBudget();
    const spent = await spentNow();
    const limit = Number(((spent + 1) / 0.85).toFixed(6));
    await setBudget({ limit });
    await sleep(100);
    expect(alerts).toEqual([]);
    recordCost(1);
    await waitAlerts(1);
    expect(alerts[0]).toMatchObject({
      scope: "company",
      limit: "limit",
      state: "warning",
    });

    await closeServer();
    await startServer();
    await sleep(400);
    expect(alerts).toEqual([]);
    recordCost(1);
    await sleep(500);
    expect(alerts).toEqual([]);
    const view = await call("GET", "/ai/budget");
    expect(view.body.state).toBe("warning");
    await clearBudget();
  });

  it("a new month and a changed limit tell again", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2030, 5, 15, 12, 0, 0));
      alerts.length = 0;
      await clearBudget();
      await setBudget({ limit: 1.25 });
      recordCost(1);
      await waitAlerts(1);
      expect(alerts[0]).toMatchObject({
        scope: "company",
        limit: "limit",
        state: "warning",
      });

      vi.setSystemTime(new Date(2030, 6, 15, 12, 0, 0));
      recordCost(1);
      await waitAlerts(2);
      expect(alerts[1]).toMatchObject({
        scope: "company",
        limit: "limit",
        state: "warning",
      });

      await setBudget({ limit: 0.5 });
      await waitAlerts(3);
      expect(alerts[2]).toMatchObject({
        scope: "company",
        limit: "limit",
        state: "hard-stop",
      });

      await setBudget({ limit: 0.75 });
      await waitAlerts(4);
      expect(alerts[3]).toMatchObject({
        scope: "company",
        limit: "limit",
        state: "hard-stop",
      });
      await sleep(300);
      expect(alerts).toHaveLength(4);
      await clearBudget();
    } finally {
      vi.useRealTimers();
    }
  });

  it("who, before and after are kept", async () => {
    const projectId = "budget-changes";
    const first = await call("PUT", "/ai/budget", {
      scope: "project",
      projectId,
      currency: "USD",
      limit: 40,
    });
    expect(first.status, first.text).toBe(200);
    await sleep(10);
    const second = await call("PUT", "/ai/budget", {
      scope: "project",
      projectId,
      currency: "USD",
      limit: 50,
    });
    expect(second.status, second.text).toBe(200);
    await sleep(10);
    const remove = injectVisitor({
      id: "device-changes",
      label: "Phone",
      terminal: false,
      access: "full",
    });
    try {
      const device = await call("PUT", "/ai/budget", {
        scope: "project",
        projectId,
        currency: "USD",
        limit: 60,
      });
      expect(device.status, device.text).toBe(200);
    } finally {
      remove();
    }
    const page = await call(
      "GET",
      `/changes?subject=budget&subjectId=${encodeURIComponent(projectId)}&page=1&limit=10`
    );
    expect(page.status, page.text).toBe(200);
    expect(page.body.total).toBe(3);
    expect(page.body.rows).toHaveLength(3);
    expect(page.body.rows[0]).toMatchObject({
      by: "device:Phone",
      action: "update",
      subject: "budget",
      subjectId: projectId,
      before: { limit: 50 },
      after: { limit: 60 },
    });
    expect(page.body.rows[1]).toMatchObject({
      by: "person",
      action: "update",
      subject: "budget",
      subjectId: projectId,
      before: { limit: 40 },
      after: { limit: 50 },
    });
    expect(page.body.rows[2]).toMatchObject({
      by: "person",
      action: "update",
      subject: "budget",
      subjectId: projectId,
      before: { limit: 0 },
      after: { limit: 40 },
    });
    await clearProjectBudget(projectId);
  });

  it("a raised limit starts the tasks that waited in todo", async () => {
    await ensureFlowSetup();
    alerts.length = 0;
    await clearBudget();
    const spent = await spentNow();
    const limit = Math.max(0.000001, Number((spent / 2).toFixed(6)));
    await setBudget({ limit, onCap: "stop" });
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 0, outputTokens: 0 },
    });
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 0, outputTokens: 0 },
    });
    const first = await tasks.create({
      title: "Waits for the company limit",
      status: "todo",
      agentProfileId: workerId,
      workspaceId,
    });
    const second = await tasks.create({
      title: "Also waits for the company limit",
      status: "todo",
      agentProfileId: workerId,
      workspaceId,
    });
    await tasks.settle(first.id, { requesterSessionId: requesterId });
    await tasks.settle(second.id, { requesterSessionId: requesterId });
    await flow.recover();
    const waiting = await until(
      async () => Promise.all([tasks.get(first.id), tasks.get(second.id)]),
      (views: TaskView[]) =>
        views.every(
          (view) =>
            view.status === "todo" &&
            view.waiting?.on === "budget" &&
            !view.runId
        ),
      30_000,
      50
    );
    expect(waiting).toHaveLength(2);

    await setBudget({ limit: 1_000_000 });
    const started = await until(
      async () => Promise.all([tasks.get(first.id), tasks.get(second.id)]),
      (views: TaskView[]) =>
        views.every(
          (view) =>
            view.waiting?.on !== "budget" &&
            Boolean(view.runId) &&
            view.status !== "todo"
        ),
      30_000,
      50
    );
    expect(started.every((view) => Boolean(view.runId))).toBe(true);
    await until(
      async () => Promise.all([tasks.get(first.id), tasks.get(second.id)]),
      (views: TaskView[]) =>
        views.every(
          (view) => view.status === "in_review" || view.status === "done"
        ),
      30_000,
      50
    );
    await clearBudget();
    await sleep(100);
  });

  it("midnight starts the tasks that waited", async () => {
    await ensureFlowSetup();
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(new Date(2031, 2, 10, 11, 0, 0));
      alerts.length = 0;
      await clearBudget();
      await setBudget({ daily: 1 });
      recordCost(1);
      await waitAlerts(1);
      expect(alerts[0]).toMatchObject({
        scope: "company",
        limit: "daily",
        state: "hard-stop",
      });
      mock.enqueue({
        text: "Done.\nSTATUS: DONE",
        finishReason: "stop",
        usage: { inputTokens: 0, outputTokens: 0 },
      });
      const task = await tasks.create({
        title: "Waits for the next day",
        status: "todo",
        agentProfileId: workerId,
        workspaceId,
      });
      await tasks.settle(task.id, { requesterSessionId: requesterId });
      await flow.recover();
      await until(
        async () => tasks.get(task.id),
        (view: TaskView) =>
          view.status === "todo" &&
          view.waiting?.on === "budget" &&
          !view.runId,
        30_000,
        50
      );
      const watch = server.app.get(BudgetWatch, { strict: false });
      watch.stop();
      vi.setSystemTime(new Date(2031, 2, 10, 23, 59, 58, 0));
      watch.start();
      vi.setSystemTime(new Date(2031, 2, 11, 0, 0, 0, 50));
      const started = await until(
        async () => tasks.get(task.id),
        (view: TaskView) =>
          view.waiting?.on !== "budget" && Boolean(view.runId),
        15_000,
        50
      );
      expect(started.runId).toBeTruthy();
      await until(
        async () => tasks.get(task.id),
        (view: TaskView) =>
          view.status === "in_review" || view.status === "done",
        30_000,
        50
      );
      await clearBudget();
    } finally {
      vi.useRealTimers();
      const watch = server.app.get(BudgetWatch, { strict: false });
      watch.stop();
      watch.start();
    }
  });

  it("a page that follows Budget is told of a change and of an alert", async () => {
    await clearBudget();
    const projectId = await newProject("Follow budget", "FLW");
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let times = 0;
    const stop = adapter.item(BUDGET_UPDATES, "all", () => {
      times += 1;
    });
    try {
      await until(async () => times, (count) => count >= 1, 10_000, 20);
      const beforeChange = times;
      await setProjectBudget(projectId, { limit: 1.25 });
      await until(async () => times, (count) => count > beforeChange, 10_000, 20);
      const beforeAlert = times;
      recordCost(1, { projectId });
      await until(async () => times, (count) => count > beforeAlert, 10_000, 20);
    } finally {
      stop();
      await clearProjectBudget(projectId);
      await sleep(100);
    }
  });

  it("all limits are read, the ones at alert first", async () => {
    await clearBudget();
    const projectA = await newProject("Alert A", "ALA");
    const projectB = await newProject("Alert B", "ALB");
    const projectC = await newProject("Alert C", "ALC");
    recordCost(2, { projectId: projectA });
    recordCost(1, { projectId: projectB });
    recordCost(1, { projectId: projectC });
    try {
      await setProjectBudget(projectA, { limit: 2.35 });
      await setProjectBudget(projectB, { limit: 0.5 });
      await setProjectBudget(projectC, { limit: 1.05 });
      const spent = await spentNow();
      const companyLimit = Number((spent / 0.83).toFixed(6));
      await setBudget({ limit: companyLimit });
      const view = await call<BudgetsView>("GET", "/ai/budgets");
      expect(view.status, view.text).toBe(200);
      expect(view.body.company.scope).toBe("company");
      expect(view.body.company.state).toBe("warning");
      const projects = new Map(
        view.body.projects.map((entry) => [entry.projectId, entry])
      );
      expect(projects.get(projectA)).toMatchObject({
        name: "Alert A",
        archived: false,
        view: { scope: "project", projectId: projectA, state: "warning" },
      });
      expect(projects.get(projectB)).toMatchObject({
        name: "Alert B",
        archived: false,
        view: { scope: "project", projectId: projectB, state: "hard-stop" },
      });
      expect(projects.get(projectC)).toMatchObject({
        name: "Alert C",
        archived: false,
        view: { scope: "project", projectId: projectC, state: "warning" },
      });
      expect(view.body.alerts[0]).toEqual({
        scope: "project",
        projectId: projectB,
        name: "Alert B",
        limit: "limit",
        label: "",
        spent: 1,
        cap: 0.5,
        currency: "USD",
        state: "hard-stop",
      });
      expect(view.body.alerts[1]).toMatchObject({
        scope: "project",
        projectId: projectC,
        name: "Alert C",
        limit: "limit",
        state: "warning",
      });
      expect(view.body.alerts[2]).toMatchObject({
        scope: "project",
        projectId: projectA,
        name: "Alert A",
        limit: "limit",
        state: "warning",
      });
      expect(view.body.alerts[3]).toMatchObject({
        scope: "company",
        name: "",
        limit: "limit",
        state: "warning",
      });
      expect(view.body.alerts).toHaveLength(4);
      for (const alert of view.body.alerts) {
        expect(alert).not.toHaveProperty("ask");
        expect(alert).not.toHaveProperty("period");
        expect(alert).not.toHaveProperty("alerted");
      }
    } finally {
      await clearBudget();
      await clearProjectBudget(projectA);
      await clearProjectBudget(projectB);
      await clearProjectBudget(projectC);
      await sleep(100);
    }
  });

  it("two changes at the same time are both kept", async () => {
    await clearBudget();
    const [limitSaved, dailySaved] = await Promise.all([
      call("PUT", "/ai/budget", { currency: "USD", limit: 55 }),
      call("PUT", "/ai/budget", { currency: "USD", daily: 7 }),
    ]);
    expect(limitSaved.status, limitSaved.text).toBe(200);
    expect(dailySaved.status, dailySaved.text).toBe(200);
    const view = await call("GET", "/ai/budget");
    expect(view.status, view.text).toBe(200);
    expect(view.body.limit).toBe(55);
    expect(view.body.daily).toBe(7);
    await clearBudget();
    await sleep(100);
  });

  it("a limited device reads and does not change", async () => {
    await clearBudget();
    const before = await call("GET", "/ai/budget");
    const remove = injectVisitor({
      id: "device-budget-limited",
      label: "Phone",
      terminal: false,
      access: "limited",
    });
    try {
      const budgets = await call("GET", "/ai/budgets");
      expect(budgets.status, budgets.text).toBe(200);
      expect(budgets.body.company).toBeDefined();
      const current = await call("GET", "/ai/budget");
      expect(current.status, current.text).toBe(200);
      const refused = await call("PUT", "/ai/budget", { limit: 99 });
      expect(refused.status, refused.text).toBe(403);
      const after = await call("GET", "/ai/budget");
      expect(after.status, after.text).toBe(200);
      expect(after.body.limit).toBe(before.body.limit);
      expect(after.body.daily).toBe(before.body.daily);
    } finally {
      remove();
    }
  });

  it("the routes of the budgets answer 200, 400, 401 and 403", async () => {
    await clearBudget();
    expect((await call("GET", "/ai/budgets")).status).toBe(200);
    expect((await call("GET", "/ai/budget")).status).toBe(200);
    expect(
      (await call("PUT", "/ai/budget", { currency: "USD", limit: 10 })).status
    ).toBe(200);
    await clearBudget();

    const negative = await call("PUT", "/ai/budget", { limit: -1 });
    expect(negative.status, negative.text).toBe(400);
    const missingProject = await call("PUT", "/ai/budget", {
      scope: "project",
    });
    expect(missingProject.status, missingProject.text).toBe(400);

    expect((await call("GET", "/ai/budgets", undefined, { auth: false })).status).toBe(401);
    expect(
      (await call("PUT", "/ai/budget", { limit: 5 }, { auth: false })).status
    ).toBe(401);

    const remove = injectVisitor({
      id: "device-budget-denied",
      label: "Phone",
      terminal: false,
      access: "limited",
    });
    try {
      const refused = await call("PUT", "/ai/budget", { limit: 11 });
      expect(refused.status, refused.text).toBe(403);
    } finally {
      remove();
    }
    const view = await call("GET", "/ai/budget");
    expect(view.body.limit).toBe(0);
  });
});
