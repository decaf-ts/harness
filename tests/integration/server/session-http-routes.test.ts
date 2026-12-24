import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  bootHarness,
  request,
  serverUrl,
  type JsonResponse,
} from "./server-support";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const TOKEN = "saa-4608-session-http-bearer-token";
const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-saa-4608-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-saa-4608-home-"));

process.env.HARNESS__AUTH__TOKEN = TOKEN;
process.env.HARNESS__WORKSPACES__ROOTS = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";

vi.setConfig({ testTimeout: 60000, hookTimeout: 60000 });

interface SessionView {
  sessionId: string;
  title?: string;
  projectId?: string;
  workspaceId?: string;
  settings?: Record<string, any>;
  graph?: {
    sessionId: string;
    involved: boolean;
    workflows: boolean;
    agentTeams: boolean;
    tasks: boolean;
    reasons: string[];
    taskIds: string[];
    workflowIds: string[];
    teamIds: string[];
  };
}

interface ContextView {
  sessionId: string;
  scope: "project" | "workspace" | "none";
  projectId?: string;
  workspaceId?: string;
}

interface TaskView {
  id: string;
  title: string;
}

interface TaskRouteView {
  taskId: string;
  target: string;
  status: string;
  sessionId?: string;
  route: TaskView;
}

const bearer = { authorization: `Bearer ${TOKEN}` };
const jsonHeaders = { "content-type": "application/json", ...bearer };

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method,
    headers: jsonHeaders,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

