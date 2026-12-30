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

const DAY = new Date(2026, 5, 10, 0, 0, 0);
const RANGE = `from=${localDay(DAY.getTime())}&to=${localDay(DAY.getTime())}`;

describe("harness server integration: the names of the cost reports", () => {
  let server: HarnessServer;
  let baseUrl = "";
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
});
