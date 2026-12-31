import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ModelService, Service } from "@decaf-ts/core";
import { withRemoteVisitor } from "@decaf-ts/harness-plugin-sdk/shared";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { WorkflowController } from "../../../src/backend/server/controllers/workflows.controller";
import { WorkflowTriggerService } from "../../../src/backend/core/workflow/WorkflowTriggerService";
import { WorkflowTriggerEvent } from "../../../src/backend/core/workflow/models";
import {
  CONNECTION_TYPE,
  WORKFLOWS_UPDATES,
} from "../../../src/shared/updates";
import { waitFor } from "../../unit/core/tools/support";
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

function taskDocument() {
  return {
    nodes: [
      {
        id: "trigger",
        kind: "trigger" as const,
        trigger: { kind: "task" as const, event: "created" as const },
      },
      { id: "notify", kind: "notify" as const, message: "ran {{event.text}}" },
    ],
    edges: [{ from: "trigger", to: "notify" }],
    entry: "trigger",
  };
}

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
      profile: "web",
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

    const settled = await call<{ id: string; status: string }>(
      "POST",
      `/workflows/${workflowId}/run`,
      {}
    );
    expect(settled.status).toBe(201);
    expect(settled.body.status).toBe("succeeded");
    const rows: Array<{
      name: string;
      method: string;
      path: string;
      body?: unknown;
      auth?: boolean;
      status: number;
    }> = [
      { name: "pause a run that is not going", method: "POST", path: `/workflows/runs/${settled.body.id}/pause`, body: {}, status: 409 },
      { name: "pause unknown run", method: "POST", path: "/workflows/runs/missing/pause", body: {}, status: 404 },
      { name: "pause no credential", method: "POST", path: `/workflows/runs/${settled.body.id}/pause`, body: {}, auth: false, status: 401 },
      { name: "resume a run not waiting", method: "POST", path: `/workflows/runs/${settled.body.id}/resume`, body: {}, status: 409 },
      { name: "resume unknown run", method: "POST", path: "/workflows/runs/missing/resume", body: {}, status: 404 },
      { name: "resume no credential", method: "POST", path: `/workflows/runs/${settled.body.id}/resume`, body: {}, auth: false, status: 401 },
      { name: "runs list", method: "GET", path: `/workflows/${workflowId}/runs`, status: 200 },
      { name: "runs page", method: "GET", path: `/workflows/${workflowId}/runs?page=1`, status: 200 },
      { name: "runs bad page", method: "GET", path: `/workflows/${workflowId}/runs?page=abc`, status: 400 },
      { name: "runs limit over max", method: "GET", path: `/workflows/${workflowId}/runs?page=1&limit=101`, status: 400 },
      { name: "runs unknown workflow", method: "GET", path: "/workflows/missing/runs?page=1", status: 404 },
      { name: "runs no credential", method: "GET", path: `/workflows/${workflowId}/runs?page=1`, auth: false, status: 401 },
      { name: "averages", method: "GET", path: `/workflows/${workflowId}/averages`, status: 200 },
      { name: "averages unknown workflow", method: "GET", path: "/workflows/missing/averages", status: 404 },
      { name: "averages no credential", method: "GET", path: `/workflows/${workflowId}/averages`, auth: false, status: 401 },
      { name: "run published baseline", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: "published" }, status: 201 },
      { name: "run version by number", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: 1 }, status: 201 },
      { name: "run bad revision", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: "bogus" }, status: 400 },
      { name: "run unknown version", method: "POST", path: `/workflows/${workflowId}/run`, body: { revision: 99 }, status: 404 },
      { name: "run no credential", method: "POST", path: `/workflows/${workflowId}/run`, body: {}, auth: false, status: 401 },
      { name: "trigger read", method: "GET", path: `/workflows/${workflowId}/trigger`, status: 200 },
      { name: "trigger read unknown workflow", method: "GET", path: "/workflows/missing/trigger", status: 404 },
      { name: "trigger read no credential", method: "GET", path: `/workflows/${workflowId}/trigger`, auth: false, status: 401 },
      { name: "trigger turn off", method: "PUT", path: `/workflows/${workflowId}/trigger`, body: { on: false }, status: 200 },
      { name: "trigger turn on by hand", method: "PUT", path: `/workflows/${workflowId}/trigger`, body: { on: true }, status: 409 },
      { name: "trigger bad limit", method: "PUT", path: `/workflows/${workflowId}/trigger`, body: { on: false, atOnce: 0 }, status: 400 },
      { name: "trigger unknown workflow", method: "PUT", path: "/workflows/missing/trigger", body: { on: false }, status: 404 },
      { name: "trigger no credential", method: "PUT", path: `/workflows/${workflowId}/trigger`, body: { on: false }, auth: false, status: 401 },
      { name: "events page", method: "GET", path: `/workflows/${workflowId}/trigger/events?page=1&limit=25`, status: 200 },
      { name: "events bad page", method: "GET", path: `/workflows/${workflowId}/trigger/events?page=abc`, status: 400 },
      { name: "events limit over max", method: "GET", path: `/workflows/${workflowId}/trigger/events?page=1&limit=101`, status: 400 },
      { name: "events unknown workflow", method: "GET", path: "/workflows/missing/trigger/events?page=1", status: 404 },
      { name: "events no credential", method: "GET", path: `/workflows/${workflowId}/trigger/events?page=1`, auth: false, status: 401 },
      { name: "triggers overview", method: "GET", path: "/workflows/triggers", status: 200 },
      { name: "triggers overview no credential", method: "GET", path: "/workflows/triggers", auth: false, status: 401 },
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
    await expect(async () =>
      controller.setTrigger(workflowId, { on: true }, limited)
    ).rejects.toMatchObject({ code: 403 });
  });

  it("a limited device cannot run a command", async () => {
    const workflowId = await createWorkflow({
      nodes: [
        { id: "trigger", kind: "trigger" as const },
        { id: "gate", kind: "human" as const, options: ["approve", "reject"] },
        { id: "command", kind: "command" as const, command: "echo hi" },
        { id: "done", kind: "notify" as const, message: "{{last}}" },
      ],
      edges: [
        { from: "trigger", to: "gate" },
        { from: "gate", to: "command" },
        { from: "command", to: "done" },
      ],
      entry: "trigger",
    });
    const controller = new WorkflowController({} as never);
    const limited = withRemoteVisitor(
      {},
      { id: "device-1", label: "Phone", terminal: false, access: "limited" }
    ) as never;
    await expect(controller.run(workflowId, {}, limited)).rejects.toMatchObject(
      { code: 403 }
    );
    await expect(controller.publish(workflowId, limited)).rejects.toMatchObject(
      { code: 403 }
    );
    const versions = await call("GET", `/workflows/${workflowId}/versions`);
    expect(versions.body).toHaveLength(0);

    const run = await call<{ id: string; status: string }>(
      "POST",
      `/workflows/${workflowId}/run`,
      {}
    );
    expect(run.status).toBe(201);
    expect(run.body.status).toBe("awaiting_human");
    await expect(
      controller.resume(run.body.id, { decision: "approve" }, limited)
    ).rejects.toMatchObject({ code: 403 });

    // Without a command a limited device may publish, run and resume.
    const plainId = await createWorkflow();
    const plainPublished = await controller.publish(plainId, limited);
    expect(plainPublished.revision).toBe(1);
    const plainRun = await controller.run(plainId, {}, limited);
    expect(plainRun.status).toBe("succeeded");

    const gateId = await createWorkflow({
      nodes: [
        { id: "trigger", kind: "trigger" as const },
        { id: "gate", kind: "human" as const, options: ["approve", "reject"] },
        { id: "done", kind: "notify" as const, message: "approved" },
      ],
      edges: [
        { from: "trigger", to: "gate" },
        { from: "gate", to: "done" },
      ],
      entry: "trigger",
    });
    const gateRun = await controller.run(gateId, {}, limited);
    expect(gateRun.status).toBe("awaiting_human");
    const resumed = await controller.resume(
      gateRun.id,
      { decision: "approve" },
      limited
    );
    expect(resumed.status).toBe("succeeded");
  });

  it("the approval has who gave it, and the body cannot say it", async () => {
    const document = {
      nodes: [
        { id: "trigger", kind: "trigger" as const },
        {
          id: "gate",
          kind: "human" as const,
          options: ["approve", "reject"],
          config: { approvals: 2 },
        },
        { id: "done", kind: "notify" as const, message: "approved" },
      ],
      edges: [
        { from: "trigger", to: "gate" },
        { from: "gate", to: "done" },
      ],
      entry: "trigger",
    };
    const workflowId = await createWorkflow(document);
    const controller = new WorkflowController({} as never);
    const forged = { id: "forged-device", name: "Boss" };

    const computerRun = await controller.run(workflowId, {} as never);
    expect(computerRun.status).toBe("awaiting_human");
    const first = await controller.resume(
      computerRun.id,
      { nodeId: "gate", decision: "approve", by: forged } as never,
      {} as never
    );
    expect(first.status).toBe("awaiting_human");
    expect(first.gates?.[0]?.approvals.map((entry) => entry.name)).toEqual([
      "This computer",
    ]);
    expect(JSON.stringify(first)).not.toContain("Boss");

    const deviceHeaders = withRemoteVisitor(
      {},
      { id: "device-2", label: "Phone", terminal: false, access: "limited" }
    ) as never;
    const deviceRun = await controller.run(workflowId, {} as never);
    expect(deviceRun.status).toBe("awaiting_human");
    const byDevice = await controller.resume(
      deviceRun.id,
      { nodeId: "gate", decision: "approve", by: forged } as never,
      deviceHeaders
    );
    expect(byDevice.status).toBe("awaiting_human");
    expect(byDevice.gates?.[0]?.approvals.map((entry) => entry.name)).toEqual([
      "Phone",
    ]);
    expect(JSON.stringify(byDevice)).not.toContain("Boss");

    const seenByDevice = await controller.getRun(
      deviceRun.id,
      deviceHeaders
    );
    expect(seenByDevice.gates?.[0]?.mine).toBe(true);
    const seenByComputer = await controller.getRun(deviceRun.id, {});
    expect(seenByComputer.gates?.[0]?.mine).toBe(false);

    const done = await controller.resume(
      deviceRun.id,
      { nodeId: "gate", decision: "approve", by: forged } as never,
      {} as never
    );
    expect(done.status).toBe("succeeded");
  });

  it("the events are answered by page and end", async () => {
    const workflowId = await createWorkflow(taskDocument());
    const published = await call("POST", `/workflows/${workflowId}/publish`, {});
    expect(published.status).toBe(201);
    const on = await call("PUT", `/workflows/${workflowId}/trigger`, {
      on: true,
      atOnce: 20,
      perHour: 1000,
    });
    expect(on.status, on.text).toBe(200);
    const triggers = Service.get<WorkflowTriggerService>(
      "harness-workflow-triggers"
    );
    const release = triggers.useSurface();
    try {
      for (let index = 0; index < 30; index += 1) {
        await triggers.fire({
          id: `page-${index}`,
          kind: "task",
          text: `event ${index}`,
          data: { event: "created" },
        });
      }
      const first = await call<{ rows: unknown[]; total: number }>(
        "GET",
        `/workflows/${workflowId}/trigger/events?page=1&limit=25`
      );
      expect(first.status).toBe(200);
      expect(first.body.total).toBe(30);
      expect(first.body.rows).toHaveLength(25);
      const second = await call<{ rows: unknown[]; total: number }>(
        "GET",
        `/workflows/${workflowId}/trigger/events?page=2&limit=25`
      );
      expect(second.status).toBe(200);
      expect(second.body.total).toBe(30);
      expect(second.body.rows).toHaveLength(5);

      const oldWorkflow = await createWorkflow(taskDocument());
      await call("POST", `/workflows/${oldWorkflow}/publish`, {});
      const oldOn = await call("PUT", `/workflows/${oldWorkflow}/trigger`, {
        on: true,
      });
      expect(oldOn.status, oldOn.text).toBe(200);
      await ModelService.forModel(WorkflowTriggerEvent).create(
        new WorkflowTriggerEvent({
          id: "trg-00000000000000000000000000000000",
          workflowId: oldWorkflow,
          kind: "task",
          eventId: "old",
          text: "old event",
          data: { event: "created" },
          outcome: "started",
          createdAt: Date.now() - 31 * 24 * 60 * 60 * 1000,
        })
      );
      await triggers.fire({
        id: "fresh",
        kind: "task",
        text: "fresh event",
        data: { event: "created" },
      });
      const kept = await call<{
        rows: Array<{ eventId: string }>;
        total: number;
      }>(
        "GET",
        `/workflows/${oldWorkflow}/trigger/events?page=1&limit=25`
      );
      expect(kept.status).toBe(200);
      expect(kept.body.total).toBe(1);
      expect(kept.body.rows.map((row) => row.eventId)).toEqual(["fresh"]);
    } finally {
      release();
    }
  });

  it("a page that follows Workflows is told", async () => {
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let times = 0;
    const stop = adapter.item(WORKFLOWS_UPDATES, "all", () => {
      times += 1;
    });
    try {
      await waitFor(async () => times, (count) => count >= 1, 5_000, 10);
      const workflowId = await createWorkflow(taskDocument());
      const published = await call(
        "POST",
        `/workflows/${workflowId}/publish`,
        {}
      );
      expect(published.status).toBe(201);
      const beforeOn = times;
      const on = await call("PUT", `/workflows/${workflowId}/trigger`, {
        on: true,
      });
      expect(on.status, on.text).toBe(200);
      await waitFor(async () => times, (count) => count > beforeOn, 5_000, 10);
      const beforeRun = times;
      const run = await call("POST", `/workflows/${workflowId}/run`, {
        input: "go",
      });
      expect(run.status, run.text).toBe(201);
      await waitFor(async () => times, (count) => count > beforeRun, 5_000, 10);
    } finally {
      stop();
    }
  });
});
