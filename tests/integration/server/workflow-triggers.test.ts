import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { WorkflowController } from "../../../src/backend/server/controllers/workflows.controller";
import {
  bootHarness,
  request,
  serverUrl,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "workflow-triggers-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-workflow-triggers-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-workflow-triggers-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

function notifyDocument(message: string) {
  return {
    nodes: [
      { id: "trigger", kind: "trigger" as const },
      { id: "notify", kind: "notify" as const, message },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

describe("workflow runs, pages and restores over HTTP", () => {
  let server: HarnessServer;
  let baseUrl = "";
  const auth = { authorization: `Bearer ${TOKEN}` };

  const call = <T = any>(
    method: string,
    path: string,
    body?: unknown,
    headers: Record<string, string> = auth
  ) =>
    request<T>(`${baseUrl}${path}`, {
      method,
      headers: {
        ...(body !== undefined ? { "content-type": "application/json" } : {}),
        ...headers,
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

  beforeAll(async () => {
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "workflow-triggers-http" },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
      enabledPlugins: [],
    });
    baseUrl = serverUrl(server);
  });

  afterAll(async () => {
    await server?.close();
    rmSync(workspaceRoot, { recursive: true, force: true });
    rmSync(harnessHome, { recursive: true, force: true });
  });

  async function createWorkflow(document = notifyDocument("run {{input}}")) {
    const created = await call<{ id: string }>("POST", "/workflows", {
      name: "Workflow triggers",
      document,
    });
    expect(created.status).toBe(201);
    return created.body.id;
  }

  it("the runs are answered by page", async () => {
    const workflowId = await createWorkflow();
    const runIds: string[] = [];
    for (const input of ["one", "two", "three"]) {
      const run = await call<{ id: string; status: string; cause: any }>(
        "POST",
        `/workflows/${workflowId}/run`,
        { input, cause: { kind: "github" } }
      );
      expect(run.status).toBe(201);
      expect(run.body.status).toBe("succeeded");
      expect(run.body.cause).toEqual({ kind: "person" });
      runIds.push(run.body.id);
      await new Promise((resolve) => setTimeout(resolve, 5));
    }

    const first = await call<{ runs: Array<{ id: string }>; total: number }>(
      "GET",
      `/workflows/${workflowId}/runs?page=1&limit=2`
    );
    expect(first.status).toBe(200);
    expect(first.body.total).toBe(3);
    expect(first.body.runs.map((run) => run.id)).toEqual([
      runIds[2],
      runIds[1],
    ]);

    const second = await call<{ runs: Array<{ id: string }>; total: number }>(
      "GET",
      `/workflows/${workflowId}/runs?page=2&limit=2`
    );
    expect(second.status).toBe(200);
    expect(second.body.total).toBe(3);
    expect(second.body.runs.map((run) => run.id)).toEqual([runIds[0]]);

    const past = await call<{ runs: unknown[]; total: number }>(
      "GET",
      `/workflows/${workflowId}/runs?page=3&limit=2`
    );
    expect(past.status).toBe(200);
    expect(past.body).toEqual({ runs: [], total: 3 });

    const whole = await call<Array<{ id: string }>>(
      "GET",
      `/workflows/${workflowId}/runs`
    );
    expect(whole.status).toBe(200);
    expect(Array.isArray(whole.body)).toBe(true);
    expect(whole.body.map((run) => run.id)).toEqual([...runIds].reverse());
  });

  it("the routes of the workflows answer each status", async () => {
    const workflowId = await createWorkflow(notifyDocument("v1 {{input}}"));
    const published = await call("POST", `/workflows/${workflowId}/publish`, {});
    expect(published.status).toBe(201);
    await call("PATCH", `/workflows/${workflowId}`, {
      document: notifyDocument("draft {{input}}"),
    });

    const rows: Array<{
      name: string;
      method: string;
      path: string;
      body?: unknown;
      auth?: boolean;
      status: number;
    }> = [
      { name: "runs list", method: "GET", path: `/workflows/${workflowId}/runs`, status: 200 },
      { name: "runs page", method: "GET", path: `/workflows/${workflowId}/runs?page=1`, status: 200 },
      { name: "runs bad page", method: "GET", path: `/workflows/${workflowId}/runs?page=abc`, status: 400 },
      { name: "runs limit over max", method: "GET", path: `/workflows/${workflowId}/runs?page=1&limit=101`, status: 400 },
      { name: "runs unknown workflow", method: "GET", path: "/workflows/missing/runs?page=1", status: 404 },
      { name: "runs no credential", method: "GET", path: `/workflows/${workflowId}/runs?page=1`, auth: false, status: 401 },
      { name: "run published baseline", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: "published" }, status: 201 },
      { name: "run version by number", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: 1 }, status: 201 },
      { name: "run bad revision", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: "bogus" }, status: 400 },
      { name: "run unknown version", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: 99 }, status: 404 },
      { name: "run no credential", method: "POST", path: `/workflows/${workflowId}/run`, body: {}, auth: false, status: 401 },
      { name: "restore version", method: "POST", path: `/workflows/${workflowId}/versions/1/restore`, body: {}, status: 201 },
      { name: "restore unknown version", method: "POST", path: `/workflows/${workflowId}/versions/99/restore`, body: {}, status: 404 },
      { name: "restore unknown workflow", method: "POST", path: "/workflows/missing/versions/1/restore", body: {}, status: 404 },
      { name: "restore no credential", method: "POST", path: `/workflows/${workflowId}/versions/1/restore`, body: {}, auth: false, status: 401 },
    ];
    for (const row of rows) {
      const answer = await call(
        row.method,
        row.path,
        row.body,
        row.auth === false ? {} : auth
      );
      expect(answer.status, `${row.name}: ${answer.text}`).toBe(row.status);
    }

    const unpublished = await createWorkflow();
    const refused = await call("POST", `/workflows/${unpublished}/run`, {
      revision: "published",
    });
    expect(refused.status).toBe(409);
    expect(refused.body?.message ?? refused.text).toContain(
      "Publish the workflow first"
    );

    const controller = new WorkflowController({} as never);
    const limited = withRemoteVisitor(
      {},
      { id: "device-1", label: "Phone", terminal: false, access: "limited" }
    ) as never;
    await expect(async () =>
      controller.restoreVersion(workflowId, "1", limited)
    ).rejects.toMatchObject({ code: 403 });
  });
});
