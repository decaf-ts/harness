/**
 * @module harness/tests/integration/server/board-columns.test
 * @summary Board columns on the real server: the column route of a drop and the `Board` update item told when the columns change.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withRemoteVisitor, type RemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { BOARD_UPDATES, CONNECTION_TYPE } from "../../../src/shared/updates";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "board-columns-token";
const AUTH = { authorization: `Bearer ${TOKEN}` };
const root = mkdtempSync(join(tmpdir(), "harness-board-columns-"));

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = join(root, "workspace");
process.env.HARNESS__AUTH__TOKEN = TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

let server: HarnessServer;
let baseUrl = "";

function postJson<T = any>(
  path: string,
  body: unknown,
  headers: Record<string, string> = AUTH
) {
  return request<T>(`${baseUrl}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body ?? {}),
  });
}

function getTask<T = any>(id: string) {
  return request<T>(`${baseUrl}/tasks/${id}`, { headers: AUTH });
}

function sendJson<T = any>(
  method: string,
  path: string,
  body?: unknown,
  headers: Record<string, string> = AUTH
) {
  return request<T>(`${baseUrl}${path}`, {
    method,
    headers: { "content-type": "application/json", ...headers },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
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
    persistence: { adapter: "ram", alias: "board-columns" },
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

describe("board columns on the real server", () => {
  it("the route of a drop answers each status and a refusal changes nothing", async () => {
    const workspaceId = await newWorkspace("drop");
    const created = await postJson("/tasks", { title: "Card", workspaceId });
    expect(created.status, created.text).toBe(201);
    const id = created.body.id;

    const same = await postJson(`/tasks/${id}/column`, { columnId: "todo" });
    expect(same.status, same.text).toBe(201);
    expect(same.body).toMatchObject({ status: "todo", columnId: "todo" });

    const missingText = await postJson(`/tasks/${id}/column`, {});
    expect(missingText.status).toBe(400);
    const after400 = await getTask(id);
    expect(after400.body).toMatchObject({ status: "todo", columnId: "todo" });
    const missingColumn = await postJson(`/tasks/${id}/column`, {
      columnId: "ghost",
    });
    expect(missingColumn.status).toBe(404);
    const after404 = await getTask(id);
    expect(after404.body).toMatchObject({ status: "todo", columnId: "todo" });

    const refused = await postJson(`/tasks/${id}/column`, {
      columnId: "in_progress",
    });
    expect(refused.status).toBe(409);
    const unchanged = await getTask(id);
    expect(unchanged.body).toMatchObject({ status: "todo", columnId: "todo" });

    const anonymous = await postJson(
      `/tasks/${id}/column`,
      { columnId: "todo" },
      {}
    );
    expect(anonymous.status).toBe(401);

    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const injectLimited = (incoming: {
      headers: Record<string | symbol, unknown>;
    }) => withRemoteVisitor(incoming.headers, limited);
    server.app.getHttpServer().prependListener("request", injectLimited);
    try {
      const refusedColumn = await postJson(`/tasks/${id}/column`, {
        columnId: "in_progress",
      });
      expect(refusedColumn.status, refusedColumn.text).toBe(403);
      const after403 = await getTask(id);
      expect(after403.body).toMatchObject({ status: "todo", columnId: "todo" });

      const running = await postJson("/tasks", {
        title: "Running card",
        workspaceId,
        status: "in_progress",
      });
      expect(running.status, running.text).toBe(201);
      const refusedMove = await postJson(`/tasks/${running.body.id}/column`, {
        columnId: "todo",
      });
      expect(refusedMove.status, refusedMove.text).toBe(403);
      const stillRunning = await getTask(running.body.id);
      expect(stillRunning.body.status).toBe("in_progress");
    } finally {
      server.app.getHttpServer().removeListener("request", injectLimited);
    }

    const review = await postJson("/tasks", {
      title: "Reviewed card",
      workspaceId,
      status: "in_review",
    });
    expect(review.status, review.text).toBe(201);
    const placed = await postJson(`/tasks/${review.body.id}/column`, {
      columnId: "in_review",
    });
    expect(placed.status, placed.text).toBe(201);
    expect(placed.body).toMatchObject({
      status: "in_review",
      columnId: "in_review",
    });
    const done = await postJson(`/tasks/${review.body.id}/column`, {
      columnId: "done",
    });
    expect(done.status, done.text).toBe(201);
    expect(done.body).toMatchObject({ status: "done", columnId: "done" });
  });


  it("the routes of the columns answer each status", async () => {
    const listed = await request<any>(
      `${baseUrl}/board/columns?projectId=routes-get`,
      { headers: AUTH }
    );
    expect(listed.status, listed.text).toBe(200);
    expect(listed.body.columns.map((column: any) => column.id)).toContain(
      "todo"
    );
    for (const column of listed.body.columns) {
      expect(typeof column.revision).toBe("number");
    }
    expect(
      (await request(`${baseUrl}/board/columns`, { headers: {} })).status
    ).toBe(401);

    const created = await postJson("/board/columns", {
      projectId: "routes-post",
      title: "  Mine  ",
      status: "todo",
    });
    expect(created.status, created.text).toBe(201);
    expect(created.body).toMatchObject({
      title: "Mine",
      status: "todo",
      origin: "person",
      revision: 1,
    });
    const ownId = created.body.id;
    expect(ownId.startsWith("own:")).toBe(true);

    for (const body of [
      { projectId: "routes-post", title: "", status: "todo" },
      { projectId: "routes-post", title: "x".repeat(61), status: "todo" },
      { projectId: "routes-post", title: "Ok", status: "later" },
      { projectId: "routes-post", title: "Ok", status: "todo", source: "nope" },
    ]) {
      const refused = await postJson("/board/columns", body);
      expect(refused.status, refused.text).toBe(400);
    }
    expect(
      (
        await postJson(
          "/board/columns",
          { projectId: "routes-post", title: "No auth", status: "todo" },
          {}
        )
      ).status
    ).toBe(401);

    for (let index = 0; index < 18; index += 1) {
      const filled = await postJson("/board/columns", {
        projectId: "routes-limit",
        title: `Col ${index}`,
        status: "todo",
      });
      expect(filled.status, filled.text).toBe(201);
    }
    const full = await postJson("/board/columns", {
      projectId: "routes-limit",
      title: "Col 19",
      status: "todo",
    });
    expect(full.status, full.text).toBe(409);
    expect(full.text).toContain("A board has at most 24 columns");

    const patched = await sendJson("PATCH", "/board/columns/todo", {
      projectId: "routes-patch",
      title: "Queue",
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body).toMatchObject({
      id: "todo",
      title: "Queue",
      revision: 1,
    });
    for (const body of [
      { projectId: "routes-patch", title: "" },
      { projectId: "routes-patch", title: "x".repeat(61) },
      { projectId: "routes-patch", source: "nope" },
    ]) {
      const refused = await sendJson("PATCH", "/board/columns/todo", body);
      expect(refused.status, refused.text).toBe(400);
    }
    expect(
      (
        await sendJson(
          "PATCH",
          "/board/columns/todo",
          { projectId: "routes-patch", title: "No auth" },
          {}
        )
      ).status
    ).toBe(401);
    expect(
      (
        await sendJson("PATCH", "/board/columns/ghost", {
          projectId: "routes-patch",
          title: "Ghost",
        })
      ).status
    ).toBe(404);
    const stale = await sendJson("PATCH", "/board/columns/todo", {
      projectId: "routes-patch",
      title: "Late",
      expectedRevision: 0,
    });
    expect(stale.status, stale.text).toBe(409);
    const fresh = await sendJson("PATCH", "/board/columns/todo", {
      projectId: "routes-patch",
      title: "Queue 2",
      expectedRevision: 1,
    });
    expect(fresh.status, fresh.text).toBe(200);
    expect(fresh.body.revision).toBe(2);
    const hideLast = await sendJson("PATCH", "/board/columns/blocked", {
      projectId: "routes-hide",
      hidden: true,
    });
    expect(hideLast.status, hideLast.text).toBe(409);
    expect(hideLast.body.error).toContain(
      'Something must hold the cards that are "blocked"'
    );

    const orderScope = "routes-order";
    const beforeOrder = await request<any>(
      `${baseUrl}/board/columns?projectId=${orderScope}`,
      { headers: AUTH }
    );
    const visibleIds: string[] = beforeOrder.body.columns
      .filter((column: any) => column.hidden !== true)
      .map((column: any) => column.id);
    const reordered = [
      "done",
      ...visibleIds.filter((id) => id !== "done"),
    ];
    const ordered = await sendJson("PUT", "/board/columns/order", {
      projectId: orderScope,
      ids: reordered,
    });
    expect(ordered.status, ordered.text).toBe(200);
    expect(ordered.body[0]).toMatchObject({ id: "done", order: 10 });
    expect(
      (
        await sendJson("PUT", "/board/columns/order", {
          projectId: orderScope,
          ids: ["done"],
        })
      ).status
    ).toBe(400);
    const duplicated = await sendJson("PUT", "/board/columns/order", {
      projectId: orderScope,
      ids: [...reordered.slice(0, -1), reordered[0]],
    });
    expect(duplicated.status, duplicated.text).toBe(400);
    expect(duplicated.text).toContain(
      "The list of columns is not the one of this board"
    );
    expect(
      (
        await sendJson(
          "PUT",
          "/board/columns/order",
          { projectId: orderScope, ids: reordered },
          {}
        )
      ).status
    ).toBe(401);

    const resetBase = await sendJson(
      "DELETE",
      "/board/columns/todo?projectId=routes-patch"
    );
    expect(resetBase.status, resetBase.text).toBe(200);
    expect(resetBase.body).toEqual({ id: "todo", reset: true });
    const removeOwn = await sendJson(
      "DELETE",
      `/board/columns/${encodeURIComponent(ownId)}?projectId=routes-post`
    );
    expect(removeOwn.status, removeOwn.text).toBe(200);
    expect(removeOwn.body).toEqual({ id: ownId, reset: false });
    expect(
      (
        await sendJson(
          "DELETE",
          "/board/columns/todo?projectId=routes-patch",
          undefined,
          {}
        )
      ).status
    ).toBe(401);
    expect(
      (
        await sendJson(
          "DELETE",
          "/board/columns/ghost?projectId=routes-patch"
        )
      ).status
    ).toBe(404);
    const globalColumn = await postJson("/board/columns", {
      title: "Global",
      status: "blocked",
    });
    expect(globalColumn.status, globalColumn.text).toBe(201);
    const ownership = await sendJson(
      "DELETE",
      `/board/columns/${encodeURIComponent(globalColumn.body.id)}?projectId=routes-patch`
    );
    expect(ownership.status, ownership.text).toBe(409);
    expect(ownership.text).toContain("This column belongs to all projects");
    const cleaned = await sendJson(
      "DELETE",
      `/board/columns/${encodeURIComponent(globalColumn.body.id)}`
    );
    expect(cleaned.status, cleaned.text).toBe(200);
    const ownTodo = await postJson("/board/columns", {
      projectId: "routes-del-last",
      title: "Temp",
      status: "todo",
    });
    expect(ownTodo.status, ownTodo.text).toBe(201);
    const hiddenBase = await sendJson("PATCH", "/board/columns/todo", {
      projectId: "routes-del-last",
      hidden: true,
    });
    expect(hiddenBase.status, hiddenBase.text).toBe(200);
    const deleteLast = await sendJson(
      "DELETE",
      `/board/columns/${encodeURIComponent(ownTodo.body.id)}?projectId=routes-del-last`
    );
    expect(deleteLast.status, deleteLast.text).toBe(409);
    expect(deleteLast.body.error).toContain(
      'Something must hold the cards that are "todo"'
    );

    const page = await request<any>(
      `${baseUrl}/board/columns/todo/tasks?projectId=routes-tasks`,
      { headers: AUTH }
    );
    expect(page.status, page.text).toBe(200);
    expect(page.body).toEqual({ tasks: [], total: 0 });
    expect(
      (
        await request(`${baseUrl}/board/columns/todo/tasks?projectId=routes-tasks`, {
          headers: {},
        })
      ).status
    ).toBe(401);
    expect(
      (
        await request(
          `${baseUrl}/board/columns/ghost/tasks?projectId=routes-tasks`,
          { headers: AUTH }
        )
      ).status
    ).toBe(404);
    for (const query of [
      "page=0",
      "page=1.5",
      "page=abc",
      "limit=0",
      "limit=201",
      "limit=abc",
    ]) {
      const refused = await request(
        `${baseUrl}/board/columns/todo/tasks?projectId=routes-tasks&${query}`,
        { headers: AUTH }
      );
      expect(refused.status, query).toBe(400);
    }
    for (const body of [
      { archived: true },
      { archived: true, taskIds: [], columnId: "todo" },
      { archived: true, taskIds: ["x"], columnId: "todo" },
      { archived: true, taskIds: [] },
      { archived: "yes", taskIds: ["x"] },
    ]) {
      const refused = await postJson("/board/archive", body);
      expect(refused.status, JSON.stringify(body)).toBe(400);
    }
    expect(
      (await postJson("/board/archive", { archived: true, taskIds: ["x"] }, {})).status
    ).toBe(401);
    const archivedTask = await postJson("/tasks", {
      title: "Archive route",
      status: "done",
    });
    expect(archivedTask.status, archivedTask.text).toBe(201);
    const archived = await postJson("/board/archive", {
      archived: true,
      taskIds: [archivedTask.body.id],
    });
    expect(archived.status, archived.text).toBe(201);
    expect(archived.body).toEqual({ count: 1 });
    const brought = await postJson("/board/archive", {
      archived: false,
      taskIds: [archivedTask.body.id],
    });
    expect(brought.status, brought.text).toBe(201);
    expect(brought.body).toEqual({ count: 1 });

    const limited: RemoteVisitor = {
      id: "device-columns",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const injectLimited = (incoming: {
      headers: Record<string | symbol, unknown>;
    }) => withRemoteVisitor(incoming.headers, limited);
    server.app.getHttpServer().prependListener("request", injectLimited);
    try {
      const read = await request<any>(
        `${baseUrl}/board/columns?projectId=routes-limited`,
        { headers: AUTH }
      );
      expect(read.status, read.text).toBe(200);
      const deniedPost = await postJson("/board/columns", {
        projectId: "routes-limited",
        title: "Denied",
        status: "todo",
      });
      expect(deniedPost.status, deniedPost.text).toBe(403);
      const deniedPatch = await sendJson("PATCH", "/board/columns/todo", {
        projectId: "routes-limited",
        title: "Denied",
      });
      expect(deniedPatch.status, deniedPatch.text).toBe(403);
      const deniedOrder = await sendJson("PUT", "/board/columns/order", {
        projectId: "routes-limited",
        ids: [],
      });
      expect(deniedOrder.status, deniedOrder.text).toBe(403);
      const deniedDelete = await sendJson(
        "DELETE",
        "/board/columns/todo?projectId=routes-limited"
      );
      expect(deniedDelete.status, deniedDelete.text).toBe(403);
      const readPage = await request<any>(
        `${baseUrl}/board/columns/todo/tasks?projectId=routes-limited`,
        { headers: AUTH }
      );
      expect(readPage.status, readPage.text).toBe(200);
      const deniedArchive = await postJson("/board/archive", {
        archived: true,
        columnId: "done",
        projectId: "routes-limited",
      });
      expect(deniedArchive.status, deniedArchive.text).toBe(403);
    } finally {
      server.app.getHttpServer().removeListener("request", injectLimited);
    }
  });

  it("the filters are applied in the server", async () => {
    const workspaceId = await newWorkspace("filters");
    const first = await postJson("/agents", {
      name: "Filter One",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    const second = await postJson("/agents", {
      name: "Filter Two",
      persona: "Works on tasks.",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    expect(first.status, first.text).toBe(201);
    expect(second.status, second.text).toBe(201);
    const t1 = await postJson("/tasks", {
      title: "Login crash",
      description: "Crashes on submit",
      workspaceId,
      source: "jira",
      externalId: "SAA-77",
      labels: ["qa", "ui"],
      agentProfileId: first.body.id,
    });
    const t2 = await postJson("/tasks", {
      title: "Beta card",
      description: "Nothing here",
      workspaceId,
      source: "local",
      labels: ["ui"],
    });
    const t3 = await postJson("/tasks", {
      title: "Gamma card",
      workspaceId,
      source: "github",
      externalId: "acme#7",
      labels: ["qa"],
      agentProfileId: second.body.id,
    });
    for (const created of [t1, t2, t3]) {
      expect(created.status, created.text).toBe(201);
    }
    const read = async (query: string) => {
      const response = await request<any>(
        `${baseUrl}/board?workspaceId=${encodeURIComponent(workspaceId)}&${query}`,
        { headers: AUTH }
      );
      expect(response.status, response.text).toBe(200);
      const ids = response.body.columns.flatMap((column: any) =>
        column.tasks.map((task: any) => task.id)
      );
      return { body: response.body, ids };
    };
    const all = await read("");
    expect(all.ids).toEqual(expect.arrayContaining([t1.body.id, t2.body.id, t3.body.id]));
    expect(all.body.labels).toEqual(["qa", "ui"]);

    const noAgent = await read("agentId=none");
    expect(noAgent.ids).toEqual([t2.body.id]);
    expect(noAgent.body.labels).toEqual(["qa", "ui"]);

    const byAgent = await read(`agentId=${encodeURIComponent(first.body.id)}`);
    expect(byAgent.ids).toEqual([t1.body.id]);

    const jira = await read("source=jira");
    expect(jira.ids).toEqual([t1.body.id]);

    const qa = await read("label=qa");
    expect(qa.ids).toEqual(expect.arrayContaining([t1.body.id, t3.body.id]));
    expect(qa.ids).not.toContain(t2.body.id);

    const text = await read("text=saa-7");
    expect(text.ids).toEqual([t1.body.id]);
    const description = await read(`text=${encodeURIComponent("CRASHES ON")}`);
    expect(description.ids).toEqual([t1.body.id]);
    const title = await read(`text=${encodeURIComponent("gamma")}`);
    expect(title.ids).toEqual([t3.body.id]);

    const combined = await read(
      `source=jira&label=ui&agentId=${encodeURIComponent(first.body.id)}&text=login`
    );
    expect(combined.ids).toEqual([t1.body.id]);
  });

  it("a long column is answered by page", async () => {
    const workspaceId = await newWorkspace("long");
    const ids: string[] = [];
    for (let index = 0; index < 120; index += 1) {
      const created = await postJson("/tasks", {
        title: `Done ${index}`,
        workspaceId,
        status: "done",
      });
      expect(created.status, created.text).toBe(201);
      ids.push(created.body.id);
    }
    const view = await request<any>(
      `${baseUrl}/board?workspaceId=${encodeURIComponent(workspaceId)}`,
      { headers: AUTH }
    );
    expect(view.status, view.text).toBe(200);
    const done = view.body.columns.find((column: any) => column.id === "done");
    expect(done.total).toBe(120);
    expect(done.tasks).toHaveLength(50);
    const seen: string[] = [];
    const pages: Array<{ page: number; length: number }> = [];
    for (const page of [1, 2, 3, 4]) {
      const answer = await request<any>(
        `${baseUrl}/board/columns/done/tasks?workspaceId=${encodeURIComponent(workspaceId)}&limit=50&page=${page}`,
        { headers: AUTH }
      );
      expect(answer.status, answer.text).toBe(200);
      expect(answer.body.total).toBe(120);
      pages.push({ page, length: answer.body.tasks.length });
      seen.push(...answer.body.tasks.map((task: any) => task.id));
      for (let index = 1; index < answer.body.tasks.length; index += 1) {
        expect(
          answer.body.tasks[index - 1].updatedAt >=
            answer.body.tasks[index].updatedAt
        ).toBe(true);
      }
    }
    expect(pages).toEqual([
      { page: 1, length: 50 },
      { page: 2, length: 50 },
      { page: 3, length: 20 },
      { page: 4, length: 0 },
    ]);
    expect(new Set(seen).size).toBe(120);
    expect(seen.sort()).toEqual([...ids].sort());
  });

  it("a wrong page or limit is 400", async () => {
    for (const path of [
      "/board?limit=0",
      "/board?limit=201",
      "/board?limit=abc",
      "/board?limit=1.5",
      "/board/columns/todo/tasks?page=0",
      "/board/columns/todo/tasks?page=1.5",
      "/board/columns/todo/tasks?limit=0",
      "/board/columns/todo/tasks?limit=201",
      "/board/columns/todo/tasks?limit=abc",
    ]) {
      const response = await request(`${baseUrl}${path}`, { headers: AUTH });
      expect(response.status, path).toBe(400);
    }
  });

  it("the board view carries the revision each column is changed with", async () => {
    const projectId = "board-view-revision";
    const view = await request<any>(
      `${baseUrl}/board?projectId=${projectId}`,
      { headers: AUTH }
    );
    expect(view.status, view.text).toBe(200);
    const columns: any[] = view.body.columns;
    expect(columns.length).toBeGreaterThan(0);
    for (const column of columns) {
      expect(typeof column.revision, column.id).toBe("number");
    }
    const todo = columns.find((column) => column.id === "todo");
    expect(todo).toBeTruthy();
    const patched = await sendJson("PATCH", "/board/columns/todo", {
      projectId,
      title: "Queue",
      expectedRevision: todo.revision,
    });
    expect(patched.status, patched.text).toBe(200);
    expect(patched.body.revision).toBe(todo.revision + 1);
  });

  it("open boards are told when the columns change", async () => {
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let times = 0;
    const stop = adapter.item(BOARD_UPDATES, "all", () => {
      times += 1;
    });
    let dispose: (() => void) | undefined;
    try {
      await waitFor(async () => times, (count) => count >= 1, 10_000, 20);
      const before = times;
      dispose = server.contributions.register(
        {
          kind: "boardColumn",
          id: "qa",
          title: "QA",
          accepts: "in_review",
          order: 45,
        } as never,
        { pluginId: "acme" }
      );
      await waitFor(async () => times, (count) => count > before, 10_000, 20);
      const withColumn = await request<any>(`${baseUrl}/board`, {
        headers: AUTH,
      });
      expect(withColumn.status, withColumn.text).toBe(200);
      expect(withColumn.body.columns.map((column: any) => column.id)).toContain(
        "acme:qa"
      );

      const beforeRemoval = times;
      dispose();
      dispose = undefined;
      await waitFor(
        async () => times,
        (count) => count > beforeRemoval,
        10_000,
        20
      );
      const without = await request<any>(`${baseUrl}/board`, {
        headers: AUTH,
      });
      expect(without.body.columns.map((column: any) => column.id)).not.toContain(
        "acme:qa"
      );

      const beforeCreate = times;
      const createdColumn = await postJson("/board/columns", {
        projectId: "sse-board",
        title: "SSE column",
        status: "todo",
      });
      expect(createdColumn.status, createdColumn.text).toBe(201);
      await waitFor(
        async () => times,
        (count) => count > beforeCreate,
        10_000,
        20
      );
    } finally {
      dispose?.();
      stop();
    }
  });
});
