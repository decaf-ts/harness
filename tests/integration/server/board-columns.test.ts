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
    } finally {
      dispose?.();
      stop();
    }
  });
});
