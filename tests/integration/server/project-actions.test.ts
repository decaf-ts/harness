/**
 * @module harness/tests/integration/server/project-actions.test
 * @summary Project pause, resume, archive, restore and the change log over the
 * real server, the task flow, workflows and the file adapter across a restart.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import {
  APPROVAL_ACCESS_SERVICE_KEY,
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import type { WorkspaceSettingsService } from "../../../plugins/workspaces/src/backend/services/WorkspaceSettingsService";
import type { ApprovalAccessService } from "../../../src/backend/server/auth/approval-access";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { ProjectService } from "../../../src/backend/core/project/ProjectService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { TaskView } from "../../../src/backend/core/task/types";
import type { WorkflowService } from "../../../src/backend/core/workflow/WorkflowService";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { ChangesController } from "../../../src/backend/server/controllers/changes.controller";
import { ProjectController } from "../../../src/backend/server/controllers/projects.controller";
import { ProjectActionsService } from "../../../src/backend/server/services/ProjectActionsService";
import {
  CONNECTION_TYPE,
  PROJECT_UPDATES,
} from "../../../src/shared/updates";
import { waitFor } from "../../unit/core/tools/support";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "project-actions-token";
const PIN = "4821";
const PIN_HEADER = { "x-harness-approval-pin": PIN };

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

function setEnv(root: string): void {
  mkdirSync(join(root, "ws"), { recursive: true });
  process.env.HARNESS__AUTH__TOKEN = TOKEN;
  process.env.HARNESS__LLM__PROVIDER = "mock";
  process.env.HARNESS__SECRETS__KEY_SECRET = "integration-only-master-key";
  process.env.HARNESS__HOME = join(root, "home");
  process.env.HARNESS__WORKSPACES__ROOTS = join(root, "ws");
  process.env.HARNESS__TOOLS__WORKSPACE_ROOT = join(root, "ws");
}

function clearEnv(): void {
  delete process.env.HARNESS__AUTH__TOKEN;
  delete process.env.HARNESS__LLM__PROVIDER;
  delete process.env.HARNESS__SECRETS__KEY_SECRET;
  delete process.env.HARNESS__HOME;
  delete process.env.HARNESS__WORKSPACES__ROOTS;
  delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
}

const projects = () => Service.get<ProjectService>("harness-projects");
const tasks = () => Service.get<TaskService>("harness-tasks");
const flow = () => Service.get<TaskFlowService>("harness-task-flow");
const profiles = () => Service.get<AgentProfileService>("harness-agent-profiles");
const workflows = () => Service.get<WorkflowService>("harness-workflows");
const settings = () =>
  Service.get<WorkspaceSettingsService>("harness-workspace-settings");

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function agentWorkflow(agentId: string) {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" as const },
      { id: "agent", kind: "agent" as const, agentId, prompt: "Work" },
      { id: "notify", kind: "notify" as const, message: "{{last}}" },
    ],
    edges: [
      { from: "trigger", to: "agent" },
      { from: "agent", to: "notify" },
    ],
    entry: "trigger",
  };
}

async function untilTask(
  id: string,
  predicate: (task: TaskView) => boolean,
  timeout = 20_000
): Promise<TaskView> {
  return waitFor(
    async () => await tasks().get(id),
    predicate,
    timeout,
    25
  );
}

describe("project actions on the real server", () => {
  let root = "";
  let server: HarnessServer;
  let baseUrl = "";
  let mock: MockLlmService;
  let actions: ProjectActionsService;
  let worker: { id: string };

  const api = (
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = {}
  ) =>
    request(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        authorization: `Bearer ${TOKEN}`,
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  async function createProject(name: string) {
    const created = await api("POST", "/projects", { name, key: name.slice(0, 3) });
    expect(created.status, created.text).toBe(201);
    return created.body as { id: string; pausedAt?: number };
  }

  async function createAgent(name: string) {
    return profiles().create({
      name,
      description: name,
      persona: `You are ${name}.`,
      provider: "mock",
      model: "mock-model",
      toolsMode: "only",
      tools: [],
    });
  }

  async function startRunningTask(
    projectId: string,
    agentProfileId: string,
    title: string,
    delayMs = 30_000
  ): Promise<TaskView> {
    const created = await tasks().create({
      title,
      status: "todo",
      projectId,
      agentProfileId,
    });
    mock.enqueue({ text: "held", finishReason: "stop", delayMs });
    await flow().start(created.id, { by: "person" });
    const running = await untilTask(
      created.id,
      (task) =>
        task.status === "in_progress" &&
        Boolean(task.runId) &&
        Boolean(task.sessionId)
    );
    await waitFor(
      () => mock.pendingResponses,
      (pending) => pending === 0,
      10_000,
      10
    );
    return running;
  }

  beforeAll(async () => {
    root = mkdtempSync(join(tmpdir(), "harness-project-actions-"));
    setEnv(root);
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: "project-actions-main",
      } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    actions = server.app.get(ProjectActionsService, { strict: false });
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    worker = await createAgent("Worker");
  });

  afterEach(() => {
    mock.mockClient["responses"].length = 0;
    mock.mockClient["cursor"] = 0;
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await server?.close();
    resetHarnessProcessState();
    clearEnv();
  });

  it("pause and stop puts the tasks back and resume starts them in the same conversation", async () => {
    const project = await createProject("PauseResume");
    const before = await startRunningTask(project.id, worker.id, "Long work");
    const paused = await api("POST", `/projects/${project.id}/pause`, {
      stop: true,
    });
    expect(paused.status, paused.text).toBe(201);
    expect(paused.body.stopped.tasks).toContain(before.id);
    expect(paused.body.project.pausedAt).toBeTypeOf("number");
    const stopped = await tasks().get(before.id);
    expect(stopped.status).toBe("todo");
    expect(stopped.runId).toBe(before.runId);

    mock.enqueue({ text: "Finished.\nSTATUS: DONE", finishReason: "stop" });
    const resumed = await api("POST", `/projects/${project.id}/resume`);
    expect(resumed.status, resumed.text).toBe(201);
    expect(resumed.body.started).toContain(before.id);
    const after = await untilTask(
      before.id,
      (task) =>
        task.runId === before.runId &&
        task.status !== "todo" &&
        task.status !== "in_progress"
    );
    expect(after.runId).toBe(before.runId);
    expect(after.sessionId).toBe(before.sessionId);
  });

  it("stop ends the workflow of a card and one started by hand, and resume starts the card again", async () => {
    const project = await createProject("Workflows");
    const created = await workflows().create({
      name: "Agent workflow",
      projectId: project.id,
      document: agentWorkflow(worker.id),
    });
    const card = await tasks().create({
      title: "Card",
      status: "todo",
      projectId: project.id,
    });
    await tasks().setRoute(card.id, {
      workflowId: created.id,
      agentProfileId: null,
      runId: null,
      sessionId: null,
    });
    mock.enqueue({ text: "card", finishReason: "stop", delayMs: 60_000 });
    await flow().start(card.id, { by: "person" });
    const runningCard = await untilTask(
      card.id,
      (task) =>
        task.status === "in_progress" &&
        Boolean(task.runId) &&
        Boolean(task.workflowId)
    );
    const cardRunId = runningCard.runId!;
    await waitFor(
      () => mock.pendingResponses,
      (pending) => pending === 0,
      10_000,
      10
    );
    mock.enqueue({ text: "hand", finishReason: "stop", delayMs: 60_000 });
    const hand = await workflows().run(created.id, { input: "go", wait: false });
    expect(hand.status).toBe("running");
    await waitFor(
      () => mock.pendingResponses,
      (pending) => pending === 0,
      10_000,
      10
    );

    const paused = await api("POST", `/projects/${project.id}/pause`, {
      stop: true,
    });
    expect(paused.status, paused.text).toBe(201);
    expect(paused.body.stopped.tasks).toContain(card.id);
    expect(paused.body.stopped.workflows).toContain(hand.id);
    const runsAfterPause = await workflows().listRuns(created.id);
    expect(runsAfterPause.find((run) => run.id === cardRunId)?.status).toBe(
      "cancelled"
    );
    expect(runsAfterPause.find((run) => run.id === hand.id)?.status).toBe(
      "cancelled"
    );
    expect((await tasks().get(card.id)).status).toBe("todo");

    mock.enqueue({ text: "again", finishReason: "stop" });
    const resumed = await api("POST", `/projects/${project.id}/resume`);
    expect(resumed.status, resumed.text).toBe(201);
    expect(resumed.body.started).toContain(card.id);
    const runsAfterResume = await workflows().listRuns(created.id);
    const handRuns = runsAfterResume.filter(
      (run) => run.variables?.taskId !== card.id
    );
    expect(handRuns).toHaveLength(1);
    expect(handRuns[0].id).toBe(hand.id);
    expect(handRuns[0].status).toBe("cancelled");
    const cardRuns = runsAfterResume.filter(
      (run) => run.variables?.taskId === card.id
    );
    expect(cardRuns).toHaveLength(2);
    const started = cardRuns.find((run) => run.id !== cardRunId);
    expect(started).toBeDefined();
    expect(started!.status).not.toBe("cancelled");
    await waitFor(
      async () =>
        (await workflows().listRuns(created.id)).find(
          (run) => run.id === started!.id
        )?.status,
      (status) => status !== "running",
      20_000,
      25
    );
  });

  it("a resume with a wide agent and no PIN is 401 and leaves the project paused", async () => {
    await settings().setPin({ pin: PIN });
    const project = await createProject("Wide");
    const profile = await createAgent("Wide agent");
    const first = await startRunningTask(project.id, profile.id, "First wide");
    const second = await startRunningTask(project.id, profile.id, "Second wide");
    const paused = await api("POST", `/projects/${project.id}/pause`, {
      stop: true,
    });
    expect(paused.status, paused.text).toBe(201);
    expect(paused.body.stopped.tasks).toEqual(
      expect.arrayContaining([first.id, second.id])
    );
    await profiles().update(profile.id, { approvalMode: "full" });

    const approvals = Service.get<ApprovalAccessService>(
      APPROVAL_ACCESS_SERVICE_KEY
    );
    const spy = vi.spyOn(approvals, "verifyWhenConfigured");
    const refused = await api("POST", `/projects/${project.id}/resume`);
    expect(refused.status, refused.text).toBe(401);
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await projects().get(project.id)).pausedAt).toBeTypeOf("number");
    expect(await projects().stoppedTasks(project.id)).toEqual(
      expect.arrayContaining([first.id, second.id])
    );

    spy.mockClear();
    mock.enqueue({ text: "one", finishReason: "stop" });
    mock.enqueue({ text: "two", finishReason: "stop" });
    const resumed = await api(
      "POST",
      `/projects/${project.id}/resume`,
      undefined,
      PIN_HEADER
    );
    expect(resumed.status, resumed.text).toBe(201);
    expect(resumed.body.started).toEqual(
      expect.arrayContaining([first.id, second.id])
    );
    expect(spy).toHaveBeenCalledTimes(1);
    expect((await projects().get(project.id)).pausedAt).toBeUndefined();
  });

  it("a task whose need ended while the project was archived starts at the restore, with no order of a person", async () => {
    const project = await createProject("Archived");
    const need = await tasks().create({
      title: "Need",
      status: "in_review",
      projectId: project.id,
    });
    const waiting = await tasks().create({
      title: "Waiting",
      status: "todo",
      projectId: project.id,
      agentProfileId: worker.id,
    });
    await tasks().setDependencies(waiting.id, [need.id]);
    const archived = await api("POST", `/projects/${project.id}/archive`);
    expect(archived.status, archived.text).toBe(201);
    expect(archived.body.archivedAt).toBeTypeOf("number");

    mock.enqueue({ text: "Started.\nSTATUS: DONE", finishReason: "stop" });
    await tasks().transition(need.id, "done");
    const restored = await api("POST", `/projects/${project.id}/restore`);
    expect(restored.status, restored.text).toBe(201);
    expect(restored.body.archivedAt).toBeUndefined();
    const started = await untilTask(
      waiting.id,
      (task) => Boolean(task.runId) && task.status !== "todo"
    );
    expect(started.runId).toBeDefined();
  });

  it("a task cancelled meanwhile is left", async () => {
    const project = await createProject("Cancelled");
    const running = await startRunningTask(project.id, worker.id, "Cancel me");
    const paused = await api("POST", `/projects/${project.id}/pause`, {
      stop: true,
    });
    expect(paused.status, paused.text).toBe(201);
    await flow().move(running.id, "cancelled", { by: "person" });
    const resumed = await api("POST", `/projects/${project.id}/resume`);
    expect(resumed.status, resumed.text).toBe(201);
    expect(resumed.body.started).not.toContain(running.id);
    const after = await tasks().get(running.id);
    expect(after.status).toBe("cancelled");
    expect(after.runId).toBe(running.runId);
  });

  it("a pause asked twice stops the rest", async () => {
    const project = await createProject("Twice");
    const running = await startRunningTask(project.id, worker.id, "Still going");
    const first = await api("POST", `/projects/${project.id}/pause`, {
      stop: false,
    });
    expect(first.status, first.text).toBe(201);
    expect(first.body.stopped.tasks).toEqual([]);
    expect((await tasks().get(running.id)).status).toBe("in_progress");
    const second = await api("POST", `/projects/${project.id}/pause`, {
      stop: true,
    });
    expect(second.status, second.text).toBe(201);
    expect(second.body.stopped.tasks).toContain(running.id);
    expect(second.body.project.pausedAt).toBe(first.body.project.pausedAt);
    expect((await tasks().get(running.id)).status).toBe("todo");
  });

  it("a page that follows Project is told", async () => {
    const project = await createProject("Followed");
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let times = 0;
    const stop = adapter.item(PROJECT_UPDATES, "all", () => {
      times += 1;
    });
    try {
      await waitFor(async () => times, (count) => count >= 1, 10_000, 20);
      const before = times;
      const updated = await api("PATCH", `/projects/${project.id}`, {
        description: "changed",
      });
      expect(updated.status, updated.text).toBe(200);
      await waitFor(async () => times, (count) => count > before, 10_000, 20);
    } finally {
      stop();
    }
  });

  it("a limited device gets 403", async () => {
    const project = await createProject("Limited");
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<
      string,
      string
    >;
    const controller = new ProjectController(undefined as any, actions, undefined as any);
    const changeController = new ChangesController(undefined as any);
    const refused = [
      () =>
        controller.create(
          { name: "Denied", key: "DEN" } as any,
          headers
        ),
      () => controller.update(project.id, { description: "x" }, headers),
      () => controller.pause(project.id, { stop: true }, headers),
      () => controller.resume(project.id, headers),
      () => controller.archive(project.id, headers),
      () => controller.restore(project.id, headers),
      () => changeController.page("project", project.id, undefined, undefined, headers),
    ];
    for (const call of refused) {
      const error = await rejection(Promise.resolve().then(call));
      expect(error?.code).toBe(403);
      expect(String(error?.message)).toContain("remote device");
    }
  });

  it("the routes of the actions and of the changes answer 200, 201, 400, 401, 404 and 409", async () => {
    const created = await api("POST", "/projects", {
      name: "Routes",
      key: "RTS",
    });
    expect(created.status, created.text).toBe(201);
    const id = created.body.id as string;
    const patched = await api("PATCH", `/projects/${id}`, {
      description: "Patched",
    });
    expect(patched.status, patched.text).toBe(200);
    const paused = await api("POST", `/projects/${id}/pause`, {});
    expect(paused.status, paused.text).toBe(201);
    const resumed = await api("POST", `/projects/${id}/resume`);
    expect(resumed.status, resumed.text).toBe(201);
    const archived = await api("POST", `/projects/${id}/archive`);
    expect(archived.status, archived.text).toBe(201);
    const conflict = await api("POST", `/projects/${id}/resume`);
    expect(conflict.status, conflict.text).toBe(409);
    const restored = await api("POST", `/projects/${id}/restore`);
    expect(restored.status, restored.text).toBe(201);

    const changesPage = await api(
      "GET",
      `/changes?subject=project&subjectId=${encodeURIComponent(id)}`
    );
    expect(changesPage.status, changesPage.text).toBe(200);
    expect(changesPage.body.total).toBeGreaterThanOrEqual(6);
    const badSubject = await api("GET", "/changes");
    expect(badSubject.status, badSubject.text).toBe(400);
    const badLimit = await api(
      "GET",
      "/changes?subject=project&limit=500"
    );
    expect(badLimit.status, badLimit.text).toBe(400);
    const badPage = await api("GET", "/changes?subject=project&page=0");
    expect(badPage.status, badPage.text).toBe(400);

    const unknownPause = await api("POST", "/projects/missing/pause", {});
    expect(unknownPause.status, unknownPause.text).toBe(404);
    const unknownResume = await api("POST", "/projects/missing/resume");
    expect(unknownResume.status, unknownResume.text).toBe(404);
    const unknownArchive = await api("POST", "/projects/missing/archive");
    expect(unknownArchive.status, unknownArchive.text).toBe(404);
    const unknownRestore = await api("POST", "/projects/missing/restore");
    expect(unknownRestore.status, unknownRestore.text).toBe(404);

    const anonymousPause = await request(
      `${baseUrl}/projects/${id}/pause`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }
    );
    expect(anonymousPause.status).toBe(401);
    const anonymousChanges = await request(`${baseUrl}/changes?subject=project`);
    expect(anonymousChanges.status).toBe(401);
  });
});

describe("project actions across a restart", () => {
  let root = "";
  let server: HarnessServer | undefined;

  const api = (
    base: string,
    method: string,
    path: string,
    body?: unknown
  ) =>
    request(`${base}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        authorization: `Bearer ${TOKEN}`,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  async function boot(dataRoot: string, alias: string): Promise<string> {
    server = await bootHarness({
      persistence: {
        adapter: "fs",
        alias,
        root: dataRoot,
      } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    return serverUrl(server);
  }

  async function close(): Promise<void> {
    await server?.close();
    server = undefined;
    resetHarnessProcessState();
  }

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), "harness-project-restart-"));
    setEnv(root);
  });

  afterAll(async () => {
    await close();
    clearEnv();
  });

  async function createAgent(name: string) {
    return Service.get<AgentProfileService>("harness-agent-profiles").create({
      name,
      description: name,
      persona: `You are ${name}.`,
      provider: "mock",
      model: "mock-model",
      toolsMode: "only",
      tools: [],
    });
  }

  it("a resume cut by a restart is finished at the start", async () => {
    const dataRoot = join(root, "cut-data");
    resetHarnessProcessState();
    const base = await boot(dataRoot, "project-actions-cut");
    const project = await api(base, "POST", "/projects", {
      name: "Cut",
      key: "CUT",
    });
    expect(project.status, project.text).toBe(201);
    const agent = await createAgent("Cut worker");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    const mock = selector.providerService as unknown as MockLlmService;
    const task = await Service.get<TaskService>("harness-tasks").create({
      title: "Cut work",
      status: "todo",
      projectId: project.body.id,
      agentProfileId: agent.id,
    });
    mock.enqueue({ text: "held", finishReason: "stop", delayMs: 30_000 });
    await Service.get<TaskFlowService>("harness-task-flow").start(task.id, {
      by: "person",
    });
    await waitFor(
      async () => await Service.get<TaskService>("harness-tasks").get(task.id),
      (view) => view.status === "in_progress" && Boolean(view.runId),
      20_000,
      25
    );
    await waitFor(
      () => mock.pendingResponses,
      (pending) => pending === 0,
      10_000,
      10
    );
    const paused = await api(base, "POST", `/projects/${project.body.id}/pause`, {
      stop: true,
    });
    expect(paused.status, paused.text).toBe(201);
    const before = await Service.get<TaskService>("harness-tasks").get(task.id);
    expect(before.status).toBe("todo");
    await Service.get<ProjectService>("harness-projects").resume(
      project.body.id
    );
    expect(
      await Service.get<ProjectService>("harness-projects").stoppedTasks(
        project.body.id
      )
    ).toContain(task.id);
    await close();

    await boot(dataRoot, "project-actions-cut");
    const recovered = await waitFor(
      async () => {
        const view = await Service.get<TaskService>("harness-tasks").get(task.id);
        const stored = await Service.get<ProjectService>(
          "harness-projects"
        ).stoppedTasks(project.body.id);
        return { view, stored };
      },
      (state) =>
        state.stored.length === 0 &&
        state.view.status !== "todo" &&
        state.view.status !== "cancelled",
      30_000,
      50
    );
    expect(recovered.view.runId).toBe(before.runId);
    expect(recovered.view.sessionId).toBe(before.sessionId);
    expect(
      (await Service.get<ProjectService>("harness-projects").get(project.body.id))
        .pausedAt
    ).toBeUndefined();
    await close();
  });

  it("who, when and what is kept after a restart, by page", async () => {
    const dataRoot = join(root, "changes-data");
    resetHarnessProcessState();
    let base = await boot(dataRoot, "project-actions-changes");
    const created = await api(base, "POST", "/projects", {
      name: "Changes",
      key: "CHG",
    });
    expect(created.status, created.text).toBe(201);
    const id = created.body.id as string;
    await new Promise((resolve) => setTimeout(resolve, 10));
    const patched = await api(base, "PATCH", `/projects/${id}`, {
      name: "Changes renamed",
    });
    expect(patched.status, patched.text).toBe(200);
    await new Promise((resolve) => setTimeout(resolve, 10));
    const paused = await api(base, "POST", `/projects/${id}/pause`, {});
    expect(paused.status, paused.text).toBe(201);
    await close();

    base = await boot(dataRoot, "project-actions-changes");
    const firstPage = await api(
      base,
      "GET",
      `/changes?subject=project&subjectId=${encodeURIComponent(id)}&page=1&limit=2`
    );
    expect(firstPage.status, firstPage.text).toBe(200);
    expect(firstPage.body.total).toBe(3);
    expect(firstPage.body.rows).toHaveLength(2);
    expect(firstPage.body.rows[0].action).toBe("pause");
    expect(firstPage.body.rows[0].by).toBe("person");
    expect(firstPage.body.rows[0].at).toBeTypeOf("number");
    expect(firstPage.body.rows[0].after.pausedAt).toBeTypeOf("number");
    expect(firstPage.body.rows[1].action).toBe("update");
    expect(firstPage.body.rows[1].before.name).toBe("Changes");
    expect(firstPage.body.rows[1].after.name).toBe("Changes renamed");
    const secondPage = await api(
      base,
      "GET",
      `/changes?subject=project&subjectId=${encodeURIComponent(id)}&page=2&limit=2`
    );
    expect(secondPage.status, secondPage.text).toBe(200);
    expect(secondPage.body.rows).toHaveLength(1);
    expect(secondPage.body.rows[0].action).toBe("create");
    expect(secondPage.body.rows[0].after.key).toBe("CHG");
    await close();
  });
});
