/**
 * @module harness/tests/integration/server/orchestration-lead.test
 * @summary The lead of a team on the real server: `POST /orchestrations`, the
 * team turn listener, the task tools, the phases and the limits.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Service } from "@decaf-ts/core";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { runWithRemoteVisitor } from "../../../src/backend/core/context/device-origin";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { AgenticRunService } from "../../../src/backend/core/agentic/AgenticRunService";
import { AgenticRunError } from "../../../src/backend/core/agentic/errors";
import type { AgentHierarchyService } from "../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { LlmRequest } from "../../../src/backend/core/llm/LlmService";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import type { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import { TaskRoutingService } from "../../../src/backend/core/task/TaskRoutingService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { OrchestrationsController } from "../../../src/backend/server/controllers/orchestrations.controller";
import { TaskController } from "../../../src/backend/server/controllers/tasks.controller";
import { waitFor, removeDir } from "../../unit/core/tools/support";
import {
  bootHarness,
  request,
  seedWorkspaceSkill,
  serverUrl,
  sessionsApi,
} from "./server-support";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });

const root = mkdtempSync(join(tmpdir(), "harness-orchestration-lead-"));
const workspaceRoot = join(root, "workspace-root");
const harnessHome = join(root, "home");
const TOKEN = "orchestration-lead-token";
for (const dir of [workspaceRoot, harnessHome]) mkdirSync(dir, { recursive: true });

process.env.HARNESS__LLM__PROVIDER = "mock";
process.env.HARNESS__GUARD = "auto";
process.env.HARNESS__TOOLS__WORKSPACE_ROOT = workspaceRoot;
process.env.HARNESS__HOME = harnessHome;
process.env.HARNESS__AUTH__TOKEN = TOKEN;
for (const key of Object.keys(process.env)) {
  if (/^PLUGINS__(ENABLED|DISABLED)(__|$)/.test(key)) delete process.env[key];
}

const MEMORY_PLUGIN = "@decaf-ts/harness-memory";

async function rejection(promise: Promise<unknown>): Promise<any> {
  try {
    await promise;
  } catch (error: unknown) {
    return error;
  }
  throw new Error("expected the promise to reject, but it resolved");
}

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .filter(
      (block): block is { text?: string } =>
        Boolean(block) && typeof block === "object"
    )
    .map((block) => block.text ?? "")
    .join("");
}

function systemOf(request: LlmRequest): string {
  const parts: string[] = [];
  if (typeof request.system === "string" && request.system.length > 0) {
    parts.push(request.system);
  }
  for (const message of request.messages ?? []) {
    if (message.role === "system") parts.push(textContent(message.content));
  }
  return parts.join("\n\n");
}

describe("the lead of a team on the real server", () => {
  let server: HarnessServer;
  let baseUrl = "";
  let bus: EventBus;
  let mock: MockLlmService;
  let profiles: AgentProfileService;
  let hierarchies: AgentHierarchyService;
  let sessions: SessionLogService;
  let flow: TaskFlowService;
  let tasks: TaskService;
  let runs: AgenticRunService;
  let tools: ToolRegistry;
  let workspaceId: string;
  let lead: any;
  let worker: any;

  async function call(
    method: string,
    path: string,
    body?: unknown,
    options: { auth?: boolean; headers?: Record<string, string> } = {}
  ) {
    const headers: Record<string, string> = {
      ...(options.auth === false
        ? {}
        : { authorization: `Bearer ${TOKEN}` }),
      ...(options.headers ?? {}),
    };
    if (body !== undefined) headers["content-type"] = "application/json";
    return request(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  }

  async function newProfile(
    name: string,
    extra: Record<string, any> = {}
  ): Promise<any> {
    return profiles.create({
      name,
      description: `${name} description`,
      persona: `${name.toUpperCase()}_PERSONA`,
      provider: "mock",
      model: "mock-model",
      tools: [],
      ...extra,
    });
  }

  async function newTeam(
    name: string,
    options: Record<string, any> = {}
  ): Promise<string> {
    const team = await hierarchies.create({
      name,
      rootAgentId: lead.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: lead.id }],
      ...options,
    });
    return team.id;
  }

  async function openLead(teamId: string, extra: Record<string, any> = {}) {
    const opened = await call("POST", "/orchestrations", {
      workspaceId,
      teamId,
      title: "Lead chat",
      ...extra,
    });
    expect(opened.status, opened.text).toBe(201);
    return opened.body;
  }

  async function firstRequest(
    sessionId: string,
    content = "Divide the work"
  ): Promise<LlmRequest> {
    const captured: LlmRequest[] = [];
    const dispose = bus.register(
      "agent/request",
      "serial",
      (request: LlmRequest) => {
        captured.push(request);
        return undefined;
      }
    );
    try {
      expect(mock.pendingResponses).toBe(0);
      mock.enqueue({ text: "Noted.", finishReason: "stop" });
      const sent = await call(
        "POST",
        `/sessions/${encodeURIComponent(sessionId)}/messages`,
        { content }
      );
      expect(sent.status, sent.text).toBe(201);
      const api = await sessionsApi(server);
      await api.whenIdle(sessionId);
      expect(api.failureOf(sessionId)).toBeUndefined();
      expect(captured.length).toBeGreaterThanOrEqual(1);
      return captured[0];
    } finally {
      dispose();
    }
  }

  beforeAll(async () => {
    seedWorkspaceSkill(
      workspaceRoot,
      "team-skill",
      "# Team skill\nLoad me in the team.",
      "Team skill"
    );
    server = await bootHarness({
      persistence: { adapter: "ram", alias: "orchestration-lead" },
      port: 0,
      host: "127.0.0.1",
      profile: "web",
      patchPath: false,
      pluginRoots: [join(process.cwd(), "node_modules")],
      enabledPlugins: [...DEFAULT_ENABLED_PLUGINS, MEMORY_PLUGIN],
    });
    baseUrl = serverUrl(server);
    bus = Service.get<EventBus>("harness-event-bus");
    const selector = Service.get<LlmSelector>("harness-llm");
    await selector.ensureReady();
    mock = selector.providerService as unknown as MockLlmService;
    profiles = Service.get<AgentProfileService>("harness-agent-profiles");
    hierarchies = Service.get<AgentHierarchyService>("harness-agent-hierarchies");
    sessions = Service.get<SessionLogService>("harness-sessions");
    flow = Service.get<TaskFlowService>("harness-task-flow");
    tasks = Service.get<TaskService>("harness-tasks");
    runs = Service.get<AgenticRunService>("harness-agentic-runs");
    tools = Service.get<ToolRegistry>("harness-tools");
    const workspaceDir = mkdtempSync(join(root, "lead-workspace-"));
    const created = await call("POST", "/workspaces", {
      path: workspaceDir,
      title: "Lead workspace",
    });
    expect(created.status, created.text).toBe(201);
    workspaceId = created.body.workspace?.workspaceId ?? created.body.workspaceId;
    lead = await newProfile("Lead One", { description: "Leads the team" });
    worker = await newProfile("Worker One", { description: "Does the work" });
  });

  afterAll(async () => {
    delete process.env.HARNESS__AUTH__TOKEN;
    await server?.close();
    await removeDir(root);
  });

  it("the route makes an ordinary conversation whose agent is the root", async () => {
    const teamId = await newTeam("Alpha Team");
    const session = await openLead(teamId);
    expect(session.agentProfileId).toBe(lead.id);
    expect(session.workspaceId).toBe(workspaceId);
    expect(session.orchestration).toEqual({ teamId, worktrees: true });
    expect(session.origin).toBeUndefined();
    expect(session.status).toBe("active");
    const listed = await call("GET", "/sessions");
    expect(listed.status, listed.text).toBe(200);
    const found = listed.body.find(
      (entry: any) => entry.sessionId === session.sessionId
    );
    expect(found?.orchestration).toEqual({ teamId, worktrees: true });
  });

  it("the lead gets the task tools, and no subagent or team tool", async () => {
    const teamId = await newTeam("Tools Team");
    const session = await openLead(teamId);
    const request = await firstRequest(session.sessionId);
    const names = (request.tools ?? []).map((tool) => tool.name);
    for (const name of [
      "task_plan",
      "task_list",
      "task_read",
      "task_message",
      "task_cancel",
    ]) {
      expect(names, name).toContain(name);
    }
    expect(
      names.filter((name) =>
        /^(subagent_|team_|agent_delegate_)/.test(name)
      )
    ).toEqual([]);
    const planTool = (request.tools ?? []).find(
      (tool) => tool.name === "task_plan"
    );
    expect(planTool?.description).toContain(
      "Agents under you: worker-one (mock-model): Does the work"
    );
    expect(
      (planTool?.parameters as any)?.properties?.tasks?.items?.properties?.agent?.enum
    ).toEqual(["worker-one"]);
    const system = systemOf(request);
    expect(system).toContain('You lead the team "Tools Team".');
    expect(system).toContain("## Fixed rules of the program");
    expect(system).toContain("- You coordinate.");
    expect(request.agentInstructions).toContain("LEAD ONE_PERSONA");
  });

  it("an ordinary conversation gets none of them", async () => {
    const created = await call("POST", "/sessions", { title: "Plain chat" });
    expect(created.status, created.text).toBe(201);
    const request = await firstRequest(created.body.sessionId);
    const names = (request.tools ?? []).map((tool) => tool.name);
    expect(names.filter((name) => name.startsWith("task_"))).toEqual([]);
  });

  it("a fork of the conversation is not an orchestration, and a rewind is", async () => {
    const teamId = await newTeam("Fork Team");
    const session = await openLead(teamId);
    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({ text: "First answer.", finishReason: "stop" });
    const first = await call(
      "POST",
      `/sessions/${encodeURIComponent(session.sessionId)}/messages`,
      { content: "First message" }
    );
    expect(first.status, first.text).toBe(201);
    const api = await sessionsApi(server);
    await api.whenIdle(session.sessionId);

    const forked = await call(
      "POST",
      `/sessions/${encodeURIComponent(session.sessionId)}/fork`,
      {}
    );
    expect(forked.status, forked.text).toBe(200);
    const forkSession = await sessions.getSession(forked.body.sessionId);
    expect(forkSession.orchestration).toBeUndefined();

    mock.enqueue({ text: "Second answer.", finishReason: "stop" });
    const second = await call(
      "POST",
      `/sessions/${encodeURIComponent(session.sessionId)}/messages`,
      { content: "Second message" }
    );
    expect(second.status, second.text).toBe(201);
    await api.whenIdle(session.sessionId);
    const rewound = await sessions.forkBeforeMessage({
      sourceSessionId: session.sessionId,
      retractedUserMessageId: second.body.messageId,
      title: "Rewound lead",
    });
    expect(rewound.session.orchestration).toEqual({ teamId, worktrees: true });
  });

  it("with the memory plugin on, the lead still gets its tools and its text", async () => {
    const plugins = await call("GET", "/plugins");
    expect(plugins.status, plugins.text).toBe(200);
    expect(
      plugins.body.find((entry: any) => entry.name === MEMORY_PLUGIN)?.enabled
    ).toBe(true);
    const teamId = await newTeam("Memory Team");
    const session = await openLead(teamId);
    const request = await firstRequest(session.sessionId);
    const names = (request.tools ?? []).map((tool) => tool.name);
    expect(names).toContain("task_plan");
    const system = systemOf(request);
    expect(system).toContain('You lead the team "Memory Team".');
    expect(system).toContain("## Fixed rules of the program");
  });

  it("an edited text keeps the fixed rules after it", async () => {
    const saved = await call("PUT", "/agents/settings", {
      leadInstructions: "OVERRIDE_LEAD_WORD",
      workerInstructions: "OVERRIDE_WORKER_WORD",
      reviewerInstructions: "OVERRIDE_REVIEWER_WORD",
    });
    expect(saved.status, saved.text).toBe(200);
    try {
      const teamId = await newTeam("Edited Team");
      const session = await openLead(teamId);
      const request = await firstRequest(session.sessionId);
      const system = systemOf(request);
      expect(system).toContain("OVERRIDE_LEAD_WORD");
      expect(system).not.toContain("You lead the team");
      expect(system.indexOf("OVERRIDE_LEAD_WORD")).toBeGreaterThanOrEqual(0);
      const fixedAt = system.indexOf("## Fixed rules of the program");
      expect(fixedAt).toBeGreaterThan(system.indexOf("OVERRIDE_LEAD_WORD"));
      expect(system.slice(fixedAt)).toContain("- You coordinate.");
    } finally {
      await call("PUT", "/agents/settings", {
        leadInstructions: "",
        workerInstructions: "",
        reviewerInstructions: "",
      });
    }
  });

  it("a skill of a phase is loaded in the conversation of the team, and only there", async () => {
    const skilled = await newProfile("Skilled Lead", { skills: ["own-skill"] });
    const team = await hierarchies.create({
      name: "Skill Team",
      rootAgentId: skilled.id,
      nodes: [{ agentProfileId: worker.id, parentAgentProfileId: skilled.id }],
      phases: { plan: { skills: ["team-skill"] } },
    });
    const session = await openLead(team.id);
    expect(session.agentProfileId).toBe(skilled.id);
    const request = await firstRequest(session.sessionId);
    const names = (request.tools ?? []).map((tool) => tool.name);
    expect(names).toContain("skill");
    const system = systemOf(request);
    expect(system).toContain(
      'Load these skills with the tool "skill" before this part: team-skill.'
    );
    const inTeam = await profiles.skillsForSession(session.sessionId);
    expect(inTeam).toEqual(expect.arrayContaining(["own-skill", "team-skill"]));
    const other = await sessions.createSession({
      title: "Other conversation",
      model: "mock-model",
      agentProfileId: skilled.id,
    });
    const elsewhere = await profiles.skillsForSession(other.sessionId);
    expect(elsewhere).toEqual(["own-skill"]);
    expect(elsewhere).not.toContain("team-skill");
    expect(await flow.skillsOf(session.sessionId)).toContain("team-skill");
    expect(await flow.skillsOf(other.sessionId)).toEqual([]);
  });

  it("a skill that is not installed is left out and said once", async () => {
    const teamId = await newTeam("Ghost Team", {
      phases: {
        plan: { instructions: "Use the ghost skill.", skills: ["ghost-skill"] },
      },
    });
    const session = await openLead(teamId);
    const spy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    try {
      const first = await firstRequest(session.sessionId);
      expect(systemOf(first)).not.toContain("ghost-skill");
      await firstRequest(session.sessionId, "Again");
      const warnings = spy.mock.calls
        .map((args) =>
          args
            .map((arg) => (typeof arg === "string" ? arg : JSON.stringify(arg)))
            .join(" ")
        )
        .filter((line) =>
          line.includes(
            'The skill "ghost-skill" of the team "Ghost Team" is not installed'
          )
        );
      expect(warnings).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });

  it("the same request twice makes one orchestration", async () => {
    const teamId = await newTeam("Twice Team");
    const sessionId = `orchestration-${randomUUID()}`;
    const body = { sessionId, workspaceId, teamId, title: "Twice", worktrees: true };
    const [first, second] = await Promise.all([
      call("POST", "/orchestrations", body),
      call("POST", "/orchestrations", body),
    ]);
    expect(first.status, first.text).toBe(201);
    expect(second.status, second.text).toBe(201);
    expect(first.body.sessionId).toBe(sessionId);
    expect(second.body.sessionId).toBe(sessionId);
    const listed = await call("GET", "/sessions");
    expect(
      listed.body.filter((entry: any) => entry.sessionId === sessionId)
    ).toHaveLength(1);
    const otherTeam = await newTeam("Other Twice Team");
    const conflict = await call("POST", "/orchestrations", {
      sessionId,
      workspaceId,
      teamId: otherTeam,
    });
    expect(conflict.status, conflict.text).toBe(409);
    expect(conflict.text).toContain("This conversation is already in use");
    const plain = await call("POST", "/sessions", { title: "In use" });
    const inUse = await call("POST", "/orchestrations", {
      sessionId: plain.body.sessionId,
      workspaceId,
      teamId,
    });
    expect(inUse.status, inUse.text).toBe(409);
    expect(inUse.text).toContain("This conversation is already in use");
  });

  it("a task with a description of 20,000 characters starts, and a run with no task keeps its limit", async () => {
    const teamId = await newTeam("Big Team");
    const session = await openLead(teamId);
    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Big request", description: "The request" },
        tasks: [
          {
            key: "big",
            title: "Big task",
            description: "d".repeat(20_000),
            agent: "worker-one",
          },
        ],
      }
    );
    const taskId = plan.tasks[0].id;
    await waitFor(
      async () => (await tasks.get(taskId)).runId,
      (runId) => Boolean(runId),
      20_000,
      20
    );
    const started = await tasks.get(taskId);
    expect(started.runId).toBeTruthy();
    const run = await runs.get(started.runId as string);
    expect(run.taskId).toBe(taskId);

    const tooLong = await rejection(
      runs.start({
        rootAgentId: worker.id,
        prompt: "x".repeat(20_001),
      })
    );
    expect(tooLong).toBeInstanceOf(AgenticRunError);
    expect(tooLong.message).toContain("at most 20000");

    const realTask = await tasks.create({
      title: "Task prompt limit",
      status: "in_progress",
      agentProfileId: worker.id,
    });
    mock.enqueue({ text: "All done.\nSTATUS: DONE", finishReason: "stop" });
    const view = await runs.start({
      rootAgentId: worker.id,
      prompt: "x".repeat(20_001),
      taskId: realTask.id,
      wait: true,
    });
    expect(view.status).toBe("done");
  });

  it("a turn of a limited device cannot plan", async () => {
    const teamId = await newTeam("Limited Team");
    const session = await openLead(teamId);
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const results = await runWithRemoteVisitor(limited, () =>
      tools.execute(session.sessionId, [
        {
          id: "call-1",
          name: "task_plan",
          args: {
            main: { title: "Not allowed", description: "No" },
            tasks: [
              {
                key: "a",
                title: "Task",
                description: "D",
                agent: "worker-one",
              },
            ],
          },
        },
      ])
    );
    expect(results[0].isError).toBe(true);
    expect(results[0].content).toBe(
      "A device with limited access cannot divide or change the work of a team."
    );
    const stored = await tasks.list({});
    expect(
      stored.filter((task) => task.sessionId === session.sessionId)
    ).toEqual([]);
  });

  it("every route of the orchestration asks who calls", async () => {
    const teamId = await newTeam("Routes Team");
    const todo = await call("POST", "/tasks", { title: "Route task" });
    expect(todo.status, todo.text).toBe(201);
    const running = await call("POST", "/tasks", {
      title: "Running route task",
      status: "in_progress",
    });
    expect(running.status, running.text).toBe(201);

    const routes: Array<[string, string, unknown?]> = [
      ["GET", "/tasks"],
      ["POST", "/tasks", { title: "x" }],
      ["GET", "/tasks/missing"],
      ["PATCH", "/tasks/missing", { title: "x" }],
      ["POST", "/tasks/missing/decompose", { items: [{ title: "x" }] }],
      ["GET", "/tasks/missing/thread"],
      ["GET", "/tasks/missing/dependencies"],
      ["POST", "/tasks/missing/dependencies", { dependsOnTaskIds: [] }],
      ["GET", "/tasks/missing/route"],
      ["POST", "/tasks/missing/route", { target: "chat" }],
      ["DELETE", "/tasks/missing/route"],
      ["POST", "/tasks/missing/transition", { status: "todo" }],
      ["POST", "/tasks/missing/start"],
      ["POST", "/tasks/missing/cancel"],
      ["POST", "/tasks/missing/retry"],
      ["POST", "/tasks/missing/approve"],
      ["POST", "/tasks/missing/message", { text: "hi" }],
      ["POST", "/orchestrations", { workspaceId, teamId }],
    ];
    for (const [method, path, body] of routes) {
      const response = await call(method, path, body, { auth: false });
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(401);
    }

    const missing: Array<[string, string, unknown?]> = [
      ["GET", "/tasks/missing"],
      ["PATCH", "/tasks/missing", { title: "x" }],
      ["POST", "/tasks/missing/decompose", { items: [{ title: "x" }] }],
      ["GET", "/tasks/missing/thread"],
      ["GET", "/tasks/missing/dependencies"],
      ["POST", "/tasks/missing/dependencies", { dependsOnTaskIds: [] }],
      ["GET", "/tasks/missing/route"],
      ["POST", "/tasks/missing/route", { target: "chat" }],
      ["DELETE", "/tasks/missing/route"],
      ["POST", "/tasks/missing/transition", { status: "todo" }],
      ["POST", "/tasks/missing/start"],
      ["POST", "/tasks/missing/cancel"],
      ["POST", "/tasks/missing/retry"],
      ["POST", "/tasks/missing/approve"],
      ["POST", "/tasks/missing/message", { text: "hi" }],
      ["POST", "/orchestrations", { workspaceId, teamId: "missing-team" }],
      ["POST", "/orchestrations", { workspaceId: "missing-ws", teamId }],
    ];
    for (const [method, path, body] of missing) {
      const response = await call(method, path, body);
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(404);
    }

    const wrongBodies: Array<[string, string, unknown]> = [
      ["POST", "/tasks/missing/message", { text: "" }],
      ["PATCH", `/tasks/${todo.body.id}`, { priority: "bogus" }],
      ["POST", "/orchestrations", {}],
      ["POST", "/orchestrations", { workspaceId, teamId: "" }],
      ["POST", "/orchestrations", { workspaceId, teamId, worktrees: "yes" }],
    ];
    for (const [method, path, body] of wrongBodies) {
      const response = await call(method, path, body);
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(400);
    }

    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      [REMOTE_VISITOR]: limited,
    } as unknown as Record<string, string>;
    const context = new DecafRequestContext({} as any);
    const orchestrationController = new OrchestrationsController(context);
    const taskController = new TaskController(
      context,
      server.app.get(TaskRoutingService)
    );
    const refused: Array<[string, () => Promise<unknown>]> = [
      [
        "POST /orchestrations",
        () => orchestrationController.create({ workspaceId, teamId }, headers),
      ],
      [
        "POST /tasks/:id/start",
        () => taskController.start(todo.body.id, {}, headers),
      ],
      [
        "POST /tasks/:id/cancel",
        () => taskController.cancel(todo.body.id, {}, headers),
      ],
      ["POST /tasks/:id/retry", () => taskController.retry(todo.body.id, headers)],
      [
        "POST /tasks/:id/approve",
        () => taskController.approve(todo.body.id, {}, headers),
      ],
      [
        "POST /tasks/:id/transition",
        () =>
          taskController.transition(
            todo.body.id,
            { status: "in_progress" },
            headers
          ),
      ],
      [
        "PATCH /tasks/:id",
        () =>
          taskController.update(
            todo.body.id,
            { status: "in_progress" },
            headers
          ),
      ],
      [
        "POST /tasks/:id/route",
        () =>
          taskController.route(
            todo.body.id,
            { target: "agent", agentProfileId: "any-agent" },
            headers
          ),
      ],
      [
        "DELETE /tasks/:id/route",
        () => taskController.unroute(running.body.id, headers),
      ],
    ];
    for (const [label, run] of refused) {
      const error = await rejection(Promise.resolve().then(run));
      expect(error?.code, label).toBe(403);
    }
  });
});
