/**
 * @module harness/tests/integration/server/budget-limits.test
 * @summary Budget limits of an agent, a run and a task, asking in place of
 * stopping, the cheaper reserve near the alert, and the workflow call gate.
 */
import "reflect-metadata";
import { mkdtempSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import type { CostService } from "../../../src/backend/core/cost/CostService";
import type { InteractionService } from "../../../src/backend/core/interaction/InteractionService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { ApprovalAccessService } from "../../../src/backend/server/auth/approval-access";
import {
  bootHarness,
  request,
  serverUrl,
  sessionsApi,
} from "./server-support";
import { waitFor } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = mkdtempSync(join(tmpdir(), "harness-budget-limits-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
const TOKEN = "budget-limits-token";
for (const dir of [workspaceRoot, harnessHome]) {
  mkdirSync(dir, { recursive: true });
}

delete process.env.HARNESS__APPROVAL__TOKEN;
delete process.env.HARNESS__APPROVAL__ACTOR;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
delete process.env.HARNESS__AI__COST;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const PRICE_MOCK = {
  inputPerMillion: 1000,
  outputPerMillion: 0,
  currency: "USD",
};

interface InteractionRow {
  id: string;
  sessionId: string;
  kind: string;
  status: string;
  payload?: { toolName?: string; arguments?: Record<string, any> };
}

describe("budget limits on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let mock: MockLlmService;
  let rawStream: (body: any, options?: any) => AsyncIterable<string>;
  let cost: CostService;
  let profiles: AgentProfileService;
  let sessions: SessionLogService;
  let tasks: TaskService;
  let workspaceId: string;
  let worker: any;
  let cheapWorker: any;
  let dearWorker: any;
  let altWorker: any;
  let noReserve: any;

  async function call(
    method: string,
    path: string,
    body?: unknown,
    options: { auth?: boolean; headers?: Record<string, string> } = {}
  ) {
    const headers: Record<string, string> = {
      ...(options.auth === false ? {} : { authorization: `Bearer ${TOKEN}` }),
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

  async function clearBudget(): Promise<void> {
    const saved = await call("PUT", "/ai/budget", {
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
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function setBudget(fields: Record<string, any>): Promise<void> {
    const saved = await call("PUT", "/ai/budget", {
      currency: "USD",
      warningThreshold: 0.8,
      hardStopThreshold: 1,
      ...fields,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function companySpent(): Promise<number> {
    const view = await call("GET", "/ai/budget");
    expect(view.status, view.text).toBe(200);
    return view.body.spent;
  }

  /** Makes the company limit reached, on purpose well below what was spent. */
  async function setReachedLimit(onCap: "stop" | "ask" = "stop") {
    cost.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 10_000, outputTokens: 0 },
      pricing: PRICE_MOCK,
    });
    const spent = await companySpent();
    const limit = Math.max(0.000001, Number((spent / 2).toFixed(6)));
    await setBudget({ limit, onCap });
  }

  /** Makes the company limit sit at its warning, with `cheaperAtAlert` on. */
  async function setWarningLimit(extra: Record<string, any> = {}) {
    cost.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 10_000, outputTokens: 0 },
      pricing: PRICE_MOCK,
    });
    const spent = await companySpent();
    const limit = Number((spent / 0.85).toFixed(6));
    await setBudget({ limit, cheaperAtAlert: true, ...extra });
  }

  async function newConversation(
    title: string,
    extra: Record<string, any> = {}
  ): Promise<string> {
    const created = await call("POST", "/sessions", {
      title,
      provider: "mock",
      model: "mock-model",
      ...extra,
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

  async function pendingApprovals(sessionId: string): Promise<InteractionRow[]> {
    const answer = await call("GET", `/interactions?sessionId=${encodeURIComponent(sessionId)}`);
    if (answer.status !== 200) return [];
    return (answer.body as InteractionRow[]).filter(
      (row) => row.kind === "approval" && row.payload?.toolName === "budget_continue"
    );
  }

  async function answerApproval(
    id: string,
    approved: boolean
  ): Promise<{ status: number; text: string; body: any }> {
    return call("POST", `/interactions/${encodeURIComponent(id)}/answer`, {
      answer: { approved },
    });
  }

  function modelCallCount(): number {
    return vi.mocked(mock.mockClient.stream).mock.calls.length;
  }

  async function startTask(
    title: string,
    agentProfileId: string,
    extra: Record<string, any> = {}
  ): Promise<{ id: string; started: any }> {
    const created = await call("POST", "/tasks", {
      title,
      status: "todo",
      agentProfileId,
      workspaceId,
      ...extra,
    });
    expect(created.status, created.text).toBe(201);
    const id = created.body.id;
    const started = await call("POST", `/tasks/${id}/start`, {});
    expect(started.status, started.text).toBe(201);
    return { id, started };
  }

  async function requestHeaderModels(sessionId: string): Promise<string[]> {
    const history = await sessions.history(sessionId);
    return history
      .filter((event) => event.type === "request/header")
      .map((event) => event.payload?.header?.model as string);
  }

  async function budgetFallbacks(sessionId: string): Promise<any[]> {
    const history = await sessions.history(sessionId);
    return history.filter(
      (event) =>
        event.type === "ai/routing-fallback" &&
        event.payload?.reason === "budget"
    );
  }

  async function createProject(name: string, key: string): Promise<string> {
    const created = await call("POST", "/projects", { name, key });
    expect(created.status, created.text).toBe(201);
    return created.body.id;
  }

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "budget-limits" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS],
    });
    baseUrl = serverUrl(server);
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    cost = Service.get<CostService>("harness-cost");
    rawStream = mock.mockClient.stream.bind(mock.mockClient);
    cost.registerPrice("mock", "mock-model", PRICE_MOCK);
    cost.registerPrice("mock", "cheap-model", {
      inputPerMillion: 100,
      outputPerMillion: 0,
      currency: "USD",
    });
    cost.registerPrice("mock", "dearer-model", {
      inputPerMillion: 2000,
      outputPerMillion: 0,
      currency: "USD",
    });
    cost.registerPrice("alt", "alt-cheap", {
      inputPerMillion: 50,
      outputPerMillion: 0,
      currency: "USD",
    });
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    sessions = Service.get<SessionLogService>("harness-sessions");
    tasks = Service.get<TaskService>("harness-tasks");
    const dir = mkdtempSync(join(root, "budget-limits-ws-"));
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: "Budget limits workspace",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId =
      created.body.workspace?.workspaceId ?? created.body.workspaceId;
    vi.spyOn(mock.mockClient, "stream");
    worker = await newProfile("Worker One");
    cheapWorker = await newProfile("Cheap Worker", {
      cheapProvider: "mock",
      cheapModel: "cheap-model",
    });
    dearWorker = await newProfile("Dear Worker", {
      cheapProvider: "mock",
      cheapModel: "dearer-model",
    });
    altWorker = await newProfile("Alt Worker", {
      cheapProvider: "alt",
      cheapModel: "alt-cheap",
    });
    noReserve = await newProfile("Plain Worker");
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
  });

  it("an agent at its limit makes no call in any project, and another goes on", async () => {
    await clearBudget();
    const agentA = await newProfile("Agent A");
    const agentB = await newProfile("Agent B");
    cost.record({
      provider: "mock",
      model: "mock-model",
      usage: { inputTokens: 1000, outputTokens: 0 },
      pricing: PRICE_MOCK,
      agentId: agentA.id,
    });
    await setBudget({ agentCaps: { [agentA.id]: 1 } });
    const projectOne = await createProject("Limits One", "LM1");
    const projectTwo = await createProject("Limits Two", "LM2");
    const callsBefore = modelCallCount();

    const refused: string[] = [];
    for (const [title, projectId] of [
      ["A in one", projectOne],
      ["A in two", projectTwo],
    ] as const) {
      const created = await call("POST", "/tasks", {
        title,
        status: "todo",
        agentProfileId: agentA.id,
        workspaceId,
        projectId,
      });
      expect(created.status, created.text).toBe(201);
      const started = await call("POST", `/tasks/${created.body.id}/start`, {});
      expect(started.status, started.text).toBe(409);
      const text = String(started.body?.error ?? started.text);
      expect(text).toContain(`agent "${agentA.id}" reached 1 of 1 USD`);
      refused.push(text);
    }
    expect(refused).toHaveLength(2);
    expect(modelCallCount()).toBe(callsBefore);

    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const other = await startTask("B in one", agentB.id, {
      projectId: projectOne,
    });
    await waitFor(
      async () => tasks.get(other.id),
      (view) => view.status === "in_review" && !view.holder,
      60_000,
      50
    );
    expect(modelCallCount()).toBe(callsBefore + 1);
  });

  it("a run at its limit stops, and the next message goes on", async () => {
    await clearBudget();
    await setBudget({ perRun: 0.5 });
    const sessionId = await newConversation("Run limit");
    mock.enqueue({
      toolCalls: [
        {
          id: "call-1",
          name: "fs_write",
          arguments: JSON.stringify({ path: "run-limit.txt", content: "hi" }),
        },
      ],
      finishReason: "tool-calls",
      usage: { inputTokens: 1000, outputTokens: 0 },
    });
    const callsBefore = modelCallCount();
    const failure = await send(sessionId, "first", undefined, false);
    expect(failure).toContain('Budget reached: run "');
    expect(failure).toContain("reached 1 of 0.5 USD");
    expect(modelCallCount()).toBe(callsBefore + 1);

    mock.enqueue({
      text: "Noted.",
      finishReason: "stop",
      usage: { inputTokens: 10, outputTokens: 0 },
    });
    expect(await send(sessionId, "second", undefined, false)).toBeUndefined();
    expect(modelCallCount()).toBe(callsBefore + 2);
  });

  it("a task with no limit takes the one for each task", async () => {
    await clearBudget();
    await setBudget({ perTask: 0.5 });
    const task = await tasks.create({
      title: "Per task",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    mock.enqueue({
      toolCalls: [
        {
          id: "call-1",
          name: "fs_write",
          arguments: JSON.stringify({ path: "per-task.txt", content: "hi" }),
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
    expect(waiting.waiting?.why).toBe(
      'task "Per task" reached 1 of 0.5 USD'
    );
    expect(modelCallCount()).toBe(callsBefore + 1);
  });

  it("a task starts under a limit that asks, and its first call asks", async () => {
    await clearBudget();
    await setReachedLimit("ask");
    const task = await tasks.create({
      title: "Ask first",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    const callsBefore = modelCallCount();
    const started = await call("POST", `/tasks/${task.id}/start`, {});
    expect(started.status, started.text).toBe(201);
    const withSession = await waitFor(
      async () => tasks.get(task.id),
      (view) => Boolean(view.sessionId) && view.status === "in_progress",
      60_000,
      50
    );
    expect(withSession.waiting?.on).not.toBe("budget");
    const [approval] = await waitFor(
      () => pendingApprovals(withSession.sessionId as string),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    expect(approval.payload?.arguments?.cap).toBe("company");
    expect(approval.payload?.arguments?.limit).toBeGreaterThan(0);
    expect(modelCallCount()).toBe(callsBefore);

    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const allowed = await answerApproval(approval.id, true);
    expect(allowed.status, allowed.text).toBe(201);
    await waitFor(
      async () => tasks.get(task.id),
      (view) =>
        view.status === "in_review" &&
        view.waiting?.on === "person" &&
        !view.holder,
      60_000,
      50
    );
    expect(modelCallCount()).toBe(callsBefore + 1);
  });

  it("asks, and allowed goes on until the end of the turn", async () => {
    await clearBudget();
    await setReachedLimit("ask");
    const sessionId = await newConversation("Ask allowed", { workspaceId });
    mock.enqueue({
      toolCalls: [
        {
          id: "call-1",
          name: "fs_write",
          arguments: JSON.stringify({ path: "ask-allowed.txt", content: "hi" }),
        },
      ],
      finishReason: "tool-calls",
      usage: { inputTokens: 1000, outputTokens: 0 },
    });
    mock.enqueue({
      text: "Done.",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const callsBefore = modelCallCount();
    const pending = send(sessionId, "go", undefined, false);
    const [approval] = await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    expect(modelCallCount()).toBe(callsBefore);
    const allowed = await answerApproval(approval.id, true);
    expect(allowed.status, allowed.text).toBe(201);
    expect(await pending).toBeUndefined();
    expect(modelCallCount()).toBe(callsBefore + 2);
    expect(await pendingApprovals(sessionId)).toEqual([]);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message").length
    ).toBeGreaterThanOrEqual(2);
    const beforeAgain = modelCallCount();
    const again = send(sessionId, "again", undefined, false);
    const [approvalAgain] = await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    expect(modelCallCount()).toBe(beforeAgain);
    const deniedAgain = await answerApproval(approvalAgain.id, false);
    expect(deniedAgain.status, deniedAgain.text).toBe(201);
    expect(await again).toContain("Budget reached: company reached");
  });

  it("denied, it stops as a limit that stops", async () => {
    await clearBudget();
    await setReachedLimit("ask");
    const sessionId = await newConversation("Ask denied");
    const callsBefore = modelCallCount();
    const pending = send(sessionId, "go", undefined, false);
    const [approval] = await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    const denied = await answerApproval(approval.id, false);
    expect(denied.status, denied.text).toBe(201);
    const failure = await pending;
    expect(failure).toContain("Budget reached: company reached");
    expect(modelCallCount()).toBe(callsBefore);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message")
    ).toHaveLength(0);
    expect(await pendingApprovals(sessionId)).toEqual([]);
  });

  it("a stop of the person ends the question and the turn", async () => {
    await clearBudget();
    await setReachedLimit("ask");
    const task = await tasks.create({
      title: "Person stops",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    const callsBefore = modelCallCount();
    const started = await call("POST", `/tasks/${task.id}/start`, {});
    expect(started.status, started.text).toBe(201);
    const withSession = await waitFor(
      async () => tasks.get(task.id),
      (view) => Boolean(view.sessionId) && view.status === "in_progress",
      60_000,
      50
    );
    const sessionId = withSession.sessionId as string;
    await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    const cancelled = await call(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      {}
    );
    expect(cancelled.status, cancelled.text).toBe(201);
    const settled = await waitFor(
      async () => ({
        task: await tasks.get(task.id),
        approvals: await pendingApprovals(sessionId),
      }),
      (value) =>
        value.approvals.length === 0 && value.task.status !== "in_progress",
      60_000,
      50
    );
    expect(settled.task.waiting?.on).not.toBe("budget");
    expect(modelCallCount()).toBe(callsBefore);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message")
    ).toHaveLength(0);
  });

  it("asks above the amount, and denied makes no call", async () => {
    await clearBudget();
    await setBudget({ askAbove: 1 });
    const sessionId = await newConversation("Ask above denied", { workspaceId });
    cost.record({
      provider: "mock",
      model: "mock-model",
      sessionId,
      usage: { inputTokens: 2000, outputTokens: 0 },
      pricing: PRICE_MOCK,
    });
    const callsBefore = modelCallCount();
    const pending = send(sessionId, "go", undefined, false);
    const [approval] = await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    expect(String(approval.payload?.arguments?.spent ?? "")).toBe("2");
    expect(String(approval.payload?.arguments?.limit ?? "")).toBe("1");
    expect(modelCallCount()).toBe(callsBefore);
    const denied = await answerApproval(approval.id, false);
    expect(denied.status, denied.text).toBe(201);
    const failure = await pending;
    expect(failure).toContain("This request may cost about");
    expect(modelCallCount()).toBe(callsBefore);
    expect(await pendingApprovals(sessionId)).toEqual([]);
  });

  it("a stop of the person ends that question too", async () => {
    await clearBudget();
    await setBudget({ askAbove: 1 });
    const sessionId = await newConversation("Ask above stopped", { workspaceId });
    cost.record({
      provider: "mock",
      model: "mock-model",
      sessionId,
      usage: { inputTokens: 2000, outputTokens: 0 },
      pricing: PRICE_MOCK,
    });
    const callsBefore = modelCallCount();
    const pending = send(sessionId, "go", undefined, false);
    await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    const cancelled = await call(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      {}
    );
    expect(cancelled.status, cancelled.text).toBe(201);
    await pending;
    await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 0,
      30_000,
      25
    );
    expect(modelCallCount()).toBe(callsBefore);
    const history = await sessions.history(sessionId);
    expect(
      history.filter((event) => event.type === "assistant/message")
    ).toHaveLength(0);
  });

  it("a limited device cannot allow it", async () => {
    await clearBudget();
    await setReachedLimit("ask");
    const sessionId = await newConversation("Limited device");
    const pending = send(sessionId, "go", undefined, false);
    const [approval] = await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 1,
      60_000,
      50
    );
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      authorization: `Bearer ${TOKEN}`,
      [REMOTE_VISITOR]: limited,
    } as unknown as Record<string, string>;
    const access = Service.get<ApprovalAccessService>(
      APPROVAL_ACCESS_SERVICE_KEY
    );
    const grant = await access.verify(headers);
    expect(grant.via).toBe("device");
    const interactions = Service.get<InteractionService>("harness-interactions");
    let error: any;
    try {
      await interactions.submit(approval.id, {
        answer: { approved: true },
        authorization: { actor: grant.actor, credentialSource: grant.via },
      });
    } catch (caught: unknown) {
      error = caught;
    }
    expect(error?.code, error?.message).toBe(403);
    expect((await pendingApprovals(sessionId)).map((row) => row.id)).toEqual([
      approval.id,
    ]);
    const cancelled = await call(
      "POST",
      `/sessions/${encodeURIComponent(sessionId)}/turns/current/cancel`,
      {}
    );
    expect(cancelled.status, cancelled.text).toBe(201);
    await pending;
    await waitFor(
      () => pendingApprovals(sessionId),
      (rows) => rows.length === 0,
      30_000,
      25
    );
  });

  it("from the alert on, the first reserve answers and the conversation says it", async () => {
    await clearBudget();
    await setWarningLimit();
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const { id } = await startTask("Cheaper", cheapWorker.id);
    const settled = await waitFor(
      async () => tasks.get(id),
      (view) =>
        view.status === "in_review" &&
        view.waiting?.on === "person" &&
        !view.holder,
      60_000,
      50
    );
    const sessionId = settled.sessionId as string;
    expect(await requestHeaderModels(sessionId)).toEqual(["cheap-model"]);
    expect(await budgetFallbacks(sessionId)).toHaveLength(1);
  });

  it("an agent with no reserve goes on with its model", async () => {
    await clearBudget();
    await setWarningLimit();
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const { id } = await startTask("No reserve", noReserve.id);
    const settled = await waitFor(
      async () => tasks.get(id),
      (view) =>
        view.status === "in_review" &&
        view.waiting?.on === "person" &&
        !view.holder,
      60_000,
      50
    );
    const sessionId = settled.sessionId as string;
    expect(await requestHeaderModels(sessionId)).toEqual(["mock-model"]);
    expect(await budgetFallbacks(sessionId)).toEqual([]);
  });

  it("a reserve at the limit of its provider is not used", async () => {
    await clearBudget();
    cost.record({
      provider: "alt",
      model: "alt-cheap",
      usage: { inputTokens: 1000, outputTokens: 0 },
      pricing: {
        inputPerMillion: 50,
        outputPerMillion: 0,
        currency: "USD",
      },
    });
    await setWarningLimit({ providerCaps: { alt: 0.05 } });
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const { id } = await startTask("Alt capped", altWorker.id);
    const settled = await waitFor(
      async () => tasks.get(id),
      (view) =>
        view.status === "in_review" &&
        view.waiting?.on === "person" &&
        !view.holder,
      60_000,
      50
    );
    const sessionId = settled.sessionId as string;
    expect(await requestHeaderModels(sessionId)).toEqual(["mock-model"]);
    expect(await budgetFallbacks(sessionId)).toEqual([]);
  });

  it("a dearer reserve is not used", async () => {
    await clearBudget();
    await setWarningLimit();
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      usage: { inputTokens: 100, outputTokens: 0 },
    });
    const { id } = await startTask("Dearer", dearWorker.id);
    const settled = await waitFor(
      async () => tasks.get(id),
      (view) =>
        view.status === "in_review" &&
        view.waiting?.on === "person" &&
        !view.holder,
      60_000,
      50
    );
    const sessionId = settled.sessionId as string;
    expect(await requestHeaderModels(sessionId)).toEqual(["mock-model"]);
    expect(await budgetFallbacks(sessionId)).toEqual([]);
  });

  it("a model block of a workflow makes no call at the limit", async () => {
    await clearBudget();
    await setReachedLimit("stop");
    const notify = {
      id: "notify",
      kind: "notify",
      message: "{{last}}",
    };
    const llmDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "llm",
          kind: "llm",
          prompt: "Hi {{input}}",
          provider: "mock",
          model: "mock-model",
        },
        notify,
      ],
      edges: [
        { from: "trigger", to: "llm" },
        { from: "llm", to: "notify" },
      ],
      entry: "trigger",
    };
    const reserveDocument = {
      nodes: [
        { id: "trigger", kind: "trigger" },
        {
          id: "agent",
          kind: "agent",
          agentId: cheapWorker.id,
          model: "mock-model",
          prompt: "Work {{input}}",
        },
        notify,
      ],
      edges: [
        { from: "trigger", to: "agent" },
        { from: "agent", to: "notify" },
      ],
      entry: "trigger",
    };
    const runWorkflow = async (document: unknown) => {
      const created = await call("POST", "/workflows", {
        name: "Budget workflow",
        document,
      });
      expect(created.status, created.text).toBe(201);
      const run = await call("POST", `/workflows/${created.body.id}/run`, {
        input: "hi",
      });
      expect(run.status, run.text).toBe(201);
      return run.body;
    };
    const callsBefore = modelCallCount();

    const without = await runWorkflow(llmDocument);
    expect(without.status).toBe("failed");
    expect(without.error).toContain("Budget reached: company reached");
    const withReserve = await runWorkflow(reserveDocument);
    expect(withReserve.status).toBe("failed");
    expect(withReserve.error).toContain("Budget reached: company reached");
    expect(modelCallCount()).toBe(callsBefore);

    await setBudget({ onCap: "ask" });
    const asking = await runWorkflow(llmDocument);
    expect(asking.status).toBe("failed");
    expect(asking.error).toContain("Budget reached: company reached");
    expect(modelCallCount()).toBe(callsBefore);
  });

  it("at most the calls under way pass the limit", async () => {
    await clearBudget();
    await setBudget({ onCap: "stop" });
    const spent = await companySpent();
    const limit = Number((spent + 0.5).toFixed(6));
    await setBudget({ limit, onCap: "stop" });
    const first = await newConversation("Under way one");
    const second = await newConversation("Under way two");
    mock.enqueue({
      text: "One.",
      finishReason: "stop",
      usage: { inputTokens: 1000, outputTokens: 0 },
    });
    mock.enqueue({
      text: "Two.",
      finishReason: "stop",
      usage: { inputTokens: 1000, outputTokens: 0 },
    });
    const entered: any[] = [];
    let release!: () => void;
    const barrier = new Promise<void>((resolve) => {
      release = resolve;
    });
    const streamSpy = vi.mocked(mock.mockClient.stream);
    streamSpy.mockImplementation((async function* (body: any, options: any = {}) {
      entered.push(body);
      if (entered.length >= 2) release();
      await barrier;
      yield* rawStream(body, options);
    } as unknown) as typeof mock.mockClient.stream);
    const callsBefore = modelCallCount();
    try {
      const one = send(first, "one", undefined, false);
      const two = send(second, "two", undefined, false);
      await waitFor(() => entered.length, (count) => count >= 2, 30_000, 25);
      release();
      expect(await one).toBeUndefined();
      expect(await two).toBeUndefined();
    } finally {
      streamSpy.mockImplementation((async function* (
        body: any,
        options: any = {}
      ) {
        yield* rawStream(body, options);
      } as unknown) as typeof mock.mockClient.stream);
    }
    expect(modelCallCount()).toBe(callsBefore + 2);
    const third = await newConversation("Over the limit");
    const failure = await send(third, "three", undefined, false);
    expect(failure).toContain("Budget reached: company reached");
  });
});
