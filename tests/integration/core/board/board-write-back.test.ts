/**
 * @module harness/tests/integration/core/board/board-write-back
 * @summary Writing a card move back to its ticket and a task result as a
 * comment, on the real task store, board columns, task flow and board sync:
 * once for each thing, only when the direction writes, and tried again after a
 * network failure.
 */
import "reflect-metadata";
import { Service } from "@decaf-ts/core";
import "../../../../src/backend/core/board/BoardSyncService";
import "../../../../src/backend/core/cost/CostService";
import "../../../../src/backend/core/credentials/secretStore";
import { BoardSyncService } from "../../../../src/backend/core/board/BoardSyncService";
import type { BoardColumnService } from "../../../../src/backend/core/board/BoardColumnService";
import type { BoardColumnDefinition } from "../../../../src/backend/core/board/columns";
import type {
  BoardIntakeScope,
  BoardSourceProvider,
} from "../../../../src/backend/core/board/types";
import { CostService } from "../../../../src/backend/core/cost/CostService";
import { EventBus } from "../../../../src/backend/core/events/EventBus";
import type { AgentProfileService } from "../../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../../src/backend/core/task/TaskFlowService";
import type { ExternalTaskInput } from "../../../../src/backend/core/task/types";
import {
  GithubBoardSourceProvider,
  type GithubListClient,
} from "../../../../plugins/board-github/src/provider";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const MASTER_KEY_ENV = "HARNESS__SECRETS__KEY_SECRET";
const KEY = "jira-write-back-test-key-12345";

class FakeRuns {
  started: Array<{ runId: string }> = [];
  views = new Map<string, any>();
  active = new Set<string>();
  counter = 0;

  async start(request: Record<string, any>) {
    const runId = `run-${++this.counter}`;
    this.started.push({ runId });
    const view = {
      runId,
      rootSessionId: runId,
      rootAgentId: request.rootAgentId,
      status: "running",
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
      budget: {
        maxDepth: 3,
        maxChildren: 3,
        maxSteps: 4,
        maxTokens: 1000,
        maxOutputTokensPerCall: 1000,
      },
      sessions: [],
      budgetExceeded: false,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      ...(request.taskId ? { taskId: request.taskId } : {}),
      turn: 1,
    };
    this.views.set(runId, view);
    this.active.add(runId);
    return view;
  }

  async continueRun() {
    throw new Error("No continue is expected in this test");
  }

  async cancel(runId: string) {
    const cancelled = this.active.delete(runId);
    return { runId, cancelled };
  }

  async get(runId: string) {
    return this.views.get(runId);
  }

  onRunEnd() {
    return () => undefined;
  }
}

const QA: BoardColumnDefinition = {
  id: "acme:qa",
  title: "QA",
  status: "in_review",
  order: 45,
  origin: "plugin",
  pluginId: "acme",
};

const WIP: BoardColumnDefinition = {
  id: "acme:wip",
  title: "Doing",
  status: "in_progress",
  order: 35,
  origin: "plugin",
  pluginId: "acme",
};

function contributionOf(column: BoardColumnDefinition): Record<string, unknown> {
  return {
    kind: "boardColumn",
    pluginId: column.pluginId,
    id: column.id.split(":").slice(1).join(":"),
    title: column.title,
    accepts: column.status,
    order: column.order,
    ...(column.sourceId ? { sourceId: column.sourceId } : {}),
  };
}

interface WriteCalls {
  writeStatus: Array<{ externalId: string; to: string; scope?: BoardIntakeScope }>;
  comment: Array<{ externalId: string; text: string; scope?: BoardIntakeScope }>;
}

