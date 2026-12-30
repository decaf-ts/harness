import "reflect-metadata";
import { LlmSelector } from "../../../../src/backend/core/llm/LlmSelector";
import { SessionLogService } from "../../../../src/backend/core/session/SessionLogService";
import { SessionGraphInvolvementService } from "../../../../src/backend/core/session/graphInvolvement";
import { SessionsApiService } from "../../../../src/backend/server/services/SessionsApiService";
import { bootScopingUnit, type ScopingUnit } from "../scoping/support";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

interface SessionHarness {
  unit: ScopingUnit;
  sessions: SessionLogService;
  graph: SessionGraphInvolvementService;
  api: SessionsApiService;
}

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

async function bootSessionHarness(): Promise<SessionHarness> {
  const unit = await bootScopingUnit("harness-session-context");
  const sessions = new SessionLogService();
  await sessions.initialize({ adapter: "ram", alias: unit.alias });
  const graph = new SessionGraphInvolvementService();
  (graph as unknown as { sessions: SessionLogService }).sessions = sessions;
  const llm = new LlmSelector();
  llm.setDefaultSelection({ provider: "mock", model: "mock-model" });
  const api = new SessionsApiService();
  const injected = api as unknown as {
    sessions: SessionLogService;
    graphSignalService: SessionGraphInvolvementService;
    llm: LlmSelector;
    agents: unknown;
  };
  injected.sessions = sessions;
  injected.graphSignalService = graph;
  injected.llm = llm;
  injected.agents = {};
  return { unit, sessions, graph, api };
}

