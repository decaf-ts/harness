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
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import {
  bootHarness,
  request,
  resetHarnessProcessState,
  serverUrl,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";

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
});
