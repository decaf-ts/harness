/**
 * @module harness/tests/integration/server/board-columns.test
 * @summary Board columns on the real server: the column route of a drop and the `Board` update item told when the columns change.
 */
import "reflect-metadata";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { BOARD_UPDATES, CONNECTION_TYPE } from "../../../src/shared/updates";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { removeDir, waitFor } from "../../unit/core/tools/support";
import { bootHarness, request, resetHarnessProcessState, serverUrl } from "./server-support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const root = mkdtempSync(join(tmpdir(), "harness-board-columns-"));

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
    const missingColumn = await postJson(`/tasks/${id}/column`, {
      columnId: "ghost",
    });
    expect(missingColumn.status).toBe(404);

    const refused = await postJson(`/tasks/${id}/column`, {
      columnId: "in_progress",
    });
    expect(refused.status).toBe(409);
    const unchanged = await request<any>(`${baseUrl}/tasks/${id}`);
    expect(unchanged.body).toMatchObject({ status: "todo", columnId: "todo" });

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
      token: () => undefined,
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
      const withColumn = await request<any>(`${baseUrl}/board`);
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
      const without = await request<any>(`${baseUrl}/board`);
      expect(without.body.columns.map((column: any) => column.id)).not.toContain(
        "acme:qa"
      );
    } finally {
      dispose?.();
      stop();
    }
  });
});