describe("integration: session project/workspace context and settings", () => {
  let harness: SessionHarness;

  beforeEach(async () => {
    harness = await bootSessionHarness();
  });

  afterEach(async () => {
    await harness.unit.dispose();
  });

  it("creates a session scoped to a project, to a workspace, or to nothing", async () => {
    const { api, unit } = harness;
    const project = await unit.projects.create({ name: "Project", key: "PROJ" });
    const workspaceId = await unit.newWorkspace("Session workspace");

    const projectSession = await api.create({ projectId: project.id });
    expect(projectSession.projectId).toBe(project.id);
    expect(projectSession.workspaceId).toBeFalsy();

    const workspaceSession = await api.create({ workspaceId });
    expect(workspaceSession.workspaceId).toBe(workspaceId);
    expect(workspaceSession.projectId).toBeFalsy();

    const bareSession = await api.create({});
    expect(bareSession.projectId).toBeFalsy();
    expect(bareSession.workspaceId).toBeFalsy();

    // GET and getWithGraph expose the persisted scope fields.
    const readProject = await api.get(projectSession.sessionId);
    expect(readProject.projectId).toBe(project.id);
    const withGraph = await api.getWithGraph(workspaceSession.sessionId);
    expect(withGraph.workspaceId).toBe(workspaceId);
    expect(withGraph.graph).toMatchObject({
      sessionId: workspaceSession.sessionId,
      involved: false,
    });
    expect(await api.getContext(bareSession.sessionId)).toEqual({
      sessionId: bareSession.sessionId,
      scope: "none",
    });
  });

  it("clears one or both context fields through setContext", async () => {
    const { api, unit } = harness;
    const project = await unit.projects.create({ name: "Project", key: "PROJ" });
    const workspaceId = await unit.newWorkspace("Context workspace");

    const scoped = await api.create({ projectId: project.id });
    expect((await api.getContext(scoped.sessionId)).scope).toBe("project");

    const toWorkspace = await api.setContext(scoped.sessionId, {
      projectId: null,
      workspaceId,
    });
    expect(toWorkspace).toEqual({
      sessionId: scoped.sessionId,
      scope: "workspace",
      workspaceId,
    });
    expect((await api.get(scoped.sessionId)).projectId).toBeFalsy();

    const cleared = await api.setContext(scoped.sessionId, {
      projectId: null,
      workspaceId: null,
    });
    expect(cleared).toEqual({ sessionId: scoped.sessionId, scope: "none" });
    const reloaded = await api.get(scoped.sessionId);
    expect(reloaded.projectId).toBeFalsy();
    expect(reloaded.workspaceId).toBeFalsy();
  });

  it("detaches a session from its previous workspace when switching or clearing workspace context (A2)", async () => {
    const { api, unit } = harness;
    const workspaceA = await unit.newWorkspace("Workspace A");
    const workspaceB = await unit.newWorkspace("Workspace B");
    const session = await api.create({ workspaceId: workspaceA });
    const sessionIdsOf = async (workspaceId: string): Promise<string[]> =>
      (await unit.registry.get(workspaceId))?.sessionIds ?? [];

    expect(await sessionIdsOf(workspaceA)).toContain(session.sessionId);

    const switched = await api.setContext(session.sessionId, {
      workspaceId: workspaceB,
    });
    expect(switched).toEqual({
      sessionId: session.sessionId,
      scope: "workspace",
      workspaceId: workspaceB,
    });
    expect(await sessionIdsOf(workspaceA)).not.toContain(session.sessionId);
    expect(await sessionIdsOf(workspaceB)).toContain(session.sessionId);

    const cleared = await api.setContext(session.sessionId, {
      workspaceId: null,
    });
    expect(cleared).toEqual({ sessionId: session.sessionId, scope: "none" });
    expect(await sessionIdsOf(workspaceA)).not.toContain(session.sessionId);
    expect(await sessionIdsOf(workspaceB)).not.toContain(session.sessionId);

    await api.setContext(session.sessionId, { workspaceId: workspaceA });
    expect(await sessionIdsOf(workspaceA)).toContain(session.sessionId);
    const project = await unit.projects.create({ name: "Project", key: "PROJ" });
    const toProject = await api.setContext(session.sessionId, {
      projectId: project.id,
      workspaceId: null,
    });
    expect(toProject).toEqual({
      sessionId: session.sessionId,
      scope: "project",
      projectId: project.id,
    });
    expect(await sessionIdsOf(workspaceA)).not.toContain(session.sessionId);
  });

  it("rejects both context fields at once with a 400 validation error", async () => {
    const { api, unit } = harness;
    const project = await unit.projects.create({ name: "Project", key: "PROJ" });
    const workspaceId = await unit.newWorkspace("Both workspace");
    const session = await api.create({});

    const createError = await rejection(
      api.create({ projectId: project.id, workspaceId })
    );
    expect(createError.code).toBe(400);

    const setError = await rejection(
      api.setContext(session.sessionId, { projectId: project.id, workspaceId })
    );
    expect(setError.code).toBe(400);
  });

  it("rejects an unknown project or workspace with a 404", async () => {
    const { api } = harness;
    const session = await api.create({});

    const unknownProject = await rejection(
      api.create({ projectId: "project-missing" })
    );
    expect(unknownProject.code).toBe(404);

    const unknownWorkspace = await rejection(
      api.create({ workspaceId: "workspace-missing" })
    );
    expect(unknownWorkspace.code).toBe(404);

    const setUnknown = await rejection(
      api.setContext(session.sessionId, { workspaceId: "workspace-missing" })
    );
    expect(setUnknown.code).toBe(404);
  });

  it("persists settings only when supplied and clears them with null", async () => {
    const { api } = harness;
    const session = await api.create({});
    expect((await api.get(session.sessionId)).settings).toBeUndefined();

    const saved = await api.setSettings(session.sessionId, {
      temperature: 0.2,
      graph: { expanded: true },
    });
    expect(saved.settings).toEqual({
      temperature: 0.2,
      graph: { expanded: true },
    });
    expect((await api.get(session.sessionId)).settings).toEqual({
      temperature: 0.2,
      graph: { expanded: true },
    });

    const cleared = await api.setSettings(session.sessionId, null);
    expect(cleared.settings).toBeUndefined();
    expect((await api.get(session.sessionId)).settings).toBeUndefined();

    const invalid = await rejection(
      api.setSettings(session.sessionId, [] as unknown as Record<string, any>)
    );
    expect(invalid.code).toBe(400);
  });
});