describe("SAA-4608 session HTTP routes over a RAM adapter (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof bootHarness>>;
  let baseUrl = "";
  let projectId = "";
  let workspaceId = "";

  beforeAll(async () => {
    server = await bootHarness({
      persistence: {
        adapter: "ram",
        alias: `saa-4608-session-http-${randomUUID()}`,
      },
      port: 0,
      host: "127.0.0.1",
      profile: "base",
      patchPath: false,
      pluginRoots: [],
    });
    baseUrl = serverUrl(server);

    const project = await send<{ id: string }>(
      "POST",
      `${baseUrl}/projects`,
      { name: "HTTP Session Project", key: "HSP" }
    );
    expect(project.status).toBe(201);
    projectId = project.body.id;

    const workspace = await send<{ workspace: { workspaceId: string } }>(
      "POST",
      `${baseUrl}/workspaces`,
      { path: workspaceRoot, title: "HTTP Session Workspace" }
    );
    expect(workspace.status).toBe(201);
    workspaceId = workspace.body.workspace.workspaceId;
  });

  afterAll(async () => {
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__AUTH__TOKEN;
    delete process.env.HARNESS__WORKSPACES__ROOTS;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
  });

  it("mounts POST /sessions and GET /sessions/:id with persisted scope and graph", async () => {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Project-scoped session",
      projectId,
    });
    expect(created.status).toBe(201);
    expect(created.body.sessionId).toBeTruthy();
    expect(created.body.projectId).toBe(projectId);

    const read = await send<SessionView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(created.body.sessionId)}`
    );
    expect(read.status).toBe(200);
    expect(read.body.sessionId).toBe(created.body.sessionId);
    expect(read.body.projectId).toBe(projectId);
    expect(read.body.graph).toMatchObject({
      sessionId: created.body.sessionId,
      involved: false,
      workflows: false,
      agentTeams: false,
      tasks: false,
    });

    const both = await send("POST", `${baseUrl}/sessions`, {
      title: "Invalid both scopes",
      projectId,
      workspaceId,
    });
    expect(both.status).toBe(400);
  });

  it("reads and replaces session context through the context routes", async () => {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Context route session",
    });
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;

    const initial = await send<ContextView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`
    );
    expect(initial.status).toBe(200);
    expect(initial.body).toEqual({ sessionId, scope: "none" });

    const scopedProject = await send<ContextView>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`,
      { projectId }
    );
    expect(scopedProject.status).toBe(201);
    expect(scopedProject.body).toEqual({
      sessionId,
      scope: "project",
      projectId,
    });

    const readProject = await send<ContextView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`
    );
    expect(readProject.status).toBe(200);
    expect(readProject.body).toEqual({
      sessionId,
      scope: "project",
      projectId,
    });

    const scopedWorkspace = await send<ContextView>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`,
      { projectId: null, workspaceId }
    );
    expect(scopedWorkspace.status).toBe(201);
    expect(scopedWorkspace.body).toEqual({
      sessionId,
      scope: "workspace",
      workspaceId,
    });

    const readWorkspace = await send<ContextView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`
    );
    expect(readWorkspace.status).toBe(200);
    expect(readWorkspace.body).toEqual({
      sessionId,
      scope: "workspace",
      workspaceId,
    });

    const cleared = await send<ContextView>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`,
      { projectId: null, workspaceId: null }
    );
    expect(cleared.status).toBe(201);
    expect(cleared.body).toEqual({ sessionId, scope: "none" });

    const invalid = await send(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/context`,
      { projectId, workspaceId }
    );
    expect(invalid.status).toBe(400);
  });

  it("sets and clears session settings through the settings body shapes", async () => {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Settings route session",
    });
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;
    const settingsUrl = `${baseUrl}/sessions/${encodeURIComponent(
      sessionId
    )}/settings`;

    const saved = await send<SessionView>("POST", settingsUrl, {
      settings: { temperature: 0.2, graph: { expanded: true } },
    });
    expect(saved.status).toBe(201);
    expect(saved.body.settings).toEqual({
      temperature: 0.2,
      graph: { expanded: true },
    });

    const readSaved = await send<SessionView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`
    );
    expect(readSaved.status).toBe(200);
    expect(readSaved.body.settings).toEqual({
      temperature: 0.2,
      graph: { expanded: true },
    });

    const cleared = await send<SessionView>("POST", settingsUrl, {
      settings: null,
    });
    expect(cleared.status).toBe(201);
    expect(cleared.body.settings).toBeUndefined();

    const readCleared = await send<SessionView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`
    );
    expect(readCleared.status).toBe(200);
    expect(readCleared.body.settings).toBeUndefined();

    const resaved = await send<SessionView>("POST", settingsUrl, {
      settings: { theme: "dark" },
    });
    expect(resaved.status).toBe(201);
    expect(resaved.body.settings).toEqual({ theme: "dark" });

    const clearedByEmptyBody = await send<SessionView>(
      "POST",
      settingsUrl,
      {}
    );
    expect(clearedByEmptyBody.status).toBe(201);
    expect(clearedByEmptyBody.body.settings).toBeUndefined();

    const invalid = await send("POST", settingsUrl, { settings: [] });
    expect(invalid.status).toBe(400);
  });

  it("exposes a positive workflow/team graph signal on GET /sessions/:id and /graph", async () => {
    const created = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Graph workflow session",
    });
    expect(created.status).toBe(201);
    const sessionId = created.body.sessionId;

    await server.sessions.append(sessionId, "tool/call", {
      call: {
        id: "c-workflow-http",
        name: "workflow_run",
        arguments: { workflowId: "workflow-http-1" },
      },
    });
    await server.sessions.append(sessionId, "tool/call", {
      call: {
        id: "c-team-http",
        name: "team_run",
        arguments: { teamId: "team-http-1" },
      },
    });

    const read = await send<SessionView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`
    );
    expect(read.status).toBe(200);
    expect(read.body.graph).toMatchObject({
      sessionId,
      involved: true,
      workflows: true,
      agentTeams: true,
      tasks: false,
    });
    expect(read.body.graph?.workflowIds).toContain("workflow-http-1");
    expect(read.body.graph?.teamIds).toContain("team-http-1");
    expect(read.body.graph?.reasons).toEqual(
      expect.arrayContaining(["tool:workflow_run", "tool:team_run"])
    );

    const graph = await send<NonNullable<SessionView["graph"]>>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/graph`
    );
    expect(graph.status).toBe(200);
    expect(graph.body).toMatchObject({
      sessionId,
      involved: true,
      workflows: true,
      agentTeams: true,
      tasks: false,
    });
    expect(graph.body.workflowIds).toContain("workflow-http-1");
    expect(graph.body.teamIds).toContain("team-http-1");
    expect(graph.body.reasons).toEqual(
      expect.arrayContaining(["tool:workflow_run", "tool:team_run"])
    );
  });

  it("exposes task involvement on GET /sessions/:id after routing a task to chat", async () => {
    const task = await send<TaskView>("POST", `${baseUrl}/tasks`, {
      title: "HTTP graph task",
    });
    expect(task.status).toBe(201);

    const routed = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${encodeURIComponent(task.body.id)}/route`,
      { target: "chat", title: "Task-routed graph session" }
    );
    expect(routed.status).toBe(201);
    expect(routed.body.sessionId).toBeTruthy();
    const sessionId = routed.body.sessionId as string;

    const read = await send<SessionView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`
    );
    expect(read.status).toBe(200);
    expect(read.body.graph).toMatchObject({
      sessionId,
      involved: true,
      tasks: true,
    });
    expect(read.body.graph?.taskIds).toContain(task.body.id);
    expect(read.body.graph?.reasons).toContain("task:session");

    const graph = await send<NonNullable<SessionView["graph"]>>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/graph`
    );
    expect(graph.status).toBe(200);
    expect(graph.body).toMatchObject({
      sessionId,
      involved: true,
      tasks: true,
    });
    expect(graph.body.taskIds).toContain(task.body.id);
    expect(graph.body.reasons).toContain("task:session");
  });
});
