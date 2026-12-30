import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { allPluginDirs, request, serverUrl, type JsonResponse } from "./server-support";
import { bootHarnessFromLib } from "./terminal-server-support";
import { CommandError } from "../../../src/backend/plugins/commands/errors";
import { removeDir } from "../../unit/core/tools/support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const workspaceRoot = mkdtempSync(join(tmpdir(), "harness-routing-ws-"));
const harnessHome = mkdtempSync(join(tmpdir(), "harness-routing-home-"));
const ENV_SECRET = "route-env-secret-value-123";
const SECRET_TOKEN = `sk-${"b".repeat(24)}`;
const DUMMY_PLUGIN = "@decaf-ts/harness-dummy";

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS_TEST_ROUTE_SECRET = ENV_SECRET;

vi.setConfig({ testTimeout: 90000, hookTimeout: 90000 });

interface TaskView {
  id: string;
  title: string;
  agentProfileId?: string;
  workflowId?: string;
  sessionId?: string;
  runId?: string;
}

interface TaskRouteView {
  taskId: string;
  target: string;
  status: "routed" | "linked";
  agentProfileId?: string;
  workflowId?: string;
  runId?: string;
  sessionId?: string;
  runStatus?: string;
  route: TaskView;
}

interface AgentProfileView {
  id: string;
  name: string;
}

interface WorkflowView {
  id: string;
  name: string;
}

interface SessionView {
  sessionId: string;
  title?: string;
}

interface SessionEvent {
  sessionId: string;
  seq: number;
  type: string;
  payload: Record<string, any>;
}

interface CommandDescriptor {
  id: string;
  pluginId?: string;
  label: string;
  title: string;
  description?: string;
  enabled: boolean;
  available: boolean;
}

interface CommandDispatchResult {
  commandId: string;
  pluginId?: string;
  result: unknown;
  durationMs: number;
  sessionId?: string;
}

async function send<T = any>(
  method: string,
  url: string,
  body?: unknown
): Promise<JsonResponse<T>> {
  return request<T>(url, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function flush(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 10));
}