describe("integration: session graph-involvement signal", () => {
  let harness: SessionHarness;

  beforeEach(async () => {
    harness = await bootSessionHarness();
  });

  afterEach(async () => {
    await harness.unit.dispose();
  });

  it("reports a normal session as uninvolved", async () => {
    const { api, sessions } = harness;
    const session = await api.create({});
    await sessions.append(session.sessionId, "user/message", {
      content: "read the file",
    });
    await sessions.append(session.sessionId, "tool/call", {
      call: { id: "c1", name: "read_file", arguments: {} },
    });

    const signal = await api.graphSignal(session.sessionId);
    expect(signal).toMatchObject({
      sessionId: session.sessionId,
      involved: false,
      workflows: false,
      agentTeams: false,
      tasks: false,
    });
  });

  it("reports agent-team involvement and the team id for a team_run call", async () => {
    const { api, sessions } = harness;
    const session = await api.create({});
    await sessions.append(session.sessionId, "tool/call", {
      call: {
        id: "c-team",
        name: "team_run",
        arguments: { teamId: "team-alpha" },
      },
    });

    const signal = await api.graphSignal(session.sessionId);
    expect(signal).toMatchObject({
      involved: true,
      agentTeams: true,
      workflows: false,
      tasks: false,
    });
    expect(signal.teamIds).toContain("team-alpha");
    expect(signal.reasons).toContain("tool:team_run");

    const view = await api.getWithGraph(session.sessionId);
    expect(view.sessionId).toBe(session.sessionId);
    expect(view.graph).toMatchObject({
      sessionId: session.sessionId,
      involved: true,
      agentTeams: true,
      workflows: false,
      tasks: false,
    });
    expect(view.graph.teamIds).toContain("team-alpha");
    expect(view.graph.reasons).toContain("tool:team_run");
  });

  it("reports workflow involvement and the workflow id for a workflow call", async () => {
    const { api, sessions } = harness;
    const session = await api.create({});
    await sessions.append(session.sessionId, "tool/call", {
      call: {
        id: "c-workflow",
        name: "workflow_run",
        arguments: { workflowId: "workflow-42" },
      },
    });

    const signal = await api.graphSignal(session.sessionId);
    expect(signal).toMatchObject({
      involved: true,
      workflows: true,
      agentTeams: false,
      tasks: false,
    });
    expect(signal.workflowIds).toContain("workflow-42");

    const view = await api.getWithGraph(session.sessionId);
    expect(view.sessionId).toBe(session.sessionId);
    expect(view.graph).toMatchObject({
      sessionId: session.sessionId,
      involved: true,
      workflows: true,
      agentTeams: false,
      tasks: false,
    });
    expect(view.graph.workflowIds).toContain("workflow-42");
    expect(view.graph.reasons).toContain("tool:workflow_run");
  });

  it("reports task involvement for a task row that names the session", async () => {
    const { api, unit } = harness;
    const session = await api.create({});
    const task = await unit.tasks.create({ title: "Routed task" });
    await unit.tasks.setRoute(task.id, { sessionId: session.sessionId });

    const signal = await api.graphSignal(session.sessionId);
    expect(signal).toMatchObject({
      involved: true,
      tasks: true,
    });
    expect(signal.taskIds).toContain(task.id);
    expect(signal.reasons).toContain("task:session");

    const view = await api.getWithGraph(session.sessionId);
    expect(view.sessionId).toBe(session.sessionId);
    expect(view.graph).toMatchObject({
      sessionId: session.sessionId,
      involved: true,
      tasks: true,
    });
    expect(view.graph.taskIds).toContain(task.id);
    expect(view.graph.reasons).toContain("task:session");
  });
});
