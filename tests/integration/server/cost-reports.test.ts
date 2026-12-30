/**
 * @module harness/tests/integration/server/cost-reports.test
 * @summary The names of the projects, tasks and agents that have calls in a range, over the file adapter:
 * those that exist are named, those without a row are left out, and bad days are refused like the groups.
 */
import "reflect-metadata";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, Service, type Repo } from "@decaf-ts/core";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { CostRow } from "../../../src/backend/core/cost/CostRow";
import { localDay } from "../../../src/backend/core/cost/days";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { ProjectService } from "../../../src/backend/core/project/ProjectService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "cost-reports-token";
const ALIAS = "cost-reports";
const workRoot = mkdtempSync(join(tmpdir(), "harness-cost-reports-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface NamesAnswer {
  projects: Record<string, { name: string; billingCode?: string }>;
  tasks: Record<string, string>;
  agents: Record<string, string>;
}

interface SpendAnswer {
  amount: number;
  currency: string;
}

interface SessionLine {
  sessionId: string;
  title?: string;
  deleted: boolean;
  workspaceId?: string;
  projectId?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  spend: SpendAnswer[];
  priceUnknown: boolean;
  lastAt: number;
}

interface SessionsPage {
  rows: SessionLine[];
  total: number;
}

interface AgentLine {
  agentId?: string;
  name?: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  spend: SpendAnswer[];
  priceUnknown: boolean;
  finishedTasks: number;
  costPerFinished?: SpendAnswer;
  retries: number;
  retrySpend: SpendAnswer[];
}

interface StatementLine {
  projectId?: string;
  name?: string;
  billingCode?: string;
  currency: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  callsWithoutPrice: number;
}

interface StatementTotal {
  currency: string;
  calls: number;
  cost: number;
  callsWithoutPrice: number;
}

interface StatementAnswer {
  month: string;
  lines: StatementLine[];
  totals: StatementTotal[];
}

const DAY = new Date(2026, 5, 10, 0, 0, 0);
const RANGE = `from=${localDay(DAY.getTime())}&to=${localDay(DAY.getTime())}`;
const DAY2 = new Date(2026, 5, 12, 0, 0, 0);
const RANGE2 = `from=${localDay(DAY2.getTime())}&to=${localDay(DAY2.getTime())}`;
const DAY3 = new Date(2026, 5, 13, 0, 0, 0);
const RANGE3 = `from=${localDay(DAY3.getTime())}&to=${localDay(DAY3.getTime())}`;

describe("harness server integration: the names of the cost reports", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let projectId = "";
  let profileId = "";
  let reviewerId = "";
  let aliveId = "";
  let goneId = "";
  const headers = { "content-type": "application/json", authorization: `Bearer ${TOKEN}` };

  async function boot(): Promise<void> {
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
  }
  const call = <T>(method: string, path: string, token = TOKEN) =>
    request<T>(`${baseUrl}${path}`, {
      method,
      headers: token ? { ...headers, authorization: `Bearer ${token}` } : {},
    });
  const read = async <T>(path: string): Promise<T> => {
    const answer = await call<T>("GET", path);
    expect(answer.status, answer.text).toBe(200);
    return answer.body;
  };

  beforeAll(async () => {
    await boot();
    const projects = Service.get<ProjectService>("harness-projects");
    const tasks = Service.get<TaskService>("harness-tasks");
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const project = await projects.create({ name: "Apollo", key: "APL", billingCode: "BILL-7" });
    const task = await tasks.create({ title: "Build page", status: "todo", projectId: project.id });
    const profile = await profiles.create({
      name: "Architect",
      description: "Architect description",
      persona: "ARCHITECT_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const alias = Service.get<SessionLogService>("harness-sessions").adapterAlias!;
    const repo = Repository.forModel<CostRow, Repo<CostRow>>(CostRow, alias);
    const at = new Date(DAY.getFullYear(), DAY.getMonth(), DAY.getDate(), 12, 0, 0).getTime();
    const row = (id: string, ids: { projectId?: string; taskId?: string; agentId?: string }) =>
      repo.create(
        new CostRow({
          id,
          ...ids,
          provider: "mock",
          model: "mock-model",
          inputTokens: 100,
          outputTokens: 10,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost: 0.5,
          currency: "USD",
          priceKnown: true,
          createdAt: at,
        })
      );
    await row("c1", { projectId: project.id, taskId: task.id, agentId: profile.id });
    await row("c2", { projectId: "project-gone", taskId: "task-gone", agentId: "agent-gone" });
    const otherDay = new Date(2026, 5, 11, 12, 0, 0).getTime();
    await repo.create(
      new CostRow({
        id: "c3",
        projectId: "project-other-day",
        provider: "mock",
        model: "mock-model",
        inputTokens: 10,
        outputTokens: 5,
        cacheReadTokens: 0,
        cacheWriteTokens: 0,
        inputCost: 0,
        outputCost: 0,
        cacheReadCost: 0,
        cacheWriteCost: 0,
        reasoningCost: 0,
        totalCost: 0.1,
        currency: "USD",
        priceKnown: true,
        createdAt: otherDay,
      })
    );
    projectId = project.id;
    profileId = profile.id;
    const reviewer = await profiles.create({
      name: "Reviewer",
      description: "Reviewer description",
      persona: "REVIEWER_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    reviewerId = reviewer.id;
    const doneOne = await tasks.create({ title: "Ship report", status: "done", projectId: project.id });
    const doneTwo = await tasks.create({ title: "Check numbers", status: "done", projectId: project.id });
    const open = await tasks.create({ title: "Open task", status: "in_progress", projectId: project.id });
    const sessions = Service.get<SessionLogService>("harness-sessions");
    const alive = await sessions.createSession({
      title: "Order the report",
      workspaceId: "ws-1",
      model: "mock-model",
    });
    const gone = await sessions.createSession({ title: "Gone talk", model: "mock-model" });
    aliveId = alive.sessionId;
    goneId = gone.sessionId;
    await sessions.deleteSession(gone.sessionId);
    const at2 = new Date(2026, 5, 12, 12, 0, 0).getTime();
    const day2 = (id: string, fields: Record<string, unknown>) =>
      repo.create(
        new CostRow({
          id,
          provider: "mock",
          model: "mock-model",
          inputTokens: 100,
          outputTokens: 10,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost: 0.5,
          currency: "USD",
          priceKnown: true,
          createdAt: at2,
          ...fields,
        })
      );
    await day2("a1", { taskId: doneOne.id, agentId: profile.id, totalCost: 2 });
    await day2("a2", { taskId: doneOne.id, agentId: profile.id, attempt: 2, totalCost: 1.5 });
    await day2("a3", { taskId: doneOne.id, agentId: profile.id, attempt: 2, totalCost: 0.5 });
    await day2("a4", { taskId: doneTwo.id, agentId: profile.id, attempt: 1, totalCost: 1 });
    await day2("a5", { taskId: doneTwo.id, agentId: profile.id, attempt: 3, totalCost: 1 });
    await day2("a6", { taskId: open.id, agentId: profile.id, totalCost: 4 });
    await day2("sa1", {
      sessionId: alive.sessionId,
      projectId: project.id,
      agentId: profile.id,
      totalCost: 3,
    });
    await day2("sa2", {
      sessionId: alive.sessionId,
      projectId: project.id,
      agentId: profile.id,
      totalCost: 0.25,
      createdAt: at2 + 2000,
    });
    await day2("sd1", { sessionId: gone.sessionId, agentId: profile.id, totalCost: 5 });
    await day2("b1", { taskId: doneOne.id, agentId: reviewer.id, totalCost: 1 });
    await day2("b2", { taskId: doneTwo.id, agentId: reviewer.id, totalCost: 2, currency: "EUR" });
    await day2("r-other", {
      sessionId: "s-other",
      projectId: "project-other",
      agentId: reviewer.id,
      totalCost: 1,
    });
    await day2("n1", { projectId: project.id, totalCost: 0.5 });
    const at3 = new Date(2026, 5, 13, 12, 0, 0).getTime();
    for (let index = 0; index < 300; index++) {
      await repo.create(
        new CostRow({
          id: `bulk-${index}`,
          sessionId: `bulk-session-${index}`,
          provider: "mock",
          model: "mock-model",
          inputTokens: 10,
          outputTokens: 1,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost: index + 1,
          currency: "USD",
          priceKnown: true,
          createdAt: at3 + index,
        })
      );
    }
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
  });

  it("names what is in those days and leaves out what is gone", async () => {
    const answer = await read<NamesAnswer>(`/ai/cost/names?${RANGE}`);
    expect(Object.keys(answer.projects)).toHaveLength(1);
    expect(Object.values(answer.projects)[0]).toEqual({ name: "Apollo", billingCode: "BILL-7" });
    expect(answer.tasks).toEqual({ [Object.keys(answer.tasks)[0]]: "Build page" });
    expect(answer.agents).toEqual({ [Object.keys(answer.agents)[0]]: "Architect" });
    expect(answer.projects["project-gone"]).toBeUndefined();
    expect(answer.tasks["task-gone"]).toBeUndefined();
    expect(answer.agents["agent-gone"]).toBeUndefined();
    expect(answer.projects["project-other-day"]).toBeUndefined();
  });

  it("refuses a bad day and a caller without the token", async () => {
    for (const query of [
      "from=2026-02-30&to=2026-06-10",
      "from=2026-06-11&to=2026-06-10",
      "to=2026-06-10",
    ]) {
      expect([query, (await call("GET", `/ai/cost/names?${query}`)).status]).toEqual([query, 400]);
    }
    expect((await call("GET", `/ai/cost/names?${RANGE}`, "")).status).toBe(401);
  });

  it("300 conversations come by page, the most expensive first, none repeated", async () => {
    const all: SessionLine[] = [];
    for (let page = 1; page <= 6; page++) {
      const answer = await read<SessionsPage>(`/ai/cost/sessions?${RANGE3}&page=${page}`);
      expect(answer.total).toBe(300);
      expect(answer.rows).toHaveLength(50);
      all.push(...answer.rows);
    }
    expect(new Set(all.map((line) => line.sessionId)).size).toBe(300);
    expect(all.map((line) => line.sessionId)).toEqual(
      Array.from({ length: 300 }, (_, index) => `bulk-session-${299 - index}`)
    );
    expect(all[0].spend).toEqual([{ amount: 300, currency: "USD" }]);
    expect(all.every((line) => line.deleted)).toBe(true);
    expect(await read<SessionsPage>(`/ai/cost/sessions?${RANGE3}&page=7`)).toEqual({
      rows: [],
      total: 300,
    });
    const hundred = await read<SessionsPage>(`/ai/cost/sessions?${RANGE3}&limit=100&page=3`);
    expect(hundred.rows).toHaveLength(100);
    expect(hundred.total).toBe(300);
    for (const query of [
      `from=2026-06-13&to=2026-06-12`,
      `from=2026-06-13&to=2026-06-13&limit=101`,
      `from=2026-06-13&to=2026-06-13&page=0`,
    ]) {
      expect([query, (await call("GET", `/ai/cost/sessions?${query}`)).status]).toEqual([query, 400]);
    }
  });

  it("a deleted conversation keeps its line", async () => {
    const page = await read<SessionsPage>(`/ai/cost/sessions?${RANGE2}`);
    expect(page.total).toBe(3);
    expect(page.rows.map((line) => line.sessionId)).toEqual([goneId, aliveId, "s-other"]);
    const gone = page.rows[0];
    expect(gone.deleted).toBe(true);
    expect(gone.title).toBeUndefined();
    expect(gone.workspaceId).toBeUndefined();
    expect(gone.calls).toBe(1);
    expect(gone.spend).toEqual([{ amount: 5, currency: "USD" }]);
    const alive = page.rows[1];
    expect(alive).toEqual({
      sessionId: aliveId,
      title: "Order the report",
      deleted: false,
      workspaceId: "ws-1",
      projectId,
      calls: 2,
      inputTokens: 200,
      outputTokens: 20,
      spend: [{ amount: 3.25, currency: "USD" }],
      priceUnknown: false,
      lastAt: new Date(2026, 5, 12, 12, 0, 0).getTime() + 2000,
    });
    expect(page.rows[2]).toMatchObject({ sessionId: "s-other", deleted: true, projectId: "project-other" });
    const filtered = await read<SessionsPage>(`/ai/cost/sessions?${RANGE2}&projectId=${projectId}`);
    expect(filtered.total).toBe(1);
    expect(filtered.rows.map((line) => line.sessionId)).toEqual([aliveId]);
  });

  it("the calls of one conversation by page", async () => {
    const first = await read<{ rows: Array<{ id: string; sessionId?: string }>; total: number }>(
      `/ai/cost/page?${RANGE2}&sessionId=${aliveId}&limit=1&page=1`
    );
    const second = await read<{ rows: Array<{ id: string; sessionId?: string }>; total: number }>(
      `/ai/cost/page?${RANGE2}&sessionId=${aliveId}&limit=1&page=2`
    );
    expect(first.total).toBe(2);
    expect(second.total).toBe(2);
    expect([first.rows[0].id, second.rows[0].id].sort()).toEqual(["sa1", "sa2"]);
    expect([first.rows[0].sessionId, second.rows[0].sessionId]).toEqual([aliveId, aliveId]);
    const none = await read<{ rows: unknown[]; total: number }>(
      `/ai/cost/page?${RANGE2}&sessionId=no-such-session`
    );
    expect(none).toEqual({ rows: [], total: 0 });
  });

  it("an agent has finished tasks, the cost of each and what trying again cost", async () => {
    const answer = await read<{ agents: AgentLine[] }>(`/ai/cost/agents?${RANGE2}`);
    expect(answer.agents.map((line) => line.agentId)).toEqual([profileId, reviewerId, undefined]);
    expect(answer.agents[0]).toEqual({
      agentId: profileId,
      name: "Architect",
      calls: 9,
      inputTokens: 900,
      outputTokens: 90,
      spend: [{ amount: 18.25, currency: "USD" }],
      priceUnknown: false,
      finishedTasks: 2,
      costPerFinished: { amount: 5, currency: "USD" },
      retries: 2,
      retrySpend: [{ amount: 3, currency: "USD" }],
    });
    expect(answer.agents[2]).toEqual({
      calls: 1,
      inputTokens: 100,
      outputTokens: 10,
      spend: [{ amount: 0.5, currency: "USD" }],
      priceUnknown: false,
      finishedTasks: 0,
      retries: 0,
      retrySpend: [],
    });
    expect((await call("GET", `/ai/cost/agents?from=2026-06-13&to=2026-06-12`)).status).toBe(400);
  });

  it("two currencies give no cost of each", async () => {
    const answer = await read<{ agents: AgentLine[] }>(`/ai/cost/agents?${RANGE2}`);
    const reviewer = answer.agents.find((line) => line.agentId === reviewerId)!;
    expect(reviewer.spend).toEqual([
      { amount: 2, currency: "EUR" },
      { amount: 2, currency: "USD" },
    ]);
    expect(reviewer.finishedTasks).toBe(2);
    expect(reviewer.costPerFinished).toBeUndefined();
  });

  it("the statement has one line for each project and currency, and its total is the sum of the calls", async () => {
    const month = "2026-06";
    const statement = await read<StatementAnswer>(`/ai/cost/statement?month=${month}`);
    expect(statement.month).toBe(month);
    expect(statement.lines.length).toBeGreaterThan(0);
    const keys = statement.lines.map((line) => `${line.projectId ?? ""}|${line.currency}`);
    expect(new Set(keys).size).toBe(keys.length);
    const apollo = statement.lines.find((line) => line.projectId === projectId && line.currency === "USD");
    expect(apollo).toMatchObject({ name: "Apollo", billingCode: "BILL-7" });
    expect(statement.lines.find((line) => line.projectId === "project-gone")).toMatchObject({
      projectId: "project-gone",
      currency: "USD",
      calls: 1,
      cost: 0.5,
    });
    const firstNoProject = statement.lines.findIndex((line) => !line.projectId);
    expect(firstNoProject).toBeGreaterThan(0);
    expect(statement.lines.slice(firstNoProject).every((line) => !line.projectId)).toBe(true);

    const currencies = [...new Set(statement.lines.map((line) => line.currency))].sort();
    expect(statement.totals.map((total) => total.currency)).toEqual(currencies);
    for (const total of statement.totals) {
      const lines = statement.lines.filter((line) => line.currency === total.currency);
      expect(total.calls).toBe(lines.reduce((sum, line) => sum + line.calls, 0));
      expect(total.cost).toBeCloseTo(lines.reduce((sum, line) => sum + line.cost, 0));
      expect(total.callsWithoutPrice).toBe(lines.reduce((sum, line) => sum + line.callsWithoutPrice, 0));
    }
    const calls = await read<Array<{ totalCost: number; currency: string; inputTokens: number; outputTokens: number }>>(
      `/ai/cost?from=${month}-01&to=${month}-30`
    );
    expect(statement.totals.reduce((sum, total) => sum + total.calls, 0)).toBe(calls.length);
    for (const total of statement.totals) {
      const rows = calls.filter((row) => row.currency === total.currency);
      expect(total.calls).toBe(rows.length);
      expect(total.cost).toBeCloseTo(rows.reduce((sum, row) => sum + row.totalCost, 0));
    }
    expect(statement.lines.reduce((sum, line) => sum + line.inputTokens, 0)).toBe(
      calls.reduce((sum, row) => sum + row.inputTokens, 0)
    );
    expect(statement.lines.reduce((sum, line) => sum + line.outputTokens, 0)).toBe(
      calls.reduce((sum, row) => sum + row.outputTokens, 0)
    );
  });

  it("a month that is not real, or is to come, is 400", async () => {
    for (const month of ["2026-13", "2026-00", "2026-6", "not-a-month", "2999-01", "0000-01"]) {
      expect([month, (await call("GET", `/ai/cost/statement?month=${month}`)).status]).toEqual([month, 400]);
    }
    expect((await call("GET", "/ai/cost/statement")).status).toBe(400);
    const now = new Date();
    const present = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    expect((await call("GET", `/ai/cost/statement?month=${present}`)).status).toBe(200);
  });

  it("names, conversations, agents and statement answer 200, 400 and 401", async () => {
    const good = [
      `/ai/cost/names?${RANGE}`,
      `/ai/cost/sessions?${RANGE}`,
      `/ai/cost/agents?${RANGE}`,
      `/ai/cost/statement?month=2026-06`,
    ];
    const bad = [
      `/ai/cost/names?from=2026-02-30&to=2026-06-10`,
      `/ai/cost/sessions?from=2026-02-30&to=2026-06-10`,
      `/ai/cost/agents?from=2026-02-30&to=2026-06-10`,
      `/ai/cost/statement?month=2026-13`,
    ];
    for (const path of good) expect([path, (await call("GET", path)).status]).toEqual([path, 200]);
    for (const path of bad) expect([path, (await call("GET", path)).status]).toEqual([path, 400]);
    for (const path of good) expect([path, (await call("GET", path, "")).status]).toEqual([path, 401]);
  });
});
