/**
 * @module harness/tests/integration/server/cost-estimate.test
 * @summary The estimate of the next call of a conversation and what is left to
 * spend in a task, over the file adapter: the size of the last call and the
 * price of the chosen model, the unknown cases, the projection of the branch
 * matching the graph, and the statuses of the route.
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
import type { CostService } from "../../../src/backend/core/cost/CostService";
import type { ProjectService } from "../../../src/backend/core/project/ProjectService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "cost-estimate-token";
const ALIAS = "cost-estimate";
const workRoot = mkdtempSync(join(tmpdir(), "harness-cost-estimate-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface EstimateAnswer {
  known: boolean;
  amount?: number;
  currency?: string;
}

interface ProjectionAnswer {
  known: boolean;
  spent: number;
  left?: number;
  currency?: string;
  counted: number;
  uncounted: number;
}

const PRICE = {
  inputPerMillion: 1000,
  outputPerMillion: 2000,
  cacheReadPerMillion: 100,
  cacheWritePerMillion: 500,
  currency: "USD",
};

describe("harness server integration: the estimate of the next call", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let parentTaskId = "";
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
  const call = <T = unknown>(path: string, token = TOKEN) =>
    request<T>(`${baseUrl}${path}`, {
      method: "GET",
      headers: token ? headers : {},
    });
  const read = async <T>(path: string): Promise<T> => {
    const answer = await call<T>(path);
    expect(answer.status, answer.text).toBe(200);
    return answer.body;
  };

  beforeAll(async () => {
    await boot();
    const cost = Service.get<CostService>("harness-cost");
    cost.registerPrice("mock", "mock-model", PRICE);
    cost.registerPrice("mock", "plain-model", {
      inputPerMillion: 500,
      outputPerMillion: 0,
      currency: "USD",
    });
    const alias = Service.get<SessionLogService>("harness-sessions").adapterAlias!;
    const repo = Repository.forModel<CostRow, Repo<CostRow>>(CostRow, alias);
    const at = Date.now() - 60_000;
    const row = (
      id: string,
      sessionId: string,
      index: number,
      fields: Record<string, unknown> = {}
    ) =>
      repo.create(
        new CostRow({
          id,
          sessionId,
          provider: "mock",
          model: "mock-model",
          inputTokens: 10,
          outputTokens: 100,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost: 0,
          currency: "USD",
          priceKnown: true,
          createdAt: at + index * 1000,
          ...fields,
        })
      );
    for (let index = 0; index < 9; index += 1) {
      await row(`call-${index + 1}`, "s-est", index);
    }
    await row("call-10", "s-est", 9, {
      inputTokens: 1000,
      cacheReadTokens: 200,
      cacheWriteTokens: 100,
      outputTokens: 50,
    });
    await row("diff-1", "s-other", 0);
    await row("diff-2", "s-other", 1, {
      model: "plain-model",
      inputTokens: 1000,
      cacheReadTokens: 200,
      cacheWriteTokens: 100,
      outputTokens: 100,
    });

    const projects = Service.get<ProjectService>("harness-projects");
    const tasks = Service.get<TaskService>("harness-tasks");
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const project = await projects.create({ name: "Estimate", key: "EST" });
    const agent = await profiles.create({
      name: "Estimator",
      description: "Estimates the rest",
      persona: "ESTIMATOR_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const doneOne = await tasks.create({
      title: "Finished one",
      status: "done",
      projectId: project.id,
      agentProfileId: agent.id,
    });
    const doneTwo = await tasks.create({
      title: "Finished two",
      status: "done",
      projectId: project.id,
      agentProfileId: agent.id,
    });
    const otherAgent = await profiles.create({
      name: "Other",
      description: "Estimates something else",
      persona: "OTHER_PERSONA",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const doneOther = await tasks.create({
      title: "Finished by the other agent",
      status: "done",
      projectId: project.id,
      agentProfileId: otherAgent.id,
    });
    const doneTalk = await tasks.create({
      title: "Finished talk",
      kind: "talk",
      status: "done",
      projectId: project.id,
      agentProfileId: agent.id,
    });
    const parent = await tasks.create({
      title: "Open parent",
      status: "in_progress",
      projectId: project.id,
      agentProfileId: agent.id,
    });
    await tasks.create({
      title: "Open child",
      status: "todo",
      projectId: project.id,
      agentProfileId: agent.id,
      parentId: parent.id,
    });
    parentTaskId = parent.id;
    const taskRow = (
      id: string,
      taskId: string,
      totalCost: number,
      agentId: string = agent.id
    ) =>
      repo.create(
        new CostRow({
          id,
          taskId,
          agentId,
          provider: "mock",
          model: "mock-model",
          inputTokens: 0,
          outputTokens: 0,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost,
          currency: "USD",
          priceKnown: true,
          createdAt: Date.now(),
        })
      );
    await taskRow("task-call-1", doneOne.id, 1);
    await taskRow("task-call-2", doneTwo.id, 3);
    await taskRow("task-call-other", doneOther.id, 10, otherAgent.id);
    await taskRow("task-call-talk", doneTalk.id, 100);
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
  });

  it("the next call is estimated from the last one and the price of the chosen model", async () => {
    const same = await read<EstimateAnswer>(
      "/ai/cost/estimate?sessionId=s-est&provider=mock&model=mock-model"
    );
    expect(same.known).toBe(true);
    expect(same.currency).toBe("USD");
    expect(same.amount).toBeCloseTo(1.26, 9);

    const plain = await read<EstimateAnswer>(
      "/ai/cost/estimate?sessionId=s-est&provider=mock&model=plain-model"
    );
    expect(plain.known).toBe(true);
    expect(plain.currency).toBe("USD");
    expect(plain.amount).toBeCloseTo(0.65, 9);

    const other = await read<EstimateAnswer>(
      "/ai/cost/estimate?sessionId=s-other&provider=mock&model=mock-model"
    );
    expect(other.known).toBe(true);
    expect(other.currency).toBe("USD");
    expect(other.amount).toBeCloseTo(1.5, 9);
  });

  it("with no price or no call it is not known", async () => {
    const noPrice = await read<EstimateAnswer>(
      "/ai/cost/estimate?sessionId=s-est&provider=mock&model=no-model"
    );
    expect(noPrice).toEqual({ known: false });
    const noCall = await read<EstimateAnswer>(
      "/ai/cost/estimate?sessionId=s-none&provider=mock&model=mock-model"
    );
    expect(noCall).toEqual({ known: false });
  });

  it("what is left comes from finished tasks of the same agents", async () => {
    const left = await read<ProjectionAnswer>(`/ai/cost/estimate?taskId=${parentTaskId}`);
    expect(left).toMatchObject({
      known: true,
      spent: 0,
      left: 4,
      currency: "USD",
      counted: 2,
      uncounted: 0,
    });
  });

  it("the card and the graph say the same number", async () => {
    const estimate = await read<ProjectionAnswer>(`/ai/cost/estimate?taskId=${parentTaskId}`);
    const graph = await read<{
      nodes: Array<{ id: string; projection: ProjectionAnswer }>;
    }>(`/graph?rootId=${encodeURIComponent(parentTaskId)}`);
    const node = graph.nodes.find((entry) => entry.id === parentTaskId);
    expect(node?.projection).toEqual(estimate);
  });

  it("an unknown task is 404, neither or both scopes 400, and no credential 401", async () => {
    expect((await call("/ai/cost/estimate?taskId=task-that-is-not-there")).status).toBe(404);
    for (const query of [
      "",
      "?sessionId=s-est",
      "?sessionId=s-est&provider=mock",
      `?taskId=${parentTaskId}&sessionId=s-est&provider=mock&model=mock-model`,
    ]) {
      expect([query, (await call(`/ai/cost/estimate${query}`)).status]).toEqual([query, 400]);
    }
    expect(
      (await call(`/ai/cost/estimate?taskId=${parentTaskId}`, "")).status
    ).toBe(401);
  });
});
