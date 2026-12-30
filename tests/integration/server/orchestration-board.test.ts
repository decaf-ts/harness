/**
 * @module harness/tests/integration/server/orchestration-board.test
 * @summary The board on the real server: a page follows the `Board` update item, `GET /board`
 * filters by workspace, and the board plugin is on by default and can be turned off.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import { REMOTE_VISITOR, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { TaskController } from "../../../src/backend/server/controllers/tasks.controller";
import { TaskRoutingService } from "../../../src/backend/core/task/TaskRoutingService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import { BOARD_UPDATES, CONNECTION_TYPE } from "../../../src/shared/updates";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const BOARD = "@decaf-ts/harness-board";
const root = mkdtempSync(join(tmpdir(), "harness-orchestration-board-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = join(root, "workspace");
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
delete process.env.HARNESS__AUTH__TOKEN;

let server: HarnessServer;
let baseUrl = "";

function postJson<T = any>(path: string, body: unknown) {
  return request<T>(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body ?? {}),
  });
}

async function newWorkspace(title: string): Promise<string> {
  const path = mkdtempSync(join(root, `${title}-`));
  const created = await postJson("/workspaces", { path, title });
  expect(created.status, created.text).toBe(201);
  return created.body.workspace?.workspaceId ?? created.body.workspaceId;
}

beforeAll(async () => {
  server = await bootHarness({
    persistence: { adapter: "ram", alias: "orchestration-board" },
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
  });
  baseUrl = serverUrl(server);
});

afterAll(async () => {
  await server?.close();
  resetHarnessProcessState();
  await removeDir(root);
});

describe("orchestration board on the real server", () => {
  it("a page that follows Board is told when a task is created by the route", async () => {
    const workspaceId = await newWorkspace("follow");
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => undefined,
    });
    let times = 0;
    const stop = adapter.item(BOARD_UPDATES, "all", () => {
      times += 1;
    });
    try {
      await waitFor(async () => times, (count) => count >= 1, 10_000, 20);
      const before = times;
      const created = await postJson("/tasks", { title: "Watched task", workspaceId });
      expect(created.status, created.text).toBe(201);
      await waitFor(async () => times, (count) => count > before, 10_000, 20);
    } finally {
      stop();
    }
  });

  it("GET /board?workspaceId= answers only its tasks", async () => {
    const firstWorkspace = await newWorkspace("first");
    const secondWorkspace = await newWorkspace("second");
    const first = await postJson("/tasks", { title: "First task", workspaceId: firstWorkspace });
    expect(first.status, first.text).toBe(201);
    const second = await postJson("/tasks", { title: "Second task", workspaceId: secondWorkspace });
    expect(second.status, second.text).toBe(201);
    const needs = await postJson(`/tasks/${first.body.id}/dependencies`, {
      dependsOnTaskIds: [second.body.id],
    });
    expect(needs.status, needs.text).toBe(201);

    const view = await request<any>(
      `${baseUrl}/board?workspaceId=${encodeURIComponent(firstWorkspace)}`
    );
    expect(view.status, view.text).toBe(200);
    expect(view.body.columns.map((column: any) => column.id)).toEqual([
      "backlog",
      "todo",
      "in_progress",
      "in_review",
      "blocked",
      "done",
    ]);
    const shown = view.body.columns.flatMap((column: any) => column.tasks).map((task: any) => task.id);
    expect(shown).toEqual([first.body.id]);
    expect(shown).not.toContain(second.body.id);
    const firstShown = view.body.columns
      .flatMap((column: any) => column.tasks)
      .find((task: any) => task.id === first.body.id);
    expect(firstShown.openNeeds).toBe(1);
  });

  it("the board plugin is on by default and can be turned off", async () => {
    expect(DEFAULT_ENABLED_PLUGINS).toContain(BOARD);
    const listed = await request<any[]>(`${baseUrl}/plugins`);
    expect(listed.status, listed.text).toBe(200);
    const plugin = listed.body.find((item: any) => item.name === BOARD);
    expect(plugin?.enabled).toBe(true);
    expect(plugin?.locked).not.toBe(true);

    const disabled = await postJson(`/plugins/${encodeURIComponent(BOARD)}/disable`, {});
    expect(disabled.status, disabled.text).toBe(201);
    expect(disabled.body.enabled).toBe(false);

    const after = await request<any[]>(`${baseUrl}/plugins`);
    expect(after.body.find((item: any) => item.name === BOARD)).toMatchObject({ enabled: false });

    const enabled = await postJson(`/plugins/${encodeURIComponent(BOARD)}/enable`, {});
    expect(enabled.status, enabled.text).toBe(201);
    expect(enabled.body.enabled).toBe(true);
  });
});


describe("the task flow over the routes", () => {
  it("a limited device cannot start, finish or cancel by transition nor by PATCH", async () => {
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<string, string>;
    const controller = new TaskController(
      new DecafRequestContext({} as any),
      server.app.get(TaskRoutingService)
    );
    const todo = await postJson("/tasks", { title: "Limited todo", status: "todo" });
    expect(todo.status, todo.text).toBe(201);
    const review = await postJson("/tasks", { title: "Limited review", status: "in_review" });
    expect(review.status, review.text).toBe(201);
    const running = await postJson("/tasks", { title: "Limited running", status: "in_progress" });
    expect(running.status, running.text).toBe(201);

    const cases: Array<() => Promise<unknown>> = [
      () => controller.transition(todo.body.id, { status: "in_progress" }, headers),
      () => controller.transition(review.body.id, { status: "done" }, headers),
      () => controller.transition(todo.body.id, { status: "cancelled" }, headers),
      () => controller.update(todo.body.id, { status: "in_progress" }, headers),
      () => controller.update(review.body.id, { status: "done" }, headers),
      () => controller.update(todo.body.id, { status: "cancelled" }, headers),
      () =>
        controller.route(
          todo.body.id,
          { target: "agent", agentProfileId: "any-agent" },
          headers
        ),
      () =>
        controller.route(
          todo.body.id,
          { target: "workflow", workflowId: "any-workflow" },
          headers
        ),
      () => controller.unroute(running.body.id, headers),
      () =>
        controller.route(
          running.body.id,
          { target: "chat", force: true },
          headers
        ),
      () => controller.route(running.body.id, { target: "chat" }, headers),
      () => controller.transition(running.body.id, { status: "todo" }, headers),
      () => controller.update(running.body.id, { status: "todo" }, headers),
    ];
    for (const run of cases) {
      let refused: unknown;
      try {
        await run();
      } catch (error) {
        refused = error;
      }
      expect((refused as { code?: number } | undefined)?.code).toBe(403);
    }
    const stored = await request<any>(`${baseUrl}/tasks/${todo.body.id}`);
    expect(stored.body.status).toBe("todo");
    const storedRunning = await request<any>(
      `${baseUrl}/tasks/${running.body.id}`
    );
    expect(storedRunning.body.status).toBe("in_progress");
    expect(storedRunning.body.sessionId).toBeUndefined();
  });

  it("a limited device cannot give a card to an agent or a workflow", async () => {
    const limited: RemoteVisitor = {
      id: "device-2",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = { [REMOTE_VISITOR]: limited } as unknown as Record<string, string>;
    const controller = new TaskController(
      new DecafRequestContext({} as any),
      server.app.get(TaskRoutingService)
    );
    const task = await postJson("/tasks", { title: "Limited route", status: "todo" });
    expect(task.status, task.text).toBe(201);
    for (const body of [
      { target: "agent", agentProfileId: "any-agent" },
      { target: "workflow", workflowId: "any-workflow" },
    ]) {
      const refused = await controller
        .route(task.body.id, body as never, headers)
        .then(() => undefined)
        .catch((error: unknown) => error);
      expect((refused as { code?: number } | undefined)?.code).toBe(403);
    }
    const stored = await request<any>(`${baseUrl}/tasks/${task.body.id}`);
    expect(stored.body.agentProfileId).toBeUndefined();
    expect(stored.body.workflowId).toBeUndefined();
    expect(stored.body.runId).toBeUndefined();
  });

  it("a card with a run at work is not unassigned", async () => {
    const controller = new TaskController(
      new DecafRequestContext({} as any),
      server.app.get(TaskRoutingService)
    );
    const created = await postJson("/tasks", { title: "Held card", status: "todo" });
    expect(created.status, created.text).toBe(201);
    const tasks = Service.get<TaskService>("harness-tasks");
    await tasks.settle(created.body.id, {
      status: "in_progress",
      holder: "h-1",
    });
    const refused = await controller
      .unroute(created.body.id)
      .then(() => undefined)
      .catch((error: unknown) => error);
    expect((refused as { code?: number } | undefined)?.code).toBe(409);
    expect((refused as Error | undefined)?.message).toContain(
      "Cancel the task first"
    );
    const stored = await request<any>(`${baseUrl}/tasks/${created.body.id}`);
    expect(stored.body.status).toBe("in_progress");
    expect(stored.body.holder).toBe("h-1");
  });

  it("a change of status by PATCH goes through the flow", async () => {
    const agent = await postJson("/agents", {
      name: "Board worker",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    expect(agent.status, agent.text).toBe(201);
    const task = await postJson("/tasks", {
      title: "Started by patch",
      status: "todo",
      agentProfileId: agent.body.id,
    });
    expect(task.status, task.text).toBe(201);
    const patched = await request<any>(`${baseUrl}/tasks/${task.body.id}`, {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status: "in_progress" }),
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.status).toBe("in_progress");
    expect(patched.body.runId).toBeTruthy();
    expect(patched.body.sessionId).toBeTruthy();
  });

  it("a card cannot be made with the kind of a list", async () => {
    const response = await postJson("/tasks", {
      title: "Not a card",
      kind: "list",
    });
    expect(response.status, response.text).toBe(400);
  });
});