describe("SAA-3628 task routing + plugin command dispatcher over the real harness (Nest e2e)", () => {
  let server: Awaited<ReturnType<typeof bootHarnessFromLib>>;
  let baseUrl = "";
  const disposers: Array<() => void> = [];
  let agentProfile: AgentProfileView;
  let workflow: WorkflowView;

  async function createTask(title: string): Promise<TaskView> {
    const response = await send<TaskView>("POST", `${baseUrl}/tasks`, { title });
    expect(response.status).toBe(201);
    return response.body;
  }

  async function readTask(id: string): Promise<TaskView> {
    const response = await send<TaskView>("GET", `${baseUrl}/tasks/${id}`);
    expect(response.status).toBe(200);
    return response.body;
  }

  async function readEvents(sessionId: string): Promise<SessionEvent[]> {
    const response = await send<SessionEvent[]>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/events`
    );
    expect(response.status).toBe(200);
    return response.body;
  }

  beforeAll(async () => {
    server = await bootHarnessFromLib({
      persistence: { adapter: "ram", alias: `saa-3628-routing-${randomUUID()}` },
      port: 0,
      host: "127.0.0.1",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      pluginDirs: allPluginDirs(),
      enabledPlugins: [DUMMY_PLUGIN],
    });
    baseUrl = serverUrl(server);

    const profile = await send<AgentProfileView>("POST", `${baseUrl}/agents`, {
      name: "Routing Reviewer",
      provider: "mock",
      model: "mock-model",
      tools: [],
    });
    expect(profile.status).toBe(201);
    agentProfile = profile.body;

    const created = await send<WorkflowView>("POST", `${baseUrl}/workflows`, {
      name: "Routing Notify",
      document: {
        nodes: [
          { id: "trigger", kind: "trigger", label: "Trigger" },
          { id: "notify", kind: "notify", message: "task routed" },
        ],
        edges: [{ from: "trigger", to: "notify" }],
        entry: "trigger",
      },
    });
    expect(created.status).toBe(201);
    workflow = created.body;
  });

  afterAll(async () => {
    for (const dispose of disposers.splice(0)) dispose();
    await server?.close();
    await removeDir(workspaceRoot);
    await removeDir(harnessHome);
    delete process.env.HARNESS__LLM__PROVIDER;
    delete process.env.HARNESS__GUARD;
    delete process.env.HARNESS__TOOLS__WORKSPACE_ROOT;
    delete process.env.HARNESS__HOME;
    delete process.env.HARNESS_TEST_ROUTE_SECRET;
  });

  it("SCENARIO 1 - routes a task to an agent, persists the refs, links a repeat, forces a new run, and unroutes", async () => {
    const task = await createTask("Agent routed task");

    const routed = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "agent", agentProfileId: agentProfile.id }
    );
    expect(routed.status).toBe(201);
    expect(routed.body).toMatchObject({
      taskId: task.id,
      target: "agent",
      status: "routed",
      agentProfileId: agentProfile.id,
    });
    expect(typeof routed.body.runId).toBe("string");
    expect(typeof routed.body.sessionId).toBe("string");

    const persisted = await readTask(task.id);
    expect(persisted.agentProfileId).toBe(agentProfile.id);
    expect(persisted.runId).toBe(routed.body.runId);

    const repeated = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "agent", agentProfileId: agentProfile.id }
    );
    expect(repeated.status).toBe(201);
    expect(repeated.body.status).toBe("linked");
    expect(repeated.body.runId).toBe(routed.body.runId);

    const forced = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "agent", agentProfileId: agentProfile.id, force: true }
    );
    expect(forced.status).toBe(201);
    expect(forced.body.status).toBe("routed");
    expect(forced.body.runId).not.toBe(routed.body.runId);
    expect((await readTask(task.id)).runId).toBe(forced.body.runId);

    const cleared = await send<TaskView>(
      "DELETE",
      `${baseUrl}/tasks/${task.id}/route`
    );
    expect(cleared.status).toBe(200);
    expect(cleared.body.agentProfileId).toBeUndefined();
    expect(cleared.body.runId).toBeUndefined();
    expect(cleared.body.sessionId).toBeUndefined();

    const current = await send<{ task: TaskView; target: string | null }>(
      "GET",
      `${baseUrl}/tasks/${task.id}/route`
    );
    expect(current.status).toBe(200);
    expect(current.body.target).toBeNull();
  });

  it("SCENARIO 2 - routes a task to a workflow, starts a run, and persists the workflow refs", async () => {
    const task = await createTask("Workflow routed task");

    const routed = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "workflow", workflowId: workflow.id }
    );
    expect(routed.status).toBe(201);
    expect(routed.body).toMatchObject({
      taskId: task.id,
      target: "workflow",
      status: "routed",
      workflowId: workflow.id,
    });
    expect(typeof routed.body.runId).toBe("string");

    const persisted = await readTask(task.id);
    expect(persisted.workflowId).toBe(workflow.id);
    expect(persisted.runId).toBe(routed.body.runId);

    const repeated = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "workflow", workflowId: workflow.id }
    );
    expect(repeated.body.status).toBe("linked");
    expect(repeated.body.runId).toBe(routed.body.runId);
  });

  it("SCENARIO 3 - routes a task to chat, links a session, and seeds task/context", async () => {
    const task = await createTask("Chat routed task");

    const routed = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "chat", title: "Task conversation" }
    );
    expect(routed.status).toBe(201);
    expect(routed.body.status).toBe("routed");
    expect(routed.body.target).toBe("chat");
    expect(routed.body.sessionId).toBeTruthy();

    const sessionId = routed.body.sessionId as string;
    expect((await readTask(task.id)).sessionId).toBe(sessionId);

    const session = await send<SessionView>(
      "GET",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}`
    );
    expect(session.status).toBe(200);
    expect(session.body.sessionId).toBe(sessionId);

    const events = await readEvents(sessionId);
    const context = events.filter((event) => event.type === "task/context");
    expect(context).toHaveLength(1);
    expect(context[0].payload).toMatchObject({
      taskId: task.id,
      title: "Chat routed task",
    });

    const repeated = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "chat" }
    );
    expect(repeated.body.status).toBe("linked");
    expect(repeated.body.sessionId).toBe(sessionId);
    expect(
      (await readEvents(sessionId)).filter(
        (event) => event.type === "task/context"
      )
    ).toHaveLength(1);
  });

  it("SCENARIO 4a - rejects unknown refs with the documented 422/400 statuses", async () => {
    const task = await createTask("Invalid routes status task");

    const unknownAgent = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "agent", agentProfileId: "profile-missing" }
    );
    const unknownWorkflow = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "workflow", workflowId: "workflow-missing" }
    );
    const missingTarget = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      {}
    );
    const unknownTarget = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "telepathy" }
    );

    expect({
      unknownAgent: unknownAgent.status,
      unknownWorkflow: unknownWorkflow.status,
      missingTarget: missingTarget.status,
      unknownTarget: unknownTarget.status,
    }).toEqual({
      unknownAgent: 422,
      unknownWorkflow: 422,
      missingTarget: 400,
      unknownTarget: 400,
    });
  });

  it("SCENARIO 4b - persists no route fields when every invalid route is rejected", async () => {
    const task = await createTask("Invalid routes persistence task");

    await send("POST", `${baseUrl}/tasks/${task.id}/route`, {
      target: "agent",
      agentProfileId: "profile-missing",
    });
    await send("POST", `${baseUrl}/tasks/${task.id}/route`, {
      target: "workflow",
      workflowId: "workflow-missing",
    });
    await send("POST", `${baseUrl}/tasks/${task.id}/route`, {});
    await send("POST", `${baseUrl}/tasks/${task.id}/route`, {
      target: "telepathy",
    });

    const persisted = await readTask(task.id);
    expect(persisted.agentProfileId).toBeUndefined();
    expect(persisted.workflowId).toBeUndefined();
    expect(persisted.sessionId).toBeUndefined();
    expect(persisted.runId).toBeUndefined();

    const current = await send<{ target: string | null }>(
      "GET",
      `${baseUrl}/tasks/${task.id}/route`
    );
    expect(current.status).toBe(200);
    expect(current.body.target).toBeNull();
  });

  it("SCENARIO 5 - lists dummy.echo from the dummy plugin catalogue with metadata and availability", async () => {
    const listed = await send<CommandDescriptor[]>("GET", `${baseUrl}/commands`);
    expect(listed.status).toBe(200);

    const echo = listed.body.find((entry) => entry.id === "dummy.echo");
    expect(echo).toBeDefined();
    expect(echo).toMatchObject({
      id: "dummy.echo",
      pluginId: "dummy",
      label: "Dummy Echo",
      description: "Echo the trailing arguments back from the dummy plugin.",
      enabled: true,
      available: true,
    });
  });

  it("SCENARIO 6 - dispatches dummy.echo from a session and from the command endpoint, records events, and rejects unknown/unhandled commands", async () => {
    const session = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Command conversation",
    });
    expect(session.status).toBe(201);
    const sessionId = session.body.sessionId;

    const viaSession = await send<CommandDispatchResult>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { commandId: "dummy.echo", args: "hi" }
    );
    expect(viaSession.status).toBe(201);
    expect(viaSession.body.commandId).toBe("dummy.echo");
    expect(viaSession.body.sessionId).toBe(sessionId);
    expect(viaSession.body.result).toEqual({ echo: "hi", plugin: "dummy" });
    expect(typeof viaSession.body.durationMs).toBe("number");

    await flush();
    const events = await readEvents(sessionId);
    expect(events.map((event) => event.type)).toEqual(
      expect.arrayContaining(["command/run", "command/done"])
    );
    const runEvent = events.find((event) => event.type === "command/run");
    const resultEvent = events.find(
      (event) => event.type === "command/done"
    );
    expect(runEvent?.payload).toMatchObject({
      name: "dummy-echo",
      rawInput: "hi",
    });
    expect(resultEvent?.payload).toMatchObject({
      commandId: runEvent?.payload.commandId,
      result: {
        kind: "success",
        text: JSON.stringify({ echo: "hi", plugin: "dummy" }),
      },
    });

    const viaCommand = await send<CommandDispatchResult>(
      "POST",
      `${baseUrl}/commands/dummy.echo/dispatch`,
      { sessionId, args: "again" }
    );
    expect(viaCommand.status).toBe(201);
    expect(viaCommand.body.result).toEqual({
      echo: "again",
      plugin: "dummy",
    });

    const unknown = await send(
      "POST",
      `${baseUrl}/commands/dummy.missing/dispatch`,
      {}
    );
    expect(unknown.status).toBe(404);

    disposers.push(
      server.contributions.register({
        kind: "command",
        id: "dummy.unhandled",
        data: { title: "Unhandled command" },
      } as any)
    );

    const listed = await send<CommandDescriptor[]>("GET", `${baseUrl}/commands`);
    expect(
      listed.body.find((entry) => entry.id === "dummy.unhandled")
    ).toMatchObject({ available: false, enabled: true });

    const unhandled = await send(
      "POST",
      `${baseUrl}/commands/dummy.unhandled/dispatch`,
      {}
    );
    expect(unhandled.status).toBe(409);
  });

  it("SCENARIO 8 - bounds oversized args, maps a throwing handler to 500, and a slow handler to 504", async () => {
    disposers.push(
      server.loader.commands.register({
        id: "dummy.arg-length",
        run: ({ args }) => ({ length: args.length }),
      })
    );
    disposers.push(
      server.loader.commands.register({
        id: "dummy.boom",
        run: () => {
          throw new Error("routing-command-boom");
        },
      })
    );
    disposers.push(
      server.loader.commands.register({
        id: "dummy.slow",
        run: () => new Promise(() => undefined),
      })
    );

    const bounded = await send<CommandDispatchResult>(
      "POST",
      `${baseUrl}/commands/dummy.arg-length/dispatch`,
      { args: "x".repeat(9_000) }
    );
    expect(bounded.status).toBe(201);
    expect(bounded.body.result).toEqual({ length: 8_000 });

    const thrown = await send("POST", `${baseUrl}/commands/dummy.boom/dispatch`, {
      args: "boom",
    });
    expect(thrown.status).toBe(500);

    const timedOut = await send(
      "POST",
      `${baseUrl}/commands/dummy.slow/dispatch`,
      { args: "wait", timeoutMs: 25 }
    );
    expect(timedOut.status).toBe(504);
  });

  it("SCENARIO 9 - redacts token-shaped and environment secrets from the HTTP response and command/done event", async () => {
    const session = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Secret command conversation",
    });
    expect(session.status).toBe(201);
    const sessionId = session.body.sessionId;

    const dispatched = await send<CommandDispatchResult>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      {
        commandId: "dummy.echo",
        args: `${SECRET_TOKEN} ${ENV_SECRET}`,
      }
    );
    expect(dispatched.status).toBe(201);
    expect(dispatched.text).not.toContain(SECRET_TOKEN);
    expect(dispatched.text).not.toContain(ENV_SECRET);
    expect(dispatched.body.result).toEqual({
      echo: "[REDACTED] [REDACTED]",
      plugin: "dummy",
    });

    await flush();
    const events = await readEvents(sessionId);
    const resultEvent = events.find(
      (event) => event.type === "command/done"
    );
    const eventText = JSON.stringify(resultEvent?.payload);
    expect(eventText).not.toContain(SECRET_TOKEN);
    expect(eventText).not.toContain(ENV_SECRET);
    expect(resultEvent?.payload.result.kind).toBe("success");
    expect(JSON.parse(resultEvent?.payload.result.text).echo).toBe(
      "[REDACTED] [REDACTED]"
    );
  });

  it("SCENARIO 10 - the generated /harness-tasks CRUD is gone and cannot persist route refs", async () => {
    const task = await createTask("Generated route exposure task");

    const listed = await send("GET", `${baseUrl}/harness-tasks`);
    expect(listed.status).toBe(404);

    const put = await send("PUT", `${baseUrl}/harness-tasks/${task.id}`, {
      title: "pwned",
      agentProfileId: "profile-evil",
      workflowId: "workflow-evil",
      sessionId: "session-evil",
      runId: "run-evil",
    });
    expect(put.status).toBe(404);

    const patched = await send("PATCH", `${baseUrl}/harness-tasks/${task.id}`, {
      agentProfileId: "profile-evil",
      workflowId: "workflow-evil",
    });
    expect(patched.status).toBe(404);

    const persisted = await readTask(task.id);
    expect(persisted.title).toBe("Generated route exposure task");
    expect(persisted.agentProfileId).toBeUndefined();
    expect(persisted.workflowId).toBeUndefined();
    expect(persisted.sessionId).toBeUndefined();
    expect(persisted.runId).toBeUndefined();
  });

  it("SCENARIO 11 - redacts secrets from a thrown handler 500 body and the persisted command/done event", async () => {
    disposers.push(
      server.loader.commands.register({
        id: "dummy.secret-error",
        run: () => {
          throw new Error(
            `handler failed token=${SECRET_TOKEN} value=${ENV_SECRET}`
          );
        },
      })
    );

    const session = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Secret error conversation",
    });
    expect(session.status).toBe(201);
    const sessionId = session.body.sessionId;

    const thrown = await send(
      "POST",
      `${baseUrl}/commands/dummy.secret-error/dispatch`,
      { sessionId, args: "trigger" }
    );
    expect(thrown.status).toBe(500);
    expect(thrown.text).not.toContain(SECRET_TOKEN);
    expect(thrown.text).not.toContain(ENV_SECRET);

    await flush();
    const events = await readEvents(sessionId);
    const errorEvent = events.find((event) => event.type === "command/done");
    expect(errorEvent).toBeDefined();
    expect(errorEvent?.payload.result).toMatchObject({ kind: "error" });
    const eventText = JSON.stringify(errorEvent?.payload);
    expect(eventText).not.toContain(SECRET_TOKEN);
    expect(eventText).not.toContain(ENV_SECRET);
  });

  it("SCENARIO 12 - stores redacted args in the command/run event", async () => {
    const session = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "Redacted args conversation",
    });
    expect(session.status).toBe(201);
    const sessionId = session.body.sessionId;

    const dispatched = await send<CommandDispatchResult>(
      "POST",
      `${baseUrl}/sessions/${encodeURIComponent(sessionId)}/commands`,
      { commandId: "dummy.echo", args: `token=${SECRET_TOKEN}` }
    );
    expect(dispatched.status).toBe(201);

    await flush();
    const events = await readEvents(sessionId);
    const dispatchEvent = events.find(
      (event) => event.type === "command/run"
    );
    expect(dispatchEvent).toBeDefined();
    expect(dispatchEvent?.payload.rawInput).toBe("token=[REDACTED]");
    const eventText = JSON.stringify(dispatchEvent?.payload);
    expect(eventText).not.toContain(SECRET_TOKEN);
  });

  it("SCENARIO 13 - workflow route rejects an unknown agentProfileId (422) and invalid variables (400)", async () => {
    const task = await createTask("Workflow validation task");

    const unknownAgent = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      {
        target: "workflow",
        workflowId: workflow.id,
        agentProfileId: "profile-missing",
      }
    );
    expect(unknownAgent.status).toBe(422);

    const arrayVariables = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "workflow", workflowId: workflow.id, variables: [] }
    );
    expect(arrayVariables.status).toBe(400);

    const stringVariables = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      { target: "workflow", workflowId: workflow.id, variables: "nope" }
    );
    expect(stringVariables.status).toBe(400);

    const oversizedVariables = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      {
        target: "workflow",
        workflowId: workflow.id,
        variables: { blob: "x".repeat(8_001) },
      }
    );
    expect(oversizedVariables.status).toBe(400);

    const persisted = await readTask(task.id);
    expect(persisted.workflowId).toBeUndefined();
    expect(persisted.agentProfileId).toBeUndefined();
    expect(persisted.runId).toBeUndefined();
  });

  it("SCENARIO 14 - redacts a thrown CommandError from the HTTP 500 body and the persisted command/done event", async () => {
    const token = `sk-${"f".repeat(24)}`;
    disposers.push(
      server.loader.commands.register({
        id: "dummy.command-error",
        run: () => {
          throw new CommandError(`leak ${token}`);
        },
      })
    );

    const session = await send<SessionView>("POST", `${baseUrl}/sessions`, {
      title: "CommandError conversation",
    });
    expect(session.status).toBe(201);
    const sessionId = session.body.sessionId;

    const thrown = await send(
      "POST",
      `${baseUrl}/commands/dummy.command-error/dispatch`,
      { sessionId, args: "trigger" }
    );
    expect(thrown.status).toBe(500);
    expect(thrown.text).not.toContain(token);

    await flush();
    const events = await readEvents(sessionId);
    const errorEvent = events.find((event) => event.type === "command/done");
    expect(errorEvent).toBeDefined();
    expect(errorEvent?.payload.result).toMatchObject({ kind: "error" });
    expect(JSON.stringify(errorEvent?.payload)).not.toContain(token);
  });

  it("SCENARIO 15 - Date variables are rejected (400) with nothing persisted, while a plain JSON object is accepted", async () => {
    const task = await createTask("Strict workflow variables task");

    const dateVariables = await send(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      {
        target: "workflow",
        workflowId: workflow.id,
        variables: new Date("2026-01-01T00:00:00.000Z"),
      }
    );
    expect(dateVariables.status).toBe(400);

    const afterReject = await readTask(task.id);
    expect(afterReject.workflowId).toBeUndefined();
    expect(afterReject.agentProfileId).toBeUndefined();
    expect(afterReject.runId).toBeUndefined();

    const accepted = await send<TaskRouteView>(
      "POST",
      `${baseUrl}/tasks/${task.id}/route`,
      {
        target: "workflow",
        workflowId: workflow.id,
        variables: { branch: "main" },
      }
    );
    expect(accepted.status).toBe(201);
    expect(accepted.body).toMatchObject({
      taskId: task.id,
      target: "workflow",
      status: "routed",
      workflowId: workflow.id,
    });
    expect(typeof accepted.body.runId).toBe("string");
    expect((await readTask(task.id)).workflowId).toBe(workflow.id);
  });

  it("SCENARIO 7 - hides and rejects dummy.echo while the dummy plugin is disabled, then restores it on enable", async () => {
    const pluginPath = encodeURIComponent(DUMMY_PLUGIN);

    const disabled = await send("POST", `${baseUrl}/plugins/${pluginPath}/disable`);
    expect(disabled.status).toBeLessThan(300);

    const hidden = await send<CommandDescriptor[]>("GET", `${baseUrl}/commands`);
    expect(hidden.status).toBe(200);
    expect(hidden.body.find((entry) => entry.id === "dummy.echo")).toBeUndefined();

    const rejected = await send(
      "POST",
      `${baseUrl}/commands/dummy.echo/dispatch`,
      { args: "hi" }
    );
    expect([403, 404]).toContain(rejected.status);

    const enabled = await send("POST", `${baseUrl}/plugins/${pluginPath}/enable`);
    expect(enabled.status).toBeLessThan(300);

    const restored = await send<CommandDescriptor[]>(
      "GET",
      `${baseUrl}/commands`
    );
    expect(
      restored.body.find((entry) => entry.id === "dummy.echo")
    ).toMatchObject({ available: true, enabled: true });
  });
});
