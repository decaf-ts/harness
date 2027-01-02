/**
 * @module harness/tests/integration/server/orchestration-lead.test
 * @summary The lead of a team on the real server: `POST /orchestrations`, the
 * team turn listener, the task tools, the phases and the limits.
 */
import "reflect-metadata";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Repository, Service, type Repo } from "@decaf-ts/core";
import { Session } from "../../../src/shared/session/models";
import { DecafRequestContext } from "@decaf-ts/for-nest";
import {
  REMOTE_VISITOR,
  type RemoteVisitor,
} from "@decaf-ts/harness-plugin-sdk/shared";
import { runWithRemoteVisitor } from "../../../src/backend/core/context/device-origin";
import type { EventBus } from "../../../src/backend/core/events/EventBus";
import type { AgenticRunService } from "../../../src/backend/core/agentic/AgenticRunService";
import { AgenticRunError } from "../../../src/backend/core/agentic/errors";
import { AgentLoopService } from "../../../src/backend/core/agent/AgentLoopService";
import type { AgentHierarchyService } from "../../../src/backend/core/hierarchy/AgentHierarchyService";
import type { LlmSelector } from "../../../src/backend/core/llm/LlmSelector";
import type { LlmRequest } from "../../../src/backend/core/llm/interfaces";
import type { MockLlmService } from "../../../src/backend/core/llm/MockLlmService";
import { SessionAutoArchiveService } from "../../../src/backend/core/session/SessionAutoArchiveService";
import type { SessionLogService } from "../../../src/backend/core/session/SessionLogService";
import type { AgentProfileService } from "../../../src/backend/core/studio/AgentProfileService";
import { TaskFlowService } from "../../../src/backend/core/task/TaskFlowService";
import { TaskRoutingService } from "../../../src/backend/core/task/TaskRoutingService";
import type { TaskService } from "../../../src/backend/core/task/TaskService";
import type { ToolRegistry } from "../../../src/backend/core/tools/ToolRegistry";
import type { WorkspaceRegistry } from "../../../src/backend/core/workspace/WorkspaceRegistry";
import {
  DEVICE_ROUTES,
  assertDeviceRoute,
  deviceMayObserveTopic,
} from "../../../src/shared/remote/device-routes";
import { BOARD_UPDATES, CONNECTION_TYPE, updateTopic } from "../../../src/shared/updates";
import { ConnectionAdapter } from "../../../plugins/core/src/ui/connection/ConnectionAdapter";
import { DEFAULT_ENABLED_PLUGINS } from "../../../src/backend/core/config";
import type { HarnessServer } from "../../../src/backend/server/bootstrap";
import { OrchestrationsController } from "../../../src/backend/server/controllers/orchestrations.controller";
import { TaskController } from "../../../src/backend/server/controllers/tasks.controller";
import type { RewindService } from "../../../plugins/rewind/src/backend/services/RewindService";
import { waitFor, removeDir } from "../../unit/core/tools/support";
import { gitCommand } from "./git-server-support";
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

  async function gitRepoWorkspace(name: string): Promise<{
    dir: string;
    workspaceId: string;
  }> {
    const dir = mkdtempSync(join(root, `${name}-`));
    writeFileSync(join(dir, "README.md"), "hello\n", "utf8");
    gitCommand(dir, "init", "-q", "-b", "main");
    gitCommand(dir, "config", "user.name", "Test User");
    gitCommand(dir, "config", "user.email", "test@example.com");
    gitCommand(dir, "add", ".");
    gitCommand(dir, "commit", "-q", "-m", "initial");
    const created = await call("POST", "/workspaces", {
      path: dir,
      title: name,
    });
    expect(created.status, created.text).toBe(201);
    return {
      dir,
      workspaceId:
        created.body.workspace?.workspaceId ?? created.body.workspaceId,
    };
  }

  async function codeTaskWithReviewer(
    name: string,
    workspaceId: string
  ): Promise<{ task: any; worker: any; reviewer: any }> {
    const worker = await newProfile(`Worker ${name}`, {
      description: "Does the work",
    });
    const reviewer = await newProfile(`Reviewer ${name}`, {
      description: "Reviews the work",
    });
    const team = await hierarchies.create({
      name: `Review team ${name}`,
      rootAgentId: lead.id,
      reviewerAgentId: reviewer.id,
      nodes: [
        { agentProfileId: worker.id, parentAgentProfileId: lead.id },
      ],
    });
    const created = await tasks.create({
      title: `${name} task`,
      description: "Do the work",
      status: "todo",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
    });
    await tasks.settle(created.id, { teamId: team.id, worktrees: true });
    return { task: await tasks.get(created.id), worker, reviewer };
  }

  function userText(payload: LlmRequest): string {
    return [...(payload.messages ?? [])]
      .filter((message) => message.role === "user")
      .map((message) => textContent(message.content))
      .join("\n");
  }

  function hasToolResult(messages: LlmRequest["messages"]): boolean {
    return (messages ?? []).some((message) => message.role === "tool");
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
      enabledPlugins: [
        ...DEFAULT_ENABLED_PLUGINS,
        MEMORY_PLUGIN,
        "@decaf-ts/harness-rewind",
      ],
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
      "task_stop",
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

  it("the lead has task_stop, an agent with nobody under it has not", async () => {
    const teamId = await newTeam("Stop Team");
    const task = await tasks.create({
      title: "Agent task",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
    });
    const agentSession = await sessions.createSession({
      title: "Agent chat",
      model: "mock-model",
      workspaceId,
      agentProfileId: worker.id,
      taskId: task.id,
    });
    await tasks.settle(task.id, {
      sessionId: agentSession.sessionId,
      teamId,
    });
    const request = await firstRequest(agentSession.sessionId, "Do the work");
    const names = (request.tools ?? []).map((tool) => tool.name);
    expect(names).toContain("task_message");
    expect(names).toContain("task_cancel");
    expect(names).not.toContain("task_stop");
    expect(names).not.toContain("task_plan");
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

  it("a turn of a limited device cannot ask a question", async () => {
    const teamId = await newTeam("Limited Ask Team");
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
          name: "task_ask",
          args: { question: "Which mode?", options: [{ label: "A" }] },
        },
      ])
    );
    expect(results[0].isError).toBe(true);
    expect(results[0].content).toBe(
      "A device with limited access cannot divide or change the work of a team."
    );
  });

  it("the statuses of evidence, request-changes, review and the paged thread", async () => {
    const created = await call("POST", "/tasks", {
      title: "Status task",
      status: "todo",
      kind: "work",
    });
    expect(created.status, created.text).toBe(201);
    const id = created.body.id;
    await tasks.say({
      taskId: id,
      kind: "message",
      author: "person",
      text: "one",
    });
    await tasks.say({
      taskId: id,
      kind: "message",
      author: "person",
      text: "two",
    });
    const evidence = await call("GET", `/tasks/${id}/evidence`);
    expect(evidence.status, evidence.text).toBe(200);
    expect(evidence.body.checks).toEqual([]);
    expect(evidence.body.verdicts).toEqual([]);
    const page = await call("GET", `/tasks/${id}/thread?limit=1`);
    expect(page.status, page.text).toBe(200);
    expect(page.body.rows).toHaveLength(1);
    expect(page.body.more).toBe(true);
    const older = await call(
      "GET",
      `/tasks/${id}/thread?limit=1&before=${encodeURIComponent(page.body.rows[0].id)}`
    );
    expect(older.status, older.text).toBe(200);
    expect(older.body.rows).toHaveLength(1);
    expect(older.body.more).toBe(false);
    const badBefore = await call("GET", `/tasks/${id}/thread?before=missing`);
    expect(badBefore.status, badBefore.text).toBe(400);
    const badLimit = await call("GET", `/tasks/${id}/thread?limit=0`);
    expect(badLimit.status, badLimit.text).toBe(400);
    const refusedChange = await call(
      "POST",
      `/tasks/${id}/request-changes`,
      { text: "please" }
    );
    expect(refusedChange.status, refusedChange.text).toBe(409);
    const refusedReview = await call("POST", `/tasks/${id}/review`);
    expect(refusedReview.status, refusedReview.text).toBe(409);
    const code = await tasks.create({
      title: "Code in review",
      status: "in_review",
      kind: "code",
      workspaceId,
      agentProfileId: worker.id,
    });
    const noReviewer = await call("POST", `/tasks/${code.id}/review`);
    expect(noReviewer.status, noReviewer.text).toBe(409);
    expect(noReviewer.text).toContain("This task has no reviewer");

    const questionRow = await tasks.say({
      id: `question-${randomUUID()}`,
      taskId: id,
      kind: "question",
      author: "agent",
      text: "Which one?",
      question: { to: "person", options: [{ label: "A" }, { label: "B" }] },
    });
    const badAnswer = await call(
      "POST",
      `/tasks/${id}/questions/${questionRow.id}/answer`,
      {}
    );
    expect(badAnswer.status, badAnswer.text).toBe(400);
    const missingAnswer = await call(
      "POST",
      `/tasks/${id}/questions/missing-row/answer`,
      { text: "A" }
    );
    expect(missingAnswer.status, missingAnswer.text).toBe(404);
    const answered = await call(
      "POST",
      `/tasks/${id}/questions/${questionRow.id}/answer`,
      { option: "A" }
    );
    expect(answered.status, answered.text).toBe(201);
    expect(answered.body).toEqual({ answered: true });
    const answeredAgain = await call(
      "POST",
      `/tasks/${id}/questions/${questionRow.id}/answer`,
      { text: "B" }
    );
    expect(answeredAgain.status, answeredAgain.text).toBe(409);

    const context = new DecafRequestContext({} as any);
    const taskController = new TaskController(
      context,
      server.app.get(TaskRoutingService)
    );
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    const headers = {
      [REMOTE_VISITOR]: limited,
    } as unknown as Record<string, string>;
    // A limited device reads the evidence and the thread; the two actions are refused.
    expect(
      DEVICE_ROUTES.some(
        (rule) =>
          rule.method === "GET" && rule.path === "/tasks/:id/evidence"
      )
    ).toBe(true);
    expect(
      DEVICE_ROUTES.some(
        (rule) => rule.method === "GET" && rule.path === "/tasks/:id/thread"
      )
    ).toBe(true);
    expect(
      DEVICE_ROUTES.some(
        (rule) => rule.method === "POST" && rule.path === "/tasks/:id/review"
      )
    ).toBe(false);
    expect(
      DEVICE_ROUTES.some(
        (rule) =>
          rule.method === "POST" &&
          rule.path === "/tasks/:id/questions/:messageId/answer"
      )
    ).toBe(true);
    expect(
      DEVICE_ROUTES.some(
        (rule) =>
          rule.method === "POST" && rule.path === "/tasks/:id/request-changes"
      )
    ).toBe(false);
    const refusedChanges = await rejection(
      Promise.resolve().then(() =>
        taskController.requestChanges(id, { text: "x" }, headers)
      )
    );
    expect(refusedChanges?.code).toBe(403);
    const refusedAgain = await rejection(
      Promise.resolve().then(() => taskController.review(id, headers))
    );
    expect(refusedAgain?.code).toBe(403);
  });

  it("a message of 20,000 characters asked as a change reaches the agent", async () => {
    const task = await tasks.create({
      title: "Change please",
      description: "Do the thing",
      status: "todo",
      kind: "work",
      agentProfileId: worker.id,
    });
    const requests: LlmRequest[] = [];
    expect(mock.pendingResponses).toBe(0);
    const dispose = bus.register(
      "agent/request",
      "serial",
      (payload: LlmRequest) => {
        const text = userText(payload);
        requests.push(payload);
        if (text.includes("The person asks for changes:")) {
          mock.enqueue({ text: "Fixed.\nSTATUS: DONE", finishReason: "stop" });
        } else {
          mock.enqueue({
            text: "I need more.\nSTATUS: BLOCKED - need more",
            finishReason: "stop",
          });
        }
        return undefined;
      }
    );
    try {
      await flow.start(task.id, { by: "person" });
      await waitFor(
        async () => await tasks.get(task.id),
        (stored) => stored.status === "blocked" && !stored.holder,
        30_000,
        30
      );
      const text = "c".repeat(20_000);
      const response = await call(
        "POST",
        `/tasks/${task.id}/request-changes`,
        { text }
      );
      expect(response.status, response.text).toBe(201);
      await waitFor(
        async () => await tasks.get(task.id),
        (stored) => stored.status === "in_review",
        30_000,
        30
      );
      const sent = requests.some(
        (request) =>
          userText(request).includes("The person asks for changes:") &&
          userText(request).includes(text)
      );
      expect(sent).toBe(true);
    } finally {
      dispose();
    }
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
      ["GET", "/tasks/missing/evidence"],
      ["GET", "/tasks/missing/pull-request"],
      ["POST", "/tasks/missing/pull-request/check"],
      ["POST", "/tasks/missing/pull-request/send", { ids: ["x"] }],
      ["POST", "/tasks/missing/pull-request/finish"],
      ["GET", "/tasks/missing/dependencies"],
      ["POST", "/tasks/missing/dependencies", { dependsOnTaskIds: [] }],
      ["GET", "/tasks/missing/route"],
      ["POST", "/tasks/missing/route", { target: "chat" }],
      ["DELETE", "/tasks/missing/route"],
      ["GET", "/tasks/missing/parents"],
      ["POST", "/tasks/missing/parent", { parentId: null, revision: 0 }],
      ["POST", "/tasks/missing/transition", { status: "todo" }],
      ["DELETE", "/tasks/missing/folder"],
      ["POST", "/tasks/missing/start"],
      ["POST", "/tasks/missing/cancel"],
      ["POST", "/tasks/missing/retry"],
      ["POST", "/tasks/missing/approve"],
      ["POST", "/tasks/missing/request-changes", { text: "x" }],
      ["POST", "/tasks/missing/review"],
      ["POST", "/tasks/missing/questions/missing-row/answer", { text: "x" }],
      ["POST", "/tasks/missing/stop", { reason: "x" }],
      ["POST", "/tasks/missing/message", { text: "hi" }],
      ["POST", "/tasks/missing/plan/preview", { tasks: [] }],
      ["POST", "/tasks/missing/plan/apply", { tasks: [], token: "x" }],
      ["POST", "/hierarchies/missing/copy", {}],
      ["POST", "/orchestrations", { workspaceId, teamId }],
      ["GET", "/board/usage?sessionId=missing"],
      ["GET", `/orchestrations?workspaceId=${workspaceId}`],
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
      ["GET", "/tasks/missing/evidence"],
      ["GET", "/tasks/missing/pull-request"],
      ["POST", "/tasks/missing/pull-request/check"],
      ["POST", "/tasks/missing/pull-request/send", { ids: ["x"] }],
      ["POST", "/tasks/missing/pull-request/finish"],
      ["GET", "/tasks/missing/dependencies"],
      ["POST", "/tasks/missing/dependencies", { dependsOnTaskIds: [] }],
      ["GET", "/tasks/missing/route"],
      ["POST", "/tasks/missing/route", { target: "chat" }],
      ["DELETE", "/tasks/missing/route"],
      ["GET", "/tasks/missing/parents"],
      ["POST", "/tasks/missing/parent", { parentId: null, revision: 0 }],
      ["POST", "/tasks/missing/transition", { status: "todo" }],
      ["DELETE", "/tasks/missing/folder"],
      ["POST", "/tasks/missing/start"],
      ["POST", "/tasks/missing/cancel"],
      ["POST", "/tasks/missing/retry"],
      ["POST", "/tasks/missing/approve"],
      ["POST", "/tasks/missing/request-changes", { text: "x" }],
      ["POST", "/tasks/missing/review"],
      ["POST", "/tasks/missing/questions/missing-row/answer", { text: "x" }],
      ["POST", "/tasks/missing/stop", { reason: "x" }],
      ["POST", "/tasks/missing/message", { text: "hi" }],
      ["POST", "/tasks/missing/plan/preview", { tasks: [] }],
      ["POST", "/tasks/missing/plan/apply", { tasks: [], token: "x" }],
      ["POST", "/hierarchies/missing/copy", {}],
      ["POST", "/orchestrations", { workspaceId, teamId: "missing-team" }],
      ["POST", "/orchestrations", { workspaceId: "missing-ws", teamId }],
    ];
    for (const [method, path, body] of missing) {
      const response = await call(method, path, body);
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(404);
    }

    const wrongBodies: Array<[string, string, unknown]> = [
      ["POST", "/tasks/missing/message", { text: "" }],
      ["POST", `/tasks/${todo.body.id}/questions/missing-row/answer`, {}],
      ["POST", "/tasks/missing/request-changes", { text: "" }],
      ["POST", "/tasks/missing/request-changes", { text: "x".repeat(20_001) }],
      ["POST", `/tasks/${todo.body.id}/pull-request/send`, { ids: [] }],
      ["POST", `/tasks/${todo.body.id}/pull-request/send`, { ids: "x" }],
      ["GET", "/tasks/missing/thread?limit=0"],
      ["GET", "/tasks/missing/thread?limit=500"],
      ["POST", `/tasks/${todo.body.id}/plan/preview`, {}],
      ["POST", `/tasks/${todo.body.id}/plan/preview`, { tasks: [] }],
      ["POST", `/tasks/${todo.body.id}/plan/preview`, { tasks: [{ title: 5 }] }],
      ["POST", `/tasks/${todo.body.id}/plan/apply`, { tasks: [] }],
      ["POST", `/tasks/${todo.body.id}/parent`, { parentId: 5, revision: 0 }],
      ["POST", `/tasks/${todo.body.id}/parent`, { parentId: null, revision: -1 }],
      ["POST", `/tasks/${todo.body.id}/parent`, {}],
      ["PATCH", `/tasks/${todo.body.id}`, { priority: "bogus" }],
      ["POST", "/orchestrations", {}],
      ["POST", "/orchestrations", { workspaceId, teamId: "" }],
      ["POST", "/orchestrations", { workspaceId, teamId, worktrees: "yes" }],
      ["GET", "/board/usage"],
      ["GET", "/board/usage?sessionId="],
      ["GET", "/orchestrations"],
      ["GET", "/orchestrations?workspaceId="],
      ["GET", `/orchestrations?workspaceId=${workspaceId}&limit=0`],
      ["GET", `/orchestrations?workspaceId=${workspaceId}&limit=101`],
      ["GET", `/orchestrations?workspaceId=${workspaceId}&page=0`],
      ["GET", `/orchestrations?workspaceId=${workspaceId}&page=1.5`],
    ];
    for (const [method, path, body] of wrongBodies) {
      const response = await call(method, path, body);
      expect(response.status, `${method} ${path}: ${response.text}`).toBe(400);
    }
    expect(
      DEVICE_ROUTES.some(
        (rule) => rule.method === "GET" && rule.path === "/board/usage"
      )
    ).toBe(true);
    expect(
      DEVICE_ROUTES.some(
        (rule) => rule.method === "GET" && rule.path === "/orchestrations"
      )
    ).toBe(true);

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
        "POST /tasks/:id/stop",
        () => taskController.stop(todo.body.id, { reason: "x" }, headers),
      ],
      [
        "POST /tasks/:id/approve",
        () => taskController.approve(todo.body.id, {}, headers),
      ],
      [
        "POST /tasks/:id/request-changes",
        () =>
          taskController.requestChanges(
            todo.body.id,
            { text: "x" },
            headers
          ),
      ],
      [
        "POST /tasks/:id/review",
        () => taskController.review(todo.body.id, headers),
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
        "PATCH /tasks/:id afterMerge",
        () =>
          taskController.update(
            todo.body.id,
            { afterMerge: "keep" },
            headers
          ),
      ],
      [
        "DELETE /tasks/:id/folder",
        () => taskController.removeFolder(todo.body.id, headers),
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
      [
        "GET /tasks/:id/parents",
        () => taskController.parents(todo.body.id, headers),
      ],
      [
        "POST /tasks/:id/parent",
        () =>
          taskController.moveUnder(
            todo.body.id,
            { parentId: null, revision: 0 },
            headers
          ),
      ],
      [
        "POST /tasks/:id/plan/preview",
        () => taskController.previewPlan(todo.body.id, { tasks: [] }, headers),
      ],
      [
        "POST /tasks/:id/plan/apply",
        () => taskController.applyPlan(todo.body.id, { tasks: [], token: "x" }, headers),
      ],
      [
        "POST /tasks/:id/pull-request/check",
        () => taskController.checkPullRequest(todo.body.id, headers),
      ],
      [
        "POST /tasks/:id/pull-request/send",
        () =>
          taskController.sendPullRequest(
            todo.body.id,
            { ids: ["x"] },
            headers
          ),
      ],
      [
        "POST /tasks/:id/pull-request/finish",
        () => taskController.finishPullRequest(todo.body.id, headers),
      ],
    ];
    for (const [label, run] of refused) {
      const error = await rejection(Promise.resolve().then(run));
      expect(error?.code, label).toBe(403);
    }
    expect(
      DEVICE_ROUTES.some(
        (rule) =>
          rule.method === "GET" && rule.path === "/tasks/:id/pull-request"
      )
    ).toBe(true);
    expect(
      deviceMayObserveTopic(limited, updateTopic(BOARD_UPDATES, "all"))
    ).toBe(true);
    expect(() =>
      assertDeviceRoute(limited, "GET", "/tasks/any-id/pull-request")
    ).not.toThrow();
    for (const [method, path] of [
      ["POST", "/tasks/any-id/pull-request/check"],
      ["POST", "/tasks/any-id/pull-request/send"],
      ["POST", "/tasks/any-id/pull-request/finish"],
    ] as const) {
      expect(() => assertDeviceRoute(limited, method, path)).toThrow();
    }
    const followed = await tasks.create({
      title: "Follow the pull request",
      status: "in_review",
      kind: "work",
    });
    await tasks.settle(followed.id, {
      pullRequest: {
        host: "github.com",
        repository: "o/r",
        number: 42,
        url: "https://github.com/o/r/pull/42",
      },
    });
    const reading = await flow.pullRequestView(followed.id);
    expect(reading).toMatchObject({
      host: "github.com",
      repository: "o/r",
      number: 42,
      unsentTotal: 0,
    });
    const readRoute = await call("GET", `/tasks/${followed.id}/pull-request`);
    expect(readRoute.status, readRoute.text).toBe(200);
    expect(readRoute.body.number).toBe(42);
  });

  it("GET /graph gives the cost of a task and of its branch", async () => {
    const cost = Service.get<any>("harness-cost");
    cost.registerPrice("mock", "mock-model", {
      inputPerMillion: 1_000_000,
      outputPerMillion: 0,
      currency: "USD",
    });
    const parent = await tasks.create({
      title: "Cost parent",
      status: "in_progress",
      agentProfileId: lead.id,
      workspaceId,
    });
    const child = await tasks.create({
      title: "Cost child",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
      parentId: parent.id,
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: parent.id,
      usage: { inputTokens: 2, outputTokens: 1 },
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: child.id,
      usage: { inputTokens: 3, outputTokens: 1 },
    });
    const graph = await call(
      "GET",
      `/graph?rootId=${encodeURIComponent(parent.id)}`
    );
    expect(graph.status, graph.text).toBe(200);
    const parentNode = graph.body.nodes.find(
      (node: any) => node.id === parent.id
    );
    const childNode = graph.body.nodes.find(
      (node: any) => node.id === child.id
    );
    expect(parentNode.cost.inputTokens).toBe(2);
    expect(parentNode.cost.cost).toBe(2);
    expect(childNode.cost.inputTokens).toBe(3);
    expect(childNode.cost.cost).toBe(3);
    expect(parentNode.treeCost.cost).toBe(5);
    expect(childNode.treeCost.cost).toBe(3);
    expect(graph.body.critical).toEqual([]);
    const bare = await tasks.create({
      title: "No call task",
      status: "todo",
      workspaceId,
    });
    const bareGraph = await call(
      "GET",
      `/graph?rootId=${encodeURIComponent(bare.id)}`
    );
    expect(bareGraph.body.nodes[0].cost).toBeUndefined();
    expect(bareGraph.body.nodes[0].treeCost).toBeUndefined();
  });

  it("GET /graph gives the projection of each branch and of the whole", async () => {
    const cost = Service.get<any>("harness-cost");
    cost.registerPrice("mock", "mock-model", {
      inputPerMillion: 1_000_000,
      outputPerMillion: 0,
      currency: "USD",
    });
    const costLead = await newProfile("Cost Lead", { description: "Leads the cost" });
    const costWorker = await newProfile("Cost Worker", { description: "Works the cost" });
    const done = await tasks.create({
      title: "Done before",
      status: "done",
      agentProfileId: costWorker.id,
      workspaceId,
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: done.id,
      usage: { inputTokens: 10, outputTokens: 0 },
    });
    const parent = await tasks.create({
      title: "Projection parent",
      status: "in_progress",
      agentProfileId: costLead.id,
      workspaceId,
    });
    const child = await tasks.create({
      title: "Projection child",
      status: "todo",
      agentProfileId: costWorker.id,
      workspaceId,
      parentId: parent.id,
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: parent.id,
      usage: { inputTokens: 2, outputTokens: 0 },
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: child.id,
      usage: { inputTokens: 3, outputTokens: 0 },
    });
    const graph = await call(
      "GET",
      `/graph?rootId=${encodeURIComponent(parent.id)}`
    );
    expect(graph.status, graph.text).toBe(200);
    const parentNode = graph.body.nodes.find(
      (node: any) => node.id === parent.id
    );
    const childNode = graph.body.nodes.find(
      (node: any) => node.id === child.id
    );
    expect(parentNode.projection).toMatchObject({
      known: true,
      spent: 5,
      left: 7,
      currency: "USD",
      counted: 1,
      uncounted: 1,
    });
    expect(childNode.projection).toMatchObject({
      known: true,
      spent: 3,
      left: 7,
      currency: "USD",
      counted: 1,
      uncounted: 0,
    });
    expect(graph.body.projection).toMatchObject({
      known: true,
      spent: 5,
      left: 7,
      currency: "USD",
      counted: 1,
      uncounted: 1,
    });
    const moved = await tasks.create({
      title: "Movable card",
      status: "todo",
      workspaceId,
    });
    const movableGraph = await call(
      "GET",
      `/graph?rootId=${encodeURIComponent(moved.id)}`
    );
    expect(movableGraph.status, movableGraph.text).toBe(200);
    const movedNode = movableGraph.body.nodes.find(
      (node: any) => node.id === moved.id
    );
    expect(movedNode.movable).toBe(true);
    expect(typeof movedNode.revision).toBe("number");
    expect(movedNode.projection).toMatchObject({
      known: false,
      spent: 0,
      counted: 0,
      uncounted: 1,
    });
  });

  it("a full turn: plan, two agents work, one wake, and the main task waits for the person", async () => {
    const teamId = await newTeam("Full Turn Team");
    const session = await openLead(teamId);
    expect(mock.pendingResponses).toBe(0);
    let leadRequests = 0;
    const dispose = bus.register(
      "agent/request",
      "serial",
      (request: LlmRequest) => {
        if (request.sessionId === session.sessionId) leadRequests += 1;
        return undefined;
      }
    );
    try {
      mock.enqueue({
        toolCalls: [
          {
            id: "call-plan",
            name: "task_plan",
            arguments: JSON.stringify({
              main: { title: "Ship it", description: "Ship the feature" },
              tasks: [
                {
                  key: "a",
                  title: "First half",
                  description: "Do the first half",
                  agent: "worker-one",
                },
                {
                  key: "b",
                  title: "Second half",
                  description: "Do the second half",
                  agent: "worker-one",
                },
              ],
            }),
          },
        ],
        finishReason: "tool-calls",
      });
      for (let index = 0; index < 4; index += 1) {
        mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
      }
      const sent = await call(
        "POST",
        `/sessions/${encodeURIComponent(session.sessionId)}/messages`,
        { content: "Ship the feature" }
      );
      expect(sent.status, sent.text).toBe(201);
      const settled = await waitFor(
        async () => ({
          main: (await tasks.list({})).find(
            (task) =>
              !task.parentId &&
              task.sessionId === session.sessionId &&
              task.status !== "cancelled"
          ),
          pending: mock.pendingResponses,
        }),
        (value) =>
          value.main?.status === "in_review" &&
          value.main?.waiting?.on === "person" &&
          value.pending === 0,
        60_000,
        50
      );
      expect(settled.main?.waiting).toEqual({
        on: "person",
        who: "person",
        why: "Ready for approval",
      });
      expect(leadRequests).toBe(3);
      const subtasks = (await tasks.list({})).filter(
        (task) => task.parentId === settled.main?.id
      );
      expect(subtasks.map((task) => task.status)).toEqual(["done", "done"]);
      const api = await sessionsApi(server);
      await api.whenIdle(session.sessionId);
      expect(api.failureOf(session.sessionId)).toBeUndefined();
    } finally {
      dispose();
    }
  });

  it("deleting the conversation cancels its open tasks and keeps the cards", async () => {
    const allowed = await call("PUT", "/workspace-settings", {
      deleteConversations: true,
    });
    expect(allowed.status, allowed.text).toBe(200);
    const teamId = await newTeam("Delete Team");
    const session = await openLead(teamId);
    const main = await tasks.create({
      title: "Open main",
      status: "in_progress",
      agentProfileId: lead.id,
      workspaceId,
    });
    await tasks.settle(main.id, { sessionId: session.sessionId, teamId });
    const child = await tasks.create({
      title: "Open child",
      status: "todo",
      agentProfileId: worker.id,
      workspaceId,
      parentId: main.id,
    });
    await tasks.settle(child.id, {
      requesterSessionId: session.sessionId,
      teamId,
    });
    const card = await tasks.say({
      taskId: main.id,
      kind: "message",
      author: "person",
      text: "Keep this line on the card",
    });
    const deleted = await call(
      "DELETE",
      `/sessions/${encodeURIComponent(session.sessionId)}`
    );
    expect(deleted.status, deleted.text).toBe(200);
    const cancelled = await waitFor(
      async () => ({
        main: await tasks.get(main.id),
        child: await tasks.get(child.id),
      }),
      (value) =>
        value.main.status === "cancelled" &&
        value.child.status === "cancelled",
      15_000,
      25
    );
    expect(cancelled.main.status).toBe("cancelled");
    expect(cancelled.child.status).toBe("cancelled");
    const thread = await tasks.wholeThread(main.id);
    expect(thread.some((row) => row.id === card.id)).toBe(true);
  });

  it("archiving the lead leaves the agents of its tasks at work", async () => {
    const teamId = await newTeam("Archive Team");
    const session = await openLead(teamId);
    const task = await tasks.create({
      title: "Working task",
      status: "in_progress",
      agentProfileId: worker.id,
      workspaceId,
    });
    const workerSession = await sessions.createSession({
      sessionId: `agentic-${randomUUID()}`,
      title: "Worker run",
      model: "mock-model",
      agentProfileId: worker.id,
      parentSessionId: session.sessionId,
      origin: "agentic",
      taskId: task.id,
      workspaceId,
    });
    await tasks.settle(task.id, {
      sessionId: workerSession.sessionId,
      requesterSessionId: session.sessionId,
      teamId,
    });
    const release = sessions.beginTurn(
      workerSession.sessionId,
      new AbortController(),
      "worker-turn"
    );
    try {
      const registry = Service.get<WorkspaceRegistry>(
        "harness-workspace-registry"
      );
      const archived = await registry.archiveSession(session.sessionId);
      expect(archived.archivedSessionIds).toContain(session.sessionId);
      expect(sessions.isTurnRunning(workerSession.sessionId)).toBe(true);
      expect((await tasks.get(task.id)).status).toBe("in_progress");
      const stepped = await bus.dispatch<Record<string, unknown>>(
        "agent/pre-step",
        {
          sessionId: workerSession.sessionId,
          assembly: {
            sections: [],
            tools: [],
            contexts: [],
            variables: {},
          },
          request: {},
        }
      );
      expect(stepped).not.toEqual({ kind: "reject" });
    } finally {
      release();
    }
  });

  it("an old conversation with open tasks is not archived by itself", async () => {
    const saved = await call("PUT", "/workspace-settings", {
      autoArchive: true,
    });
    expect(saved.status, saved.text).toBe(200);
    const auto = Service.get<SessionAutoArchiveService>(
      "harness-session-auto-archive"
    );
    const teamId = await newTeam("Old Team");
    const session = await openLead(teamId);
    const task = await tasks.create({
      title: "Open task keeps it",
      status: "in_progress",
      agentProfileId: worker.id,
      workspaceId,
    });
    await tasks.settle(task.id, { sessionId: session.sessionId, teamId });
    const ahead = Date.now() + 40 * 86_400_000;
    const first = await auto.archiveOld(ahead);
    expect(first).not.toContain(session.sessionId);
    await tasks.transition(task.id, "in_review");
    await tasks.transition(task.id, "done");
    const second = await auto.archiveOld(ahead);
    expect(second).toContain(session.sessionId);
  });

  it("a rewound lead is woken by the tasks at work", async () => {
    const teamId = await newTeam("Rewind Team");
    const session = await openLead(teamId);
    const api = await sessionsApi(server);
    mock.enqueue({ text: "First answer.", finishReason: "stop" });
    const sent = await call(
      "POST",
      `/sessions/${encodeURIComponent(session.sessionId)}/messages`,
      { content: "First message" }
    );
    expect(sent.status, sent.text).toBe(201);
    await api.whenIdle(session.sessionId);
    expect(api.failureOf(session.sessionId)).toBeUndefined();
    await sessions.append(session.sessionId, "turn/start", {
      turnId: "rewind-open-turn",
      agentId: lead.id,
      sessionId: session.sessionId,
      model: "mock-model",
      inputId: "rewind-user-2",
    });
    await sessions.append(session.sessionId, "user/message", {
      id: "rewind-user-2",
      role: "user",
      content: "Retracted message",
    });
    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({
      text: "Done.\nSTATUS: DONE",
      finishReason: "stop",
      delayMs: 1500,
    });
    mock.enqueue({ text: "Noted.", finishReason: "stop" });
    const plan = await flow.plan(
      { sessionId: session.sessionId },
      {
        main: { title: "Rewind main", description: "Do the work" },
        tasks: [
          {
            key: "a",
            title: "Worker at work",
            description: "In progress",
            agent: "worker-one",
          },
        ],
      }
    );
    const taskId = plan.tasks[0].id;
    await waitFor(
      async () => tasks.get(taskId),
      (task) => Boolean(task.runId),
      10_000,
      25
    );
    const rewind = Service.get<RewindService>("harness-rewind");
    const rewound = await rewind.rewind(session.sessionId, {
      retractedUserMessageId: "rewind-user-2",
    });
    expect(rewound.newSessionId).toBeTruthy();
    const child = await sessions.getSession(rewound.newSessionId);
    expect(child.orchestration).toEqual({ teamId, worktrees: true });
    const settled = await waitFor(
      async () => ({
        main: await tasks.get(plan.main.id),
        history: await sessions.history(rewound.newSessionId),
        pending: mock.pendingResponses,
      }),
      (value) =>
        value.main.status === "in_review" && value.pending === 0,
      30_000,
      50
    );
    expect(settled.main.sessionId).toBe(rewound.newSessionId);
    expect(
      settled.history.some(
        (event) =>
          event.type === "user/message" &&
          event.payload?.source?.kind === "task"
      )
    ).toBe(true);
  });

  it("a wake after a turn of a limited device may plan", async () => {
    const teamId = await newTeam("Limited Wake Team", {
      approveSubtasks: "person",
    });
    const session = await openLead(teamId);
    const main = await tasks.create({
      title: "Device main",
      status: "in_progress",
      agentProfileId: lead.id,
      workspaceId,
    });
    await tasks.settle(main.id, { sessionId: session.sessionId, teamId });
    const due = await tasks.create({
      title: "Due task",
      status: "in_review",
      agentProfileId: worker.id,
      workspaceId,
      parentId: main.id,
    });
    await tasks.settle(due.id, {
      requesterSessionId: session.sessionId,
      teamId,
      status: "done",
      notice: "due",
    });
    expect(mock.pendingResponses).toBe(0);
    mock.enqueue({ text: "Working on it.", finishReason: "stop" });
    mock.enqueue({
      toolCalls: [
        {
          id: "call-device-plan",
          name: "task_plan",
          arguments: JSON.stringify({
            tasks: [
              {
                key: "a",
                title: "After device",
                description: "Planned after a limited turn",
                agent: "worker-one",
              },
            ],
          }),
        },
      ],
      finishReason: "tool-calls",
    });
    mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
    mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
    const agentLoop = Service.get<AgentLoopService>("harness-agents");
    const limited: RemoteVisitor = {
      id: "device-1",
      label: "Phone",
      terminal: false,
      access: "limited",
    };
    await runWithRemoteVisitor(limited, () =>
      agentLoop.runTurn(session.sessionId, "Check the team")
    );
    const created = await waitFor(
      async () => ({
        tasks: await tasks.list({}),
        pending: mock.pendingResponses,
      }),
      (value) =>
        value.tasks.some((task) => task.title === "After device") &&
        value.pending === 0,
      30_000,
      50
    );
    const planned = created.tasks.find(
      (task) => task.title === "After device"
    );
    expect(planned?.requesterSessionId).toBe(session.sessionId);
    expect(planned?.parentId).toBe(main.id);
  });

  it("a change of 60 KiB and a report of 100,000 characters reach the reviewer", async () => {
    const { dir, workspaceId: repoId } = await gitRepoWorkspace("big-review");
    const { task } = await codeTaskWithReviewer("Big change", repoId);
    const bigContent = "BIG_CHANGE_" + "x".repeat(60 * 1024 - 11);
    const report =
      "REPORT_START" +
      "r".repeat(99_980) +
      "THE_REPORT_END\nSTATUS: DONE";
    expect(report.length).toBeGreaterThanOrEqual(100_000);
    const reviewerRequests: LlmRequest[] = [];
    expect(mock.pendingResponses).toBe(0);
    const dispose = bus.register(
      "agent/request",
      "serial",
      (payload: LlmRequest) => {
        const text = userText(payload);
        if (text.includes("Review, round ")) {
          reviewerRequests.push(payload);
          mock.enqueue({
            text: "Looks good.\nVERDICT: APPROVE",
            finishReason: "stop",
          });
          return undefined;
        }
        if (text.includes("Title: Big change task")) {
          if (hasToolResult(payload.messages)) {
            mock.enqueue({ text: report, finishReason: "stop" });
          } else {
            mock.enqueue({
              toolCalls: [
                {
                  id: "call-big",
                  name: "fs_write",
                  arguments: JSON.stringify({
                    path: "big.txt",
                    content: bigContent,
                  }),
                },
              ],
              finishReason: "tool-calls",
            });
          }
          return undefined;
        }
        mock.enqueue({ text: "Noted.", finishReason: "stop" });
        return undefined;
      }
    );
    try {
      await flow.start(task.id, { by: "person" });
      await waitFor(
        async () => ({
          requests: reviewerRequests.length,
          task: await tasks.get(task.id),
          pending: mock.pendingResponses,
        }),
        (value) =>
          value.requests >= 1 &&
          value.task.waiting?.on === "person" &&
          value.pending === 0,
        60_000,
        50
      );
      const reviewed = userText(reviewerRequests[0]);
      expect(reviewed).toContain(bigContent);
      expect(reviewed).not.toContain("The change is too large to include.");
      expect(reviewed).toContain("The report was cut: this is its end.");
      expect(reviewed).toContain("THE_REPORT_END");
      expect(reviewed).not.toContain("REPORT_START");
    } finally {
      dispose();
    }
    expect(existsSync(join(dir, "README.md"))).toBe(true);
  });

  it("a reviewer that tries to write is denied and the file does not exist", async () => {
    const { workspaceId: repoId } = await gitRepoWorkspace("deny-write");
    const { task } = await codeTaskWithReviewer("Write try", repoId);
    const reviewerRequests: LlmRequest[] = [];
    expect(mock.pendingResponses).toBe(0);
    const dispose = bus.register(
      "agent/request",
      "serial",
      (payload: LlmRequest) => {
        const text = userText(payload);
        if (text.includes("Review, round ")) {
          reviewerRequests.push(payload);
          if (hasToolResult(payload.messages)) {
            mock.enqueue({
              text: "Looks good.\nVERDICT: APPROVE",
              finishReason: "stop",
            });
          } else {
            mock.enqueue({
              toolCalls: [
                {
                  id: "call-write",
                  name: "fs_write",
                  arguments: JSON.stringify({
                    path: "denied.txt",
                    content: "no",
                  }),
                },
              ],
              finishReason: "tool-calls",
            });
          }
          return undefined;
        }
        if (text.includes("Title: Write try task")) {
          if (hasToolResult(payload.messages)) {
            mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
          } else {
            mock.enqueue({
              toolCalls: [
                {
                  id: "call-ok",
                  name: "fs_write",
                  arguments: JSON.stringify({ path: "ok.txt", content: "ok" }),
                },
              ],
              finishReason: "tool-calls",
            });
          }
          return undefined;
        }
        mock.enqueue({ text: "Noted.", finishReason: "stop" });
        return undefined;
      }
    );
    try {
      await flow.start(task.id, { by: "person" });
      const settled = await waitFor(
        async () => ({
          requests: reviewerRequests.length,
          task: await tasks.get(task.id),
          pending: mock.pendingResponses,
        }),
        (value) =>
          value.requests >= 2 &&
          value.task.waiting?.on === "person" &&
          value.pending === 0,
        60_000,
        50
      );
      const folder = settled.task.worktree?.path;
      expect(folder).toBeTruthy();
      expect(existsSync(join(folder, "denied.txt"))).toBe(false);
      const sessionId = reviewerRequests[0].sessionId!;
      const history = await sessions.history(sessionId);
      const serialized = JSON.stringify(history);
      expect(serialized).toContain("A review only reads.");
      expect(existsSync(join(folder, "ok.txt"))).toBe(true);
    } finally {
      dispose();
    }
  });

  it("a note reaches the page that follows the board, with no call of the model", async () => {
    const teamId = await newTeam("Notes Team");
    const session = await openLead(teamId);
    const task = await tasks.create({
      title: "Note reaches the board",
      status: "in_progress",
      kind: "work",
      agentProfileId: worker.id,
      workspaceId,
    });
    const agentSession = await sessions.createSession({
      sessionId: `agentic-${randomUUID()}`,
      title: "Worker run",
      model: "mock-model",
      agentProfileId: worker.id,
      taskId: task.id,
      workspaceId,
    });
    await tasks.settle(task.id, {
      sessionId: agentSession.sessionId,
      requesterSessionId: session.sessionId,
      teamId,
    });
    expect(mock.pendingResponses).toBe(0);
    const adapter = new ConnectionAdapter(CONNECTION_TYPE.SSE, {
      baseUrl,
      token: () => TOKEN,
    });
    let times = 0;
    const stop = adapter.item(BOARD_UPDATES, "all", () => {
      times += 1;
    });
    try {
      await waitFor(async () => times, (count) => count >= 1, 10_000, 20);
      const before = times;
      const result = await flow.note(agentSession.sessionId, {
        did: "Ran the build",
        next: "Run the tests",
      });
      expect(result).toEqual({ noted: true });
      await waitFor(async () => times, (count) => count > before, 10_000, 20);
      expect(mock.pendingResponses).toBe(0);
      const read = await call("GET", `/tasks/${task.id}`);
      expect(read.status, read.text).toBe(200);
      expect(read.body.note?.text).toBe("Ran the build\nNext: Run the tests");
      expect(read.body.noteAt).toBe(read.body.note?.at);
      expect(read.body.note?.at).toBeGreaterThan(0);
    } finally {
      stop();
    }
  });

  it("a reviewer reads with git diff and nobody is asked, also by a service made again", async () => {
    const { workspaceId: repoId } = await gitRepoWorkspace("read-only-shell");
    const { task } = await codeTaskWithReviewer("Shell read", repoId);
    const reviewerRequests: LlmRequest[] = [];
    expect(mock.pendingResponses).toBe(0);
    const dispose = bus.register(
      "agent/request",
      "serial",
      (payload: LlmRequest) => {
        const text = userText(payload);
        if (text.includes("Review, round ")) {
          reviewerRequests.push(payload);
          if (hasToolResult(payload.messages)) {
            mock.enqueue({
              text: "Looks good.\nVERDICT: APPROVE",
              finishReason: "stop",
            });
          } else {
            mock.enqueue({
              toolCalls: [
                {
                  id: "call-diff",
                  name: "shell",
                  arguments: JSON.stringify({
                    argv: ["git", "diff", "HEAD~1"],
                  }),
                },
              ],
              finishReason: "tool-calls",
            });
          }
          return undefined;
        }
        if (text.includes("Title: Shell read task")) {
          if (hasToolResult(payload.messages)) {
            mock.enqueue({ text: "Done.\nSTATUS: DONE", finishReason: "stop" });
          } else {
            mock.enqueue({
              toolCalls: [
                {
                  id: "call-file",
                  name: "fs_write",
                  arguments: JSON.stringify({
                    path: "read.txt",
                    content: "READ_CONTENT",
                  }),
                },
              ],
              finishReason: "tool-calls",
            });
          }
          return undefined;
        }
        mock.enqueue({ text: "Noted.", finishReason: "stop" });
        return undefined;
      }
    );
    try {
      await flow.start(task.id, { by: "person" });
      const settled = await waitFor(
        async () => ({
          requests: reviewerRequests.length,
          task: await tasks.get(task.id),
          pending: mock.pendingResponses,
        }),
        (value) =>
          value.requests >= 2 &&
          value.task.waiting?.on === "person" &&
          value.pending === 0,
        60_000,
        50
      );
      expect(settled.task.waiting?.why).toBe("Ready for approval");
      const sessionId = reviewerRequests[0].sessionId!;
      const history = await sessions.history(sessionId);
      const serialized = JSON.stringify(history);
      expect(serialized).toContain("+READ_CONTENT");
      expect(serialized).not.toContain("A review only reads.");
      expect(
        history.some(
          (event) =>
            event.type.includes("approval") ||
            event.type.startsWith("interaction/")
        )
      ).toBe(false);
      const again = new TaskFlowService();
      const stopAgain = again.initialize({
        tasks,
        runs,
        profiles,
        sessions,
      } as any);
      try {
        expect(await again.isReview(sessionId)).toBe(true);
        expect(await again.readsOnly(sessionId)).toBe(true);
      } finally {
        stopAgain();
      }
    } finally {
      dispose();
    }
  });

  it("GET /board/usage gives what an orchestration spent, by task, agent and model", async () => {
    const cost = Service.get<any>("harness-cost");
    cost.registerPrice("mock", "mock-model", {
      inputPerMillion: 1_000_000,
      outputPerMillion: 0,
      currency: "USD",
    });
    const teamId = await newTeam("Usage Team");
    const leadSession = await openLead(teamId, { title: "Usage lead" });
    const sessionId = leadSession.sessionId;
    const planned = await tasks.plan({
      main: { title: "Usage main", kind: "work" },
      items: [{ key: "child", title: "Usage child", agentProfileId: worker.id }],
      owner: {
        requesterSessionId: sessionId,
        teamId,
        worktrees: false,
        leadAgentId: lead.id,
      },
    });
    const main = { id: planned.mainId };
    const child = planned.tasks[0];
    const doneLeaf = await tasks.create({
      title: "Usage done",
      parentId: main.id,
      status: "done",
      agentProfileId: worker.id,
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: main.id,
      sessionId,
      agentId: lead.id,
      usage: { inputTokens: 2, outputTokens: 0 },
    });
    cost.record({
      provider: "mock",
      model: "mock-model",
      taskId: child.id,
      agentId: worker.id,
      usage: { inputTokens: 3, outputTokens: 0 },
    });
    await tasks.say({
      taskId: child.id,
      kind: "report",
      author: worker.id,
      text: "report 1",
    });
    const answer = await call(
      "GET",
      `/board/usage?sessionId=${encodeURIComponent(sessionId)}`
    );
    expect(answer.status, answer.text).toBe(200);
    expect(answer.body.finished).toBe(1);
    expect(
      answer.body.tasks.map((task: any) => task.taskId).sort()
    ).toEqual([child.id, doneLeaf.id, main.id].sort());
    const childEntry = answer.body.tasks.find(
      (task: any) => task.taskId === child.id
    );
    expect(childEntry.reports).toBe(1);
    const spend = answer.body.rows.reduce(
      (sum: number, group: any) => sum + group.totalCost,
      0
    );
    expect(spend).toBe(5);
    expect(answer.body.costPerFinished).toEqual({
      amount: 5,
      currency: "USD",
    });
    const zeros = await call(
      "GET",
      `/board/usage?sessionId=${encodeURIComponent("missing-session")}`
    );
    expect(zeros.status, zeros.text).toBe(200);
    expect(zeros.body).toEqual({ rows: [], tasks: [], finished: 0 });
  });

  it("the past orchestrations come by page", async () => {
    const historyWorkspace = `history-ws-${randomUUID()}`;
    const teamId = await newTeam("History Team");
    const base = Date.UTC(2026, 0, 1, 0, 0);
    // The first two were made in the same moment.
    for (let index = 0; index < 25; index += 1) {
      const sessionId = `hist-${String(index).padStart(2, "0")}`;
      const at = new Date(index < 2 ? base : base + index * 60_000);
      await Repository.forModel<Session, Repo<Session>>(Session).create(
        new Session({
          sessionId,
          title: `Past ${index}`,
          model: "mock-model",
          status: "active",
          workspaceId: historyWorkspace,
          orchestration: { teamId, worktrees: false },
          createdAt: at,
          updatedAt: at,
        })
      );
    }
    const first = await call(
      "GET",
      `/orchestrations?workspaceId=${encodeURIComponent(historyWorkspace)}&page=1&limit=10`
    );
    expect(first.status, first.text).toBe(200);
    expect(first.body.total).toBe(25);
    expect(first.body.rows).toHaveLength(10);
    const second = await call(
      "GET",
      `/orchestrations?workspaceId=${encodeURIComponent(historyWorkspace)}&page=2&limit=10`
    );
    expect(second.body.rows).toHaveLength(10);
    const third = await call(
      "GET",
      `/orchestrations?workspaceId=${encodeURIComponent(historyWorkspace)}&page=3&limit=10`
    );
    expect(third.body.rows).toHaveLength(5);
    const ids = [
      ...first.body.rows,
      ...second.body.rows,
      ...third.body.rows,
    ].map((row: any) => row.sessionId);
    expect(new Set(ids).size).toBe(25);
    const times = [...first.body.rows, ...second.body.rows, ...third.body.rows].map(
      (row: any) => row.createdAt
    );
    expect([...times].sort((left, right) => right - left)).toEqual(times);
    const pair = third.body.rows.filter(
      (row: any) =>
        row.sessionId === "hist-00" || row.sessionId === "hist-01"
    );
    expect(pair.map((row: any) => row.sessionId)).toEqual([
      "hist-00",
      "hist-01",
    ]);
    const notFound = await call(
      "GET",
      `/orchestrations?workspaceId=${encodeURIComponent("missing-ws")}`
    );
    expect(notFound.status, notFound.text).toBe(200);
    expect(notFound.body).toEqual({ rows: [], total: 0 });
  });
});
