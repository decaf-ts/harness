/**
 * @module harness/tests/integration/server/workspace-checks.test
 * @summary The checks routes of a workspace and of a task on the real server:
 * reads, saves, approvals, and their statuses (`200`, `201`, `400`, `404`,
 * `409` and `401` with a credential configured).
 */
import "reflect-metadata";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  REMOTE_VISITOR,
  withRemoteVisitor,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { WorkspaceChecksController } from "../../../src/backend/server/controllers/workspace-checks.controller";
import { WorkspaceChecksSource } from "../../../src/backend/server/updates/WorkspaceChecksSource";
import { TaskChecksService } from "../../../src/backend/core/task/checks/TaskChecksService";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import {
  CONNECTION_TYPE,
  WORKSPACE_CHECKS_UPDATES,
  updateTopic,
} from "../../../src/shared/updates";
import {
  deviceMayObserveTopic,
  matchDeviceRoute,
} from "../../../src/shared/remote/device-routes";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir, sleep, waitFor } from "../../unit/core/tools/support";

vi.setConfig({ testTimeout: 90_000, hookTimeout: 90_000 });

const TOKEN = "workspace-checks-token";
const root = mkdtempSync(join(tmpdir(), "harness-workspace-checks-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__HOME = join(root, "home");
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = root;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}
delete process.env.HARNESS__SANDBOX__MODE;
process.env.HARNESS__SANDBOX__MODE = "danger-full-access";

const CHECKS_FILE = {
  version: 1,
  setup: "npm ci",
  setupMinutes: 30,
  checks: [{ name: "types", run: "npx tsc --noEmit", minutes: 10 }],
};

function hashOf(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

let server: HarnessServer;
let baseUrl = "";
let workspaceId = "";
let storedWorkspaceId = "";
let checksHash = "";
let taskId = "";

async function call(
  method: string,
  path: string,
  body?: unknown,
  options: { auth?: boolean } = {}
): Promise<{ status: number; body: any; text: string }> {
  const headers: Record<string, string> = {};
  if (options.auth !== false) headers.authorization = `Bearer ${TOKEN}`;
  if (body !== undefined) headers["content-type"] = "application/json";
  return request(`${baseUrl}${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

beforeAll(async () => {
  const repo = join(root, "repo");
  mkdirSync(join(repo, ".harness"), { recursive: true });
  const content = JSON.stringify(CHECKS_FILE);
  writeFileSync(join(repo, ".harness", "checks.json"), content, "utf8");
  checksHash = hashOf(content);

  const stored = join(root, "stored-repo");
  mkdirSync(stored, { recursive: true });

  server = await bootHarness({
    persistence: { adapter: "ram", alias: "workspace-checks" },
    port: 0,
    host: "127.0.0.1",
    profile: "web",
    patchPath: false,
    pluginRoots: [join(process.cwd(), "node_modules")],
  });
  baseUrl = serverUrl(server);

  const created = await call("POST", "/workspaces", {
    path: repo,
    title: "Checks repo",
  });
  expect(created.status, created.text).toBe(201);
  workspaceId =
    created.body.workspace?.workspaceId ?? created.body.workspaceId;
  const storedCreated = await call("POST", "/workspaces", {
    path: stored,
    title: "Stored checks repo",
  });
  expect(storedCreated.status, storedCreated.text).toBe(201);
  storedWorkspaceId =
    storedCreated.body.workspace?.workspaceId ?? storedCreated.body.workspaceId;

  const agent = await call("POST", "/agents", {
    name: "Worker",
    persona: "Works on tasks.",
    provider: "mock",
    model: "mock-model",
    tools: [],
  });
  expect(agent.status, agent.text).toBe(201);
  const task = await call("POST", "/tasks", {
    title: "Checked task",
    workspaceId,
    kind: "code",
    status: "in_review",
    agentProfileId: agent.body.id,
  });
  expect(task.status, task.text).toBe(201);
  taskId = task.body.id;
});

afterAll(async () => {
  await server?.close();
  resetHarnessProcessState();
  await removeDir(root);
});

describe("workspace checks routes", () => {
  it("GET /workspaces/:id/checks answers what runs, and 404 and 401", async () => {
    const view = await call("GET", `/workspaces/${workspaceId}/checks`);
    expect(view.status, view.text).toBe(200);
    expect(view.body.source).toBe("file");
    expect(view.body.file).toMatchObject({ hash: checksHash, approved: false });
    expect(view.body.checks).toEqual([]);
    expect(view.body.file.checks).toEqual(CHECKS_FILE.checks);
    expect(view.body.setupMinutes).toBe(30);

    const missing = await call("GET", "/workspaces/nope/checks");
    expect(missing.status, missing.text).toBe(404);

    const unauth = await call(
      "GET",
      `/workspaces/${workspaceId}/checks`,
      undefined,
      { auth: false }
    );
    expect(unauth.status, unauth.text).toBe(401);
  });

  it("PUT /workspaces/:id/checks saves the stored checks and refuses a bad field with 400", async () => {
    const saved = await call("PUT", `/workspaces/${storedWorkspaceId}/checks`, {
      setup: "npm ci",
      setupMinutes: 20,
      checks: [{ name: "lint", run: "npm run lint", minutes: 5 }],
    });
    expect(saved.status, saved.text).toBe(200);
    expect(saved.body.source).toBe("stored");
    expect(saved.body.setup).toBe("npm ci");
    expect(saved.body.setupMinutes).toBe(20);
    expect(saved.body.checks).toEqual([
      { name: "lint", run: "npm run lint", minutes: 5 },
    ]);

    const bad = await call("PUT", `/workspaces/${storedWorkspaceId}/checks`, {
      checks: [{ name: "lint", run: "npm run lint", minutes: 5, unknown: 1 }],
    });
    expect(bad.status, bad.text).toBe(400);
    expect(bad.text).toContain("unknown");

    const badName = await call("PUT", `/workspaces/${storedWorkspaceId}/checks`, {
      checks: [{ name: "Not Valid", run: "npm run lint", minutes: 5 }],
    });
    expect(badName.status, badName.text).toBe(400);
    expect(badName.text).toContain("checks[0].name");

    const missing = await call("PUT", "/workspaces/nope/checks", {
      checks: [],
    });
    expect(missing.status, missing.text).toBe(404);

    const unauth = await call(
      "PUT",
      `/workspaces/${storedWorkspaceId}/checks`,
      { checks: [] },
      { auth: false }
    );
    expect(unauth.status, unauth.text).toBe(401);
  });

  it("POST /workspaces/:id/checks/approve-file approves the hash, and refuses 409, 400 and 404", async () => {
    const missingHash = await call(
      "POST",
      `/workspaces/${workspaceId}/checks/approve-file`,
      {}
    );
    expect(missingHash.status, missingHash.text).toBe(400);

    const wrong = await call(
      "POST",
      `/workspaces/${workspaceId}/checks/approve-file`,
      { hash: "0".repeat(64) }
    );
    expect(wrong.status, wrong.text).toBe(409);

    const approved = await call(
      "POST",
      `/workspaces/${workspaceId}/checks/approve-file`,
      { hash: checksHash }
    );
    expect(approved.status, approved.text).toBe(201);
    expect(approved.body.file).toMatchObject({
      hash: checksHash,
      approved: true,
    });
    expect(approved.body.checks).toEqual(CHECKS_FILE.checks);
    expect(approved.body.setup).toBe("npm ci");

    const unknown = await call(
      "POST",
      "/workspaces/nope/checks/approve-file",
      { hash: checksHash }
    );
    expect(unknown.status, unknown.text).toBe(404);

    const unauth = await call(
      "POST",
      `/workspaces/${workspaceId}/checks/approve-file`,
      { hash: checksHash },
      { auth: false }
    );
    expect(unauth.status, unauth.text).toBe(401);
  });

  it("GET /tasks/:id/checks answers the folder of the task, with 404 and 401", async () => {
    const view = await call("GET", `/tasks/${taskId}/checks`);
    expect(view.status, view.text).toBe(200);
    expect(view.body.workspaceId).toBe(workspaceId);
    expect(view.body.file).toMatchObject({ hash: checksHash, approved: true });

    const missing = await call("GET", "/tasks/nope/checks");
    expect(missing.status, missing.text).toBe(404);

    const unauth = await call("GET", `/tasks/${taskId}/checks`, undefined, {
      auth: false,
    });
    expect(unauth.status, unauth.text).toBe(401);
  });

  it("POST /tasks/:id/checks/approve refuses 400, 404 and 409, and approves with 201", async () => {
    const missingHash = await call(
      "POST",
      `/tasks/${taskId}/checks/approve`,
      {}
    );
    expect(missingHash.status, missingHash.text).toBe(400);

    const wrong = await call("POST", `/tasks/${taskId}/checks/approve`, {
      hash: "f".repeat(64),
    });
    expect(wrong.status, wrong.text).toBe(409);

    const unknown = await call("POST", "/tasks/nope/checks/approve", {
      hash: checksHash,
    });
    expect(unknown.status, unknown.text).toBe(404);

    const unauth = await call(
      "POST",
      `/tasks/${taskId}/checks/approve`,
      { hash: checksHash },
      { auth: false }
    );
    expect(unauth.status, unauth.text).toBe(401);

    const approved = await call("POST", `/tasks/${taskId}/checks/approve`, {
      hash: checksHash,
    });
    expect(approved.status, approved.text).toBe(201);
    expect(approved.body.id).toBe(taskId);
  });

  it("GET suggest and POST file answer 200, 201, 401, 403, 404 and 409", async () => {
    const dir = join(root, "suggest-repo");
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, "package.json"),
      JSON.stringify({ scripts: { lint: "eslint ." } }),
      "utf8"
    );
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: "Suggest repo",
    });
    expect(created.status, created.text).toBe(201);
    const id = created.body.workspace?.workspaceId ?? created.body.workspaceId;

    const unauthSuggest = await call(
      "GET",
      `/workspaces/${id}/checks/suggest`,
      undefined,
      { auth: false }
    );
    expect(unauthSuggest.status, unauthSuggest.text).toBe(401);
    const suggested = await call("GET", `/workspaces/${id}/checks/suggest`);
    expect(suggested.status, suggested.text).toBe(200);
    expect(suggested.body.setupMinutes).toBe(30);
    expect(suggested.body.checks).toEqual([
      { name: "lint", run: "npm run lint", minutes: 10 },
    ]);
    const missingSuggest = await call(
      "GET",
      "/workspaces/nope/checks/suggest"
    );
    expect(missingSuggest.status, missingSuggest.text).toBe(404);

    const nothing = await call("POST", `/workspaces/${id}/checks/file`);
    expect(nothing.status, nothing.text).toBe(409);
    expect(nothing.text).toContain("There are no checks to write");
    const saved = await call("PUT", `/workspaces/${id}/checks`, {
      checks: [{ name: "lint", run: "npm run lint", minutes: 5 }],
    });
    expect(saved.status, saved.text).toBe(200);
    const unauthFile = await call(
      "POST",
      `/workspaces/${id}/checks/file`,
      undefined,
      { auth: false }
    );
    expect(unauthFile.status, unauthFile.text).toBe(401);
    const written = await call("POST", `/workspaces/${id}/checks/file`);
    expect(written.status, written.text).toBe(201);
    expect(written.body.source).toBe("file");
    expect(written.body.file?.approved).toBe(true);
    expect(written.body.checks).toEqual([
      { name: "lint", run: "npm run lint", minutes: 5 },
    ]);
    const again = await call("POST", `/workspaces/${id}/checks/file`);
    expect(again.status, again.text).toBe(409);
    expect(again.text).toContain("already exists");
    const missingFile = await call("POST", "/workspaces/nope/checks/file");
    expect(missingFile.status, missingFile.text).toBe(404);

    const limited: RemoteVisitor = {
      id: "device-2",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    for (const [method, path] of [
      ["GET", `/workspaces/${id}/checks/suggest`],
      ["POST", `/workspaces/${id}/checks/file`],
    ] as const) {
      expect(matchDeviceRoute(method, path, limited)).toBeUndefined();
    }
    const injectLimited = (request: {
      headers: Record<string | symbol, unknown>;
    }) => withRemoteVisitor(request.headers, limited);
    server.app.getHttpServer().prependListener("request", injectLimited);
    try {
      const refusedSuggest = await call(
        "GET",
        `/workspaces/${id}/checks/suggest`
      );
      expect(refusedSuggest.status, refusedSuggest.text).toBe(403);
      const refusedFile = await call("POST", `/workspaces/${id}/checks/file`);
      expect(refusedFile.status, refusedFile.text).toBe(403);
    } finally {
      server.app.getHttpServer().removeListener("request", injectLimited);
    }
  });
});


describe("the runs of the checks over the routes", () => {
  async function newWorkspaceWithChecks(
    title: string,
    checks: Array<{ name: string; run: string; minutes: number }>
  ): Promise<string> {
    const dir = join(root, `runs-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
    mkdirSync(dir, { recursive: true });
    const created = await call("POST", "/workspaces", { path: dir, title });
    expect(created.status, created.text).toBe(201);
    const id =
      created.body.workspace?.workspaceId ?? created.body.workspaceId;
    const saved = await call("PUT", `/workspaces/${id}/checks`, { checks });
    expect(saved.status, saved.text).toBe(200);
    return id;
  }

  it("the five routes answer with 200, 201, 400, 401, 404 and 409", async () => {
    const id = await newWorkspaceWithChecks("Runs routes", [
      { name: "slow", run: "sleep 0.6; echo ok", minutes: 1 },
    ]);
    const noAuth = await call(
      "POST",
      `/workspaces/${id}/checks/run`,
      {},
      { auth: false }
    );
    expect(noAuth.status, noAuth.text).toBe(401);
    const badList = await call("POST", `/workspaces/${id}/checks/run`, {
      names: "slow",
    });
    expect(badList.status, badList.text).toBe(400);
    const emptyList = await call("POST", `/workspaces/${id}/checks/run`, {
      names: [],
    });
    expect(emptyList.status, emptyList.text).toBe(400);
    const unknownCheck = await call("POST", `/workspaces/${id}/checks/run`, {
      names: ["nope"],
    });
    expect(unknownCheck.status, unknownCheck.text).toBe(400);
    expect(JSON.parse(unknownCheck.text).error).toContain('Unknown check "nope"');
    const missing = await call("POST", "/workspaces/nope/checks/run", {});
    expect(missing.status, missing.text).toBe(404);
    const started = await call("POST", `/workspaces/${id}/checks/run`, {});
    expect(started.status, started.text).toBe(201);
    expect(started.body).toEqual({ names: ["slow"] });
    const again = await call("POST", `/workspaces/${id}/checks/run`, {});
    expect(again.status, again.text).toBe(409);
    expect(again.text).toContain("The checks of this workspace are running");

    const badPage = await call("GET", `/workspaces/${id}/checks/runs?page=x`);
    expect(badPage.status, badPage.text).toBe(400);
    const unauthRuns = await call(
      "GET",
      `/workspaces/${id}/checks/runs`,
      undefined,
      { auth: false }
    );
    expect(unauthRuns.status, unauthRuns.text).toBe(401);
    const unauthLast = await call(
      "GET",
      `/workspaces/${id}/checks/last`,
      undefined,
      { auth: false }
    );
    expect(unauthLast.status, unauthLast.text).toBe(401);
    for (const [method, path] of [
      ["GET", "/workspaces/nope/checks"],
      ["GET", "/workspaces/nope/checks/last"],
      ["GET", "/workspaces/nope/checks/runs"],
      ["GET", "/workspaces/nope/checks/runs/nope/log"],
    ] as const) {
      const missing = await call(method, path);
      expect(missing.status, `${method} ${path}: ${missing.text}`).toBe(404);
    }
    await waitFor(
      async () => (await call("GET", `/workspaces/${id}/checks/runs`)).body?.rows?.length,
      (length: number) => typeof length === "number" && length >= 1,
      5_000,
      20
    );
    const runs = await call("GET", `/workspaces/${id}/checks/runs`);
    expect(runs.status, runs.text).toBe(200);
    expect(runs.body.total).toBeGreaterThanOrEqual(1);
    const runId = runs.body.rows[0].id;
    expect(runs.body.rows[0]).not.toHaveProperty("log");
    const log = await call(
      "GET",
      `/workspaces/${id}/checks/runs/${runId}/log`
    );
    expect(log.status, log.text).toBe(200);
    expect(log.body).toMatchObject({ cut: false });
    expect(typeof log.body.log).toBe("string");
    const logMissing = await call(
      "GET",
      `/workspaces/${id}/checks/runs/nope/log`
    );
    expect(logMissing.status, logMissing.text).toBe(404);
    const last = await call("GET", `/workspaces/${id}/checks/last`);
    expect(last.status, last.text).toBe(200);
    expect(Array.isArray(last.body)).toBe(true);
    const stopNoAuth = await call(
      "POST",
      `/workspaces/${id}/checks/stop`,
      undefined,
      { auth: false }
    );
    expect(stopNoAuth.status, stopNoAuth.text).toBe(401);
    const stopMissing = await call("POST", "/workspaces/nope/checks/stop");
    expect(stopMissing.status, stopMissing.text).toBe(404);
    const stopped = await call("POST", `/workspaces/${id}/checks/stop`);
    expect(stopped.status, stopped.text).toBe(201);
    expect(typeof stopped.body.stopped).toBe("number");
  });

  it("a limited device reads and orders nothing, follows the item and is told at the end of a run", async () => {
    const id = await newWorkspaceWithChecks("Limited reads", [
      { name: "fast", run: "sleep 0.2; echo ok", minutes: 1 },
    ]);
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      [REMOTE_VISITOR]: limited,
    } as unknown as Record<string, string>;
    const controller = new WorkspaceChecksController(
      new DecafRequestContext({} as any)
    );
    for (const attempt of [
      () => controller.run(id, {}, headers),
      () => controller.stop(id, headers),
      () => controller.save(id, { checks: [] }, headers),
      () =>
        controller.approveFile(id, { hash: "0".repeat(64) }, headers),
    ]) {
      let refused: any;
      try {
        await attempt();
      } catch (error: unknown) {
        refused = error;
      }
      expect(refused, "the route refused the limited device").toBeDefined();
      expect(refused.code).toBe(403);
    }
    const injectLimited = (request: { headers: Record<string | symbol, unknown> }) =>
      withRemoteVisitor(request.headers, limited);
    server.app.getHttpServer().prependListener("request", injectLimited);
    try {
      const refusedHttp = await call("POST", `/workspaces/${id}/checks/run`, {});
      expect(refusedHttp.status, refusedHttp.text).toBe(403);
    } finally {
      server.app.getHttpServer().removeListener("request", injectLimited);
    }
    for (const [method, path] of [
      ["GET", `/workspaces/${id}/checks`],
      ["GET", `/workspaces/${id}/checks/last`],
      ["GET", `/workspaces/${id}/checks/runs`],
      ["GET", `/workspaces/${id}/checks/runs/some-id/log`],
    ] as const) {
      expect(matchDeviceRoute(method, path, limited)).toBeDefined();
    }
    expect(
      deviceMayObserveTopic(
        limited,
        updateTopic(WORKSPACE_CHECKS_UPDATES, id)
      )
    ).toBe(true);

    const started = await call("POST", `/workspaces/${id}/checks/run`, {});
    expect(started.status, started.text).toBe(201);
    await waitFor(
      async () => (await call("GET", `/workspaces/${id}/checks/runs`)).body,
      (page: any) =>
        page?.rows?.length === 1 && page.rows[0].result !== "running",
      10_000,
      20
    );
    const page = await call("GET", `/workspaces/${id}/checks/runs`);
    const runId = page.body.rows[0].id;
    const last = await call("GET", `/workspaces/${id}/checks/last`);
    expect(last.body).toHaveLength(1);
    const runs = await call(
      "GET",
      `/workspaces/${id}/checks/runs?page=1&limit=10`
    );
    expect(runs.body.total).toBe(1);
    expect(runs.body.rows[0]).not.toHaveProperty("log");
    const log = await call(
      "GET",
      `/workspaces/${id}/checks/runs/${runId}/log`
    );
    expect(typeof log.body.log).toBe("string");

    const checks = Service.get<TaskChecksService>("harness-task-checks");
    const registry = Service.get<WorkspaceRegistry>(
      "harness-workspace-registry"
    );
    const source = new WorkspaceChecksSource(checks, registry);
    await source.check(id);
    let missing: any;
    try {
      await source.check("nope");
    } catch (error: unknown) {
      missing = error;
    }
    expect(missing?.code).toBe(404);
    let told = 0;
    const stop = await source.open(id, async () => {
      told += 1;
    });
    const second = await call("POST", `/workspaces/${id}/checks/run`, {});
    expect(second.status, second.text).toBe(201);
    await waitFor(
      async () => told,
      (count: number) => count >= 1,
      10_000,
      20
    );
    expect(told).toBeGreaterThanOrEqual(1);
    stop();
  });

  it("a page that follows the checks is told when a run starts and ends", async () => {
    const id = await newWorkspaceWithChecks("Followed runs", [
      { name: "slow", run: "sleep 0.4; echo ok", minutes: 1 },
    ]);
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl: baseUrl,
      token: () => TOKEN,
    });
    let calls = 0;
    const observed: string[] = [];
    const stop = adapter.item(WORKSPACE_CHECKS_UPDATES, id, () => {
      calls += 1;
      if (calls === 1) return;
      void call("GET", `/workspaces/${id}/checks/runs`).then((answer) => {
        const row = answer.body?.rows?.[0];
        if (row) observed.push(row.result);
      });
    });
    await waitFor(
      async () => calls,
      (count: number) => count >= 1,
      8_000,
      20
    );
    const before = calls;
    const started = await call("POST", `/workspaces/${id}/checks/run`, {});
    expect(started.status, started.text).toBe(201);
    await waitFor(
      async () => (await call("GET", `/workspaces/${id}/checks/runs`)).body,
      (page: any) =>
        page?.rows?.length === 1 && page.rows[0].result !== "running",
      10_000,
      20
    );
    await waitFor(
      async () => calls,
      (count: number) => count >= before + 2,
      10_000,
      20
    );
    await sleep(50);
    expect(calls).toBeGreaterThanOrEqual(before + 2);
    expect(observed.some((value) => value === "pass" || value === "fail")).toBe(
      true
    );
    stop();
  });
});
