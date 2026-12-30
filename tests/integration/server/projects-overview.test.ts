/**
 * @module harness/tests/integration/server/projects-overview.test
 * @summary The numbers of the projects over the file adapter: the overview, the
 * tasks of all projects by page and one project, with their folders, checks,
 * spend and budget.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, Service, type Repo } from "@decaf-ts/core";
import {
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import type { CostService } from "../../../src/backend/core/cost/CostService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskChecksService } from "../../../src/backend/core/task/checks/TaskChecksService";
import { WorkspaceCheckRun } from "../../../src/backend/core/task/checks/models";
import { Task } from "../../../src/backend/core/task/models";
import { Session } from "../../../src/shared/session/models";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "projects-overview-token";
const ALIAS = "projects-overview";
const workRoot = mkdtempSync(join(tmpdir(), "harness-projects-overview-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 120_000, hookTimeout: 120_000 });

const NOW = Date.now();
const DAY = 24 * 60 * 60 * 1000;

interface ProjectLine {
  id: string;
  name: string;
  key: string;
  billingCode?: string;
  pinned: boolean;
  pausedAt?: number;
  archivedAt?: number;
  folders: number;
  folder?: string;
  openTasks: number;
  running: number;
  blocked: number;
  waiting: number;
  failedChecks: number;
  agents: Array<{ id: string; name: string; open: number; running: number }>;
  topAgent?: string;
  lastRunAt?: number;
  spend: Array<{ amount: number; currency: string }>;
  priceUnknown: boolean;
  budget?: { limit: number; spent: number; left: number; currency: string; state: string; alertAt: number };
  health: string;
  reasons: string[];
}

interface Overview {
  totals: {
    active: number;
    paused: number;
    archived: number;
    openTasks: number;
    running: number;
    blocked: number;
    attention: number;
    spend: Array<{ amount: number; currency: string }>;
    priceUnknown: boolean;
    budgetLeft: Array<{ amount: number; currency: string }>;
    budgeted: number;
  };
  projects: ProjectLine[];
}

interface TaskPage {
  rows: Array<{
    id: string;
    title: string;
    status: string;
    priority: string;
    projectId?: string;
    projectName?: string;
    folderId?: string;
    agent?: string;
    waiting?: { on: string; why: string };
    updatedAt: number;
  }>;
  total: number;
}

interface ProjectDetail extends ProjectLine {
  branch?: string;
  folderList: Array<{ id: string; title: string; path?: string; main: boolean; missing: boolean }>;
  tasks: TaskPage["rows"];
  conversations: Array<{ id: string; title: string; folderId: string; updatedAt: number; running: boolean }>;
  integrations: Array<{ provider: string }>;
}

describe("harness server integration: the numbers of the projects", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let alias = ALIAS;
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };

  const call = <T = any>(
    method: string,
    path: string,
    body?: unknown,
    token = TOKEN
  ) =>
    request<T>(`${baseUrl}${path}`, {
      method,
      headers: token
        ? { ...headers, authorization: `Bearer ${token}` }
        : { "content-type": "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });

  const read = async <T>(path: string): Promise<T> => {
    const answer = await call("GET", path);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as T;
  };

  let agentA = "";
  let agentB = "";
  let ws = {} as Record<string, string>;
  let ids = {} as Record<string, string>;
  const callTimes = {} as Record<string, number>;

  async function newWorkspace(key: string, title: string): Promise<string> {
    const path = join(workspaceRoot, key);
    mkdirSync(path, { recursive: true });
    const created = await call("POST", "/workspaces", { path, title });
    expect(created.status, created.text).toBe(201);
    return created.body.workspace.workspaceId as string;
  }

  async function newProject(body: Record<string, unknown>): Promise<{ id: string }> {
    const created = await call("POST", "/projects", body);
    expect(created.status, created.text).toBe(201);
    return created.body;
  }

  function taskRepo(): Repo<Task> {
    return Repository.forModel<Task, Repo<Task>>(Task, alias);
  }

  async function writeTask(
    id: string,
    fields: {
      projectId?: string;
      workspaceId?: string;
      status?: string;
      taskKind?: string;
      agentProfileId?: string;
      waiting?: { on: string; who?: string; why: string };
      updatedAt?: number;
      order?: number;
    } = {}
  ): Promise<void> {
    await taskRepo().create(
      new Task({
        id,
        title: `Task ${id}`,
        status: (fields.status ?? "todo") as any,
        priority: "medium",
        projectId: fields.projectId,
        workspaceId: fields.workspaceId,
        agentProfileId: fields.agentProfileId,
        waiting: fields.waiting as any,
        source: "local",
        order: fields.order ?? 0,
        kind: (fields.taskKind ?? "work") as any,
        revision: 1,
        createdAt: fields.updatedAt ?? NOW,
        updatedAt: fields.updatedAt ?? NOW,
      })
    );
  }

  function recordCall(fields: {
    id: string;
    projectId?: string;
    agentId?: string;
    amount?: number;
    currency?: string;
    createdAt?: number;
    unknownPrice?: boolean;
  }): void {
    const cost = Service.get<CostService>("harness-cost");
    const createdAt = fields.createdAt ?? NOW;
    callTimes[fields.id] = createdAt;
    cost.record({
      id: fields.id,
      createdAt,
      projectId: fields.projectId,
      agentId: fields.agentId,
      provider: fields.unknownPrice ? "unpriced" : "mock",
      model: fields.unknownPrice ? "mystery-model" : "mock-model",
      usage: { inputTokens: fields.amount ?? 0, outputTokens: 0 },
      ...(fields.unknownPrice
        ? {}
        : {
            pricing: {
              inputPerMillion: 1_000_000,
              outputPerMillion: 0,
              currency: fields.currency ?? "USD",
            },
          }),
    });
  }

  async function setChecks(workspaceId: string, names: string[]): Promise<void> {
    const saved = await call("PUT", `/workspaces/${workspaceId}/checks`, {
      checks: names.map((name) => ({ name, run: "true", minutes: 1 })),
    });
    expect(saved.status, saved.text).toBe(200);
  }

  async function writeRun(
    id: string,
    workspaceId: string,
    name: string,
    result: "running" | "pass" | "fail" | "timeout" | "stopped",
    startedAt: number
  ): Promise<void> {
    const repo = Repository.forModel<WorkspaceCheckRun, Repo<WorkspaceCheckRun>>(
      WorkspaceCheckRun,
      alias
    );
    await repo.create(
      new WorkspaceCheckRun({
        id,
        workspaceId,
        place: "workspace",
        name,
        command: "true",
        result,
        startedAt,
      })
    );
  }

  async function writeSession(fields: {
    sessionId: string;
    title: string;
    workspaceId: string;
    updatedAt: number;
    origin?: string;
    taskId?: string;
  }): Promise<void> {
    const repo = Repository.forModel<Session, Repo<Session>>(Session, alias);
    await repo.create(
      new Session({
        sessionId: fields.sessionId,
        title: fields.title,
        model: "mock-model",
        provider: "mock",
        status: "active",
        workspaceId: fields.workspaceId,
        createdAt: new Date(fields.updatedAt),
        updatedAt: new Date(fields.updatedAt),
        ...(fields.origin ? { origin: fields.origin } : {}),
        ...(fields.taskId ? { taskId: fields.taskId } : {}),
      })
    );
  }

  async function setBudget(projectId: string, limit: number, currency = "USD"): Promise<void> {
    const saved = await call("PUT", "/ai/budget", {
      scope: "project",
      projectId,
      limit,
      currency,
      warningThreshold: 0.8,
      hardStopThreshold: 1,
    });
    expect(saved.status, saved.text).toBe(200);
  }

  beforeAll(async () => {
    resetHarnessProcessState();
    server = await bootHarness({
      persistence: { adapter: "fs", alias: ALIAS, root: join(workRoot, "data") } as never,
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
    alias = Service.get<SessionLogService>("harness-sessions").adapterAlias ?? ALIAS;

    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const profile = async (name: string) =>
      (
        await profiles.create({
          name,
          description: name,
          persona: `You are ${name}.`,
          provider: "mock",
          model: "mock-model",
          toolsMode: "only",
          tools: [],
        })
      ).id;
    agentA = await profile("Worker A");
    agentB = await profile("Worker B");

    ws = {
      alphaOne: await newWorkspace("alpha-one", "Alpha One"),
      alphaTwo: await newWorkspace("alpha-two", "Alpha Two"),
      betaOne: await newWorkspace("beta-one", "Beta One"),
      gone: await newWorkspace("gone", "Gone"),
      filter: await newWorkspace("filter", "Filter"),
      many: await newWorkspace("many", "Many"),
      reasons: await newWorkspace("reasons", "Reasons"),
      archived: await newWorkspace("archived", "Archived"),
    };

    const alpha = await newProject({
      name: "Alpha",
      key: "ALP",
      billingCode: "ALP-01",
      workspaceId: ws.alphaOne,
    });
    expect(
      (await call("PATCH", `/projects/${alpha.id}`, { pinned: true })).status
    ).toBe(200);
    const added = await call("POST", `/projects/${alpha.id}/workspaces`, {
      workspaceId: ws.alphaTwo,
    });
    expect(added.status, added.text).toBe(201);
    const beta = await newProject({
      name: "Beta",
      key: "BET",
      billingCode: "BET-02",
      workspaceId: ws.betaOne,
    });
    const paused = await newProject({ name: "Paused", key: "PAU" });
    expect((await call("POST", `/projects/${paused.id}/pause`, {})).status).toBe(201);
    const empty = await newProject({ name: "Empty", key: "EMP" });
    const gone = await newProject({ name: "Gone", key: "GON", workspaceId: ws.gone });
    expect((await call("DELETE", `/workspaces/${ws.gone}`)).status).toBe(200);
    const filter = await newProject({ name: "Filter", key: "FLT", workspaceId: ws.filter });
    const many = await newProject({ name: "Many", key: "MANY", workspaceId: ws.many });
    const reasons = await newProject({ name: "Reasons", key: "RSN", workspaceId: ws.reasons });
    const archived = await newProject({
      name: "Archived",
      key: "ARC",
      workspaceId: ws.archived,
    });
    expect((await call("POST", `/projects/${archived.id}/archive`)).status).toBe(201);
    const old = await newProject({ name: "Old", key: "OLD" });
    ids = {
      alpha: alpha.id,
      beta: beta.id,
      paused: paused.id,
      empty: empty.id,
      gone: gone.id,
      filter: filter.id,
      many: many.id,
      reasons: reasons.id,
      archived: archived.id,
      old: old.id,
    };

    // Alpha: tasks of every status, two agents, ten open tasks in total.
    await writeTask("a1", {
      projectId: alpha.id,
      workspaceId: ws.alphaOne,
      status: "todo",
      agentProfileId: agentA,
      updatedAt: NOW,
      order: 1,
    });
    await writeTask("a2", {
      projectId: alpha.id,
      workspaceId: ws.alphaOne,
      status: "in_progress",
      agentProfileId: agentA,
      updatedAt: NOW,
      order: 2,
    });
    await writeTask("a3", {
      projectId: alpha.id,
      workspaceId: ws.alphaTwo,
      status: "blocked",
      agentProfileId: agentB,
      updatedAt: NOW,
      order: 3,
    });
    await writeTask("a4", {
      projectId: alpha.id,
      workspaceId: ws.alphaOne,
      status: "in_review",
      agentProfileId: agentB,
      waiting: { on: "person", who: "person", why: "approve the plan" },
      updatedAt: NOW,
      order: 4,
    });
    await writeTask("a5", {
      projectId: alpha.id,
      workspaceId: ws.alphaOne,
      status: "done",
      agentProfileId: agentA,
      updatedAt: NOW,
      order: 5,
    });
    await writeTask("a6", {
      projectId: alpha.id,
      workspaceId: ws.alphaTwo,
      status: "cancelled",
      agentProfileId: agentA,
      updatedAt: NOW,
      order: 6,
    });
    for (let index = 0; index < 6; index += 1) {
      await writeTask(`a${7 + index}`, {
        projectId: alpha.id,
        workspaceId: index % 2 ? ws.alphaTwo : ws.alphaOne,
        status: "todo",
        updatedAt: NOW - (6 - index) * 1000,
        order: 7 + index,
      });
    }
    await writeTask("a-list", {
      projectId: alpha.id,
      workspaceId: ws.alphaOne,
      status: "blocked",
      taskKind: "list",
      waiting: { on: "person", who: "person", why: "private list" },
      updatedAt: NOW,
      order: 20,
    });
    recordCall({ id: "ca1", projectId: alpha.id, agentId: agentA, amount: 3, createdAt: NOW - 3_600_000 });
    recordCall({ id: "ca2", projectId: alpha.id, agentId: agentA, amount: 1, createdAt: NOW - 7_200_000 });
    recordCall({ id: "ca3", projectId: alpha.id, agentId: agentB, amount: 2, createdAt: NOW - 1_800_000 });
    await setBudget(alpha.id, 100, "USD");

    // Beta: a review waiting for checks or a reviewer is not attention; two currencies and an unknown price.
    await writeTask("b1", {
      projectId: beta.id,
      workspaceId: ws.betaOne,
      status: "in_review",
      waiting: { on: "checks", why: "checks run" },
      updatedAt: NOW,
    });
    await writeTask("b2", {
      projectId: beta.id,
      workspaceId: ws.betaOne,
      status: "in_review",
      waiting: { on: "reviewer", who: "reviewer", why: "review" },
      updatedAt: NOW,
    });
    await writeTask("b3", {
      projectId: beta.id,
      workspaceId: ws.betaOne,
      status: "in_review",
      waiting: { on: "person", who: "person", why: "answer a question" },
      updatedAt: NOW,
    });
    await writeTask("b4", {
      projectId: beta.id,
      workspaceId: ws.betaOne,
      status: "todo",
      updatedAt: NOW,
    });
    recordCall({ id: "cb1", projectId: beta.id, agentId: agentA, amount: 2, currency: "USD" });
    recordCall({ id: "cb2", projectId: beta.id, agentId: agentA, amount: 4, currency: "EUR" });
    recordCall({ id: "cb3", projectId: beta.id, agentId: agentA, unknownPrice: true });

    // Archived project: a folder with a failing check and a blocked task, counted in nothing.
    await setChecks(ws.archived, ["lint"]);
    await writeRun("ra1", ws.archived, "lint", "fail", NOW);
    await writeTask("ar1", {
      projectId: archived.id,
      workspaceId: ws.archived,
      status: "blocked",
      updatedAt: NOW,
    });

    // Reasons project: every reason of attention, in order.
    await setChecks(ws.reasons, ["lint"]);
    await writeRun("rr1", ws.reasons, "lint", "fail", NOW);
    await writeTask("r1", {
      projectId: reasons.id,
      workspaceId: ws.reasons,
      status: "blocked",
      updatedAt: NOW,
    });
    await writeTask("r2", {
      projectId: reasons.id,
      workspaceId: ws.reasons,
      status: "in_review",
      waiting: { on: "person", who: "person", why: "wait" },
      updatedAt: NOW,
    });
    recordCall({ id: "cr1", projectId: reasons.id, amount: 90 });
    await setBudget(reasons.id, 100, "USD");

    // Checks of alpha: fail and timeout count, pass and running do not.
    await setChecks(ws.alphaOne, ["lint", "types"]);
    await writeRun("ra-one-lint-old", ws.alphaOne, "lint", "fail", NOW - 2_000);
    await writeRun("ra-one-lint-new", ws.alphaOne, "lint", "pass", NOW - 1_000);
    await writeRun("ra-one-types", ws.alphaOne, "types", "timeout", NOW - 1_000);
    await setChecks(ws.alphaTwo, ["lint", "types"]);
    await writeRun("ra-two-lint", ws.alphaTwo, "lint", "fail", NOW - 1_000);
    await writeRun("ra-two-types", ws.alphaTwo, "types", "running", NOW - 1_000);
    await setChecks(ws.betaOne, ["lint"]);

    // Filter project: the period and the agent change the line, never the totals.
    await writeTask("f1", {
      projectId: filter.id,
      workspaceId: ws.filter,
      status: "in_progress",
      agentProfileId: agentA,
      updatedAt: NOW,
    });
    await writeTask("f2", {
      projectId: filter.id,
      workspaceId: ws.filter,
      status: "blocked",
      agentProfileId: agentA,
      updatedAt: NOW - 10 * DAY,
    });
    await writeTask("f3", {
      projectId: filter.id,
      workspaceId: ws.filter,
      status: "blocked",
      agentProfileId: agentB,
      updatedAt: NOW,
    });
    await writeTask("f4", {
      projectId: filter.id,
      workspaceId: ws.filter,
      status: "blocked",
      agentProfileId: agentA,
      updatedAt: NOW - 40 * DAY,
    });
    recordCall({ id: "cf1", projectId: filter.id, agentId: agentA, amount: 1, createdAt: NOW });
    recordCall({ id: "cf2", projectId: filter.id, agentId: agentB, amount: 2, createdAt: NOW });
    recordCall({ id: "cf3", projectId: filter.id, agentId: agentA, amount: 4, createdAt: NOW - 10 * DAY });
    recordCall({ id: "cf4", projectId: filter.id, agentId: agentA, amount: 8, createdAt: NOW - 40 * DAY });

    // Old project: a call of last month is not in the spend of this one.
    const lastMonth = new Date(NOW);
    const previousMonth = new Date(lastMonth.getFullYear(), lastMonth.getMonth() - 1, 15, 12);
    recordCall({ id: "cold1", projectId: old.id, amount: 50, createdAt: previousMonth.getTime() });

    // Many project: 250 open tasks.
    const manyTaskRepo = taskRepo();
    for (let index = 0; index < 250; index += 1) {
      const id = `m${String(index).padStart(3, "0")}`;
      await manyTaskRepo.create(
        new Task({
          id,
          title: `Many ${index}`,
          status: "todo",
          priority: "medium",
          projectId: many.id,
          workspaceId: ws.many,
          source: "local",
          order: index,
          kind: "work",
          revision: 1,
          createdAt: NOW + index,
          updatedAt: NOW + index,
        })
      );
    }

    // Conversations of alpha, plus excluded ones.
    for (let index = 0; index < 12; index += 1) {
      await writeSession({
        sessionId: `s${String(index).padStart(2, "0")}`,
        title: `Conversation ${index}`,
        workspaceId: index % 3 === 0 ? ws.alphaTwo : ws.alphaOne,
        updatedAt: NOW - index * 1_000,
      });
    }
    await writeSession({
      sessionId: "s-fork",
      title: "Fork",
      workspaceId: ws.alphaOne,
      updatedAt: NOW + 5_000,
      origin: "fork",
    });
    await writeSession({
      sessionId: "s-task",
      title: "Task conversation",
      workspaceId: ws.alphaOne,
      updatedAt: NOW + 6_000,
      taskId: "a1",
    });
    await writeSession({
      sessionId: "s-other",
      title: "Other folder",
      workspaceId: ws.betaOne,
      updatedAt: NOW + 7_000,
    });

    // Integrations of alpha: one enabled, one disabled.
    const createdIntegration = await call("POST", `/projects/${alpha.id}/integrations`, {
      provider: "jira",
      config: {},
    });
    expect(createdIntegration.status, createdIntegration.text).toBe(201);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
  });

  it("adds up tasks, folders, agents, calls and budget of each project", async () => {
    const overview = await read<Overview>("/projects/overview");
    const line = overview.projects.find((entry) => entry.id === ids.alpha)!;
    expect(line).toMatchObject({
      name: "Alpha",
      key: "ALP",
      billingCode: "ALP-01",
      pinned: true,
      folders: 2,
      folder: "alpha-one",
      openTasks: 10,
      running: 1,
      blocked: 1,
      waiting: 1,
      failedChecks: 2,
      topAgent: "Worker A",
      lastRunAt: callTimes.ca3,
      spend: [{ amount: 6, currency: "USD" }],
      priceUnknown: false,
      budget: { limit: 100, spent: 6, currency: "USD", state: "ok" },
      health: "attention",
      reasons: ["blocked", "waiting", "checks"],
    });
    expect(line.agents).toEqual([
      { id: agentA, name: "Worker A", open: 2, running: 1 },
      { id: agentB, name: "Worker B", open: 2, running: 0 },
    ]);
    expect(line.pausedAt).toBeUndefined();
    expect(line.archivedAt).toBeUndefined();
  });

  it("two currencies stay apart and an unknown price is said", async () => {
    const overview = await read<Overview>("/projects/overview");
    const line = overview.projects.find((entry) => entry.id === ids.beta)!;
    expect(line.spend).toEqual([
      { amount: 4, currency: "EUR" },
      { amount: 2, currency: "USD" },
    ]);
    expect(line.priceUnknown).toBe(true);
    expect(line.topAgent).toBe("Worker A");
  });

  it("a call of the last month is not in the spend of this one", async () => {
    const overview = await read<Overview>("/projects/overview");
    const line = overview.projects.find((entry) => entry.id === ids.old)!;
    expect(line.spend).toEqual([]);
    expect(line.lastRunAt).toBeUndefined();
  });

  it("says paused, archived and each reason of attention", async () => {
    const overview = await read<Overview>("/projects/overview");
    const paused = overview.projects.find((entry) => entry.id === ids.paused)!;
    expect(paused.health).toBe("paused");
    expect(paused.reasons).toEqual([]);
    expect(typeof paused.pausedAt).toBe("number");
    const archived = overview.projects.find((entry) => entry.id === ids.archived)!;
    expect(archived.health).toBe("archived");
    expect(archived.reasons).toEqual([]);
    expect(archived.failedChecks).toBe(0);
    const empty = overview.projects.find((entry) => entry.id === ids.empty)!;
    expect(empty.health).toBe("attention");
    expect(empty.reasons).toEqual(["no-folder"]);
    expect(empty.folders).toBe(0);
    expect(empty.folder).toBeUndefined();
    const gone = overview.projects.find((entry) => entry.id === ids.gone)!;
    expect(gone.health).toBe("attention");
    expect(gone.reasons).toEqual(["no-folder"]);
    expect(gone.folders).toBe(0);
    const reasons = overview.projects.find((entry) => entry.id === ids.reasons)!;
    expect(reasons.health).toBe("attention");
    expect(reasons.reasons).toEqual(["blocked", "waiting", "checks", "budget"]);
    expect(reasons.budget).toEqual({
      limit: 100,
      spent: 90,
      left: 10,
      currency: "USD",
      state: "warning",
      alertAt: 80,
    });
    expect(overview.totals).toMatchObject({
      paused: 1,
      archived: 1,
      budgeted: 2,
      budgetLeft: [{ amount: 104, currency: "USD" }],
    });
  });

  it("the failing checks are the last runs of the folders, each folder read once", async () => {
    const checks = Service.get<TaskChecksService>("harness-task-checks");
    const original = checks.last.bind(checks);
    const spy = vi
      .spyOn(checks, "last")
      .mockImplementation((workspaceId: string, ...args: any[]) =>
        original(workspaceId, ...args)
      );
    try {
      const overview = await read<Overview>("/projects/overview");
      const alpha = overview.projects.find((entry) => entry.id === ids.alpha)!;
      expect(alpha.failedChecks).toBe(2);
      const beta = overview.projects.find((entry) => entry.id === ids.beta)!;
      expect(beta.failedChecks).toBe(0);
      const readFolders = spy.mock.calls.map((entry) => entry[0]);
      expect(readFolders.sort()).toEqual(
        [ws.alphaOne, ws.alphaTwo, ws.betaOne, ws.filter, ws.many, ws.reasons].sort()
      );
      expect(readFolders).not.toContain(ws.archived);
      expect(readFolders).not.toContain(ws.gone);
    } finally {
      spy.mockRestore();
    }
  });

  it("a task in review by the program or by a reviewer is not in attention, and the number is the total of the list", async () => {
    const overview = await read<Overview>("/projects/overview");
    const page = await read<TaskPage>("/projects/tasks?view=attention&limit=100");
    expect(overview.totals.attention).toBe(page.total);
    const rowIds = page.rows.map((row) => row.id);
    expect(rowIds).toContain("a3");
    expect(rowIds).toContain("b3");
    expect(rowIds).not.toContain("b1");
    expect(rowIds).not.toContain("b2");
    expect(rowIds).not.toContain("a-list");
    expect(rowIds).not.toContain("ar1");
    for (const row of page.rows) {
      expect(
        row.status === "blocked" ||
          (row.status === "in_review" && row.waiting?.on === "person")
      ).toBe(true);
    }
    expect(page.rows.find((row) => row.id === "b3")).toMatchObject({
      projectId: ids.beta,
      projectName: "Beta",
      waiting: { on: "person", why: "answer a question" },
    });
    expect(page.rows.find((row) => row.id === "a3")?.agent).toBe("Worker B");
  });

  it("the filter of days and agent changes the lines and not the totals", async () => {
    const plain = await read<Overview>("/projects/overview");
    const sevenAgent = await read<Overview>(
      `/projects/overview?days=7&agentId=${encodeURIComponent(agentA)}`
    );
    expect(sevenAgent.totals).toEqual(plain.totals);
    const seven = sevenAgent.projects.find((entry) => entry.id === ids.filter)!;
    expect(seven.running).toBe(1);
    expect(seven.blocked).toBe(0);
    expect(seven.spend).toEqual([{ amount: 1, currency: "USD" }]);
    expect(seven.topAgent).toBe("Worker A");
    expect(seven.lastRunAt).toBe(callTimes.cf1);
    expect(seven.openTasks).toBe(4);

    const thirtyAgent = await read<Overview>(
      `/projects/overview?days=30&agentId=${encodeURIComponent(agentA)}`
    );
    expect(thirtyAgent.totals).toEqual(plain.totals);
    const thirty = thirtyAgent.projects.find((entry) => entry.id === ids.filter)!;
    expect(thirty.running).toBe(1);
    expect(thirty.blocked).toBe(1);
    expect(thirty.spend).toEqual([{ amount: 5, currency: "USD" }]);
    expect(thirty.lastRunAt).toBe(callTimes.cf1);

    const otherAgent = await read<Overview>(
      `/projects/overview?agentId=${encodeURIComponent(agentB)}`
    );
    expect(otherAgent.totals).toEqual(plain.totals);
    const other = otherAgent.projects.find((entry) => entry.id === ids.filter)!;
    expect(other.running).toBe(0);
    expect(other.blocked).toBe(1);
    expect(other.spend).toEqual([{ amount: 2, currency: "USD" }]);
    expect(other.topAgent).toBe("Worker B");
    expect(other.lastRunAt).toBe(callTimes.cf2);

    for (const query of ["days=5", "days=0", "days=x"]) {
      expect([query, (await call("GET", `/projects/overview?${query}`)).status]).toEqual([query, 400]);
    }
  });

  it("250 open tasks come by page, none repeated", async () => {
    const first = await read<TaskPage>(
      `/projects/tasks?view=open&projectId=${ids.many}&page=1&limit=50`
    );
    const second = await read<TaskPage>(
      `/projects/tasks?view=open&projectId=${ids.many}&page=2&limit=50`
    );
    expect(first.rows).toHaveLength(50);
    expect(second.rows).toHaveLength(50);
    expect(first.total).toBe(250);
    expect(second.total).toBe(250);
    expect(new Set([...first.rows, ...second.rows].map((row) => row.id)).size).toBe(100);
    expect(first.rows[0].id).toBe("m249");
    expect(second.rows[0].id).toBe("m199");
    const last = await read<TaskPage>(
      `/projects/tasks?view=open&projectId=${ids.many}&page=5&limit=50`
    );
    expect(last.rows).toHaveLength(50);
    const after = await read<TaskPage>(
      `/projects/tasks?view=open&projectId=${ids.many}&page=6&limit=50`
    );
    expect(after).toEqual({ rows: [], total: 250 });
    const defaults = await read<TaskPage>(
      `/projects/tasks?view=open&projectId=${ids.many}`
    );
    expect(defaults.rows).toHaveLength(50);
    expect(defaults.rows[0]).toMatchObject({
      projectId: ids.many,
      projectName: "Many",
    });
  });

  it("a private list of a conversation is not there", async () => {
    const open = await read<TaskPage>(
      `/projects/tasks?view=open&projectId=${ids.alpha}&limit=100`
    );
    expect(open.total).toBe(10);
    expect(open.rows.map((row) => row.id)).not.toContain("a-list");
    const attention = await read<TaskPage>("/projects/tasks?view=attention&limit=100");
    expect(attention.rows.map((row) => row.id)).not.toContain("a-list");
  });

  it("one project answers its folders, tasks and conversations, and says which folder is gone", async () => {
    const detail = await read<ProjectDetail>(`/projects/${ids.alpha}/overview`);
    expect(detail).toMatchObject({
      id: ids.alpha,
      name: "Alpha",
      key: "ALP",
      billingCode: "ALP-01",
      pinned: true,
      folders: 2,
      folder: "alpha-one",
    });
    expect(detail.folderList).toEqual([
      {
        id: ws.alphaOne,
        title: "Alpha One",
        path: realpathSync(join(workspaceRoot, "alpha-one")),
        main: true,
        missing: false,
      },
      {
        id: ws.alphaTwo,
        title: "Alpha Two",
        path: realpathSync(join(workspaceRoot, "alpha-two")),
        main: false,
        missing: false,
      },
    ]);
    expect(detail.tasks).toHaveLength(8);
    const times = detail.tasks.map((row) => row.updatedAt);
    expect(times).toEqual([...times].sort((left, right) => right - left));
    expect(detail.tasks[0]).toMatchObject({
      id: "a1",
      projectId: ids.alpha,
      projectName: "Alpha",
    });
    expect(times).toContain(NOW);
    expect(times).toContain(NOW - 1_000);
    expect(times).toContain(NOW - 2_000);
    expect(times).not.toContain(NOW - 6_000);
    expect(detail.tasks.map((row) => row.id)).not.toContain("a-list");
    const blocked = detail.tasks.find((row) => row.id === "a3");
    expect(blocked).toMatchObject({
      status: "blocked",
      priority: "medium",
      folderId: ws.alphaTwo,
      agent: "Worker B",
      updatedAt: NOW,
    });
    const inReview = detail.tasks.find((row) => row.id === "a4");
    expect(inReview?.waiting).toEqual({ on: "person", why: "approve the plan" });
    expect(detail.conversations).toHaveLength(8);
    expect(detail.conversations[0]).toMatchObject({
      id: "s00",
      title: "Conversation 0",
      folderId: ws.alphaTwo,
      running: false,
    });
    const conversationTimes = detail.conversations.map((entry) => entry.updatedAt);
    expect(conversationTimes).toEqual(
      [...conversationTimes].sort((left, right) => right - left)
    );
    const conversationIds = detail.conversations.map((entry) => entry.id);
    expect(conversationIds).not.toContain("s-fork");
    expect(conversationIds).not.toContain("s-task");
    expect(conversationIds).not.toContain("s-other");
    expect(detail.integrations).toEqual([{ provider: "jira" }]);

    const gone = await read<ProjectDetail>(`/projects/${ids.gone}/overview`);
    expect(gone.folderList).toEqual([
      { id: ws.gone, title: ws.gone, main: true, missing: true },
    ]);
    expect(gone.folders).toBe(0);
  });

  it("an unknown project is 404 and an unknown view 400", async () => {
    const missing = await call("GET", "/projects/project-missing/overview");
    expect(missing.status, missing.text).toBe(404);
    for (const query of [
      "view=other",
      "view=open&page=0",
      "view=open&page=x",
      "view=open&limit=0",
      "view=open&limit=101",
      "view=attention&limit=1.5",
    ]) {
      expect([query, (await call("GET", `/projects/tasks?${query}`)).status]).toEqual([
        query,
        400,
      ]);
    }
  });

  it("with a credential configured and none sent the readings are 401", async () => {
    for (const path of [
      "/projects/overview",
      "/projects/tasks?view=open",
      `/projects/${ids.alpha}/overview`,
      "/projects",
    ]) {
      expect([path, (await call("GET", path, undefined, "")).status]).toEqual([path, 401]);
    }
  });

  it("a limited device reads the three and changes nothing", async () => {
    const limited: RemoteVisitor = {
      id: "device-overview",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const injectLimited = (incoming: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(incoming.headers, limited);
    const http = server.app.getHttpServer();
    http.prependListener("request", injectLimited);
    try {
      const before = (await read<ProjectLine[]>("/projects")).length;
      expect((await call("GET", "/projects/overview")).status).toBe(200);
      expect((await call("GET", "/projects/tasks?view=open")).status).toBe(200);
      expect(
        (await call("GET", `/projects/${ids.alpha}/overview`)).status
      ).toBe(200);
      for (const [method, path, body] of [
        ["POST", "/projects", { name: "Denied", key: "DEN" }],
        ["PATCH", `/projects/${ids.alpha}`, { description: "Denied" }],
        ["POST", `/projects/${ids.alpha}/pause`, {}],
        ["POST", `/projects/${ids.alpha}/archive`, undefined],
      ] as const) {
        const refused = await call(method, path, body);
        expect([method, path, refused.status], refused.text).toEqual([
          method,
          path,
          403,
        ]);
      }
      const after = await read<ProjectLine[]>("/projects");
      expect(after.length).toBe(before);
      expect(after.find((entry) => entry.id === ids.alpha)?.name).toBe("Alpha");
    } finally {
      http.removeListener("request", injectLimited);
    }
  });
});
