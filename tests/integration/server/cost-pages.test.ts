/**
 * @module harness/tests/integration/server/cost-pages.test
 * @summary The saved calls of a range by page, over the file adapter: order (two calls of the same moment),
 * total, no row repeated, a page after the last, the refusals, and the groups after a restart.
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
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "cost-pages-token";
const ALIAS = "cost-pages";
const workRoot = mkdtempSync(join(tmpdir(), "harness-cost-pages-"));
const workspaceRoot = join(workRoot, "ws");
mkdirSync(workspaceRoot, { recursive: true });
process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(workRoot, "home");
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

interface CostRowLike {
  id: string;
  createdAt: number;
  projectId?: string;
  taskId?: string;
  agentId?: string;
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  totalCost: number;
  currency: string;
  priceKnown: boolean;
  calls?: number;
}

const DAY = new Date(2026, 5, 10, 0, 0, 0);
const RANGE = `from=${localDay(DAY.getTime())}&to=${localDay(DAY.getTime())}`;

describe("harness server integration: the saved calls by page and their groups", () => {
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
  const read = async <T = { rows: CostRowLike[]; total: number }>(path: string): Promise<T> => {
    const answer = await call<T>("GET", path);
    expect(answer.status).toBe(200);
    return answer.body;
  };
  const rowsOf = (rows: CostRowLike[]): string[] => rows.map(({ id }) => id);

  beforeAll(async () => {
    await boot();
    // The same adapter alias the cost service persists to.
    const alias = Service.get<SessionLogService>("harness-sessions").adapterAlias!;
    const repo = Repository.forModel<CostRow, Repo<CostRow>>(CostRow, alias);
    // Twenty-five calls on one day; two by two they have the same moment.
    for (let index = 0; index < 25; index += 1) {
      const at = new Date(
        DAY.getFullYear(),
        DAY.getMonth(),
        DAY.getDate(),
        0,
        Math.floor(index / 2),
        0
      ).getTime();
      await repo.create(
        new CostRow({
          id: `c${String(index).padStart(2, "0")}`,
          projectId: index % 2 === 0 ? "project-a" : undefined,
          taskId: index % 3 === 0 ? "task-a" : undefined,
          agentId: index % 5 === 0 ? "agent-a" : undefined,
          provider: index % 4 === 0 ? "anthropic" : "openai",
          model: "gpt-4o",
          inputTokens: 100 + index,
          outputTokens: 10,
          cacheReadTokens: 0,
          cacheWriteTokens: 0,
          inputCost: 0,
          outputCost: 0,
          cacheReadCost: 0,
          cacheWriteCost: 0,
          reasoningCost: 0,
          totalCost: 0.5,
          currency: index % 3 === 0 ? "EUR" : "USD",
          priceKnown: index % 7 !== 0,
          createdAt: at,
        })
      );
    }
  });

  afterAll(async () => {
    await server?.close();
    resetHarnessProcessState();
    await removeDir(workRoot);
  });

  it("gives every call once, the most recent first, with the total", async () => {
    const pages = [
      await read(`/ai/cost/page?${RANGE}&limit=10&page=1`),
      await read(`/ai/cost/page?${RANGE}&limit=10&page=2`),
      await read(`/ai/cost/page?${RANGE}&limit=10&page=3`),
    ];
    expect(pages.map(({ rows }) => rows.length)).toEqual([10, 10, 5]);
    expect(pages.map(({ total }) => total)).toEqual([25, 25, 25]);
    const rows = pages.flatMap((page) => page.rows);
    expect(new Set(rowsOf(rows)).size).toBe(25);
    const expected = [...rows].sort(
      (left, right) => right.createdAt - left.createdAt || (left.id < right.id ? -1 : 1)
    );
    expect(rowsOf(rows)).toEqual(rowsOf(expected));
    // Two calls of the same moment keep one order: by id ascending.
    const sameMoment = rows.filter(({ createdAt }) => createdAt === rows.find((row) => row.id === "c22")!.createdAt);
    expect(rowsOf(sameMoment)).toEqual(["c22", "c23"]);
  });

  it("answers no rows and the total for a page after the last one, and refuses a bad page, limit or day", async () => {
    expect(await read(`/ai/cost/page?${RANGE}&limit=10&page=9`)).toEqual({ rows: [], total: 25 });
    for (const query of [
      `${RANGE}&page=0`,
      `${RANGE}&page=x`,
      `${RANGE}&limit=0`,
      `${RANGE}&limit=601`,
      `${RANGE}&limit=1.5`,
      "from=2026-02-30&to=2026-06-10",
      "from=2026-06-11&to=2026-06-10",
      "to=2026-06-10",
    ]) {
      expect([query, (await call("GET", `/ai/cost/page?${query}`)).status]).toEqual([query, 400]);
    }
    for (const query of [
      "from=2026-02-30&to=2026-06-10",
      "from=2026-06-11&to=2026-06-10",
      "to=2026-06-10",
    ]) {
      expect([query, (await call("GET", `/ai/cost/groups?${query}`)).status]).toEqual([query, 400]);
    }
  });

  it("refuses a caller without the token", async () => {
    for (const path of [
      `/ai/cost/page?${RANGE}`,
      `/ai/cost/groups?${RANGE}`,
    ]) {
      expect([path, (await call("GET", path, "")).status]).toEqual([path, 401]);
    }
  });

  it("gives the equal calls added up, and gives them again after a restart", async () => {
    const before = await read<{ groups: CostRowLike[] }>(`/ai/cost/groups?${RANGE}`);
    expect(before.groups.length).toBeGreaterThan(1);
    expect(before.groups.reduce((total, group) => total + (group.calls ?? 0), 0)).toBe(25);
    for (const group of before.groups) {
      expect(group.calls).toBeGreaterThan(0);
      expect(group).toMatchObject({
        provider: expect.any(String),
        model: "gpt-4o",
        inputTokens: expect.any(Number),
        outputTokens: expect.any(Number),
        totalCost: expect.any(Number),
        currency: expect.any(String),
        priceKnown: expect.any(Boolean),
        createdAt: expect.any(Number),
      });
      expect(group).not.toHaveProperty("id");
    }

    await server.close();
    await boot();
    const after = await read<{ groups: CostRowLike[] }>(`/ai/cost/groups?${RANGE}`);
    expect(after).toEqual(before);
    const page = await read(`/ai/cost/page?${RANGE}&limit=10&page=1`);
    expect(page.total).toBe(25);
    expect(rowsOf(page.rows)).toEqual(
      ["c24", "c22", "c23", "c20", "c21", "c18", "c19", "c16", "c17", "c14"]
    );
  });
});