describe("board write-back over a RAM adapter (integration)", () => {
  let unit: ScopingUnit;
  let sync: BoardSyncService;
  let columns: BoardColumnService;
  let flow: TaskFlowService;
  let runs: FakeRuns;
  let agentId: string;
  let stopFlow: () => void;
  let contributed: unknown[];
  const dispose: Array<() => void | Promise<void>> = [];

  beforeAll(() => {
    process.env[MASTER_KEY_ENV] = "test-only-board-write-back-key";
  });

  afterAll(() => {
    delete process.env[MASTER_KEY_ENV];
  });

  beforeEach(async () => {
    unit = await bootScopingUnit("harness-board-write-back");
    sync = Service.get<BoardSyncService>("harness-board-sync");
    columns = Service.get<BoardColumnService>("harness-board-columns");
    const profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    const agent = await profiles.create({
      name: "Worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    agentId = agent.id;
    runs = new FakeRuns();
    flow = new TaskFlowService();
    stopFlow = flow.initialize({
      tasks: unit.tasks,
      runs: runs as any,
      profiles: {
        getStored: (id: string, ...args: any[]) =>
          (profiles.getStored as any)(id, ...args),
        runtimeForRun: async (id: string, place?: string, ...args: any[]) =>
          (profiles.runtimeForRun as any)(id, place, ...args),
      } as any,
      permissions: {
        approveAgentStart: async (
          mode: string | undefined,
          approve?: () => Promise<unknown>
        ) => {
          if ((mode === "auto" || mode === "full") && approve) await approve();
        },
      },
      sessions: { isClosing: () => false } as any,
    });
    contributed = [];
    columns.useContributed(() => contributed);
  });

  afterEach(async () => {
    vi.useRealTimers();
    for (const cleanup of dispose.splice(0).reverse()) {
      try {
        await cleanup();
      } catch {
        // A stop already raised changes nothing here.
      }
    }
    stopFlow();
    await unit.dispose();
  });

  function registerJira(options: {
    intake?: () => ExternalTaskInput[];
    writeStatus?: (
      externalId: string,
      to: string,
      scope?: BoardIntakeScope
    ) => Promise<{ done: boolean; why?: string }>;
    comment?: (
      externalId: string,
      text: string,
      scope?: BoardIntakeScope
    ) => Promise<void>;
  } = {}): WriteCalls {
    const calls: WriteCalls = { writeStatus: [], comment: [] };
    const provider: BoardSourceProvider = {
      id: "jira",
      title: "Jira",
      provider: "jira",
      source: "jira",
      async intake() {
        return options.intake?.() ?? [];
      },
      async writeStatus(externalId, to, scope) {
        calls.writeStatus.push({ externalId, to, scope });
        return options.writeStatus
          ? options.writeStatus(externalId, to, scope)
          : { done: true };
      },
      async comment(externalId, text, scope) {
        calls.comment.push({ externalId, text, scope });
        if (options.comment) await options.comment(externalId, text, scope);
      },
    };
    dispose.push(unit.sources.register(provider));
    return calls;
  }

  async function save(config: Record<string, unknown>) {
    return sync.save("jira", {
      enabled: true,
      config: {
        baseUrl: "https://jira.example",
        username: "bot",
        projectKeys: ["SAA"],
        direction: "both",
        ...config,
      },
      key: KEY,
    });
  }

  async function saveGithub(config: Record<string, unknown>) {
    return sync.save("github", {
      enabled: true,
      config: {
        baseUrl: "https://scoped.github.example",
        owner: "acme",
        repo: "app",
        direction: "both",
        ...config,
      },
      key: KEY,
    });
  }

  function githubDouble(
    options: { state?: "open" | "closed"; refuse?: number } = {}
  ): {
    client: GithubListClient;
    calls: {
      setState: Array<{
        number: number;
        state: "open" | "closed";
        reason?: string;
      }>;
      comment: Array<{
        owner?: string;
        repo?: string;
        number: number;
        body: string;
      }>;
    };
  } {
    const calls = {
      setState: [] as Array<{
        number: number;
        state: "open" | "closed";
        reason?: string;
      }>,
      comment: [] as Array<{
        owner?: string;
        repo?: string;
        number: number;
        body: string;
      }>,
    };
    let state: "open" | "closed" = options.state ?? "open";
    const client: GithubListClient = {
      async issueState(): Promise<"open" | "closed" | undefined> {
        return state;
      },
      async setState(number, next, reason): Promise<void> {
        calls.setState.push({
          number,
          state: next,
          ...(reason ? { reason } : {}),
        });
        if (options.refuse) {
          throw Object.assign(new Error("Forbidden"), {
            response: { status: options.refuse },
          });
        }
        state = next;
      },
      async commentOnIssue(input): Promise<unknown> {
        calls.comment.push({
          ...(input.owner !== undefined ? { owner: input.owner } : {}),
          ...(input.repo !== undefined ? { repo: input.repo } : {}),
          number: input.number,
          body: input.body,
        });
        return { id: 1 };
      },
    };
    return { client, calls };
  }

  function registerGithub(client: GithubListClient): void {
    const provider = new GithubBoardSourceProvider(client, {
      secretResolver: {
        async resolve(): Promise<string> {
          return "github-token";
        },
      },
      allowPrivateBaseUrl: true,
    });
    dispose.push(unit.sources.register(provider));
  }

  function begin(): void {
    const release = sync.useSurface();
    const stop = sync.start();
    dispose.push(() => release());
    dispose.push(async () => {
      await stop();
    });
  }

  async function waitFor(check: () => boolean | Promise<boolean>, label = "the condition"): Promise<void> {
    for (let turn = 0; turn < 1000; turn += 1) {
      if (await check()) return;
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  async function pushRows(sourceId = "jira") {
    const log = await sync.log(sourceId, { page: 1, limit: 100 });
    return log.rows.filter((row) => row.direction === "push");
  }

  async function waitForRows(
    check: (rows: Awaited<ReturnType<typeof pushRows>>) => boolean,
    label = "the push rows",
    sourceId = "jira"
  ): Promise<Awaited<ReturnType<typeof pushRows>>> {
    for (let turn = 0; turn < 1000; turn += 1) {
      const rows = await pushRows(sourceId);
      if (check(rows)) return rows;
      await new Promise((resolve) => setTimeout(resolve, 1));
    }
    throw new Error(`Timed out waiting for ${label}`);
  }

  it("a move is written to the ticket", async () => {
    const calls = registerJira();
    await save({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "In Progress" }],
    });
    const card = await unit.tasks.create({
      title: "Card",
      source: "jira",
      externalId: "J-1",
      status: "todo",
      agentProfileId: agentId,
    });
    begin();
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: "in_progress",
        status: "in_progress",
        title: "In Progress",
        origin: "core",
      },
    });
    await waitFor(() => calls.writeStatus.length === 1, "the ticket write");
    expect(calls.writeStatus[0]).toMatchObject({
      externalId: "J-1",
      to: "In Progress",
    });
    const rows = await waitForRows((list) =>
      list.some((row) => row.outcome === "written")
    );
    expect(rows.map((row) => row.outcome)).toEqual(["written"]);
    expect(rows[0].text).toBe("status: In Progress");
    expect(rows[0].bindingId).toBeTruthy();
    expect((await unit.tasks.get(card.id)).externalStatus).toBe("In Progress");
  });

  it("a status with no step fails and leaves the card", async () => {
    const why = 'Jira has no step to "Done" from "To Do"';
    const calls = registerJira({
      writeStatus: async () => ({ done: false, why }),
    });
    await save({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "Done" }],
    });
    const card = await unit.tasks.create({
      title: "No step",
      source: "jira",
      externalId: "J-2",
      status: "in_progress",
      columnId: "todo",
    });
    begin();
    await unit.tasks.place(card.id, {
      columnId: "in_progress",
      status: "in_progress",
    });
    await waitFor(() => calls.writeStatus.length === 1, "the refused write");
    const rows = await waitForRows((list) =>
      list.some((row) => row.outcome === "failed")
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("failed");
    expect(rows[0].text).toBe(why);
    expect((await unit.tasks.get(card.id)).status).toBe("in_progress");
  });

  it("the result is one comment, masked", async () => {
    const calls = registerJira();
    await save({ writeEvidence: true });
    const cost = Service.get<CostService>("harness-cost");
    const bus = new EventBus();
    bus.clear();
    const disposeCost = cost.initialize({ alias: unit.alias, bus });
    dispose.push(() => disposeCost());
    const card = await unit.tasks.create({
      title: "Fix login",
      source: "jira",
      externalId: "J-1",
      status: "in_progress",
    });
    await unit.tasks.settle(card.id, { runId: "run-42" });
    await unit.tasks.say({
      taskId: card.id,
      kind: "check",
      author: "program",
      text: "",
      facts: { name: "unit", result: "pass", seconds: 2 },
    });
    await unit.tasks.say({
      taskId: card.id,
      kind: "merge",
      author: "program",
      text: "",
      facts: { files: ["src/a.ts", "src/b.ts"] },
    });
    const report = `The token sk-ant-1234567890abcdef leaked while saving.\n${"x".repeat(2000)}`;
    await unit.tasks.say({
      taskId: card.id,
      kind: "report",
      author: "agent-a",
      text: report,
    });
    cost.record({
      taskId: card.id,
      provider: "mock",
      model: "m",
      usage: { inputTokens: 2, outputTokens: 0 },
      pricing: { inputPerMillion: 1_000_000, outputPerMillion: 0, currency: "USD" },
      createdAt: Date.now(),
    });
    begin();
    await unit.tasks.update(card.id, { status: "in_review" });
    await unit.tasks.settle(card.id, {
      waiting: { on: "program", who: "program", why: "Checks" },
    });
    await unit.tasks.settle(card.id, {
      waiting: { on: "reviewer", who: "reviewer", why: "Review, round 1" },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(0);

    await unit.tasks.settle(card.id, {
      waiting: { on: "person", who: "person", why: "Awaiting your review" },
    });
    await waitFor(() => calls.comment.length === 1, "the comment");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(1);
    const text = calls.comment[0].text;
    expect(calls.comment[0].externalId).toBe("J-1");
    expect(text).toContain("Fix login: ready for review");
    expect(text).toContain("Checks: unit passed");
    expect(text).toContain("Files changed: 2");
    expect(text).toContain("Cost: 2 USD");
    expect(text).toContain("The token");
    expect(text).not.toContain("sk-ant-1234567890abcdef");
    expect(text.length).toBeLessThanOrEqual(4000);
    expect(text).not.toContain("x".repeat(1600));
    const rows = await waitForRows((list) =>
      list.some((row) => row.outcome === "written")
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe("result: in_review");
  });

  it("done writes one comment and no later change writes another", async () => {
    const calls = registerJira();
    await save({ writeEvidence: true });
    const card = await unit.tasks.create({
      title: "Finished",
      source: "jira",
      externalId: "J-1",
      status: "in_review",
    });
    begin();
    await unit.tasks.update(card.id, { status: "done" });
    await waitFor(() => calls.comment.length === 1, "the done comment");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(1);
    expect(calls.comment[0].text.split("\n")[0]).toBe("Finished: done");
    await unit.tasks.update(card.id, { title: "Finished again" });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(1);
    const rows = await waitForRows((list) =>
      list.some((row) => row.outcome === "written")
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe("result: done");
  });

  it("what was written is not a change", async () => {
    const calls = registerJira({
      intake: () => [
        { externalId: "J-1", title: "Card", externalStatus: "In Progress" },
      ],
    });
    await save({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "In Progress" }],
    });
    const card = await unit.tasks.create({
      title: "Card",
      source: "jira",
      externalId: "J-1",
      status: "todo",
      agentProfileId: agentId,
    });
    begin();
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: "in_progress",
        status: "in_progress",
        title: "In Progress",
        origin: "core",
      },
    });
    await waitFor(() => calls.writeStatus.length === 1, "the first write");
    await waitFor(
      async () => (await unit.tasks.get(card.id)).externalStatus === "In Progress",
      "the stored external status"
    );
    await sync.sync("jira", {});
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.writeStatus).toHaveLength(1);
    const log = await sync.log("jira", { page: 1, limit: 100 });
    expect(log.rows.filter((row) => row.outcome === "updated")).toEqual([]);
    expect(log.rows.filter((row) => row.direction === "push")).toHaveLength(1);
  });

  it("a write with another case is not a change", async () => {
    const calls = registerJira({
      intake: () => [
        { externalId: "J-1", title: "Card", externalStatus: "In Progress" },
      ],
    });
    await save({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: " in progress " }],
    });
    const card = await unit.tasks.create({
      title: "Card",
      source: "jira",
      externalId: "J-1",
      status: "todo",
      agentProfileId: agentId,
    });
    begin();
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: "in_progress",
        status: "in_progress",
        title: "In Progress",
        origin: "core",
      },
    });
    await waitFor(() => calls.writeStatus.length === 1, "the first write");
    await waitFor(
      async () => (await unit.tasks.get(card.id)).externalStatus === "in progress",
      "the stored external status"
    );
    await sync.sync("jira", {});
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.writeStatus).toHaveLength(1);
    const log = await sync.log("jira", { page: 1, limit: 100 });
    expect(log.rows.filter((row) => row.outcome === "updated")).toEqual([]);
    expect(log.rows.filter((row) => row.direction === "push")).toHaveLength(1);
  });

  it("a writing cut by a stop is finished once", async () => {
    const calls = registerJira();
    const saved = await save({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "In Progress" }],
    });
    const card = await unit.tasks.create({
      title: "Cut",
      source: "jira",
      externalId: "J-9",
      status: "in_progress",
      columnId: "in_progress",
    });
    await sync.record({
      sourceId: "jira",
      bindingId: saved.binding!.id,
      direction: "push",
      outcome: "pending",
      externalId: "J-9",
      taskId: card.id,
      text: "status: In Progress",
    });
    const release = sync.useSurface();
    dispose.push(() => release());
    const firstStop = sync.start();
    await waitFor(() => calls.writeStatus.length === 1, "the finished write");
    await firstStop();
    const secondStop = sync.start();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.writeStatus).toHaveLength(1);
    await secondStop();
    const rows = await pushRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("written");
    expect((await unit.tasks.get(card.id)).externalStatus).toBe("In Progress");
  });

  it("only read writes nothing", async () => {
    const calls = registerJira();
    await save({
      direction: "pull",
      writeStatus: true,
      writeEvidence: true,
      statusBack: [{ columnId: "in_progress", to: "In Progress" }],
    });
    const card = await unit.tasks.create({
      title: "Read only",
      source: "jira",
      externalId: "J-1",
      status: "in_progress",
      agentProfileId: agentId,
    });
    begin();
    for (let move = 0; move < 5; move += 1) {
      await unit.tasks.place(card.id, {
        columnId: move % 2 === 0 ? "todo" : "in_progress",
        status: "in_progress",
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls.writeStatus).toHaveLength(0);
    expect(calls.comment).toHaveLength(0);
    expect(await pushRows()).toEqual([]);
  });

  it("only the last of two moves is written", async () => {
    contributed.push(contributionOf(WIP));
    const calls = registerJira();
    await save({
      writeStatus: true,
      statusBack: [
        { columnId: "in_progress", to: "In Progress" },
        { columnId: "acme:wip", to: "Doing" },
      ],
    });
    const card = await unit.tasks.create({
      title: "Two moves",
      source: "jira",
      externalId: "J-1",
      status: "todo",
      agentProfileId: agentId,
    });
    begin();
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: "in_progress",
        status: "in_progress",
        title: "In Progress",
        origin: "core",
      },
    });
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: WIP.id,
        status: WIP.status,
        title: WIP.title,
        origin: WIP.origin,
      },
    });
    await waitFor(() => calls.writeStatus.length === 1, "the last write");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.writeStatus).toHaveLength(1);
    expect(calls.writeStatus[0]).toMatchObject({
      externalId: "J-1",
      to: "Doing",
    });
    const rows = await waitForRows((list) =>
      list.some((row) => row.outcome === "written")
    );
    expect(rows.filter((row) => row.outcome === "written")).toHaveLength(1);
    expect(
      rows
        .filter((row) => row.outcome === "skipped")
        .map((row) => row.text)
    ).toContain("The card moved again");
  });

  it("nothing is written while the checks and the reviewer work", async () => {
    const calls = registerJira();
    await save({ writeEvidence: true });
    const card = await unit.tasks.create({
      title: "Checks",
      source: "jira",
      externalId: "J-1",
      status: "in_progress",
    });
    begin();
    await unit.tasks.update(card.id, { status: "in_review" });
    await unit.tasks.settle(card.id, {
      waiting: { on: "program", who: "program", why: "Checks" },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(0);
    await unit.tasks.settle(card.id, {
      waiting: { on: "reviewer", who: "reviewer", why: "Review, round 1" },
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(0);
    await unit.tasks.settle(card.id, {
      waiting: { on: "person", who: "person", why: "Awaiting you" },
    });
    await waitFor(() => calls.comment.length === 1, "the one comment");
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(calls.comment).toHaveLength(1);
    expect(calls.comment[0].text).toContain("Checks: ready for review");
    const rows = await pushRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("written");
  });

  it("a drop writes the status of the column of the person", async () => {
    contributed.push(contributionOf(QA));
    const calls = registerJira();
    await save({
      writeStatus: true,
      statusBack: [{ columnId: QA.id, to: "In Review" }],
    });
    const card = await unit.tasks.create({
      title: "Drop",
      source: "jira",
      externalId: "J-1",
      status: "in_progress",
      agentProfileId: agentId,
    });
    begin();
    let open: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    const originalPlace = unit.tasks.place.bind(unit.tasks);
    const spy = vi
      .spyOn(unit.tasks, "place")
      .mockImplementation(async (...args: Parameters<typeof originalPlace>) => {
        await gate;
        return originalPlace(...args);
      });
    try {
      const moving = flow.move(card.id, "in_review", {
        by: "person",
        column: {
          id: QA.id,
          status: QA.status,
          title: QA.title,
          origin: QA.origin,
        },
      });
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(calls.writeStatus).toHaveLength(0);
      open();
      await moving;
      await waitFor(() => calls.writeStatus.length === 1, "the drop write");
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(calls.writeStatus).toHaveLength(1);
      expect(calls.writeStatus[0]).toMatchObject({
        externalId: "J-1",
        to: "In Review",
      });
      const rows = await waitForRows((list) =>
        list.some((row) => row.outcome === "written")
      );
      expect(rows.filter((row) => row.outcome === "written")).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("a card that enters writes nothing", async () => {
    const calls = registerJira({
      intake: () => [
        {
          externalId: "J-7",
          title: "Incoming",
          status: "todo",
          externalStatus: "To Do",
        },
      ],
    });
    await save({
      writeStatus: true,
      statusBack: [{ columnId: "todo", to: "To Do" }],
      writeEvidence: true,
    });
    begin();
    const result = await sync.sync("jira", {});
    expect(result.imported).toHaveLength(1);
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(calls.writeStatus).toHaveLength(0);
    expect(calls.comment).toHaveLength(0);
    expect(await pushRows()).toEqual([]);
  });

  it("a failure is tried three times and says why", async () => {
    const calls = registerJira({
      writeStatus: async () => {
        throw new Error("Jira is down");
      },
    });
    await save({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "In Progress" }],
    });
    const card = await unit.tasks.create({
      title: "Retry",
      source: "jira",
      externalId: "J-1",
      status: "in_progress",
      columnId: "todo",
    });
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const release = sync.useSurface();
    const stop = sync.start();
    dispose.push(() => release());
    dispose.push(async () => {
      await stop();
    });
    const flush = async (turns = 20): Promise<void> => {
      for (let turn = 0; turn < turns; turn += 1) {
        await vi.advanceTimersByTimeAsync(0);
        await new Promise<void>((resolve) => setImmediate(resolve));
      }
    };
    const waitCalls = async (count: number): Promise<void> => {
      for (let turn = 0; turn < 1000 && calls.writeStatus.length < count; turn += 1) {
        await flush(1);
      }
    };
    await unit.tasks.place(card.id, {
      columnId: "in_progress",
      status: "in_progress",
    });
    await waitCalls(1);
    expect(calls.writeStatus).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(60_000);
    await waitCalls(2);
    expect(calls.writeStatus).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(300_000);
    await waitCalls(3);
    expect(calls.writeStatus).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(900_000);
    await waitCalls(4);
    expect(calls.writeStatus).toHaveLength(4);
    await flush(20);
    const rows = await pushRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("failed");
    expect(rows[0].text).toContain("Jira is down");
  });


  it("an issue of GitHub follows its card", async () => {
    const double = githubDouble({ state: "open" });
    registerGithub(double.client);
    await saveGithub({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "Closed" }],
    });
    const card = await unit.tasks.create({
      title: "Issue",
      source: "github",
      externalId: "acme/app#5",
      status: "todo",
      agentProfileId: agentId,
    });
    begin();
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: "in_progress",
        status: "in_progress",
        title: "Doing",
        origin: "core",
      },
    });
    await waitFor(
      () => double.calls.setState.length === 1,
      "the issue state write"
    );
    expect(double.calls.setState).toEqual([
      { number: 5, state: "closed", reason: "completed" },
    ]);
    await waitFor(
      async () =>
        (await unit.tasks.get(card.id)).externalStatus === "closed",
      "the stored external status"
    );
    const rows = await waitForRows(
      (list) => list.some((row) => row.outcome === "written"),
      "the push row",
      "github"
    );
    expect(rows.map((row) => row.outcome)).toEqual(["written"]);
  });

  it("a key that may not change the GitHub issue leaves the card", async () => {
    const double = githubDouble({ state: "open", refuse: 403 });
    registerGithub(double.client);
    await saveGithub({
      writeStatus: true,
      statusBack: [{ columnId: "in_progress", to: "Closed" }],
    });
    const card = await unit.tasks.create({
      title: "Refused",
      source: "github",
      externalId: "acme/app#6",
      status: "todo",
      agentProfileId: agentId,
    });
    begin();
    await flow.move(card.id, "in_progress", {
      by: "person",
      column: {
        id: "in_progress",
        status: "in_progress",
        title: "Doing",
        origin: "core",
      },
    });
    const rows = await waitForRows(
      (list) => list.some((row) => row.outcome === "failed"),
      "the failed row",
      "github"
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].outcome).toBe("failed");
    expect(rows[0].text).toBe(
      "The key may not change issues of this repository"
    );
    const stored = await unit.tasks.get(card.id);
    expect(stored.status).toBe("in_progress");
    expect(stored.externalStatus).toBeUndefined();
  });

  it("the change goes in the comment only when it was asked, masked and cut", async () => {
    const double = githubDouble();
    registerGithub(double.client);
    const tail = Array.from(
      { length: 25 },
      (_value, index) => `line ${index + 1}`
    ).join("\n");
    const patch = [
      "diff --git a/.env.local b/.env.local",
      "--- a/.env.local",
      "+++ b/.env.local",
      "@@ -0,0 +1 @@",
      "+DB_PASSWORD=env-secret-value",
      'diff --git "a/docs/renova\\303\\247\\303\\243o/chave.pem" "b/docs/renova\\303\\247\\303\\243o/chave.pem"',
      '--- "a/docs/renova\\303\\247\\303\\243o/chave.pem"',
      '+++ "b/docs/renova\\303\\247\\303\\243o/chave.pem"',
      "@@ -0,0 +1,3 @@",
      "+-----BEGIN PRIVATE KEY-----",
      "+MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcw",
      "+-----END PRIVATE KEY-----",
      "diff --git a/.env.production b/config.ts",
      "--- a/.env.production",
      "+++ b/config.ts",
      "@@ -1 +1 @@",
      "-API_TOKEN=renamed-secret-value",
      "+export const config = {};",
      "diff --git a/src/app.ts b/src/app.ts",
      "--- a/src/app.ts",
      "+++ b/src/app.ts",
      "@@ -1 +1,2 @@",
      '-const token = "sk-ant-1234567890abcdef";',
      '+const token = "ok";',
      '+const fence = "```";',
      ...Array.from(
        { length: 600 },
        (_value, index) => `+line ${index} ${"a".repeat(40)}`
      ),
    ].join("\n");
    const fakeDelivery = {
      async present(): Promise<boolean> {
        return true;
      },
      async changes() {
        return {
          patch,
          stat: "1 file changed, 2 insertions(+)",
          files: [".env.local", "src/app.ts"],
          empty: false,
          bytes: patch.length,
        };
      },
    };
    dispose.push(
      flow.useDelivery(fakeDelivery as unknown as Parameters<TaskFlowService["useDelivery"]>[0])
    );

    async function cardWithChange(title: string, number: number): Promise<string> {
      const card = await unit.tasks.create({
        title,
        source: "github",
        externalId: `acme/app#${number}`,
        status: "in_review",
        kind: "code",
      });
      await unit.tasks.settle(card.id, {
        worktree: {
          path: `/wt/${title}`,
          branch: "task/branch",
          base: "main",
          baseCommit: "base-0",
          workspaceId: "ws-1",
        },
        branch: "task/branch",
      });
      await unit.tasks.say({
        taskId: card.id,
        kind: "check",
        author: "program",
        text: "old-failure-line",
        facts: { name: "unit", result: "failed", seconds: 2 },
      });
      await unit.tasks.say({
        taskId: card.id,
        kind: "check",
        author: "program",
        text: tail,
        facts: { name: "unit", result: "failed", seconds: 1 },
      });
      return card.id;
    }

    await saveGithub({ writeEvidence: true, writeChange: false });
    begin();
    const first = await cardWithChange("First", 5);
    await unit.tasks.update(first, { status: "done" });
    await waitFor(() => double.calls.comment.length === 1, "the first comment");
    const withoutChange = double.calls.comment[0].body;
    expect(withoutChange).not.toContain("<details>");
    expect(withoutChange).not.toContain("diff --git");

    await saveGithub({ writeEvidence: true, writeChange: true });
    const second = await cardWithChange("Second", 6);
    await unit.tasks.update(second, { status: "done" });
    await waitFor(
      () => double.calls.comment.length === 2,
      "the second comment"
    );
    const body = double.calls.comment[1].body;
    expect(body).toContain("<details><summary>Change (2 files)</summary>");
    expect(body).toContain("````diff");
    expect(body).toContain(".env.local (left out)");
    expect(body).not.toContain("env-secret-value");
    expect(body).not.toContain("sk-ant-1234567890abcdef");
    expect(body).toContain(
      "docs/renova\\303\\247\\303\\243o/chave.pem (left out)"
    );
    expect(body).not.toContain("BEGIN PRIVATE KEY");
    expect(body).not.toContain("MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcw");
    expect(body).toContain(".env.production (left out)");
    expect(body).not.toContain("renamed-secret-value");
    expect(body).toContain("... cut: the whole change is in the branch task/branch");
    expect(body).toContain("<details><summary>Checks</summary>");
    expect(body).toContain("unit: line 6");
    expect(body).not.toContain("unit: line 5\n");
    expect(body).not.toContain("unit: line 1\n");
    expect(body).not.toContain("old-failure-line");
  });


  it("refuses a writeChange that is not true or false even when the comment is off", async () => {
    const double = githubDouble();
    registerGithub(double.client);
    await expect(
      saveGithub({ writeEvidence: false, writeChange: "yes" })
    ).rejects.toThrow(/config field "writeChange" must be true or false/);
  });
});
